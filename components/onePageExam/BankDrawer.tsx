import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { lessonLine } from '../../src/data/lessonLines';
import { answerOf } from '../../src/utils/examShuffle';
import { COLS, LESSONS, LEVEL_NAMES, LEVEL_SHORT, typeOf, type Bank, type Cand, type QType } from '../../src/utils/onePageExam';
import { EXAM_CSS, Paper, questionHtml, solutionHtml } from './Paper';
import { button, field, Modal, primary } from './controls';

export type Picking = { mode: 'swap'; id: string } | { mode: 'add'; type: QType; lesson?: number; col?: string };

export const levelText = (candidate: Cand) => candidate.levels.length === 1 ? LEVEL_NAMES[candidate.levels[0]]
    : [1, 2, 3].flatMap(level => { const count = candidate.levels.filter(item => item === level).length; return count ? [count + ' ' + LEVEL_SHORT[level]] : []; }).join(' · ');

const BARE_CSS = EXAM_CSS + ':host{display:block}.page{width:auto!important;min-height:0!important;padding:0!important;font-size:15px!important}.exam-question{margin:0!important}.exam-answer-boxes{display:none}img{max-width:100%}';
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

function BankCard({ candidate, state, label, onUse }: { candidate: Cand; state?: 'current' | 'used'; label: string; onUse: () => void }) {
    const [open, setOpen] = useState(false);
    const { item } = candidate;
    const answer = item.type === 'written' ? '' : answerOf(item);
    const lines = [...new Set(candidate.lines)].flatMap(id => lessonLine(id)?.text ?? []);
    return <article className={'space-y-3 rounded-xl border bg-white p-4 ' + (state === 'current' ? 'border-amber-500' : 'border-stone-200')}>
        <div className="flex flex-wrap items-center gap-2 text-xs">
            {state === 'current' && <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-950">Câu đang dùng</span>}
            {state === 'used' && <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900"><Check aria-hidden="true" className="size-3.5" />Đã có trong đề</span>}
            <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-800">Bài {candidate.lesson}</span>
            <span className="rounded bg-stone-100 px-2 py-0.5 font-semibold text-stone-800">{levelText(candidate)}</span>
        </div>
        <Paper css={BARE_CSS} html={questionHtml(item)} label="Nội dung câu hỏi" />
        {open && <div className="space-y-3 rounded-lg bg-stone-50 p-3">
            {answer && <p className="text-sm"><strong>Đáp án:</strong> {answer}</p>}
            <Paper css={BARE_CSS} html={solutionHtml(item)} label="Lời giải" />
            {lines.length > 0 && <div className="text-xs text-stone-700"><p className="font-semibold">Yêu cầu cần đạt</p><ul className="list-disc pl-4">{lines.map(line => <li key={line}>{line}</li>)}</ul></div>}
            {candidate.note && <p className="text-xs text-stone-600">{candidate.note}</p>}
        </div>}
        <div className="flex flex-wrap gap-2">
            {!state && <button type="button" className={primary} onClick={onUse}>{label}</button>}
            <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Ẩn lời giải' : 'Xem lời giải'}</button>
        </div>
    </article>;
}

/** Danh sách câu trong kho để đổi một câu hoặc thêm câu; mở ra đã lọc sẵn đúng bài và mức của câu đang đổi. */
export function BankDrawer({ bank, picking, chosen, title, onUse, onClose }: {
    bank: Bank; picking: Picking; chosen: readonly string[]; title: string; onUse: (id: string) => void; onClose: () => void;
}) {
    const old = picking.mode === 'swap' ? bank.byId.get(picking.id) : undefined;
    const type = (old?.item.type ?? (picking.mode === 'add' ? picking.type : 'trac_nghiem')) as QType;
    const [lesson, setLesson] = useState(old?.lesson ?? (picking.mode === 'add' ? picking.lesson : undefined) ?? 0);
    const [col, setCol] = useState(old?.col ?? (picking.mode === 'add' ? picking.col : undefined) ?? '');
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(8);
    const [startChosen] = useState(() => new Set(chosen));
    const cols = COLS.filter(item => item.type === type);
    const have = new Set(chosen);
    const list = useMemo(() => {
        const words = plain(query).split(/\s+/).filter(Boolean);
        return bank.list.filter(candidate => candidate.item.type === type && candidate.item.id !== old?.item.id
            && (!lesson || candidate.lesson === lesson) && (!col || candidate.col === col)
            && words.every(word => plain(candidate.item.qText + ' ' + (candidate.item.statements ?? []).map(part => part.claim).join(' ')).includes(word)))
            .sort((a, b) => Number(startChosen.has(a.item.id)) - Number(startChosen.has(b.item.id)));
    }, [bank, type, lesson, col, query, old, startChosen]);
    return <Modal side title={title} onClose={onClose} footer={picking.mode === 'add' ? <button type="button" className={primary} onClick={onClose}>Xong</button> : undefined}>
        <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1.3fr]">
                <label className="text-xs font-semibold text-stone-700">Bài
                    <select className={field + ' mt-1 font-normal'} value={lesson} onChange={event => { setLesson(Number(event.target.value)); setLimit(8); }}>
                        <option value={0}>Tất cả các bài</option>
                        {LESSONS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select></label>
                {cols.length > 1 ? <label className="text-xs font-semibold text-stone-700">Mức độ
                    <select className={field + ' mt-1 font-normal'} value={col} onChange={event => { setCol(event.target.value); setLimit(8); }}>
                        <option value="">Tất cả các mức</option>
                        {cols.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                    </select></label> : <p className="self-end pb-2 text-xs text-stone-600">{type === 'tu_luan' ? 'Trả lời ngắn chỉ có mức Vận dụng' : 'Mức độ nằm ở từng ý của câu'}</p>}
                <label className="text-xs font-semibold text-stone-700">Tìm chữ trong câu
                    <span className="relative mt-1 block"><Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-stone-500" />
                        <input type="search" className={field + ' pl-8 font-normal'} value={query} placeholder="ví dụ: ô tô, lò xo" onChange={event => { setQuery(event.target.value); setLimit(8); }} /></span></label>
            </div>
            {old && <BankCard candidate={old} state="current" label="" onUse={() => undefined} />}
            <p className="text-sm font-semibold text-stone-700" role="status">{list.length} câu {typeOf(type).name} phù hợp</p>
            {list.slice(0, limit).map(candidate => <BankCard key={candidate.item.id} candidate={candidate} state={have.has(candidate.item.id) ? 'used' : undefined}
                label={picking.mode === 'swap' ? 'Dùng câu này' : 'Thêm câu này'} onUse={() => onUse(candidate.item.id)} />)}
            {!list.length && <p className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-700">Không có câu nào khớp. Thử chọn “Tất cả các mức” hoặc bỏ chữ đang tìm.</p>}
            {list.length > limit && <button type="button" className={button + ' w-full'} onClick={() => setLimit(value => value + 8)}>Xem thêm câu ({list.length - limit})</button>}
        </div>
    </Modal>;
}
