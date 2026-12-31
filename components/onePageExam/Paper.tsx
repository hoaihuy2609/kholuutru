import { useLayoutEffect, useRef, useState } from 'react';
import { DEFAULT_EXAM_STYLE, examPrintDocument, renderExamPrintBody, renderExamVariantsBody, type ExamStyleConfig, type SelectedQuestionItem } from '../../src/services/examLatexService';
import { answerOf, examVariantsSheetHtml, type ExamVariant } from '../../src/utils/examShuffle';
import { tidySolution } from '../../src/utils/solutionText';
import { paginateSpecification } from '../../src/utils/matrixExportPrint';

/** CSS của trang in, đổi để dùng được trong một khung nhỏ trên màn hình (shadow root). */
const scoped = (html: string) => (html.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '').replace(/@font-face\s*\{[^}]*\}/g, '')
    .replace(/@page\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, '').replace(/\bbody(?=\s*\{)/g, '.page');
export const EXAM_CSS = scoped(examPrintDocument());
export const specParts = (html: string) => ({ css: scoped(html), body: html.match(/<body>([\s\S]*)<\/body>/)?.[1] ?? '' });

/** Đề vẽ lại thì dùng tiếp hình đã tải: hình không chớp, trang không nhảy trong lúc chờ hình. Trả về các hình đang có. */
function reuseImages(page: HTMLElement, before: readonly HTMLImageElement[]) {
    const ready = before.filter(image => image.complete && image.naturalWidth && !page.contains(image));
    for (const image of page.querySelectorAll('img')) {
        const at = before.includes(image) ? -1 : ready.findIndex(old => old.getAttribute('src') === image.getAttribute('src'));
        if (at < 0) continue;
        const [old] = ready.splice(at, 1);
        [...old.attributes].forEach(({ name }) => { if (name !== 'src' && !image.hasAttribute(name)) old.removeAttribute(name); });
        [...image.attributes].forEach(({ name, value }) => { if (name !== 'src') old.setAttribute(name, value); });
        image.replaceWith(old);
    }
    return [...page.querySelectorAll('img')];
}

/** Màn hình rất rộng thì thôi phóng to, kẻo chữ quá lớn. */
const MOST_ZOOM = 1.65;

/** Tờ giấy: nội dung HTML của bản in đặt trong shadow root để kiểu chữ của trang không lẫn vào. */
export function Paper({ css, html, natural, least = 0.42, decorate, stamp, className = '', label }: {
    css: string; html: string;
    /** Chiều rộng thật của trang (px); có thì thu nhỏ hoặc phóng to cả trang cho kín khung, chữ xuống dòng y như bản in. */
    natural?: number;
    /** Tỉ lệ nhỏ nhất. Bằng 1 thì khung hẹp hơn trang vẫn giữ cỡ chữ, chữ tự xuống dòng. */
    least?: number;
    decorate?: (page: HTMLElement) => void | (() => void);
    /** Đổi thì gắn lại các nút vào trang (ngoài lúc nội dung đổi). */
    stamp?: string;
    className?: string; label?: string;
}) {
    const host = useRef<HTMLDivElement>(null);
    const page = useRef<HTMLDivElement>(null);
    const style = useRef<HTMLStyleElement>(null);
    const images = useRef<HTMLImageElement[]>([]);
    const [, ready] = useState(0);
    useLayoutEffect(() => {
        const element = host.current!;
        const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
        root.replaceChildren();
        style.current = document.createElement('style');
        page.current = document.createElement('div');
        page.current.className = 'page';
        root.append(style.current, page.current);
        ready(value => value + 1);
    }, []);
    useLayoutEffect(() => { if (style.current) style.current.textContent = css; }, [css]);
    useLayoutEffect(() => { if (page.current) page.current.innerHTML = html; }, [html]);
    useLayoutEffect(() => {
        if (!page.current) return;
        const clean = decorate?.(page.current);
        images.current = reuseImages(page.current, images.current);
        return clean;
    }, [html, stamp]);
    useLayoutEffect(() => {
        if (!natural || !host.current) return;
        const element = host.current;
        const fit = () => {
            if (!page.current || !element.clientWidth) return;
            const zoom = Math.min(MOST_ZOOM, Math.max(least, element.clientWidth / natural));
            page.current.style.setProperty('zoom', String(zoom));
            page.current.style.setProperty('--paper-zoom', String(zoom));
        };
        const observer = new ResizeObserver(fit);
        observer.observe(element);
        fit();
        return () => observer.disconnect();
    }, [natural, least]);
    return <div ref={host} className={className} role="document" aria-label={label} />;
}

const NO_ANSWERS = { exportAnswerTable: false, exportDetailedSolution: false };

/** Tiêu đề từng phần kèm tổng điểm của phần, như đề mẫu. */
export function withPartPoints(config: ExamStyleConfig, scores: Record<string, number>, on: boolean): ExamStyleConfig {
    if (!on) return config;
    const add = (title: string, type: string) => scores[type] ? title + ' (' + String(Math.round(scores[type] * 100) / 100).replace('.', ',') + ' điểm)' : title;
    return { ...config, choice4Title: add(config.choice4Title, 'trac_nghiem'), trueFalseTitle: add(config.trueFalseTitle, 'dung_sai'),
        shortAnswerTitle: add(config.shortAnswerTitle, 'tu_luan'), writtenTitle: add(config.writtenTitle, 'written') };
}

export const examBody = (items: SelectedQuestionItem[], config: ExamStyleConfig) => renderExamPrintBody(items, { ...config, ...NO_ANSWERS });
export const variantsBody = (variants: ExamVariant[], config: ExamStyleConfig) => renderExamVariantsBody(variants, { ...config, ...NO_ANSWERS });

const sameOrder = (a: SelectedQuestionItem, b: SelectedQuestionItem) => (a.choices ?? []).join('\n') === (b.choices ?? []).join('\n')
    && (a.statements ?? []).map(part => part.claim).join('\n') === (b.statements ?? []).map(part => part.claim).join('\n');
/** Câu bị đổi chỗ phương án hoặc ý ở các mã đề: in lại phương án, ý của đề gốc ngay trên lời giải để tra được chữ. */
function printOriginalOrder(exam: HTMLElement[], solutions: HTMLElement[], ids: Set<string>) {
    const find = (roots: HTMLElement[], selector: string) => roots.flatMap(root => [...(root.matches(selector) ? [root] : []), ...root.querySelectorAll<HTMLElement>(selector)]);
    const originals = new Map(find(exam, '.exam-question[data-question-id]').map(block => [block.dataset.questionId!, block.lastElementChild!]));
    for (const block of find(solutions, '[data-question-id]')) {
        const original = ids.has(block.dataset.questionId!) && originals.get(block.dataset.questionId!);
        if (original) [...block.children].find(child => child.textContent?.trim() === 'Lời giải tham khảo:')?.before(original.cloneNode(true));
    }
}

/** Chỉ phần đáp án và hướng dẫn giải, giữ đầu đề. Nhiều mã đề: bảng đáp án từng mã, bảng đối chiếu, rồi lời giải theo đề gốc. */
export function answerBody(items: SelectedQuestionItem[], config: ExamStyleConfig, variants: ExamVariant[], detailed: boolean) {
    const template = document.createElement('template');
    template.innerHTML = renderExamPrintBody(items, { ...config, exportAnswerTable: !variants.length, exportDetailedSolution: detailed });
    const main = template.content.querySelector('main')!;
    const children = [...main.children] as HTMLElement[];
    const first = children.findIndex(element => element.style.pageBreakBefore === 'always' || element.style.breakBefore === 'page');
    const moved = new Set(items.filter(item => variants.some(variant => variant.questions.some(question => question.id === item.id && !sameOrder(question, item)))).map(item => item.id));
    if (detailed && moved.size && first >= 0) printOriginalOrder(children.slice(0, first), children.slice(first), moved);
    children.slice(config.enableBox ? 1 : 0, first < 0 ? undefined : first).forEach(element => element.remove());
    if (variants.length) {
        const sheet = document.createElement('div');
        sheet.innerHTML = examVariantsSheetHtml(variants, { continuous: !config.enableSectionTitles, color: config.isCustomColor ? config.customColor : config.themeColor });
        const rest = first < 0 ? null : children[first];
        for (const part of [...sheet.children]) main.insertBefore(part, rest);
        if (rest) {
            const note = document.createElement('p');
            note.textContent = 'Lời giải dưới đây đánh số theo đề gốc; dùng bảng đối chiếu để tìm câu tương ứng của từng mã đề.'
                + (moved.size ? ' Chữ A, B, C, D và ý a, b, c, d cũng theo đề gốc như in ở từng câu.' : '');
            note.style.cssText = 'text-align:center;font-style:italic;font-size:10pt;margin:0 0 10px;page-break-before:always';
            rest.style.pageBreakBefore = 'auto'; rest.style.marginTop = '0';
            main.insertBefore(note, rest);
        }
    }
    const start = main.children[config.enableBox ? 1 : 0] as HTMLElement | undefined;
    if (start) { start.style.pageBreakBefore = 'auto'; start.style.marginTop = '0'; }
    return template.innerHTML;
}

const bare: ExamStyleConfig = { ...DEFAULT_EXAM_STYLE, mathFont: 'Latin Modern', enableBox: false, enableSectionTitles: false, shortAnswerBoxes: false };
const cache = new Map<string, string>();
/** Một câu đứng riêng, không số câu, để xem trong danh sách chọn. */
export function questionHtml(item: SelectedQuestionItem) {
    let html = cache.get(item.id);
    if (html === undefined) {
        const template = document.createElement('template');
        template.innerHTML = renderExamPrintBody([item], { ...bare, ...NO_ANSWERS });
        template.content.querySelector('.exam-question-text > b')?.remove();
        html = template.innerHTML;
        cache.set(item.id, html);
    }
    return html;
}
/** Lời giải (hoặc hướng dẫn chấm) của một câu, đặt ngay dưới dòng "Đáp án: ..." nên không nhắc lại đáp án. */
export function solutionHtml(item: SelectedQuestionItem) {
    const template = document.createElement('template');
    const question = item.type === 'written' ? item : { ...item, solution: tidySolution(item, answerOf(item)) };
    template.innerHTML = renderExamPrintBody([question], { ...bare, exportAnswerTable: false, exportDetailedSolution: true });
    const main = template.content.querySelector('main')!;
    const block = main.lastElementChild!.querySelector('[data-question-id]') as HTMLElement | null;
    if (block && item.type !== 'written') {
        block.querySelector('.exam-question-text')?.remove();
        block.querySelectorAll('div').forEach(element => { if (/^(Lời giải tham khảo:|➔ Đáp án: ?[A-D]?)$/.test(element.textContent!.trim())) element.remove(); });
        block.style.marginBottom = '0';
        for (const part of block.children) (part as HTMLElement).style.paddingLeft = '0'; // thẳng hàng với dòng Đáp án
    }
    if (block && item.type === 'written') block.firstElementChild?.remove();
    main.replaceChildren(...(block ? [block] : []));
    return template.innerHTML;
}

/** Chờ chữ và hình của trang in tải xong; hình nào quá 20 giây chưa về thì không chờ nữa. */
async function settled(win: Window) {
    void win.document.body.offsetHeight;
    const images = [...win.document.images].filter(image => !image.complete)
        .map(image => new Promise<void>(resolve => { image.addEventListener('load', () => resolve(), { once: true }); image.addEventListener('error', () => resolve(), { once: true }); }));
    await Promise.race([Promise.all([win.document.fonts.ready, ...images]), new Promise(resolve => setTimeout(resolve, 20_000))]);
    await new Promise(resolve => setTimeout(resolve, 250));
}

export interface PrintJob { html: string; paginate?: boolean }
/** In ngay trên trang: đã thử với Chrome trên máy tính (Edge, Cốc Cốc cùng loại). Trình duyệt khác và điện thoại có thể in ra cả trang web nên vẫn mở cửa sổ riêng. */
const printsInPage = () => /Chrome\//.test(navigator.userAgent) && !/Android|Mobile/.test(navigator.userAgent);

/** Đưa một file vào `win` rồi mở hộp thoại in; xong khi người dùng đóng hộp thoại. `closed`: người dùng đã đóng cửa sổ riêng. */
async function printIn(win: Window, job: PrintJob, closed: () => boolean) {
    win.document.open();
    win.document.write(job.html);
    win.document.close();
    await settled(win);
    if (closed()) return;
    if (job.paginate) paginateSpecification(win.document);
    const page = document.title;
    if (win.parent === window) document.title = win.document.title; // tên gợi ý cho file PDF
    await new Promise<void>(resolve => {
        const timer = setInterval(() => { if (closed()) finish(); }, 400);
        const finish = () => { clearInterval(timer); window.removeEventListener('pointerdown', finish); resolve(); };
        win.addEventListener('afterprint', finish, { once: true });
        // Trình duyệt không báo đã in xong thì chờ người dùng bấm lại vào trang.
        window.addEventListener('pointerdown', finish);
        win.focus();
        win.print();
    });
    document.title = page;
}

/** In lần lượt từng file, mỗi file một hộp thoại in, ngay trên trang này. Trả về false khi phải mở cửa sổ riêng mà trình duyệt không cho. */
export async function printJobs(jobs: PrintJob[]) {
    if (!printsInPage()) {
        let popup: Window | null = null;
        try { popup = window.open('', '_blank'); } catch { popup = null; }
        if (!popup) return false;
        const win = popup;
        for (const job of jobs) if (!win.closed) await printIn(win, job, () => win.closed);
        return true;
    }
    const focused = document.activeElement as HTMLElement | null, frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1300px;height:900px;border:0;visibility:hidden';
    document.body.append(frame);
    try { for (const job of jobs) await printIn(frame.contentWindow!, job, () => false); }
    finally { focused?.focus(); setTimeout(() => frame.remove(), 1000); }
    return true;
}
