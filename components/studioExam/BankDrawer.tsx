import { useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { LESSON_LINES } from '../../src/data/lessonLines';
import { answerOf } from '../../src/utils/examShuffle';
import { COLS, goalLabel, goalsOf, questionLabel, LESSONS, typeOf, type Bank, type Cand, type QType } from '../../src/utils/onePageExam';
import { EXAM_CSS, Paper, questionHtml, solutionHtml } from '../onePageExam/Paper';
import { button, field, Modal, primary } from '../onePageExam/controls';

export type Picking = { mode: 'swap'; id: string } | { mode: 'add'; type: QType; lesson?: number; col?: string };

const BARE_CSS = EXAM_CSS + ':host{display:block}.page{width:auto!important;min-height:0!important;padding:0!important;font-size:15px!important}.exam-question{margin:0!important}.exam-answer-boxes{display:none}img{max-width:100%}';
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

function BankCard({ candidate, outcomes, state, label, onUse }: { candidate: Cand; outcomes: Record<string, string>; state?: 'current' | 'used'; label: string; onUse: () => void }) {
    const [open, setOpen] = useState(false);
    const { item } = candidate;
    const answer = item.type === 'written' ? '' : answerOf(item);
    const goals = goalsOf(candidate, outcomes);
    return <article className={'bankCard' + (state === 'current' ? ' current' : '')}>
        <div className="body">
            {state === 'current' && <p className="mark current">Câu đang dùng</p>}
            {state === 'used' && <p className="mark"><Check aria-hidden="true" className="size-3.5" />Đã có trong đề</p>}
            <Paper css={BARE_CSS} html={questionHtml(item)} label="Nội dung câu hỏi" />
        </div>
        <div className="strip">
            <p className="name">{questionLabel(candidate, goals)}</p>
            <div className="goals">{goals.map(goal => <p key={goal.text}><b>{goalLabel(goal)}</b>{goal.text}</p>)}</div>
            <div className="acts">
                {!state && <button type="button" className="use" onClick={onUse}>{label}</button>}
                <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Ẩn lời giải' : 'Xem lời giải'}</button>
            </div>
        </div>
        {open && <div className="body space-y-3">
            {answer && <p className="answer">Đáp án: {answer}</p>}
            <Paper css={BARE_CSS} html={solutionHtml(item)} label="Lời giải" />
            {candidate.note && <p className="text-xs text-stone-600">{candidate.note}</p>}
        </div>}
    </article>;
}

/** Danh sách câu trong kho để đổi một câu hoặc thêm câu; mở ra đã lọc sẵn đúng bài và mức của câu đang đổi. */
export function BankDrawer({ bank, picking, chosen, outcomes, title, onUse, onClose }: {
    bank: Bank; picking: Picking; chosen: readonly string[]; outcomes: Record<string, string>; title: string; onUse: (id: string) => void; onClose: () => void;
}) {
    const old = picking.mode === 'swap' ? bank.byId.get(picking.id) : undefined;
    const type = (old?.item.type ?? (picking.mode === 'add' ? picking.type : 'trac_nghiem')) as QType;
    const [lesson, setLesson] = useState(old?.lesson ?? (picking.mode === 'add' ? picking.lesson : undefined) ?? 0);
    const [col, setCol] = useState(old?.col ?? (picking.mode === 'add' ? picking.col : undefined) ?? '');
    const [line, setLine] = useState('');
    const [query, setQuery] = useState('');
    const [limit, setLimit] = useState(8);
    const [startChosen] = useState(() => new Set(chosen));
    const cols = COLS.filter(item => item.type === type);
    const have = new Set(chosen);
    const pool = useMemo(() => bank.list.filter(candidate => candidate.item.type === type && candidate.item.id !== old?.item.id
        && (!lesson || candidate.lesson === lesson) && (!col || candidate.col === col)), [bank, type, lesson, col, old]);
    /** Chỉ đưa ra những yêu cầu mà bài và mức đang chọn thật sự có câu, kèm số câu. */
    const goals = useMemo(() => {
        const counts = new Map<string, number>();
        for (const candidate of pool) for (const id of new Set(candidate.lines)) counts.set(id, (counts.get(id) ?? 0) + 1);
        return LESSON_LINES.flatMap(({ id, text }) => counts.has(id) ? [{ id, text, count: counts.get(id)! }] : []);
    }, [pool]);
    const list = useMemo(() => {
        const words = plain(query).split(/\s+/).filter(Boolean);
        return pool.filter(candidate => (!line || candidate.lines.includes(line))
            && words.every(word => plain(candidate.item.qText + ' ' + (candidate.item.statements ?? []).map(part => part.claim).join(' ')).includes(word)))
            .sort((a, b) => Number(startChosen.has(a.item.id)) - Number(startChosen.has(b.item.id)));
    }, [pool, line, query, startChosen]);
    return <Modal side title={title} onClose={onClose} footer={picking.mode === 'add' ? <button type="button" className={primary} onClick={onClose}>Xong</button> : undefined}>
        <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1.3fr]">
                <label className="text-xs font-semibold text-stone-700">Bài
                    <select className={field + ' mt-1 font-normal'} value={lesson} onChange={event => { setLesson(Number(event.target.value)); setLine(''); setLimit(8); }}>
                        <option value={0}>Tất cả các bài</option>
                        {LESSONS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    </select></label>
                {cols.length > 1 ? <label className="text-xs font-semibold text-stone-700">Mức độ
                    <select className={field + ' mt-1 font-normal'} value={col} onChange={event => { setCol(event.target.value); setLine(''); setLimit(8); }}>
                        <option value="">Tất cả các mức</option>
                        {cols.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                    </select></label> : <p className="self-end pb-2 text-xs text-stone-600">{type === 'tu_luan' ? 'Trả lời ngắn chỉ có mức Vận dụng' : 'Mức độ nằm ở từng ý của câu'}</p>}
                <label className="text-xs font-semibold text-stone-700">Tìm chữ trong câu
                    <span className="relative mt-1 block"><Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-stone-500" />
                        <input type="search" className={field + ' pl-8 font-normal'} value={query} placeholder="ví dụ: ô tô, lò xo" onChange={event => { setQuery(event.target.value); setLimit(8); }} /></span></label>
                <label className="text-xs font-semibold text-stone-700 sm:col-span-3">Yêu cầu cần đạt
                    <select className={field + ' mt-1 font-normal'} value={line} onChange={event => { setLine(event.target.value); setLimit(8); }}>
                        <option value="">Tất cả yêu cầu cần đạt</option>
                        {goals.map(goal => <option key={goal.id} value={goal.id}>{goal.text} ({goal.count} câu)</option>)}
                    </select></label>
            </div>
            {old && <BankCard candidate={old} outcomes={outcomes} state="current" label="" onUse={() => undefined} />}
            <p className="text-sm font-semibold text-stone-700" role="status">{list.length} câu {typeOf(type).name} phù hợp</p>
            {list.slice(0, limit).map(candidate => <BankCard key={candidate.item.id} candidate={candidate} outcomes={outcomes} state={have.has(candidate.item.id) ? 'used' : undefined}
                label={picking.mode === 'swap' ? 'Dùng câu này' : 'Thêm câu này'} onUse={() => onUse(candidate.item.id)} />)}
            {!list.length && <p className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-700">Không có câu nào khớp. Thử chọn “Tất cả yêu cầu cần đạt”, “Tất cả các mức” hoặc bỏ chữ đang tìm.</p>}
            {list.length > limit && <button type="button" className={button + ' w-full'} onClick={() => setLimit(value => value + 8)}>Xem thêm câu ({list.length - limit})</button>}
        </div>
    </Modal>;
}
