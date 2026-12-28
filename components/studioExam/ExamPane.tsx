import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Columns2, Eye, EyeOff, FileText, Plus, Table2, Shuffle, FilePenLine, RotateCcw, X } from 'lucide-react';
import type { ExamStyleConfig } from '../../src/services/examLatexService';
import { matrixExportHtml } from '../../src/utils/matrixExportPrint';
import { answerOf } from '../../src/utils/examShuffle';
import { goalLabel, goalsOf, questionLabel, TYPES, typeOf, type Bank, type Exam, type QType, type Sel } from '../../src/utils/onePageExam';
import { dropPart, partTotal, restorePart, setPart, setStep, type Mark, type Marks } from '../../src/utils/essayMarks';
import { MARKING_STEP } from '../../src/utils/writtenQuestion';
import { EXAM_CSS, examBody, Paper, questionHtml, solutionHtml, specParts, withPartPoints } from '../onePageExam/Paper';
import { originalImageSize } from './ImageSizeBar';
import { button, card, vn } from '../onePageExam/controls';

export type View = 'de' | 'dacta';

const TOOL_CSS = EXAM_CSS + `
:host { display: block; container-type: inline-size; }
.page { background: #fff; width: min(794px, 100%) !important; min-height: 500px !important; margin: 0 auto !important; padding: 20px 14px 32px !important; box-shadow: 0 1px 3px rgba(0,0,0,.12), 0 0 0 1px #e7e5e4; position: relative; }
.exam-question { position: relative; border: 1px solid #d6d3d1; border-radius: 10px; padding: 10px 12px 0 !important; margin: 0 -8px 20px !important; cursor: pointer; scroll-margin: 130px; }
.exam-question img { cursor: pointer; } .exam-question img:hover { outline: 2px dashed var(--violet); outline-offset: 2px; }
.exam-question:hover { border-color: #a8a29e; }
.sang { background: #fffbeb !important; border-color: #d97706 !important; } .sang .tools { background: #fde68a; } .chon { box-shadow: 0 0 0 3px #d97706; }
.tools { display: grid; gap: 6px 12px; grid-template: 'cell' 'goals' 'acts' / minmax(0,1fr); align-items: center; clear: both; margin: 10px -12px 0; padding: 8px 12px; border-radius: 0 0 9px 9px; background: #f0efec; font: inherit; font-size: 15px; line-height: 1.4; color: #44403c; text-align: left; }
.cell { grid-area: cell; } .goals { grid-area: goals; } .acts { grid-area: acts; } .goals p { margin: 0 0 2px; text-indent: 0; text-align: justify; } .goals b { color: #1c1917; font-weight: 600; } .goals i { font-style: normal; color: #292524; }
.cell .o { font: inherit; font-weight: 700; color: #1c1917; background: none; border: 0; padding: 0; margin-right: 6px; cursor: pointer; text-decoration: underline; text-decoration-color: #a8a29e; text-underline-offset: 3px; }
.acts { display: flex; flex-wrap: wrap; gap: 6px; }
.tools .nut { font: inherit; font-weight: 700; line-height: 1.2; color: #292524; background: #fff; border: 1px solid #d6d3d1; border-radius: 7px; min-height: 36px; padding: 0 10px; cursor: pointer; white-space: nowrap; }
.tools .nut:hover { background: #f5f5f4; } button:focus-visible { outline: 2px solid #b45309; outline-offset: 2px; }

.answer { clear: both; margin: 0 -12px; padding: 10px 12px 12px; border-top: 1px solid #a7f3d0; border-radius: 0 0 9px 9px; background: #ecfdf5; cursor: auto; overflow-x: auto; }
.mo .tools { border-radius: 0; } .answer .da { margin: 0 0 6px; text-indent: 0; text-align: left; font: inherit; font-weight: 700; line-height: 1.4; color: #065f46; }
.answer [data-question-id] { margin: 0 !important; } .answer [data-question-id] > div { padding-left: 0 !important; } .answer img { max-width: 100%; } .answer table { table-layout: auto !important; } .answer tr > :last-child { white-space: nowrap; } .answer .ghi { margin: 6px 0 0; text-indent: 0; font: inherit; font-size: 15px; line-height: 1.4; color: #292524; }
.diem { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin: 6px 0 2px; color: #1c1917; } .diem > span { white-space: nowrap; }
.y { display: inline-flex; align-items: center; margin-right: 6px; } .y label { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.go { box-sizing: border-box; font: inherit; font-size: 16px; font-weight: 700; color: #1c1917; background: #fff; border: 1px solid #a8a29e; border-radius: 7px; width: 54px; height: 36px; padding: 0; text-align: center; } .go:focus { outline: 2px solid #b45309; outline-offset: -1px; background: #fffbeb; }
.go.noi { border-radius: 7px 0 0 7px; }
.boy { box-sizing: border-box; font: inherit; font-size: 20px; line-height: 1; color: #57534e; background: #fff; border: 1px solid #a8a29e; border-left: 0; border-radius: 0 7px 7px 0; width: 34px; height: 36px; cursor: pointer; } .boy:hover { color: #991b1b; background: #fee2e2; }
.nhac { margin: 4px 0 2px; text-indent: 0; text-align: left; font-style: italic; color: #57534e; }
.boroi { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 6px 0 2px; padding: 5px 6px 5px 10px; border: 1px dashed #a8a29e; border-radius: 7px; } .boroi > div { min-width: 0; text-align: left; }
.answer .go { width: 100%; height: 30px; border-radius: 5px; font-weight: 400; } .answer .da small { font-size: 14px; font-weight: 400; color: #292524; }
.mo .dung { background: #d1fae5; box-shadow: 0 0 0 3px #d1fae5; border-radius: 3px; color: #065f46; font-weight: 700; }
.tools .xem { color: #065f46; border-color: #6ee7b7; } .tools .xem:hover { background: #ecfdf5; } .tools .xem[aria-expanded=true] { color: #fff; background: #047857; border-color: #047857; }
.moi { animation: moi 2.2s ease-out; } @keyframes moi { 0%, 35% { background: #fcd34d; box-shadow: 0 0 0 5px #fcd34d; } }
@media (prefers-reduced-motion: reduce) { .moi { animation: none; outline: 2px solid #d97706; outline-offset: 4px; } }
@container (max-width: 559px) { .exam-question > div[style*="1fr 1fr"] { text-align: left; } .exam-question > div[style*="1fr 1fr 1fr 1fr"] { grid-template-columns: 1fr 1fr !important; } }
@container (min-width: 560px) { .page { padding: 24px 15mm 40px !important; } }
@container (min-width: 640px) { .tools { grid-template: 'cell acts' 'goals goals' / minmax(0,1fr) auto; } }`;

const MARGIN_CSS = `:host{display:block;overflow-x:auto}.page{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 1px #e7e5e4}
.outcome[contenteditable]{cursor:text;outline:1px dashed #d6b37a;outline-offset:-2px}.outcome[contenteditable]:hover{background:#fffbeb}.outcome[contenteditable]:focus{outline:2px solid #b45309;background:#fff}
tr.edited>.outcome{box-shadow:inset 4px 0 0 #d97706}.ref{cursor:pointer;text-decoration:underline dotted;text-underline-offset:2px}.ref.dang{color:#fff!important;background:#5146d8;border-radius:3px;box-shadow:0 0 0 1px #5146d8;text-decoration:none}
@media screen and (max-width: 899px) {
    .outcome[contenteditable] { height: calc(44px / var(--paper-zoom, 1)); }
    .ref[data-question] { display: inline-flex; align-items: center; min-height: calc(44px / var(--paper-zoom, 1)); }
}`;

export interface Flash { ids: string[]; at: number; act?: string; scroll?: boolean }

/** Màn hình hẹp: hàng nút nằm ngay trên đề nên phần bị che ở đầu trang cao hơn. */
const narrow = () => matchMedia('(max-width: 899px)').matches;

export function ExamPane({ bar, selectedImage, bank, exam, config, partPoints, view, setView, sel, onSelect, flash, showAnswers, setShowAnswers, outcomes, marks, onPick, onRemove, onAdd, onImage, onHeader, onTwin, onOutcome, onJump, hasEdits, onClearEdits, onMark, onSay, most, visible, beside = false, compact = false, closeLabel, onBeside }: {
    /** Chỗ trên thanh đầu trang để đặt hàng nút của đề; không có thì hàng nút nằm ngay trên đề. */
    bar: HTMLElement | null;
    selectedImage?: { id: string; src: string };
    bank: Bank; exam: Exam; config: ExamStyleConfig; partPoints: boolean; view: View; setView: (view: View) => void; sel?: Sel; onSelect: (id: string) => void;
    flash: Flash; showAnswers: boolean; setShowAnswers: (value: boolean) => void; outcomes: Record<string, string>; marks: Marks;
    onPick: (id: string) => void; onRemove: (id: string) => void; onAdd: (type: QType) => void; onImage: (id: string, src: string, label: string, original: number) => void;
    onHeader: () => void; onTwin: () => void; onOutcome: (keys: string[], text: string) => void; onJump: (id: string) => void; hasEdits: boolean; onClearEdits: () => void;
    /** Đổi điểm hoặc bỏ ý của một câu tự luận; `most` là điểm cao nhất của một câu. */
    onMark: (id: string, mark: Mark, text: string, warn?: string) => void; onSay: (text: string) => void; most: number;
    /** Trên điện thoại chỉ hiện một nửa; cuộn tới câu phải chờ tới lúc nửa này hiện ra. */
    visible: boolean;
    /** Đang mở đề cạnh bản đặc tả. `compact` là chính tờ đề nằm cạnh đó: không có hàng nút, cuộn trong khung riêng. */
    beside?: boolean; compact?: boolean; closeLabel?: string; onBeside: (open: boolean) => void;
}) {
    const { doc, items } = exam;
    const scores = Object.fromEntries(TYPES.map(({ type }) => [type, doc.units.filter(unit => unit.type === type).reduce((sum, unit) => sum + unit.points, 0)]));
    const html = useMemo(() => examBody(items, withPartPoints(config, scores, partPoints)), [items, config, partPoints, doc.totalScore]);
    const pageRef = useRef<HTMLElement | undefined>(undefined);
    const act = useRef({ onPick, onRemove, onImage, onSelect, onMark, onSay });
    act.current = { onPick, onRemove, onImage, onSelect, onMark, onSay };
    /** Ô điểm vừa đổi và chỗ của ô (hoặc của câu) trên màn hình: đề vẽ lại xong thì đặt con trỏ về đúng ô, ô đứng nguyên chỗ cũ. */
    const back = useRef<{ key: string; id: string; top: number; at?: number } | undefined>(undefined);
    /** Tên riêng của mỗi nút, mỗi ô trong đề để tìm lại sau khi đề vẽ lại. */
    const keyOf = (element: Element | null) => { const data = (element as HTMLElement | null)?.dataset; return data?.key ?? (data?.act ? [data.id, data.act, data.part].filter(Boolean).join('|') : ''); };
    const find = (page: HTMLElement, key: string) => key ? [...page.querySelectorAll<HTMLElement>('[data-act], [data-mark]')].find(element => keyOf(element) === key) : undefined;
    /** Khung cuộn của đề: cả trang, hoặc khung riêng khi đề nằm cạnh bản đặc tả. */
    const area = () => (compact && (pageRef.current?.getRootNode() as ShadowRoot | undefined)?.host.closest<HTMLElement>('.side')) || window;
    const topOf = (id: string) => pageRef.current?.querySelector('.exam-question[data-question-id="' + CSS.escape(id) + '"]')?.getBoundingClientRect().top;

    // Đáp án của từng câu: nút chung mở hoặc đóng hết, các câu trong tập này ngược lại với nút chung.
    const flipped = useRef(new Set<string>());
    const paint = (block: HTMLElement, open: boolean) => {
        const { item, note } = exam.byId.get(block.dataset.questionId!)!;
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
        const essay = exam.essays.get(item.id);
        if (essay) {
            const more = document.createElement('small');
            more.textContent = ' (gõ vào cột Điểm để chia lại từng bước)';
            line.append(more);
            const steps = essay.kept.flatMap(part => essay.parts[part].map((value, step) => ({ part, step, value })));
            box.querySelectorAll<HTMLElement>('.exam-marking tbody .exam-marking-points').forEach((cell, row) => {
                if (!steps[row]) return;
                const { part, step, value } = steps[row];
                cell.replaceChildren(picker(item.id, 'step', part, value, 'Điểm dòng ' + (row + 1) + ' hướng dẫn chấm, ' + nameOf(item.id), step));
            });
        }
        if (text && box.textContent?.trim()===text.trim()) box.replaceChildren();
        box.prepend(line);
        // Ghi rõ nguồn phỏng theo và câu do AI hỗ trợ biên soạn.
        if (note) { const more = document.createElement('p'); more.className = 'ghi'; more.textContent = note; box.append(more); }
        block.append(box);
        if (item.type === 'trac_nghiem') [...block.querySelectorAll('div > b:first-child')].find(mark => !mark.closest('.answer, .tools') && mark.textContent!.trim() === text.trim() + '.')?.parentElement!.classList.add('dung');
    };
    const nameOf = (id: string) => 'câu ' + exam.numbers.get(id) + ' phần ' + typeOf(exam.byId.get(id)!.item.type).part;
    /** Ô gõ điểm. */
    const picker = (id: string, kind: 'part' | 'step', part: number, value: number, label: string, step = 0) => {
        const input = document.createElement('input');
        input.type = 'text'; input.inputMode = 'decimal'; input.className = 'go'; input.autocomplete = 'off'; input.value = vn(value);
        Object.assign(input.dataset, { mark: kind, id, part: String(part), step: String(step), key: [id, kind, part, step].join('|'), value: String(value), last: vn(value) });
        input.setAttribute('aria-label', label);
        return input;
    };
    /** Điểm từng ý của câu tự luận, ý đã bỏ, và lời nhắc khi có bước chấm quá ít điểm. */
    const essayRows = (id: string) => {
        const essay = exam.essays.get(id);
        if (!essay) return [];
        const make = (tag: string, className: string, text = '') => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
        const control = (className: string, text: string, key: string, part: number, label: string) => { const element = make('button', className, text) as HTMLButtonElement; element.type = 'button'; Object.assign(element.dataset, { act: key, id, part: String(part) }); element.setAttribute('aria-label', label); element.title = label; return element; };
        const row = make('div', 'diem'), many = essay.kept.length > 1;
        row.append(make('b', '', 'Điểm:'));
        essay.kept.forEach((part, at) => {
            const box = make('span', 'y'), label = make('label', '', many ? 'Ý ' + 'abcd'[at] : 'Cả câu');
            label.append(picker(id, 'part', part, partTotal(essay, part), (many ? 'Điểm ý ' + 'abcd'[at] + ', ' : 'Điểm ') + nameOf(id)));
            box.append(label);
            if (many) { label.querySelector('.go')!.classList.add('noi'); box.append(control('boy', '×', 'drop', part, 'Bỏ ý ' + 'abcd'[at] + ', ' + nameOf(id))); }
            row.append(box);
        });
        if (many) { const all = make('span', '', 'Cả câu '); all.append(make('b', '', vn(essay.total)), ' điểm'); row.append(all); }
        const rows = [row];
        if (essay.fine) {
            const count = essay.kept.reduce((sum, part) => sum + essay.parts[part].length, 0);
            rows.push(make('p', 'nhac', 'Có ' + count + ' bước chấm nên có bước chưa tới 0,25 điểm.' + (many ? ' Muốn dễ chấm hơn thì bấm × bỏ bớt một ý, cả câu vẫn ' + vn(essay.total) + ' điểm.' : '')));
        }
        essay.drop.forEach(part => {
            const box = make('div', 'boroi'), text = make('div', '');
            const old = document.createElement('template');
            old.innerHTML = questionHtml(bank.byId.get(id)!.item);
            text.append(make('b', '', 'Đã bỏ ý: '), ...[...old.content.querySelectorAll('.exam-statements > div')[part]?.childNodes ?? []].slice(1));
            box.append(text, control('nut', 'Lấy lại', 'restore', part, 'Lấy lại ý đã bỏ, ' + nameOf(id)));
            rows.push(box);
        });
        return rows;
    };
    const decorate = (page: HTMLElement) => {
        pageRef.current = page;
        page.querySelectorAll('.tools,.answer').forEach(element => element.remove());
        const make = (tag: string, className: string, text = '') => { const element = document.createElement(tag); element.className = className; element.textContent = text; return element; };
        for (const block of page.querySelectorAll<HTMLElement>('.exam-question')) {
            const id = block.dataset.questionId!;
            const candidate = exam.byId.get(id);
            if (!candidate) continue;
            const name = nameOf(id);
            const tools = make('div', 'tools'), goals = make('div', 'goals'), acts = make('div', 'acts');
            const first = make('div', 'cell');
            const list = goalsOf(candidate, outcomes);
            const chip = make('button', 'o', questionLabel(candidate, list)) as HTMLButtonElement;
            chip.type = 'button'; chip.dataset.act = 'cell'; chip.dataset.id = id; chip.setAttribute('aria-label', 'Xem ô ma trận của ' + name + ': ' + chip.textContent);
            first.append(chip);
            list.forEach(goal => {
                const row = make('p', '');
                row.append(make('b', '', goalLabel(goal)), make('i', '', goal.text));
                goals.append(row);
            });
            goals.append(...essayRows(id));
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
            if (waiting) {
                const same = keyOf(control);
                flushSync(run);
                if (control && !control.isConnected) { find(page, same)?.click(); return; }
            }
            if (target.closest('.go, .y label')) { target.closest<HTMLInputElement>('.go')?.select(); return; }
            const block = target.closest<HTMLElement>('.exam-question');
            if (control) {
                const id = control.dataset.id!;
                if (control.dataset.act === 'answer') {
                    act.current.onSelect(id); if (!flipped.current.delete(id)) flipped.current.add(id);
                    paint(block!, control.getAttribute('aria-expanded') !== 'true');
                } else if (control.dataset.act === 'pick') act.current.onPick(id);
                else if (control.dataset.act === 'remove') act.current.onRemove(id);
                else if (control.dataset.act === 'drop' || control.dataset.act === 'restore') {
                    const essay = exam.essays.get(id)!, part = Number(control.dataset.part), name = nameOf(id), at = essay.kept.indexOf(part);
                    back.current = { key: [id, at < 0 ? 'drop' : 'restore', part].join('|'), id, top: topOf(id) ?? 0 };
                    if (at < 0) act.current.onMark(id, restorePart(essay, part, marks[id]), 'Đã lấy lại một ý của ' + name + '.');
                    else act.current.onMark(id, dropPart(essay, part, marks[id]), 'Đã bỏ ý ' + 'abcd'[at] + ' của ' + name + '.', at < essay.kept.length - 1 ? 'Đã bỏ ý ' + 'abcd'[at] + '. Đọc lại các ý sau, có thể ý sau cần kết quả của ý vừa bỏ.' : '');
                }
                else act.current.onSelect(id);
                return;
            }
            if (!block || target.closest('.answer')) return;
            const id = block.dataset.questionId!, image = target.closest('img');
            act.current.onSelect(id);
            if (image) act.current.onImage(id, image.getAttribute('src') ?? '', 'Câu ' + exam.numbers.get(id), originalImageSize(image));
        };
        // Gõ xong rời ô thì nhận điểm. Đề vẽ lại lúc đó, nên nếu đang bấm một nút trong đề thì nhận điểm trước rồi bấm lại đúng nút ấy.
        let waiting: (() => void) | undefined, pressed = false;
        const run = () => { const job = waiting; waiting = undefined; job?.(); };
        const isBox = (target: EventTarget | null): target is HTMLInputElement => target instanceof HTMLInputElement && !!target.dataset.mark;
        const commit = (input: HTMLInputElement) => {
            const { mark, id = '', part, step, value: old } = input.dataset, essay = exam.essays.get(id);
            const text = input.value.trim().replace(',', '.'), value = Number(text);
            const reset = (why = '') => { input.value = input.dataset.last = vn(Number(old)); if (why) act.current.onSay(why + ' Điểm vẫn giữ ' + vn(Number(old)) + '.'); };
            if (!essay || !input.isConnected || !text || !Number.isFinite(value) || Math.abs(value - Number(old)) < 1e-6) { reset(); return; }
            // Gõ bao nhiêu cũng nhận, chỉ không để cả câu vượt thang điểm.
            if (essay.total - Number(old) + value > most + 1e-6) { reset('Cả câu nhiều nhất ' + vn(most) + ' điểm.'); return; }
            const whose = essay.kept.length > 1 ? 'Ý ' + 'abcd'[essay.kept.indexOf(Number(part))] : '';
            input.dataset.value = String(value);
            const focused = (page.getRootNode() as ShadowRoot).activeElement, name = keyOf(focused);
            back.current = { key: name, id, top: topOf(id) ?? 0, at: name ? focused!.getBoundingClientRect().top : undefined };
            if (mark === 'part') act.current.onMark(id, setPart(essay, Number(part), value), (whose ? whose + ' của ' : '') + nameOf(id) + ' thành ' + vn(value) + ' điểm.', !value && whose ? whose + ' đang 0 điểm. Muốn bỏ hẳn khỏi đề thì bấm dấu × bên cạnh.' : '');
            else act.current.onMark(id, setStep(essay, Number(part), Number(step), value), 'Đã đổi điểm một bước chấm của ' + nameOf(id) + '.');
        };
        const enter = (event: Event) => { if (isBox(event.target)) event.target.select(); };
        const typing = (event: Event) => { const input = event.target; if (!isBox(input)) return; if (/^\d{0,2}([.,]\d{0,2})?$/.test(input.value)) input.dataset.last = input.value; else input.value = input.dataset.last ?? ''; };
        const leave = (event: Event) => {
            const input = event.target;
            if (!isBox(input) || !input.isConnected) return;
            waiting = () => commit(input);
            if (!pressed) setTimeout(run);
        };
        const key = (event: KeyboardEvent) => {
            const input = event.target;
            if (!isBox(input)) return;
            if (event.key === 'Enter') { if (matchMedia('(pointer: coarse)').matches) input.blur(); else { commit(input); input.select(); } }
            if (event.key === 'Escape') { input.value = input.dataset.last = vn(Number(input.dataset.value)); input.select(); }
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); input.value = vn(Math.max(0, Number(input.dataset.value) + (event.key === 'ArrowUp' ? MARKING_STEP : -MARKING_STEP))); commit(input); }
        };
        const press = (event: Event) => { pressed = event.composedPath().includes(page); };
        const lift = () => { pressed = false; if (waiting) setTimeout(run); };
        const events: [EventTarget, string, (event: never) => void, boolean?][] = [[page, 'click', click], [page, 'focusin', enter], [page, 'focusout', leave], [page, 'input', typing], [page, 'keydown', key], [window, 'mousedown', press, true], [window, 'mouseup', lift, true]];
        events.forEach(([target, name, handle, capture]) => target.addEventListener(name, handle as EventListener, capture));
        return () => events.forEach(([target, name, handle, capture]) => target.removeEventListener(name, handle as EventListener, capture));
    };
    const stamp = String(showAnswers) + JSON.stringify([outcomes, marks, most]);
    useLayoutEffect(() => {
        if (!back.current) return;
        const { key, id, top, at } = back.current;
        back.current = undefined;
        const control = pageRef.current && find(pageRef.current, key);
        control?.focus({ preventScroll: true });
        area().scrollBy({ top: control && at !== undefined ? control.getBoundingClientRect().top - at : (topOf(id) ?? top) - top, behavior: 'instant' });
    }, [html, stamp]);

    // Giữ viền đúng hình khi trang được dựng lại sau mỗi lần đổi kích thước.
    useLayoutEffect(() => {
        pageRef.current?.querySelectorAll<HTMLImageElement>('.exam-question img').forEach(img => {
            const id = img.closest<HTMLElement>('.exam-question')?.dataset.questionId;
            const selected = !!selectedImage && id === selectedImage.id && img.getAttribute('src') === selectedImage.src;
            img.classList.toggle('studio-selected-image', selected && !img.closest('.answer'));
        });
    }, [selectedImage, html, stamp, view]);

    // Ô đang chọn trong ma trận thì các câu của ô sáng lên; chỉ đổi lớp CSS nên không mất chỗ đang đứng.
    useEffect(() => {
        pageRef.current?.querySelectorAll<HTMLElement>('.exam-question').forEach(block => {
            const candidate = bank.byId.get(block.dataset.questionId!);
            block.classList.toggle('sang', !!sel && candidate?.lesson === sel.lesson && candidate.col === sel.col);
            block.classList.toggle('chon', !!sel?.id && block.dataset.questionId === sel.id);
        });
    }, [sel, html, stamp, view]);
    const done = useRef(0), was = useRef(view);
    useEffect(() => {
        const turned = was.current !== view;
        was.current = view;
        if (!visible || view !== 'de' || !flash.at || flash.at === done.current) return;
        done.current = flash.at;
        const blocks = [...pageRef.current?.querySelectorAll<HTMLElement>('.exam-question') ?? []].filter(block => flash.ids.includes(block.dataset.questionId!));
        if (!blocks[0]) return;
        if (flash.act) { blocks.forEach(block => block.classList.add('moi')); if (flash.act !== 'new') blocks[0].querySelector<HTMLElement>(`[data-act="${flash.act}"]`)?.focus({ preventScroll: true }); }
        const frame = area();
        // Đề nằm cạnh bản đặc tả: chỉ cuộn khung của đề, đưa câu lên đầu khung; bản đặc tả đứng yên.
        if (flash.scroll && frame instanceof HTMLElement) frame.scrollBy({ top: blocks[0].getBoundingClientRect().top - frame.getBoundingClientRect().top - (narrow() ? 64 : 12), behavior: 'instant' });
        // Từ bản đặc tả về: đặt câu ngay dưới hàng nút, không theo lề đã phóng to của tờ đề.
        else if (flash.scroll && turned) window.scrollBy({ top: blocks[0].getBoundingClientRect().top - (narrow() ? 120 : 60), behavior: 'instant' });
        else if (flash.scroll) blocks[0].scrollIntoView({ block: blocks[0].getBoundingClientRect().height > innerHeight * 0.6 ? 'start' : 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, [flash.at, visible, view, html]);

    // Hàng nút ở thanh đầu trang bấm được cả khi đang ở giữa đề: đổi trang thì về đầu trang, mở đáp án thì câu đang xem đứng yên.
    const openView = (key: View) => { if (key === view) return; setView(key); window.scrollTo({ top: 0, behavior: 'instant' }); };
    const toggleAnswers = () => {
        const block = [...pageRef.current?.querySelectorAll<HTMLElement>('.exam-question') ?? []].find(element => element.getBoundingClientRect().bottom > (narrow() ? 135 : 62));
        if (block) back.current = { key: '', id: block.dataset.questionId!, top: block.getBoundingClientRect().top };
        flipped.current.clear();
        setShowAnswers(!showAnswers);
    };
    const tab = (key: View, label: string, Icon: typeof FileText) => <button type="button" role="tab" aria-selected={view === key} onClick={() => openView(key)}
        className={'inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-semibold ' + (view === key ? 'bg-stone-800 text-white' : 'text-stone-700 hover:bg-stone-100')}><Icon aria-hidden="true" className="size-4" />{label}</button>;
    const tabs = <div role="tablist" aria-label="Xem đề hoặc bản đặc tả" className="switcher">{tab('de', bar ? 'Ma trận và đề' : 'Đề kiểm tra', FileText)}{tab('dacta','Bản đặc tả',Table2)}</div>;
    const sheet = <Paper css={TOOL_CSS + studioPaper} html={html} natural={794} least={1} decorate={decorate} stamp={stamp} label="Đề kiểm tra" />;
    if (compact) return <>
        {closeLabel && <div className="besideBar"><h2>Đề kiểm tra</h2><button type="button" onClick={() => onBeside(false)}><X aria-hidden="true" size={16} />{closeLabel}</button></div>}
        {sheet}
    </>;
    // Chỉ có ở bản đặc tả, là nơi chỉnh chữ của cả bộ; trang tải về cũng sửa được.
    const header = view === 'dacta' && <button type="button" onClick={onHeader} aria-label="Sửa đầu đề" title="Sửa đầu đề: tên trường, mã đề, môn thi, thời gian"><FilePenLine size={16}/><span>Sửa đầu đề</span></button>;
    const answers = showAnswers ? 'Ẩn hết đáp án' : 'Hiện hết đáp án';
    const tools = view === 'de' && items.length > 0 && <>
        <button type="button" aria-pressed={showAnswers} aria-label={answers} title={answers} onClick={toggleAnswers}>{showAnswers?<EyeOff size={16}/>:<Eye size={16}/>}<span>{answers}</span></button>
        <button type="button" aria-label="Đề khác, cùng ma trận" title="Đề khác, cùng ma trận: thay câu hỏi, giữ nguyên ma trận" onClick={onTwin}><Shuffle size={16}/><span>Đề khác, cùng ma trận</span></button>
    </>;
    const undoEdits = view === 'dacta' && items.length > 0 && hasEdits && <button type="button" aria-label="Bỏ các chỗ đã sửa tay" title="Bỏ các chỗ đã sửa tay: trả yêu cầu cần đạt về như cũ" onClick={onClearEdits}><RotateCcw size={16}/><span>Bỏ các chỗ đã sửa tay</span></button>;
    return <div className="paperArea">
        {/* Màn hình rộng: thẻ và nút của đề nằm chung trên thanh đầu trang. */}
        {bar ? createPortal(<>{tabs}{(tools || header) && <div className="tools">{tools}{undoEdits}{header}</div>}</>, bar) : <>{tabs}{(tools || header) && <div className="context">
          {header}{tools}
          {view==='dacta' && items.length>0 && !beside && <button title="Mở đề cạnh bản đặc tả" onClick={() => onBeside(true)}><Columns2 size={16}/>Xem kèm đề</button>}
        </div>}</>}
        {view === 'de' && <>
            {items.length ? sheet
                : <div className={card + ' emptyExam px-6 py-12 text-center'}><p className="text-lg font-bold">Đề chưa có câu nào</p><p className="mx-auto mt-1 max-w-md text-sm text-stone-700">Gõ số câu vào từng ô của ma trận, web lấy câu đúng bài và đúng mức của ô đó. Muốn tự chọn từng câu thì dùng các nút dưới đây.</p></div>}
            <div className={card + ' flex flex-wrap items-center gap-2 p-3'}><span className="mr-1 text-sm font-semibold">Tự chọn câu để thêm:</span>
                {TYPES.map(({ type, name }) => <button key={type} type="button" className={button} onClick={() => onAdd(type)}><Plus aria-hidden="true" className="size-4" />{name}</button>)}</div>
        </>}
        {view === 'dacta' && (items.length ? <>
            {!bar && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-700">Bấm ô yêu cầu cần đạt để sửa chữ, bấm mã C1, C2… để xem câu đó.
                {hasEdits && <button type="button" className="font-semibold text-amber-900 underline underline-offset-2" onClick={onClearEdits}>Bỏ các chỗ đã sửa tay</button>}</p>}
            <SpecPaper exam={exam} active={beside ? sel?.id : undefined} large={!!bar} onOutcome={onOutcome} onJump={onJump} /></>
            : <p className={card + ' p-6 text-sm text-stone-700'}>Chưa có câu nào nên chưa lập được bản đặc tả.</p>)}
    </div>;
}

/** Cỡ chữ của bảng trong bản in, và cỡ muốn có trên màn hình: bằng chữ của tờ đề bên cạnh (px). */
const PRINT_TEXT = 14, SCREEN_TEXT = 16.6;
/** Bề rộng tờ đặc tả trên máy tính, trước khi phóng. Hẹp hơn mức nhỏ nhất thì các cột số bị ngắt giữa chữ. */
const specWidth = (room: number) => Math.round(Math.min(1000, Math.max(690, room * PRINT_TEXT / SCREEN_TEXT)));
/** Bản đặc tả trên máy tính: lề hẹp hơn bản in, các cột chỉ có số thu lại, để cả bảng phóng to được cho dễ đọc; cuộn xuống thì đầu bảng đứng yên. Bản in không đổi. */
const largeSpec = (width: number, types: number) => {
    const table = width - 20, wide = Math.max(0, table - 670);
    const level = Math.min(58, (table - 222 - wide * .5) / (types * 3 + 3)), count = Math.min(60, (296 + wide * .3) / (types * 2));
    return `.page{width:${width}px!important;min-width:0!important;padding:16px 10px 24px!important}
th,td{padding:4px 1px!important}th.left,td.left,td.outcome{padding:4px 4px!important}
.blueprint thead tr:last-child th{padding:4px 0!important;font-size:12px;letter-spacing:-.1px}.specification thead tr:last-child th{padding:4px 0!important;font-size:12px;letter-spacing:-.1px}
.blueprint tbody:not(.totals) th.left{font-size:13.5px}
.blueprint col{width:${level}px!important}.blueprint col:first-child{width:22px!important}.blueprint col:nth-child(2){width:${60 + wide * .1}px!important}.blueprint col:nth-child(3){width:auto!important}.blueprint col:last-child{width:36px!important}
.specification col{width:${count}px!important}.specification col:first-child{width:30px!important}.specification col:nth-child(2){width:${76 + wide * .15}px!important}.specification col:nth-child(3){width:auto!important}
:host{overflow:visible}
.specification thead{position:sticky;top:calc(var(--spec-top,0px) / var(--paper-zoom,1));z-index:3}
.specification thead,.specification thead tr:first-child th{background-color:#e0f2f1}
.specification thead th{outline:1px solid #73849c;outline-offset:-.5px}
.specification thead::after{content:'';position:absolute;inset:auto 0 -5px;height:5px;background:linear-gradient(#1a244a1f,transparent);pointer-events:none}`;
};

function SpecPaper({ exam, active, large, onOutcome, onJump }: { exam: Exam; /** Phóng to cho dễ đọc (máy tính). */ large: boolean; /** Câu đang xem ở tờ đề bên cạnh: mã của câu sáng lên trong bảng. */ active?: string; onOutcome: (keys: string[], text: string) => void; onJump: (id: string) => void }) {
    const parts = useMemo(() => specParts(matrixExportHtml(exam.doc, false, { editable: true, edited: exam.editedKeys })), [exam]);
    const frame = useRef<HTMLDivElement>(null);
    const [room, setRoom] = useState(0);
    useLayoutEffect(() => {
        const measure = () => setRoom(frame.current!.clientWidth), observer = new ResizeObserver(measure);
        observer.observe(frame.current!);
        measure();
        return () => observer.disconnect();
    }, []);
    const width = large && room ? specWidth(room) : 0;
    const act = useRef({ onOutcome, onJump });
    act.current = { onOutcome, onJump };
    const before = useRef(new WeakMap<Element, string>()).current, shown = useRef(false);
    const pageRef = useRef<HTMLElement | undefined>(undefined);
    const decorate = (page: HTMLElement) => {
        pageRef.current = page;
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
    useEffect(() => {
        const refs = [...pageRef.current?.querySelectorAll<HTMLElement>('.ref') ?? []], mine = refs.filter(ref => !!active && ref.dataset.question === active);
        refs.forEach(ref => ref.classList.toggle('dang', mine.includes(ref)));
        const first = !shown.current;
        shown.current = true;
        // Mới mở bản đặc tả thì đứng ở đầu trang, chỉ làm sáng mã.
        if (first || !mine.length) return;
        // Bấm câu ở tờ đề mà mã của câu đang khuất thì cuộn bảng tới; đang thấy thì bảng đứng yên.
        const small = narrow(), top = small ? 150 : 52, bottom = small ? innerHeight * 0.42 : innerHeight;
        const spots = mine.map(ref => ref.getBoundingClientRect());
        // Máy tính: mã ló ra một phần cũng là đang thấy, để bấm mã ở sát mép thì bảng không chạy; mã nằm sau đầu bảng đứng yên thì là khuất.
        const under = small ? top : Math.max(top, pageRef.current!.querySelector('.specification thead')?.getBoundingClientRect().bottom ?? top);
        if (spots.some(spot => small ? spot.top >= top && spot.bottom <= bottom : (spot.top + spot.bottom) / 2 > under && spot.top < bottom)) return;
        ((!small && (pageRef.current!.getRootNode() as ShadowRoot).host.closest('.desk')) || window).scrollBy({ top: (spots[0].top + spots[0].bottom) / 2 - (top + bottom) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }, [active, parts.body]);
    return <div ref={frame}><Paper css={parts.css + MARGIN_CSS + '.page{box-sizing:border-box!important}' + (width ? largeSpec(width, exam.doc.formats.length) : '')} html={parts.body} natural={width || 1130} decorate={decorate} label="Ma trận và bản đặc tả" /></div>;
}

// Kiểu hiển thị riêng của Studio, chỉ áp dụng trên màn hình.
const studioPaper = `
    :host { --violet: #5146d8; --muted: #56617a; }
    .page {
        box-sizing: border-box !important;
        border-radius: 9px;
        box-shadow: 0 1px 3px #151d3412,0 4px 19px #14215008,0 0 0 1px #dde1eb;
        padding: 28px 46px !important;
    }
    .exam-question {
        box-sizing: border-box;
        border-radius: 10px;
        border: 1px solid #d6d3d1;
        padding: 14px 16px 0 !important;
        margin: 0 -12px 18px !important;
        scroll-margin-top: 118px;
    }
    @media (min-width: 900px) { .exam-question { scroll-margin-top: 60px; } }
    .exam-question:hover { border-color: #a1a4d8; }
    /* Mọi câu của ô đang chọn trong ma trận đều sáng lên; câu đang xem viền đậm hơn. */
    .exam-question.sang { background: #f7f6ff !important; border-color: #a19bee !important; }
    .exam-question.chon { box-shadow: 0 0 0 1px var(--violet),0 3px 10px #5246d708 !important; border-color: var(--violet) !important; }
    .exam-question.chon:before {
        content: '';
        position: absolute;
        top: 14px;
        left: -1px;
        width: 4px;
        height: 22px;
        background: var(--violet);
        border-radius: 0 3px 3px 0;
    }
    .exam-part-heading { margin-bottom: 14px !important; }
    /* Khung dưới mỗi câu giữ nguyên kiểu của TOOL_CSS, chỉ khớp lề với thẻ câu; câu của ô đang chọn đổi vàng thành tím. */
    .tools { margin: 14px -16px 0; padding: 10px 16px; }
    .sang .tools { background: #e8e6fc; }
    .cell .o { text-align: left; }
    .answer { margin: 0 -16px; padding-inline: 16px; }
    button:focus-visible { outline: 2px solid var(--violet); }
    @keyframes moi {
        0%, 30% { background: #f4f3ff; box-shadow: 0 0 0 2px #8984f0; }
    }
    @container (max-width: 700px) {
        .page { padding: 24px !important; }
    }
    @container (max-width: 500px) {
        .page { padding: 14px !important; }
        .exam-question { margin: 0 -6px 16px !important; padding: 10px 9px 0 !important; }
        .tools, .answer { margin-inline: -9px; padding-inline: 9px; }
    }
    .mo .answer .da:only-child { margin: 0; }
    @media (prefers-reduced-motion: reduce) {
        .moi { outline: none; }
    }
    .exam-question img.studio-selected-image { outline: 2px solid var(--violet); outline-offset: 3px; }
    @media (max-width: 899px) {
        button, input, select, .tools .nut, .cell .o { min-height: 44px; }
    }
`;
