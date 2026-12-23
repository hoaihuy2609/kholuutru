import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, Plus, RotateCcw, Shuffle, Wand2, X } from 'lucide-react';
import { balancePlan, cellName, COLS, editPlan, essayPrice, FIXED_POINTS, goalsOf, LESSONS, LEVEL_NAMES, MAX_COUNT, partScore, planTotal, pointOf, priceOf, TYPES, typeOf, type Bank, type Exam, type Plan, type PlanField, type Points, type QType, type Ratio, type Sel, type Wanted } from '../../src/utils/onePageExam';
import { button, card, field, primary, Stepper, Toggle, vn } from './controls';

export const FRAME = { wanted: { trac_nghiem: 12, dung_sai: 2, tu_luan: 4, written: 2 } as Wanted, ratio: [40, 30, 30] as Ratio, duration: 45,
    points: { 'trac_nghiem:1': 0.25, 'trac_nghiem:2': 0.25, 'trac_nghiem:3': 0.25, 'tu_luan:3': 0.5, 'written:0': 1.5 } as Points };
const LEVEL_COLORS = ['', 'bg-amber-300', 'bg-amber-500', 'bg-amber-800'];
const HEADS: Record<QType, string> = { trac_nghiem: 'Trắc nghiệm', dung_sai: 'Đúng/ Sai', tu_luan: 'Trả lời ngắn', written: 'Tự luận' };
const SUBS: Record<string, string> = { 'trac_nghiem:1': 'NB', 'trac_nghiem:2': 'TH', 'trac_nghiem:3': 'VD', 'dung_sai:0': 'câu', 'tu_luan:3': 'VD', 'written:0': 'câu' };
const isTouch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** Một ô của ma trận. Trên máy tính ô nào cũng gõ số được, Tab để sang ô kế; trên điện thoại bấm ô rồi dùng nút trừ, cộng ở dải phía trên. */
function Cell({ label, value, on, onSelect, onCount }: { label: string; value: number; on: boolean; onSelect: () => void; onCount: (value: number) => void }) {
    const [draft, setDraft] = useState<string>();
    const commit = () => {
        if (draft === undefined) return;
        const next = draft.trim() === '' ? 0 : Number(draft);
        setDraft(undefined);
        if (Number.isFinite(next) && next !== value) onCount(Math.min(MAX_COUNT, Math.max(0, Math.round(next))));
    };
    const tone = value || draft ? 'font-bold text-stone-900 ' : 'font-normal text-stone-400 ';
    if (!on && isTouch()) return <button type="button" aria-label={label + ': ' + value + ' câu'} onClick={onSelect} className={'block h-12 w-full text-lg tabular-nums ' + tone}>{value}</button>;
    return <input type="text" inputMode="numeric" aria-label={label} value={draft ?? value}
        className={'relative block h-12 w-full cursor-pointer text-center text-lg tabular-nums outline-none focus-visible:outline-none ' + tone + (on ? 'z-10 rounded-md bg-white ring-[3px] ring-amber-600 focus:cursor-text focus:bg-amber-50' : 'bg-transparent hover:bg-amber-200')}
        onFocus={event => { event.currentTarget.select(); if (!on) onSelect(); }} onClick={event => event.currentTarget.select()} onChange={event => { if (/^\d{0,2}$/.test(event.target.value)) setDraft(event.target.value); }} onBlur={commit}
        onKeyDown={event => { if (event.key === 'Enter') commit(); if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); setDraft(undefined); onCount(Math.min(MAX_COUNT, Math.max(0, value + (event.key === 'ArrowUp' ? 1 : -1)))); } }} />;
}

/** Bảng đầu tiên: giáo viên định điểm từng phần và số câu. Bật tự cân thì Trắc nghiệm và Trả lời ngắn tự bù cho đủ thang điểm. */
function Structure({ plan, mixed, scale, auto, setAuto, onPlan, long, onQuestion }: { plan: Plan; mixed: number; scale: number; auto: boolean; setAuto: (value: boolean) => void; onPlan: (plan: Plan, edited?: QType) => void;
    /** Câu tự luận có nhiều bước chấm quá, chưa xuống được mức điểm đã đặt. */
    long: { id: string; number?: number; total: number; target: number }[]; onQuestion: (id: string) => void }) {
    const [draft, setDraft] = useState<{ key: string; text: string }>();
    const [ask, setAsk] = useState<{ why: string; type: QType; options: Plan[] }>();
    useEffect(() => setAsk(undefined), [plan.wanted, plan.points, plan.own, auto, scale]);
    /** Các câu tự luận khác điểm nhau thì không có một con số chung để hiện. */
    const priceShown = (type: QType) => type === 'written' && plan.own !== undefined ? undefined : priceOf(type, plan.points);
    const total = planTotal(plan, mixed), gap = Math.round((scale - total) * 1e6) / 1e6, questions = TYPES.reduce((sum, { type }) => sum + plan.wanted[type], 0);
    // Cách bù vừa khít bằng một dạng đang có, ít câu nhất đứng trước; không gợi ý bỏ quá nửa số câu của một dạng.
    const fixes = !gap ? [] : TYPES.flatMap(({ type }) => {
        const price = priceOf(type, plan.points), count = plan.wanted[type], by = price ? gap / price : 0, near = Math.round(by);
        return near && count && Math.abs(by - near) < 1e-6 && (near > 0 ? near <= 8 && count + near <= MAX_COUNT : -near <= count / 2) ? [{ type, count, by: near }] : [];
    }).sort((a, b) => Math.abs(a.by) - Math.abs(b.by)).slice(0, 2);
    const edit = (field: PlanField, type: QType, value: number) => {
        const result = editPlan(plan, field, type, value, auto, scale, mixed);
        if (result.plan) onPlan(result.plan, type); else setAsk({ why: result.why!, type, options: result.options });
    };
    const box = (field: PlanField, type: QType, label: string, value: number | undefined, step: number) => {
        const key = field + type, count = field === 'cau';
        const commit = () => {
            if (draft?.key !== key) return;
            setDraft(undefined);
            const text = draft.text.trim().replace(',', '.'), next = Number(text);
            if (!text || text === '.' || !Number.isFinite(next) || next === value || field === 'gia' && !next) return;
            edit(field, type, next);
        };
        return <input type="text" inputMode={count ? 'numeric' : 'decimal'} aria-label={label + ' ' + typeOf(type).name} placeholder={type === 'written' ? 'khác nhau' : 'riêng'}
            value={draft?.key === key ? draft.text : value === undefined ? '' : vn(value)} className={field_ + (field === 'gia' ? '!text-sm font-semibold' : '!text-base font-bold')}
            onFocus={event => { event.currentTarget.select(); setDraft({ key, text: value === undefined ? '' : vn(value) }); }}
            onClick={event => event.currentTarget.select()}
            onChange={event => { if ((count ? /^\d{0,2}$/ : /^\d{0,3}[.,]?\d{0,2}$/).test(event.target.value)) setDraft({ key, text: event.target.value }); }}
            onBlur={commit}
            onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                event.preventDefault();
                const next = Math.round(((value ?? 0) + (event.key === 'ArrowUp' ? step : -step)) * 100) / 100;
                setDraft(undefined);
                if (next >= 0 && !(field === 'gia' && !next)) edit(field, type, next);
            }} />;
    };
    const field_ = field + ' !px-0 !py-0 h-10 min-[900px]:h-9 !border-stone-400 text-center tabular-nums placeholder:text-xs placeholder:font-normal ';
    const left = 'px-2 py-1 text-left text-xs font-semibold leading-tight', cell = 'px-1 py-1';
    return <section className={card + ' overflow-hidden'} aria-labelledby="mt-cau">
        <div className="px-3 pb-2 pt-1.5"><div className="flex flex-wrap items-center justify-between gap-x-3"><h2 id="mt-cau" className="text-base font-bold">1. Số câu và điểm</h2><Toggle checked={auto} onChange={setAuto} label={'Tự cân đủ ' + vn(scale) + ' điểm'} /></div>
            <p className="text-sm text-stone-700">{auto ? 'Nhập điểm từng phần, web tính ra số câu. Trắc nghiệm và Trả lời ngắn tự bù cho đủ.' : 'Tự nhập cả số câu và điểm, web chỉ cộng và báo thiếu, dư.'}</p></div>
        <table className="w-full table-fixed border-t border-stone-200 text-center text-sm">
            <colgroup><col className="w-[19%]" />{TYPES.map(({ type }) => <col key={type} />)}<col className="w-[15%]" /></colgroup>
            <thead><tr className="text-xs font-semibold leading-tight text-white"><td className="bg-stone-100" />{TYPES.map(({ type, head }) => <th key={type} scope="col" className={'px-0.5 py-1.5 font-semibold ' + head}>{HEADS[type]}</th>)}<th scope="col" className="bg-stone-700 font-semibold">Tổng</th></tr></thead>
            <tbody>
                <tr><th scope="row" className={left}>Điểm cả phần</th>{TYPES.map(({ type }) => <td key={type} className={cell}>{priceShown(type) === undefined ? <span className="font-bold tabular-nums">{vn(partScore(plan, type, mixed))}</span> : box('diem', type, 'Điểm cả phần', partScore(plan, type, mixed), FIXED_POINTS[type] ?? (type === 'written' ? 0.5 : 0.25))}</td>)}
                    <td className={'whitespace-nowrap leading-none tabular-nums ' + (gap ? 'text-amber-800' : 'text-emerald-800')}><strong className="block text-base leading-tight sm:text-lg">{vn(total)}</strong><span className="text-xs">trên {vn(scale)}</span></td></tr>
                <tr><th scope="row" className={left}>Số câu</th>{TYPES.map(({ type }) => <td key={type} className={cell}>{box('cau', type, 'Số câu', plan.wanted[type], 1)}</td>)}<td className="text-base font-bold tabular-nums sm:text-lg">{questions}</td></tr>
                <tr className="border-t border-stone-200 bg-stone-50"><th scope="row" className={left}>Điểm mỗi câu</th>{TYPES.map(({ type }) => <td key={type} className={cell}>{FIXED_POINTS[type] !== undefined ? <span className="block text-sm leading-tight tabular-nums text-stone-700" title="Dạng này có thang chấm riêng nên điểm mỗi câu cố định">{vn(FIXED_POINTS[type]!)}<span className="block text-[11px] text-stone-600">cố định</span></span> : box('gia', type, 'Điểm mỗi câu', priceShown(type), type === 'written' ? 0.25 : 0.05)}</td>)}<td /></tr>
            </tbody>
        </table>
        {ask ? <div className="border-t border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status"><p><strong>{ask.why}</strong>{ask.options.length ? ' Chọn một cách:' : ' Nhập số khác giúp nhé.'}</p>
            {ask.options.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{ask.options.map(option => <button key={JSON.stringify(option)} type="button" className={button + ' !px-3'} onClick={() => onPlan(option, ask.type)}>{ask.type === 'written' ? option.wanted.written + ' câu, mỗi câu ' + vn(essayPrice(option.points)) + ' điểm' : vn(partScore(option, ask.type, mixed)) + ' điểm, ' + option.wanted[ask.type] + ' câu'}</button>)}</div>}</div>
            : gap !== 0 && <div className="border-t border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status"><p><strong>{gap > 0 ? 'Còn thiếu ' + vn(gap) : 'Đang dư ' + vn(-gap)} điểm.</strong> {fixes.length ? 'Bấm để đổi số câu cho đủ:' : 'Sửa điểm hoặc số câu ở trên cho đủ.'}</p>
                {fixes.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{fixes.map(fix => <button key={fix.type} type="button" className={button + ' !px-3'} onClick={() => onPlan({ ...plan, wanted: { ...plan.wanted, [fix.type]: fix.count + fix.by } }, fix.type)}>{fix.by > 0 ? <Plus aria-hidden="true" className="size-4" /> : <Minus aria-hidden="true" className="size-4" />}{Math.abs(fix.by)} câu {typeOf(fix.type).name}</button>)}</div>}</div>}
        {long.length > 0 && <div className="border-t border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status"><p><strong>Câu {long.map(({ number }) => number).join(', ')} phần Tự luận chưa xuống {[...new Set(long.map(({ target }) => vn(target)))].join('; ')} điểm được,</strong> đang là {[...new Set(long.map(({ total }) => vn(total)))].join('; ')} điểm vì có nhiều bước chấm. Bỏ bớt ý trong câu là được.</p>
            <div className="mt-1.5 flex flex-wrap gap-2">{long.map(({ id, number }) => <button key={id} type="button" className={button + ' !px-3'} onClick={() => onQuestion(id)}>Tới câu {number}</button>)}</div></div>}
    </section>;
}

export function MatrixPane({ bank, exam, chosen, lessons, onLesson, sel, onSelect, wanted, auto, setAuto, onPlan, onCell, onQuestion, onAdd, points, setPoints, scale, setScale, outcomes, ratioOn, setRatioOn, ratio, setRatio, duration, setDuration, onMake, onFrame, onEmpty }: {
    bank: Bank; exam: Exam; chosen: readonly string[]; lessons: readonly number[]; onLesson: (lesson: number, on: boolean) => void;
    sel?: Sel; onSelect: (sel?: Sel) => void; wanted: Wanted; auto: boolean; setAuto: (value: boolean) => void; onPlan: (plan: Plan, edited?: QType) => void; onCell: (lesson: number, col: string, count: number) => void; onQuestion: (id: string) => void; onAdd: (sel: Sel) => void;
    points: Points; setPoints: (points: Points) => void; scale: number; setScale: (value: number) => void; outcomes: Record<string, string>;
    ratioOn: boolean; setRatioOn: (value: boolean) => void; ratio: Ratio; setRatio: (value: Ratio) => void; duration: number; setDuration: (value: number) => void;
    onMake: () => void; onFrame: () => void; onEmpty: () => void;
}) {
    const { doc, counts } = exam;
    const total = doc.totalScore;
    const table = useRef<HTMLTableElement>(null);
    const first = useRef(true);
    useEffect(() => {
        if (first.current) { first.current = false; return; }
        if (sel?.id) table.current?.querySelector('[data-lesson="' + sel.lesson + '"]')?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }, [sel?.id]);
    const inCol = (key: string) => LESSONS.reduce((sum, lesson) => sum + (counts[lesson.id + '|' + key] ?? 0), 0);
    const plan: Plan = { wanted, points, own: exam.own }, mixed = COLS.filter(col => col.type === 'trac_nghiem').reduce((sum, col) => sum + inCol(col.key) * pointOf(col, points), 0);
    const shared = Object.fromEntries(TYPES.map(({ type }) => [type, COLS.filter(col => col.type === type).reduce((sum, col) => sum + inCol(col.key), 0)])) as Wanted;
    const missing = TYPES.reduce((sum, { type }) => sum + Math.max(0, wanted[type] - shared[type]), 0), over = TYPES.filter(({ type }) => shared[type] > wanted[type]).map(({ type, name }) => (shared[type] - wanted[type]) + ' câu ' + name).join(', ');
    const inCell = sel ? exam.items.filter(item => { const candidate = bank.byId.get(item.id)!; return candidate.lesson === sel.lesson && candidate.col === sel.col; }) : [];
    const line = 'border-b border-r border-stone-200 ';
    const side = 'grid size-10 shrink-0 place-items-center text-stone-800 hover:bg-amber-100 disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-800';

    return <div className="space-y-3">
        <Structure plan={plan} mixed={mixed} scale={scale} auto={auto} setAuto={setAuto} onPlan={onPlan} onQuestion={onQuestion}
            long={exam.items.flatMap(item => { const essay = exam.essays.get(item.id); return essay?.short ? [{ id: item.id, number: exam.numbers.get(item.id), total: essay.total, target: essay.target }] : []; })} />
        <section className={card + ' overflow-hidden'} aria-labelledby="mt-ten">
            <div className="px-3 pb-2.5 pt-3"><h2 id="mt-ten" className="text-base font-bold">2. Ma trận</h2>
                <p className="text-sm text-stone-700" role="status">{!missing && !over ? (exam.items.length ? <strong className="text-emerald-800">Đã chia đủ {exam.items.length} câu.</strong> : 'Nhập số câu ở bảng 1 trước.')
                    : <>{isTouch() ? 'Bấm vào ô rồi bấm dấu cộng. ' : 'Bấm vào ô rồi gõ số câu. '}{missing > 0 && <strong className="text-amber-800">Còn {missing} câu chưa chia. </strong>}{over && <strong className="text-red-700">Đang dư {over}.</strong>}</>}</p></div>
            <div className="flex min-h-14 items-center justify-between gap-3 border-t border-stone-200 bg-amber-50 px-3 py-1.5">
                {sel ? <><strong className="min-w-0 text-sm leading-snug">{cellName(sel.lesson, sel.col)}</strong>
                    <span className="flex shrink-0 items-center overflow-hidden rounded-lg border border-amber-600 bg-white">
                        <button type="button" className={side} aria-label={'Bớt câu: ' + cellName(sel.lesson, sel.col)} disabled={!inCell.length} onClick={() => onCell(sel.lesson, sel.col, inCell.length - 1)}><Minus aria-hidden="true" className="size-4" /></button>
                        <output className="w-14 text-center text-sm font-bold tabular-nums">{inCell.length} câu</output>
                        <button type="button" className={side} aria-label={'Thêm câu: ' + cellName(sel.lesson, sel.col)} disabled={inCell.length >= MAX_COUNT} onClick={() => onCell(sel.lesson, sel.col, inCell.length + 1)}><Plus aria-hidden="true" className="size-4" /></button></span></>
                    : <span className="text-sm text-stone-700">Chưa chọn ô nào</span>}</div>
            <table ref={table} className="w-full table-fixed border-separate border-spacing-0 border-t border-stone-200 text-center text-sm">
                <colgroup><col className="w-[31%]" />{COLS.map(col => <col key={col.key} />)}</colgroup>
                <thead><tr><th rowSpan={2} className={line + 'bg-stone-100 px-2 text-left align-middle text-xs font-semibold'}>Bài có trong đề</th>
                    {TYPES.map(({ type, head }) => <th key={type} colSpan={COLS.filter(col => col.type === type).length} className={line + 'px-0.5 py-1.5 text-xs font-semibold leading-tight text-white ' + head}>{HEADS[type]}</th>)}</tr>
                    <tr>{COLS.map(col => <th key={col.key} title={col.label} className={line + 'py-1 text-xs font-semibold ' + typeOf(col.type).band}>{SUBS[col.key]}</th>)}</tr>
                    <tr className="tabular-nums"><th scope="row" className={line + 'bg-stone-50 px-2 py-1 text-left text-xs font-semibold'}>Đã chia</th>{TYPES.map(({ type, name }) => <td key={type} colSpan={COLS.filter(col => col.type === type).length} aria-label={'Đã chia ' + shared[type] + ' trên ' + wanted[type] + ' câu ' + name}
                        className={line + 'py-1 text-sm font-bold ' + (shared[type] === wanted[type] ? 'bg-emerald-50 text-emerald-800' : shared[type] > wanted[type] ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>{shared[type]}/{wanted[type]}</td>)}</tr></thead>
                <tbody>{LESSONS.map(lesson => { const on = lessons.includes(lesson.id); return <tr key={lesson.id} data-lesson={lesson.id}>
                    <th scope="row" className={line + 'p-0 text-left font-normal ' + (sel?.lesson === lesson.id ? 'bg-amber-100' : '')}>
                        <label className="flex min-h-12 cursor-pointer items-center gap-2 px-2 py-1 hover:bg-stone-100" title={lesson.name}>
                            <input type="checkbox" className="size-[18px] shrink-0 accent-amber-800" checked={on} aria-label={'Đưa ' + lesson.name + ' vào đề'} onChange={event => onLesson(lesson.id, event.target.checked)} />
                            <span className={'min-w-0 ' + (on ? '' : 'text-stone-500')}><span className="block text-sm font-bold leading-tight">{lesson.short}</span><span className="hidden text-xs leading-tight sm:line-clamp-2">{lesson.title}</span></span></label></th>
                    {COLS.map(col => { const value = counts[lesson.id + '|' + col.key] ?? 0; return <td key={col.key} className={line + 'p-0 ' + typeOf(col.type).body}>
                        {on || value ? <Cell label={cellName(lesson.id, col.key)} value={value} on={sel?.lesson === lesson.id && sel.col === col.key}
                            onSelect={() => onSelect({ lesson: lesson.id, col: col.key })} onCount={count => onCell(lesson.id, col.key, count)} /> : <span className="text-stone-400" aria-hidden="true">–</span>}</td>; })}</tr>; })}</tbody>
            </table>
            <div className="space-y-2 border-t border-stone-200 px-3 py-3">
                <div className="flex h-3 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">{[1, 2, 3].map(level => <span key={level} className={LEVEL_COLORS[level]} style={{ width: (total ? doc.levelScores[level] / total * 100 : 0) + '%' }} />)}</div>
                <ul className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-[13px]">{[1, 2, 3].map(level => <li key={level} className="flex items-center gap-1.5"><span className={'size-2.5 rounded-sm ' + LEVEL_COLORS[level]} aria-hidden="true" />{LEVEL_NAMES[level]} <strong className="tabular-nums">{vn(total ? doc.levelScores[level] / total * 100 : 0, 1)}%</strong></li>)}</ul>
            </div>
        </section>

        <section className={card + ' p-3'} aria-live="polite" aria-labelledby="mt-o">
            {sel ? <><div className="flex items-start justify-between gap-2"><h3 id="mt-o" className="pt-1 text-sm font-bold">{cellName(sel.lesson, sel.col)}</h3>
                <button type="button" aria-label="Bỏ chọn ô" className="-mr-1 -mt-0.5 grid size-9 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-stone-100" onClick={() => onSelect(undefined)}><X aria-hidden="true" className="size-4" /></button></div>
                {inCell.length ? <ul className="mt-1 flex flex-col gap-1 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:gap-1.5">{inCell.map(item => { const goals = goalsOf(exam.byId.get(item.id)!, outcomes); return <li key={item.id}>
                    <button type="button" title={'Tới câu này trong đề. Yêu cầu cần đạt: ' + (goals[0]?.text ?? '')} onClick={() => onQuestion(item.id)} className={'flex min-h-10 w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] leading-snug hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-800 min-[900px]:items-center ' + (sel.id === item.id ? 'bg-amber-200' : 'bg-stone-100')}>
                        <strong className="shrink-0 whitespace-nowrap text-sm text-amber-900">Câu {exam.numbers.get(item.id)}</strong><span className="line-clamp-3 min-[900px]:hidden">{goals[0]?.text}{goals.length > 1 ? ' (và ' + (goals.length - 1) + ' yêu cầu khác)' : ''}</span></button></li>; })}</ul>
                    : <p className="mt-1 text-sm text-stone-700">Ô này chưa có câu nào. Bấm dấu cộng để web lấy một câu.</p>}
                <button type="button" className={button + ' mt-2 w-full'} onClick={() => onAdd(sel)}><Plus aria-hidden="true" className="size-4" />Tự chọn câu để thêm vào ô này</button></>
                : <p id="mt-o" className="text-sm text-stone-700">Chưa chọn ô nào. Bấm một ô trong ma trận, hoặc bấm một câu trong đề.</p>}
        </section>

        <More count={TYPES.reduce((sum, { type }) => sum + wanted[type], 0)} chosen={chosen} points={points} setPoints={setPoints} scale={scale} setScale={setScale} ratioOn={ratioOn} setRatioOn={setRatioOn} ratio={ratio} setRatio={setRatio} duration={duration} setDuration={setDuration} onMake={onMake} onFrame={onFrame} onEmpty={onEmpty} />
    </div>;
}

/** Các chức năng ít dùng hơn: đặt lại số câu cả đề, tỉ lệ mức độ, điểm mỗi câu. */
function More({ count, chosen, points, setPoints, scale, setScale, ratioOn, setRatioOn, ratio, setRatio, duration, setDuration, onMake, onFrame, onEmpty }: {
    count: number; chosen: readonly string[]; points: Points; setPoints: (points: Points) => void; scale: number; setScale: (value: number) => void;
    ratioOn: boolean; setRatioOn: (value: boolean) => void; ratio: Ratio; setRatio: (value: Ratio) => void; duration: number; setDuration: (value: number) => void;
    onMake: () => void; onFrame: () => void; onEmpty: () => void;
}) {
    const setLevel = (index: 0 | 1, value: number) => { const next: Ratio = [...ratio]; next[index] = Math.min(100 - ratio[index ? 0 : 1], value); next[2] = 100 - next[0] - next[1]; setRatio(next); };
    const row = 'flex items-center justify-between gap-3 text-sm';
    return <details className={card + ' group'}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center px-3 text-sm font-bold [&::-webkit-details-marker]:hidden">Tùy chỉnh thêm <span className="ml-2 mr-auto font-normal text-stone-600">không bắt buộc</span><ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" /></summary>
        <div className="space-y-4 border-t border-stone-200 p-3">
            <div className="space-y-2.5"><h3 className="text-sm font-bold">Nhờ web chia giúp</h3>
                <p className="text-xs text-stone-600">Web chỉ chia câu vào ma trận khi bấm nút này. Các câu đang có trong ma trận sẽ được thay.</p>
                <Toggle checked={ratioOn} onChange={setRatioOn} label="Theo tỉ lệ mức độ" hint={ratioOn ? 'Muốn bao nhiêu thì đặt bấy nhiêu, web chọn câu cho sát nhất.' : 'Đang tắt: web không theo tỉ lệ nào.'} />
                {ratioOn && <>{([0, 1] as const).map(index => <div key={index} className={row}><span><span className={'mr-2 inline-block size-2.5 rounded-sm ' + LEVEL_COLORS[index + 1]} aria-hidden="true" />{LEVEL_NAMES[index + 1]}</span><Stepper label={'Tỉ lệ ' + LEVEL_NAMES[index + 1] + ' (%)'} value={ratio[index]} step={5} max={100 - ratio[index ? 0 : 1]} suffix="%" onChange={value => setLevel(index, value)} /></div>)}
                    <div className={row}><span><span className={'mr-2 inline-block size-2.5 rounded-sm ' + LEVEL_COLORS[3]} aria-hidden="true" />{LEVEL_NAMES[3]} (phần còn lại)</span><strong className="tabular-nums">{ratio[2]}%</strong></div></>}
                <button type="button" className={primary + ' w-full'} disabled={!count} onClick={onMake}><Shuffle aria-hidden="true" className="size-4" />Chia giúp {count} câu</button>
                <button type="button" className={button + ' w-full'} onClick={onFrame}><Wand2 aria-hidden="true" className="size-4" />Đưa bảng 1 về khung mẫu 12 – 2 – 4 – 2</button>
                <button type="button" className={button + ' w-full'} disabled={!chosen.length} onClick={onEmpty}><RotateCcw aria-hidden="true" className="size-4" />Xóa hết câu trong ma trận</button>
                <p className="text-xs text-stone-600">Khung mẫu lấy điểm từng phần (3 – 2 – 2 – 3) và mức độ (40 – 30 – 30) theo phụ lục tham khảo của Công văn 7991. Sửa số nào cũng được.</p></div>
            <div className="space-y-2.5 border-t border-stone-200 pt-3"><h3 className="text-sm font-bold">Điểm và thời gian</h3>
                {COLS.filter(col => col.type === 'trac_nghiem').map(col => <div key={col.key} className={row}><span>Trắc nghiệm, {col.label}</span><Stepper label={'Điểm mỗi câu, Trắc nghiệm, ' + col.label} value={pointOf(col, points)} step={0.25} min={0.05} max={10} onChange={value => setPoints({ ...points, [col.key]: value })} /></div>)}
                <p className="text-xs text-stone-600">Chỉ dùng khi muốn câu trắc nghiệm mỗi mức một điểm khác nhau.</p>
                <div className={row}><span>Thang điểm</span><Stepper label="Thang điểm" value={scale} min={1} max={100} onChange={setScale} /></div>
                <div className={row}><span>Thời gian (phút)</span><Stepper label="Thời gian làm bài (phút)" value={duration} step={5} min={5} max={180} onChange={setDuration} /></div></div>
        </div>
    </details>;
}
