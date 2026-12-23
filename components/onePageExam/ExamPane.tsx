import { useEffect, useMemo, useRef } from 'react';
import { Copy, Eye, FileText, Plus, Table2 } from 'lucide-react';
import type { ExamStyleConfig } from '../../src/services/examLatexService';
import { matrixExportHtml } from '../../src/utils/matrixExportPrint';
import { answerOf } from '../../src/utils/examShuffle';
import { cellName, goalsOf, LEVEL_SHORT, TYPES, typeOf, type Bank, type Exam, type QType, type Sel } from '../../src/utils/onePageExam';
import { EXAM_CSS, examBody, Paper, solutionHtml, specParts, withPartPoints } from './Paper';
import { button, card } from './controls';

export type View = 'de' | 'dacta';
const DOTS: Record<QType, string> = { trac_nghiem: '#1d4ed8', dung_sai: '#6d28d9', tu_luan: '#92400e', written: '#065f46' };

const TOOL_CSS = EXAM_CSS + `
:host { display: block; container-type: inline-size; }
.page { background: #fff; width: min(794px, 100%) !important; min-height: 500px !important; margin: 0 auto !important; padding: 20px 14px 32px !important; box-shadow: 0 1px 3px rgba(0,0,0,.12), 0 0 0 1px #e7e5e4; position: relative; }
.exam-question { position: relative; border: 1px solid #d6d3d1; border-radius: 10px; padding: 10px 12px 0 !important; margin: 0 -8px 20px !important; cursor: pointer; scroll-margin: 130px; }
.exam-question img { cursor: pointer; } .exam-question img:hover { outline: 2px dashed #b45309; outline-offset: 2px; }
.exam-question:hover { border-color: #a8a29e; }
.sang { background: #fffbeb !important; border-color: #d97706 !important; } .sang .tools { background: #fde68a; } .chon { box-shadow: 0 0 0 3px #d97706; }
.tools { display: grid; gap: 6px 12px; grid-template: 'cell' 'goals' 'acts' / minmax(0,1fr); align-items: center; clear: both; margin: 10px -12px 0; padding: 8px 12px; border-radius: 0 0 9px 9px; background: #f0efec; font: inherit; font-size: 15px; line-height: 1.4; color: #44403c; text-align: left; }
.cell { grid-area: cell; } .goals { grid-area: goals; } .acts { grid-area: acts; } .goals p { margin: 0 0 2px; text-indent: 0; text-align: justify; } .goals b { color: #1c1917; font-weight: 600; } .goals i { font-style: normal; color: #292524; }
.cell .o { font: inherit; font-weight: 700; color: #1c1917; background: none; border: 0; padding: 0; margin-right: 6px; cursor: pointer; text-decoration: underline; text-decoration-color: #a8a29e; text-underline-offset: 3px; }
.cell .o::before { content: ''; display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; background: var(--c); }
.acts { display: flex; flex-wrap: wrap; gap: 6px; }
.tools .nut { font: inherit; font-weight: 700; line-height: 1.2; color: #292524; background: #fff; border: 1px solid #d6d3d1; border-radius: 7px; min-height: 36px; padding: 0 10px; cursor: pointer; white-space: nowrap; }
.tools .nut:hover { background: #f5f5f4; } button:focus-visible { outline: 2px solid #b45309; outline-offset: 2px; }

.dau { display: block; margin: 0 0 6px auto; font: inherit; font-size: 15px; font-weight: 700; line-height: 1.2; color: #92400e; background: #fffbeb; border: 1px solid #d97706; border-radius: 7px; min-height: 36px; padding: 0 12px; cursor: pointer; }
.answer { clear: both; margin: 0 -12px; padding: 10px 12px 12px; border-top: 1px solid #a7f3d0; border-radius: 0 0 9px 9px; background: #ecfdf5; cursor: auto; overflow-x: auto; }
.mo .tools { border-radius: 0; } .answer .da { margin: 0 0 6px; text-indent: 0; text-align: left; font: inherit; font-weight: 700; line-height: 1.4; color: #065f46; }
.answer [data-question-id] { margin: 0 !important; } .answer [data-question-id] > div { padding-left: 0 !important; } .answer img { max-width: 100%; } .answer table { table-layout: auto !important; } .answer tr > :last-child { white-space: nowrap; } .answer .ghi { margin: 6px 0 0; text-indent: 0; font: inherit; font-size: 15px; line-height: 1.4; color: #292524; }
.mo .dung { background: #d1fae5; box-shadow: 0 0 0 3px #d1fae5; border-radius: 3px; color: #065f46; font-weight: 700; }
.tools .xem { color: #065f46; border-color: #6ee7b7; } .tools .xem:hover { background: #ecfdf5; } .tools .xem[aria-expanded=true] { color: #fff; background: #047857; border-color: #047857; }
.moi { animation: moi 2.2s ease-out; } @keyframes moi { 0%, 35% { background: #fcd34d; box-shadow: 0 0 0 5px #fcd34d; } }
@media (prefers-reduced-motion: reduce) { .moi { animation: none; outline: 2px solid #d97706; outline-offset: 4px; } }
@container (max-width: 559px) { .exam-question > div[style*="1fr 1fr"] { text-align: left; } .exam-question > div[style*="1fr 1fr 1fr 1fr"] { grid-template-columns: 1fr 1fr !important; } }
@container (min-width: 560px) { .page { padding: 24px 15mm 40px !important; } }
@container (min-width: 640px) { .tools { grid-template: 'cell acts' 'goals goals' / minmax(0,1fr) auto; } }`;

const MARGIN_CSS = `:host{display:block;overflow-x:auto}.page{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 1px #e7e5e4}
.outcome[contenteditable]{cursor:text;outline:1px dashed #d6b37a;outline-offset:-2px}.outcome[contenteditable]:hover{background:#fffbeb}.outcome[contenteditable]:focus{outline:2px solid #b45309;background:#fff}
tr.edited>.outcome{box-shadow:inset 4px 0 0 #d97706}.ref{cursor:pointer;text-decoration:underline dotted;text-underline-offset:2px}`;

export interface Flash { ids: string[]; at: number; act?: string; scroll?: boolean }

export function ExamPane({ bank, exam, config, partPoints, view, setView, sel, onSelect, flash, showAnswers, setShowAnswers, outcomes, onPick, onRemove, onAdd, onImage, onHeader, onTwin, onOutcome, onJump, hasEdits, onClearEdits, visible }: {
    bank: Bank; exam: Exam; config: ExamStyleConfig; partPoints: boolean; view: View; setView: (view: View) => void; sel?: Sel; onSelect: (id: string) => void;
    flash: Flash; showAnswers: boolean; setShowAnswers: (value: boolean) => void; outcomes: Record<string, string>;
    onPick: (id: string) => void; onRemove: (id: string) => void; onAdd: (type: QType) => void; onImage: (id: string, src: string, label: string) => void;
    onHeader: () => void; onTwin: () => void; onOutcome: (keys: string[], text: string) => void; onJump: (id: string) => void; hasEdits: boolean; onClearEdits: () => void;
    /** Trên điện thoại chỉ hiện một nửa; cuộn tới câu phải chờ tới lúc nửa này hiện ra. */
    visible: boolean;
}) {
    const { doc, items } = exam;
    const scores = Object.fromEntries(TYPES.map(({ type }) => [type, doc.units.filter(unit => unit.type === type).reduce((sum, unit) => sum + unit.points, 0)]));
    const html = useMemo(() => examBody(items, withPartPoints(config, scores, partPoints)), [items, config, partPoints, doc.totalScore]);
    const pageRef = useRef<HTMLElement | undefined>(undefined);
    const act = useRef({ onPick, onRemove, onImage, onHeader, onSelect });
    act.current = { onPick, onRemove, onImage, onHeader, onSelect };

    // Đáp án của từng câu: nút chung mở hoặc đóng hết, các câu trong tập này ngược lại với nút chung.
    const flipped = useRef(new Set<string>());
    const paint = (block: HTMLElement, open: boolean) => {
        const { item, note } = bank.byId.get(block.dataset.questionId!)!;
        block.querySelector(':scope > .answer')?.remove();
        block.querySelectorAll('.dung').forEach(element => element.classList.remove('dung'));
        block.classList.toggle('mo', open);
        block.querySelector('[data-act="answer"]')?.setAttribute('aria-expanded', String(open));
        if (!open) return;
        const text = item.type === 'written' ? '' : answerOf(item).replace(/\$/g, '');
        const box = document.createElement('div'), line = document.createElement('p');
        box.className = 'answer'; line.className = 'da';
        line.textContent = item.type === 'written' ? 'Hướng dẫn chấm' : 'Đáp án: ' + (item.type === 'dung_sai' ? [...text].map((letter, index) => 'abcd'[index] + ') ' + (letter === 'Đ' ? 'Đúng' : letter === 'S' ? 'Sai' : '?')).join('  ·  ') : text || 'xem lời giải');
        box.innerHTML = solutionHtml(item);
        // Đáp án đã ghi ở dòng đầu nên bỏ chữ “Lời giải” và dòng đáp án lặp lại của bản in.
        if (item.type !== 'written') box.querySelectorAll<HTMLElement>('[data-question-id] div').forEach(element => { if (/^(Lời giải:|➔ Đáp án: ?[A-D]?)$/.test(element.textContent!.trim())) element.remove(); });
        box.prepend(line);
        // Ghi rõ nguồn phỏng theo và câu do AI hỗ trợ biên soạn.
        if (note) { const more = document.createElement('p'); more.className = 'ghi'; more.textContent = note; box.append(more); }
        block.append(box);
        if (item.type === 'trac_nghiem') [...block.querySelectorAll('div > b:first-child')].find(mark => !mark.closest('.answer, .tools') && mark.textContent!.trim() === text.trim() + '.')?.parentElement!.classList.add('dung');
    };
    const decorate = (page: HTMLElement) => {
        pageRef.current = page;
        page.querySelectorAll('.tools,.answer,.dau').forEach(element => element.remove());
        const make = (tag: string, className: string, text = '') => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
        const head = make('button', 'dau', 'Sửa đầu đề') as HTMLButtonElement;
        head.type = 'button'; head.dataset.act = 'head'; head.title = 'Tên trường, tên bài kiểm tra, thời gian, mã đề';
        // Chữ và nút trong đề dùng đúng phông của đề; nút này nằm ngoài khung chữ của đề nên phải lấy phông sang.
        head.style.fontFamily = page.querySelector<HTMLElement>('main')?.style.fontFamily ?? '';
        page.prepend(head);
        for (const block of page.querySelectorAll<HTMLElement>('.exam-question')) {
            const id = block.dataset.questionId!;
            const candidate = bank.byId.get(id);
            if (!candidate) continue;
            const type = candidate.item.type as QType;
            const name = 'câu ' + exam.numbers.get(id) + ' phần ' + typeOf(type).part;
            const tools = make('div', 'tools'), goals = make('div', 'goals'), acts = make('div', 'acts');
            const first = make('div', 'cell');
            const chip = make('button', 'o', cellName(candidate.lesson, candidate.col)) as HTMLButtonElement;
            chip.type = 'button'; chip.dataset.act = 'cell'; chip.dataset.id = id; chip.style.setProperty('--c', DOTS[type]); chip.setAttribute('aria-label', 'Xem ô ma trận của ' + name + ': ' + chip.textContent);
            first.append(chip);
            const list = goalsOf(candidate, outcomes);
            list.forEach(goal => {
                const row = make('p', '');
                row.append(make('b', '', goal.labels.length ? 'Ý ' + goal.labels.map(label => label.replace(')', '')).join(', ') + ' (' + goal.levels.map(level => LEVEL_SHORT[level]).join(', ') + '): ' : 'Yêu cầu cần đạt: '), make('i', '', goal.text));
                goals.append(row);
            });
            for (const [key, label, hint] of [['answer', 'Đáp án', 'Xem đáp án và lời giải '], ['pick', 'Tự chọn', 'Tự chọn câu thay cho '], ['remove', 'Bỏ', 'Bỏ ']]) {
                const control = make('button', key === 'answer' ? 'nut xem' : 'nut', label) as HTMLButtonElement;
                control.type = 'button'; control.dataset.act = key; control.dataset.id = id;
                control.setAttribute('aria-label', label + ', ' + name); control.title = hint + name;
                acts.append(control);
            }
            tools.append(first, goals, acts);
            block.append(tools);
            paint(block, showAnswers !== flipped.current.has(id));
        }
        const click = (event: Event) => {
            const target = event.target as Element;
            const control = target.closest<HTMLElement>('[data-act]');
            const block = target.closest<HTMLElement>('.exam-question');
            if (control) {
                const id = control.dataset.id!;
                if (control.dataset.act === 'answer') {
                    if (!flipped.current.delete(id)) flipped.current.add(id);
                    paint(block!, control.getAttribute('aria-expanded') !== 'true');
                } else if (control.dataset.act === 'pick') act.current.onPick(id);
                else if (control.dataset.act === 'remove') act.current.onRemove(id);
                else if (control.dataset.act === 'head') act.current.onHeader();
                else act.current.onSelect(id);
                return;
            }
            if (!block || target.closest('.answer')) return;
            const id = block.dataset.questionId!, image = target.closest('img');
            act.current.onSelect(id);
            if (image) act.current.onImage(id, image.getAttribute('src') ?? '', 'Câu ' + exam.numbers.get(id));
        };
        page.addEventListener('click', click);
        return () => page.removeEventListener('click', click);
    };
    const stamp = String(showAnswers) + JSON.stringify(outcomes);

    // Ô đang chọn trong ma trận thì các câu của ô sáng lên; chỉ đổi lớp CSS nên không mất chỗ đang đứng.
    useEffect(() => {
        pageRef.current?.querySelectorAll<HTMLElement>('.exam-question').forEach(block => {
            const candidate = bank.byId.get(block.dataset.questionId!);
            block.classList.toggle('sang', !!sel && candidate?.lesson === sel.lesson && candidate.col === sel.col);
            block.classList.toggle('chon', !!sel?.id && block.dataset.questionId === sel.id);
        });
    }, [sel, html, stamp, view]);
    const done = useRef(0);
    useEffect(() => {
        if (!visible || view !== 'de' || !flash.at || flash.at === done.current) return;
        done.current = flash.at;
        const blocks = [...pageRef.current?.querySelectorAll<HTMLElement>('.exam-question') ?? []].filter(block => flash.ids.includes(block.dataset.questionId!));
        if (!blocks[0]) return;
        if (flash.act) { blocks.forEach(block => block.classList.add('moi')); if (flash.act !== 'new') blocks[0].querySelector<HTMLElement>(`[data-act="${flash.act}"]`)?.focus({ preventScroll: true }); }
        if (flash.scroll) blocks[0].scrollIntoView({ block: blocks[0].offsetHeight > innerHeight * 0.6 ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, [flash.at, visible, view, html]);

    const tab = (key: View, label: string, Icon: typeof FileText) => <button type="button" role="tab" aria-selected={view === key} onClick={() => setView(key)}
        className={'inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-semibold ' + (view === key ? 'bg-stone-800 text-white' : 'text-stone-700 hover:bg-stone-100')}><Icon aria-hidden="true" className="size-4" />{label}</button>;
    return <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Xem đề hoặc bản đặc tả" className="flex w-full rounded-lg border border-stone-200 bg-white p-1 sm:w-auto">{tab('de', 'Đề kiểm tra', FileText)}{tab('dacta', 'Bản đặc tả', Table2)}</div>
            {view === 'de' && items.length > 0 && <><button type="button" aria-pressed={showAnswers} className={button} onClick={() => { flipped.current.clear(); setShowAnswers(!showAnswers); }}><Eye aria-hidden="true" className="size-4" />{showAnswers ? 'Ẩn hết đáp án' : 'Hiện hết đáp án'}</button>
                <button type="button" className={button} title="Thay hết câu, ma trận giữ nguyên. Dùng làm đề dự phòng." onClick={onTwin}><Copy aria-hidden="true" className="size-4" />Đề khác, cùng ma trận</button></>}
        </div>
        {view === 'de' && <>
            {items.length ? <Paper css={TOOL_CSS} html={html} decorate={decorate} stamp={stamp} label="Đề kiểm tra" />
                : <div className={card + ' px-6 py-12 text-center'}><p className="text-lg font-bold">Đề chưa có câu nào</p><p className="mx-auto mt-1 max-w-md text-sm text-stone-700">Gõ số câu vào từng ô của ma trận, web lấy câu đúng bài và đúng mức của ô đó. Muốn tự chọn từng câu thì dùng các nút dưới đây.</p></div>}
            <div className={card + ' flex flex-wrap items-center gap-2 p-3'}><span className="mr-1 text-sm font-semibold">Tự chọn câu để thêm:</span>
                {TYPES.map(({ type, name }) => <button key={type} type="button" className={button} onClick={() => onAdd(type)}><Plus aria-hidden="true" className="size-4" />{name}</button>)}</div>
        </>}
        {view === 'dacta' && (items.length ? <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-700">Web tự lập theo đề. Bấm vào ô yêu cầu cần đạt để sửa chữ; bấm mã C1, C2… để tới câu đó.
                {hasEdits && <button type="button" className="font-semibold text-amber-900 underline underline-offset-2" onClick={onClearEdits}>Bỏ các chỗ đã sửa tay</button>}</p>
            <SpecPaper exam={exam} onOutcome={onOutcome} onJump={onJump} /></>
            : <p className={card + ' p-6 text-sm text-stone-700'}>Chưa có câu nào nên chưa lập được bản đặc tả.</p>)}
    </div>;
}

function SpecPaper({ exam, onOutcome, onJump }: { exam: Exam; onOutcome: (keys: string[], text: string) => void; onJump: (id: string) => void }) {
    const parts = useMemo(() => specParts(matrixExportHtml(exam.doc, false, { editable: true, edited: exam.editedKeys })), [exam]);
    const act = useRef({ onOutcome, onJump });
    act.current = { onOutcome, onJump };
    const before = useRef(new WeakMap<Element, string>()).current;
    const decorate = (page: HTMLElement) => {
        const cellOfEvent = (event: Event) => (event.target as Element).closest?.<HTMLElement>('[data-keys]');
        const enter = (event: Event) => { const cell = cellOfEvent(event); if (cell && !before.has(cell)) { before.set(cell, cell.innerHTML); cell.textContent = cell.dataset.raw ?? ''; } };
        const leave = (event: Event) => {
            const cell = cellOfEvent(event);
            if (!cell || !before.has(cell)) return;
            const text = (cell.textContent ?? '').replace(/\s+/g, ' ').trim();
            const html = before.get(cell)!;
            before.delete(cell);
            if (text && text !== (cell.dataset.raw ?? '').trim()) act.current.onOutcome((cell.dataset.keys ?? '').split('\n').filter(Boolean), text);
            else cell.innerHTML = html;
        };
        const key = (event: KeyboardEvent) => { const cell = cellOfEvent(event); if (!cell) return; if (event.key === 'Enter') { event.preventDefault(); cell.blur(); } if (event.key === 'Escape') { cell.textContent = cell.dataset.raw ?? ''; cell.blur(); } };
        const click = (event: Event) => { const ref = (event.target as Element).closest<HTMLElement>('.ref'); if (ref?.dataset.question) act.current.onJump(ref.dataset.question); };
        page.addEventListener('focusin', enter); page.addEventListener('focusout', leave); page.addEventListener('keydown', key); page.addEventListener('click', click);
        return () => { page.removeEventListener('focusin', enter); page.removeEventListener('focusout', leave); page.removeEventListener('keydown', key); page.removeEventListener('click', click); };
    };
    return <Paper css={parts.css + MARGIN_CSS} html={parts.body} natural={1130} decorate={decorate} label="Ma trận và bản đặc tả" />;
}
