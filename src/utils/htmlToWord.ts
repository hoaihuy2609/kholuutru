import { wordFile, WORD_TEXT_WIDTH, type WordBlock, type WordCell, type WordParagraph, type WordRun, type WordTable } from './wordDocument';

/** 1 px = 0,75 pt = 15 twip. */
const TWIP = 15;
const twip = (px: string) => Math.max(0, Math.round((parseFloat(px) || 0) * TWIP));

/** Màu nhìn thấy của một phần tử; trong suốt thì undefined. */
function hex(color: string) {
    const parts = color.match(/[\d.]+/g)?.map(Number);
    if (!parts || parts.length < 3 || parts[3] === 0) return undefined;
    return parts.slice(0, 3).map(value => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Công thức KaTeX: lấy phần MathML đi kèm, viết trên một dòng (phân số thành a/b), giữ chỉ số trên và dưới. */
function mathRuns(node: Element, base: WordRun, raise?: WordRun['raise']): WordRun[] {
    const children = [...node.children];
    const simple = (element: Element) => (element.textContent ?? '').trim().length < 2;
    const wrap = (element: Element): WordRun[] => simple(element) ? mathRuns(element, base, raise)
        : [{ ...base, text: '(', raise }, ...mathRuns(element, base, raise), { ...base, text: ')', raise }];
    switch (node.localName) {
        case 'annotation': return [];
        case 'mfrac': return [...wrap(children[0]), { ...base, text: '/', raise }, ...wrap(children[1])];
        case 'msup': return [...mathRuns(children[0], base, raise), ...mathRuns(children[1], base, 'superscript')];
        case 'msub': return [...mathRuns(children[0], base, raise), ...mathRuns(children[1], base, 'subscript')];
        case 'msubsup': return [...mathRuns(children[0], base, raise), ...mathRuns(children[1], base, 'subscript'), ...mathRuns(children[2], base, 'superscript')];
        case 'msqrt': return [{ ...base, text: '√', raise }, ...wrap(children[0] ?? node)];
        default: return children.length ? children.flatMap(child => mathRuns(child, base, raise))
            : [{ ...base, text: (node.textContent ?? '').replace(/[\u2061-\u2064]/g, ''), italic: node.localName === 'mi' && simple(node), raise }];
    }
}

function runsOf(root: Element, view: Window): WordRun[] {
    const runs: WordRun[] = [];
    let line = false;
    const visit = (node: Node, parent: Element) => {
        if (node.nodeType === 3) {
            let text = (node.textContent ?? '').replace(/[ \t\r\n]+/g, ' ');
            const previous = runs[runs.length - 1];
            if (line || !previous || / $/.test(previous.text)) text = text.replace(/^ /, '');
            if (!text) return;
            const style = view.getComputedStyle(parent);
            // Cụm không được bẻ đôi trên trang in thì trong Word dùng dấu cách không ngắt.
            if (style.whiteSpace === 'nowrap') text = text.replace(/(\S) (?=\S)/g, '$1\u00a0');
            runs.push({ text, bold: Number(style.fontWeight) >= 600, italic: style.fontStyle === 'italic', size: parseFloat(style.fontSize) * .75, color: hex(style.color), breakBefore: line });
            line = false;
        } else if (node.nodeType === 1) {
            const element = node as Element;
            if (element.localName === 'br') { const last = runs[runs.length - 1]; if (last) last.text = last.text.replace(/ $/, ''); line = true; return; }
            const math = element.classList.contains('katex') ? element.querySelector('math') : null;
            if (math) {
                const style = view.getComputedStyle(parent);
                runs.push(...mathRuns(math, { text: '', bold: Number(style.fontWeight) >= 600, size: parseFloat(style.fontSize) * .75, color: hex(style.color) }).filter(run => run.text));
                return;
            }
            element.childNodes.forEach(child => visit(child, element));
        }
    };
    root.childNodes.forEach(child => visit(child, root));
    const last = runs[runs.length - 1];
    if (last) last.text = last.text.replace(/ $/, '');
    return runs.filter(run => run.text);
}

const ALIGN: Record<string, WordParagraph['align']> = { center: 'center', right: 'right', end: 'right', justify: 'both' };
function paragraphOf(element: Element, view: Window, extra: Partial<WordParagraph> = {}): WordParagraph {
    const style = view.getComputedStyle(element);
    return { kind: 'paragraph', runs: runsOf(element, view), align: ALIGN[style.textAlign] ?? 'left', ...extra };
}

/** Nền của ô: ô không tô thì lấy nền của hàng, rồi của nhóm hàng. */
function fillOf(cell: Element, view: Window) {
    for (let element: Element | null = cell; element && element.localName !== 'table'; element = element.parentElement) {
        const color = hex(view.getComputedStyle(element).backgroundColor);
        if (color) return color === 'FFFFFF' ? undefined : color;
    }
    return undefined;
}

function tableOf(table: HTMLTableElement, view: Window): WordTable {
    const rows = [...table.rows], box = table.getBoundingClientRect();
    // Vị trí các đường kẻ dọc thật trên trang, nên bề rộng cột trong Word giống bản in.
    const edges = [...new Set(rows.flatMap(row => [...row.cells].flatMap(cell => { const rect = cell.getBoundingClientRect(); return [rect.left, rect.right].map(x => Math.round((x - box.left) * 2)); })))]
        .sort((a, b) => a - b).filter((x, index, all) => index === 0 || x - all[index - 1] > 3);
    const scale = WORD_TEXT_WIDTH / (edges[edges.length - 1] - edges[0]);
    const stops = edges.map(x => Math.round((x - edges[0]) * scale));
    // Bảng tổng hợp năng lực ngắn nên giữ trọn trên một trang.
    const whole = Boolean(table.closest('.competency-summary'));
    return {
        kind: 'table', border: '73849C', columns: stops.slice(1).map((x, index) => x - stops[index]),
        rows: rows.map((row, index) => {
            const next = rows[index + 1];
            const keepNext = Boolean(next) && (whole || row.matches('thead > tr, .chapter-band, .level-row') || (row.matches('.totals > tr') && next.matches('.totals > tr')) || next.matches('.totals > tr'));
            return {
                header: row.parentElement?.localName === 'thead',
                cells: [...row.cells].map((cell): WordCell => {
                    const style = view.getComputedStyle(cell);
                    return { colSpan: cell.colSpan, rowSpan: cell.rowSpan, fill: fillOf(cell, view), middle: true, blocks: [paragraphOf(cell, view, { keepNext })],
                        padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(twip) as WordCell['padding'] };
                }),
            };
        }),
    };
}

function blocksOf(root: Element, view: Window): WordBlock[] {
    const blocks: WordBlock[] = [];
    for (const element of root.children) {
        const style = view.getComputedStyle(element);
        const space = { before: twip(style.marginTop), after: twip(style.marginBottom) };
        let inner: WordBlock[];
        if (element.localName === 'table') inner = [tableOf(element as HTMLTableElement, view)];
        else if (/^h[1-3]$/.test(element.localName)) inner = [paragraphOf(element, view, { ...space, heading: Number(element.localName[1]) as 1 | 2 | 3 })];
        else if (element.localName === 'p') inner = [paragraphOf(element, view, space)];
        else if (element.localName === 'dl') inner = [...element.querySelectorAll('dt')].map(term => {
            // Mỗi mã năng lực một dòng: mã, dấu tab, nội dung; dòng sau thẳng cột với nội dung.
            const detail = term.nextElementSibling!, code = runsOf(term, view), hanging = Math.round((detail.getBoundingClientRect().left - term.getBoundingClientRect().left) * TWIP);
            if (code.length) code[code.length - 1].text += '\t';
            return { ...paragraphOf(detail, view, { after: 17, hanging }), runs: [...code, ...runsOf(detail, view)] };
        });
        else if (element.matches('.codes.two')) {
            const half = Math.floor(WORD_TEXT_WIDTH / 2);
            inner = [{ kind: 'table', columns: [half, WORD_TEXT_WIDTH - half], rows: [{ cells: [...element.children].map((column, index): WordCell => ({ colSpan: 1, rowSpan: 1, blocks: blocksOf(column, view), padding: index ? [0, 0, 0, 227] : [0, 227, 0, 0] })) }] }];
        } else inner = blocksOf(element, view);
        const first = inner[0];
        if (first?.kind === 'paragraph') {
            if (element.matches('.specification-section')) first.pageBreak = true;
            // Khoảng trống phía trên của khối bao ngoài dồn vào đoạn đầu tiên bên trong.
            else if (!/^(p|h[1-3])$/.test(element.localName)) first.before = Math.max(first.before ?? 0, space.before);
        }
        const end = inner[inner.length - 1];
        if (end?.kind === 'paragraph' && !/^(p|h[1-3])$/.test(element.localName)) end.after = Math.max(end.after ?? 0, space.after);
        blocks.push(...inner);
    }
    return blocks;
}

/** Dựng trang in trong một khung ẩn rồi chép chữ, bảng, màu, bề rộng cột sang file Word. Dùng chung một trang với bản PDF nên số liệu luôn giống nhau. */
export async function htmlToWord(html: string, title: string): Promise<Blob> {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1300px;height:900px;border:0;visibility:hidden';
    document.body.append(frame);
    try {
        const page = frame.contentDocument!;
        page.open(); page.write(html); page.close();
        await page.fonts?.ready;
        return await wordFile(blocksOf(page.body, frame.contentWindow!), title);
    } finally { frame.remove(); }
}
