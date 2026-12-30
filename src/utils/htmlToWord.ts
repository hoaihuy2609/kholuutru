import { mathToWord } from './mathToWord';
import { WORD_SIZE, wordFile, type WordBlock, type WordCell, type WordExtras, type WordInline, type WordPage, type WordParagraph, type WordTable } from './wordDocument';

/**
 * Dựng trang in trong một khung ẩn rồi chép sang Word: chữ, công thức, hình, bảng, màu, bề rộng cột.
 * Dùng chung một trang với bản PDF nên nội dung luôn giống nhau. Kiểu chữ đọc từ trang đã dựng nên đổi giao diện bản in thì Word đổi theo.
 */

/** 1 px = 0,75 pt = 15 twip. */
const TWIP = 15;
const px = (value: string) => parseFloat(value) || 0;
const twip = (value: string) => Math.max(0, Math.round(px(value) * TWIP));

/** Màu nhìn thấy của một phần tử; trong suốt thì undefined. */
function hex(color: string) {
    const parts = color.match(/[\d.]+/g)?.map(Number);
    if (!parts || parts.length < 3 || parts[3] === 0) return undefined;
    return parts.slice(0, 3).map(value => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase();
}
/** Chữ đen để Word tự lo (đổi theo chế độ tối). */
const ink = (color: string) => { const value = hex(color); return value === '000000' ? undefined : value; };

/** Mẩu chữ trong lúc đọc: '\n' là sang đoạn mới, '\r' là xuống dòng trong cùng đoạn. */
type Piece = WordInline | '\n' | '\r';
const ALIGN: Record<string, WordParagraph['align']> = { center: 'center', right: 'right', end: 'right', justify: 'both' };
const BLOCK = /^(block|flex|grid|table|flow-root|list-item)$/;

class Reader {
    /** Hình nằm bên phải của câu đang đọc, và khoảng cách từ hình tới chữ (px). */
    private side: { image: WordInline; width: number; gap: number }[] = [];
    constructor(private view: Window, private images: Map<HTMLImageElement, string>) { }

    private style(element: Element) { return this.view.getComputedStyle(element); }

    private isBlock(element: Element) {
        const style = this.style(element);
        return BLOCK.test(style.display) || style.cssFloat !== 'none';
    }

    private math(element: Element, parent: Element): Piece[] {
        const source = element.querySelector('math'), style = this.style(element), around = this.style(parent);
        const xml = source && mathToWord(source.outerHTML, { size: px(style.fontSize) * .75, bold: Number(around.fontWeight) >= 600, color: ink(style.color) });
        // Dấu câu sát công thức được bản in đưa vào chung khối với công thức; ở đây trả về thành chữ thường.
        const marks = [...element.querySelectorAll('.exam-punctuation')], text = (mark: Element): Piece => this.run(mark.textContent ?? '', parent);
        const leads = (mark: Element) => mark.parentElement?.firstElementChild === mark && /^[([“‘"]/.test(mark.textContent ?? '');
        return [...marks.filter(leads).map(text), ...(xml ? [{ math: xml }] : [this.run(element.textContent ?? '', parent)]), ...marks.filter(mark => !leads(mark)).map(text)];
    }

    private run(text: string, parent: Element): WordInline {
        const style = this.style(parent);
        if (style.textTransform === 'uppercase') text = text.toLocaleUpperCase('vi');
        // Cụm không được bẻ đôi trên trang in thì trong Word dùng dấu cách không ngắt.
        if (style.whiteSpace === 'nowrap') text = text.replace(/(\S) (?=\S)/g, '$1\u00a0');
        const raise = parent.closest('sup, sub')?.localName;
        return { text, bold: Number(style.fontWeight) >= 600, italic: style.fontStyle === 'italic', size: px(style.fontSize) * .75, color: ink(style.color),
            raise: raise === 'sup' ? 'superscript' : raise === 'sub' ? 'subscript' : undefined };
    }

    private image(image: HTMLImageElement, max?: number): WordInline {
        const box = image.getBoundingClientRect(), key = this.images.get(image), scale = max && box.width > max ? max / box.width : 1;
        if (!key || !box.width) return { ...this.run('[Hình chưa tải được]', image.parentElement!), italic: true } as WordInline;
        return { image: key, width: box.width * scale, height: box.height * scale, alt: image.alt || 'Hình minh họa' };
    }

    /** Ghép các mẩu chữ thành đoạn văn, căn lề theo phần tử chứa chúng. */
    private paragraphs(pieces: Piece[], owner: Element): WordParagraph[] {
        const align = ALIGN[this.style(owner).textAlign] ?? 'left', lines: WordInline[][] = [[]];
        let broken = false;
        for (const piece of pieces) {
            // Đoạn căn đều mà xuống dòng giữa đoạn thì Word kéo giãn dòng đó, nên tách thành đoạn mới.
            if (piece === '\n' || (piece === '\r' && align === 'both')) { lines.push([]); broken = false; }
            else if (piece === '\r') broken = lines[lines.length - 1].length > 0;
            else {
                const line = lines[lines.length - 1], last = line[line.length - 1];
                if ('text' in piece) {
                    if (!last || broken || ('text' in last && /[ \t]$/.test(last.text))) piece.text = piece.text.replace(/^ +/, '');
                    if (!piece.text) continue;
                }
                if (broken && last && 'text' in last) last.text = last.text.replace(/ +$/, '');
                line.push(broken ? { ...piece, breakBefore: true } : piece);
                broken = false;
            }
        }
        for (const line of lines) {
            const last = line[line.length - 1];
            if (last && 'text' in last) { last.text = last.text.replace(/ +$/, ''); if (!last.text) line.pop(); }
        }
        while (lines.length && !lines[0].length) lines.shift();
        while (lines.length && !lines[lines.length - 1].length) lines.pop();
        return lines.map(runs => ({ kind: 'paragraph', align, runs }));
    }

    /** Đọc phần bên trong một phần tử: chữ liền nhau thành đoạn, khối thì đọc riêng. */
    flow(root: Element): WordBlock[] {
        const blocks: WordBlock[] = [];
        let pieces: Piece[] = [];
        const flush = () => { blocks.push(...this.paragraphs(pieces, root)); pieces = []; };
        const visit = (node: Node, parent: Element) => {
            if (node.nodeType === 3) {
                const space = this.style(parent).whiteSpace, raw = node.textContent ?? '';
                const keep = space.startsWith('pre') || space === 'break-spaces';
                (keep ? raw.replace(/\r/g, '').split('\n') : [raw.replace(/\n/g, ' ')]).forEach((line, index) => {
                    if (index) pieces.push('\n');
                    const text = line.replace(/[ \t]+/g, ' ');
                    if (text) pieces.push(this.run(text, parent));
                });
                return;
            }
            if (node.nodeType !== 1) return;
            const element = node as Element;
            if (element.matches('style, script, .exam-watermark') || this.style(element).display === 'none') return;
            if (element.localName === 'br') pieces.push('\r');
            else if (element.classList.contains('katex')) pieces.push(...this.math(element, parent));
            else if (element.localName === 'img') {
                const image = element as HTMLImageElement, style = this.style(image);
                if (style.cssFloat === 'right') {
                    this.side.push({ image: this.image(image), width: image.getBoundingClientRect().width, gap: px(style.marginLeft) });
                } else if (BLOCK.test(style.display)) {
                    flush();
                    blocks.push({ kind: 'paragraph', align: 'center', runs: [this.image(image)], before: twip(style.marginTop), after: twip(style.marginBottom) });
                } else pieces.push(this.image(image));
            } else if (this.isBlock(element)) { flush(); blocks.push(...this.block(element)); }
            else element.childNodes.forEach(child => visit(child, element));
        };
        root.childNodes.forEach(child => visit(child, root));
        flush();
        return joined(blocks);
    }

    /** Một khối: nội dung kèm lề, thụt, ngắt trang, kẻ dưới, giữ liền. */
    private block(element: Element): WordBlock[] {
        const style = this.style(element), held = this.side.length;
        let blocks: WordBlock[];
        if (element.localName === 'table') blocks = [this.table(element as HTMLTableElement)];
        else if (element.localName === 'dl') blocks = this.definitions(element);
        else if (element.classList.contains('exam-answer-boxes')) blocks = [this.answerBoxes(element)];
        else if (element.classList.contains('katex-display')) blocks = this.paragraphs(this.math(element.querySelector('.katex') ?? element, element), element).map(paragraph => ({ ...paragraph, align: 'center' }));
        else if (/^(flex|grid)$/.test(style.display)) blocks = this.columns(element, style);
        else blocks = this.flow(element);
        if (/^h[1-3]$/.test(element.localName)) blocks.forEach(block => { if (block.kind === 'paragraph') block.heading = Number(element.localName[1]) as 1 | 2 | 3; });
        if (style.display === 'flow-root' && this.side.length > held) blocks = [this.beside(blocks, this.side.splice(held), element)];
        if (!blocks.length) return blocks;
        const shift = twip(style.paddingLeft) + twip(style.marginLeft);
        for (const block of blocks) if (shift) block.indent = (block.indent ?? 0) + shift;
        const first = blocks[0], last = blocks[blocks.length - 1];
        first.before = Math.max(first.before ?? 0, twip(style.marginTop)) + twip(style.paddingTop);
        if (px(style.borderBottomWidth) && last.kind === 'paragraph') last.rule = hex(style.borderBottomColor);
        else if (element.localName !== 'table') last.after = (last.after ?? 0) + twip(style.paddingBottom);
        last.after = Math.max(last.after ?? 0, twip(style.marginBottom));
        if (/^(page|always|left|right)$/.test(style.breakBefore)) {
            if (first.kind === 'paragraph') { first.pageBreak = true; first.before = 0; }
            else blocks.unshift({ kind: 'paragraph', align: 'left', runs: [], thin: true, pageBreak: true });
        }
        const together = /^avoid/.test(style.breakInside), next = /^avoid/.test(style.breakAfter);
        if (together || next) hold(blocks, next);
        return blocks;
    }

    /** Câu có hình bên phải: chữ một ô, hình một ô, không kẻ khung. Không dùng hình nổi vì câu sau dễ bị xô vào cạnh hình khi sửa. */
    private beside(blocks: WordBlock[], images: { image: WordInline; width: number; gap: number }[], element: Element): WordTable {
        const total = Math.round(element.getBoundingClientRect().width * TWIP), room = Math.round(Math.max(...images.map(item => item.width + item.gap)) * TWIP);
        const cell = (content: WordBlock[], left = 0): WordCell => ({ colSpan: 1, rowSpan: 1, padding: [0, 0, 0, left], blocks: content });
        return { kind: 'table', columns: [total - room, room], rows: [{ cells: [cell(blocks), cell(images.map(item => ({ kind: 'paragraph', align: 'right', runs: [item.image] })), Math.round(images[0].gap * TWIP))] }] };
    }

    /** Mỗi mã năng lực một dòng: mã, dấu tab, nội dung; dòng sau thẳng cột với nội dung. */
    private definitions(list: Element): WordBlock[] {
        return [...list.querySelectorAll('dt')].map(term => {
            const detail = term.nextElementSibling!, hanging = Math.round((detail.getBoundingClientRect().left - term.getBoundingClientRect().left) * TWIP);
            const runs = [term, detail].map(part => this.flow(part).flatMap(block => block.kind === 'paragraph' ? block.runs : [])), last = runs[0][runs[0].length - 1];
            if (last && 'text' in last) last.text += '\t';
            return { kind: 'paragraph', align: 'both', hanging, after: 17, runs: [...runs[0], ...runs[1]] };
        });
    }

    /** "Đáp án:" và các ô vuông ghi từng kí tự. */
    private answerBoxes(element: Element): WordTable {
        const boxes = [...element.querySelectorAll('i')], box = boxes[0].getBoundingClientRect(), size = Math.round(box.width * TWIP), border = hex(this.style(boxes[0]).borderTopColor) ?? '000000';
        const label = Math.round((box.left - element.getBoundingClientRect().left) * TWIP);
        const text = this.paragraphs([this.run([...element.childNodes].filter(node => node.nodeType === 3).map(node => node.textContent).join('').trim(), element)], element);
        const cell = (blocks: WordBlock[], border?: string): WordCell => ({ colSpan: 1, rowSpan: 1, padding: [0, 0, 0, 0], middle: true, blocks, border });
        return { kind: 'table', columns: [label, ...boxes.map(() => size)], rows: [{ height: size, cells: [cell(text), ...boxes.map(() => cell([{ kind: 'paragraph', align: 'center', runs: [] }], border))] }] };
    }

    /** Các phần đặt cạnh nhau: ngắn vừa một dòng thì thành một đoạn có mốc tab (dễ sửa), còn lại thành bảng không kẻ. */
    private columns(element: Element, style: CSSStyleDeclaration): WordBlock[] {
        const items = [...element.children].filter(child => this.style(child).display !== 'none');
        const rows: Element[][] = [];
        let bottom = -Infinity;
        for (const item of items) {
            const box = item.getBoundingClientRect();
            if (!rows.length || box.top >= bottom - 2) { rows.push([item]); bottom = box.bottom; } else { rows[rows.length - 1].push(item); bottom = Math.max(bottom, box.bottom); }
        }
        const gap = twip(style.rowGap);
        if (rows.every(row => row.length === 1)) return joined(items.flatMap((item, index) => {
            if (item.localName === 'img') return [{ kind: 'paragraph' as const, align: 'center' as const, runs: [this.image(item as HTMLImageElement)] }];
            const blocks = this.block(item);
            if (index && blocks[0]) blocks[0].before = Math.max(blocks[0].before ?? 0, gap);
            return blocks;
        }));
        const left = element.getBoundingClientRect().left, widest = rows.reduce((a, b) => b.length > a.length ? b : a);
        const starts = widest.map(item => Math.max(0, Math.round((item.getBoundingClientRect().left - left) * TWIP)));
        const oneLine = (item: Element) => {
            const target = item as HTMLElement, before = target.style.whiteSpace;
            target.style.whiteSpace = 'nowrap';
            const fits = target.scrollWidth <= target.clientWidth + 1;
            target.style.whiteSpace = before;
            return fits && !target.querySelector('img, table');
        };
        // Chỉ dùng tab khi mỗi phần đúng một đoạn; phần có nhiều đoạn (như chú giải mã năng lực) phải vào bảng, nếu không sẽ rớt chữ.
        const single = (item: Element) => { const [block, more] = this.flow(item); return !more && block?.kind === 'paragraph' ? block.runs : undefined; };
        const lines = style.display === 'grid' && items.every(oneLine) ? rows.map(row => row.map(single)) : [];
        if (lines.length && lines.every(line => line.every(Boolean))) return lines.map((line, index): WordParagraph => ({
            kind: 'paragraph', align: 'left', before: index ? gap : 0, tabs: starts.slice(1),
            runs: line.flatMap((runs, at) => at ? [this.run('\t', rows[index][at]), ...runs!] : runs!),
        }));
        const total = Math.round(element.getBoundingClientRect().width * TWIP), edges = [...starts, total], rule = px(style.borderBottomWidth) ? hex(style.borderBottomColor) : undefined;
        return [{
            kind: 'table', columns: starts.map((start, index) => edges[index + 1] - start),
            rows: rows.map(row => ({ cells: widest.map((_, index): WordCell => {
                const item = row[index], box = item?.getBoundingClientRect();
                const space = box && index < widest.length - 1 ? Math.max(0, edges[index + 1] - Math.round((box.right - left) * TWIP)) : 0;
                return { colSpan: 1, rowSpan: 1, padding: [0, space, rule ? twip(style.paddingBottom) : 0, 0], rule, blocks: !item ? [] : item.localName === 'img' ? [{ kind: 'paragraph', align: 'center', runs: [this.image(item as HTMLImageElement)] }] : this.block(item) };
            }) })),
        }];
    }

    /** Nền của ô: ô không tô thì lấy nền của hàng, rồi của nhóm hàng. */
    private fill(cell: Element) {
        for (let element: Element | null = cell; element && element.localName !== 'table'; element = element.parentElement) {
            const color = hex(this.style(element).backgroundColor);
            if (color) return color === 'FFFFFF' ? undefined : color;
        }
        return undefined;
    }

    private table(table: HTMLTableElement): WordTable {
        const rows = [...table.rows], box = table.getBoundingClientRect();
        // Vị trí các đường kẻ dọc thật trên trang, nên bề rộng cột trong Word giống bản in.
        const edges = [...new Set(rows.flatMap(row => [...row.cells].flatMap(cell => { const rect = cell.getBoundingClientRect(); return [rect.left, rect.right].map(x => Math.round((x - box.left) * 2)); })))]
            .sort((a, b) => a - b).filter((x, index, all) => index === 0 || x - all[index - 1] > 3).map(x => Math.round((x / 2) * TWIP));
        const avoid = (row: Element | undefined, side: 'breakAfter' | 'breakInside') => Boolean(row && [row, row.parentElement!].some(element => /^avoid/.test(this.style(element)[side])));
        const corner = rows[0]?.cells[0] && this.style(rows[0].cells[0]);
        return {
            kind: 'table', border: corner && px(corner.borderTopWidth) ? hex(corner.borderTopColor) : undefined, columns: edges.slice(1).map((x, index) => x - edges[index]),
            rows: rows.map((row, index) => {
                const next = rows[index + 1], head = row.parentElement?.localName === 'thead';
                const cells = [...row.cells].map((cell): WordCell => {
                    const style = this.style(cell);
                    return { colSpan: cell.colSpan, rowSpan: cell.rowSpan, fill: this.fill(cell), middle: style.verticalAlign === 'middle', blocks: this.flow(cell),
                        padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft].map(twip) as WordCell['padding'] };
                });
                // Tiêu đề bảng, tên chương, tên mức đi liền hàng sau; các hàng tổng đi liền nhau và liền hàng cuối.
                if (next && (head || avoid(row, 'breakAfter') || next.matches('.totals > tr'))) cells.forEach(cell => hold(cell.blocks, true));
                return { header: head, cells };
            }),
        };
    }
}

/** Giữ các đoạn trên cùng một trang; `through` thì giữ liền cả với phần sau. */
function hold(blocks: WordBlock[], through: boolean) {
    blocks.forEach((block, index) => {
        const last = index === blocks.length - 1 && !through;
        if (block.kind === 'paragraph') { if (!last) block.keepNext = true; }
        else block.rows.forEach((row, at) => { if (!last || at < block.rows.length - 1) row.cells.forEach(cell => hold(cell.blocks, true)); });
    });
}

/** Bảng không có khoảng trống trên dưới, nên dồn vào đoạn văn kề bên. */
function joined(blocks: WordBlock[]): WordBlock[] {
    const result: WordBlock[] = [];
    for (const block of blocks) {
        const last = result[result.length - 1];
        if (block.kind === 'table' && block.before && last?.kind === 'paragraph') { last.after = Math.max(last.after ?? 0, block.before); block.before = 0; }
        if (last?.kind === 'table' && last.after && block.kind === 'paragraph') { block.before = Math.max(block.before ?? 0, last.after); last.after = 0; }
        if (last?.kind === 'table' && block.kind === 'table') result.push({ kind: 'paragraph', align: 'left', runs: [], thin: true, before: Math.max(last.after ?? 0, block.before ?? 0), keepNext: true });
        result.push(block);
    }
    return result;
}

const blobOf = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Không vẽ được hình')), 'image/png'));

/** Hình vẽ (SVG) đổi thành ảnh PNG gấp ba cỡ hiện để in nét; ảnh chụp giữ nguyên file. Hình lặp lại chỉ lưu một lần. */
async function readImages(page: Document) {
    const images = new Map<HTMLImageElement, string>(), files: NonNullable<WordExtras['images']> = new Map(), seen = new Map<string, string>();
    for (const image of page.images) {
        const source = image.currentSrc || image.src;
        let key = seen.get(source);
        if (!key && image.complete && image.naturalWidth) {
            try {
                const original = /^data:image\/svg/.test(source) ? undefined : await (await fetch(source)).blob();
                const type = original?.type === 'image/png' ? 'png' : original?.type === 'image/jpeg' ? 'jpeg' : undefined;
                key = 'hinh' + (seen.size + 1);
                if (original && type) files.set(key, { data: original, type });
                else {
                    const box = image.getBoundingClientRect(), scale = Math.min(3, 2400 / Math.max(box.width, box.height));
                    const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(box.width * scale), height: Math.ceil(box.height * scale) });
                    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
                    files.set(key, { data: await blobOf(canvas), type: 'png' });
                }
                seen.set(source, key);
            } catch (error) { console.warn('[Word] Bỏ qua một hình không đọc được', error); key = undefined; }
        }
        if (key) images.set(image, key);
    }
    return { images, files };
}

export async function htmlToWord(html: string, title: string, page: WordPage): Promise<Blob> {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1300px;height:900px;border:0;visibility:hidden';
    document.body.append(frame);
    try {
        const content = frame.contentDocument!, view = frame.contentWindow!;
        content.open(); content.write(html); content.close();
        // Bản in dùng nhiều cỡ chữ; file Word để giáo viên sửa tiếp thì quy về một cỡ rồi mới đo dòng, đo cột. Phần trong công thức do KaTeX tự chia cỡ.
        const sizes = content.createElement('style');
        sizes.textContent = `body, body *:not(.katex *) { font-size: ${WORD_SIZE.text}pt !important; } body h1:not(.katex *), body h1 *:not(.katex *), body .document-title:not(.katex *), body .document-title *:not(.katex *) { font-size: ${WORD_SIZE.title}pt !important; }`;
        content.head.append(sizes);
        // Chờ phông và hình; hình nào quá 20 giây chưa về thì ghi chú chỗ trống thay vì chờ mãi.
        const waiting = [...content.images].filter(image => !image.complete).map(image => new Promise(resolve => { image.onload = image.onerror = resolve; }));
        await Promise.race([Promise.all([content.fonts?.ready, ...waiting]), new Promise(resolve => setTimeout(resolve, 20_000))]);
        const { images, files } = await readImages(content);
        return await wordFile(new Reader(view, images).flow(content.body), title, { page, images: files, watermark: content.querySelector('.exam-watermark')?.textContent?.trim() });
    } finally { frame.remove(); }
}
