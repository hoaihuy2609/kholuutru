import { Fragment, useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, CircleCheck, ListChecks, Minus, PenLine, Plus, Shuffle, SlidersHorizontal, TextCursorInput, Trash2, Wand2, X } from 'lucide-react';
import { cellName, CHAPTERS, COLS, countGaps, editPlan, essayPrice, LESSONS, LEVEL_NAMES, levelShare, MAX_COUNT, partScore, planTotal, pointOf, priceOf, TYPES, typeOf, type Bank, type Exam, type Plan, type PlanField, type Points, type QType, type Ratio, type Sel, type Wanted } from '../../src/utils/onePageExam';
import { button, field, Modal, primary, Stepper, Toggle, vn } from '../onePageExam/controls';

export const FRAME = { wanted: { trac_nghiem: 12, dung_sai: 2, tu_luan: 4, written: 2 } as Wanted, ratio: [40, 30, 30] as Ratio, duration: 45,
    points: { 'trac_nghiem:1': 0.25, 'trac_nghiem:2': 0.25, 'trac_nghiem:3': 0.25, 'tu_luan:3': 0.5, 'written:0': 1.5 } as Points };
const LEVEL_COLORS = ['', 'bg-amber-300', 'bg-amber-500', 'bg-amber-800'];
const HEADS: Record<QType, string> = { trac_nghiem: 'Trắc nghiệm', dung_sai: 'Đúng/Sai', tu_luan: 'Trả lời ngắn', written: 'Tự luận' };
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

/** Nút thùng rác ở đầu mỗi bảng. Hỏi lại một câu rồi mới xóa, vì trên điện thoại không có đường lùi. */
function Wipe({ label, ask, note, yes, disabled, onWipe }: { label: string; ask: string; note: string; yes: string; disabled: boolean; onWipe: () => void }) {
    const [asking, setAsking] = useState(false);
    return <>
        <button type="button" className="wipe" aria-label={label} title={label} disabled={disabled} onClick={() => setAsking(true)}><Trash2 aria-hidden="true" size={16} /></button>
        {asking && <Modal title={ask} onClose={() => setAsking(false)} footer={<><button type="button" className={button} onClick={() => setAsking(false)}>Không</button><button type="button" className={primary} onClick={() => { setAsking(false); onWipe(); }}>{yes}</button></>}>
            <p className="text-sm text-stone-700">{note}</p></Modal>}
    </>;
}

/** Bảng đầu tiên: giáo viên định điểm từng phần và số câu. Bật tự cân mà bảng đã đủ điểm (`live`) thì sửa một dạng, Trắc nghiệm hoặc Trả lời ngắn tự bù cho khỏi lệch; chưa đủ thì để yên. */
function Structure({ plan, mixed, scale, auto, live, setAuto, onPlan, onZero }: { plan: Plan; mixed: number; scale: number; auto: boolean; live: boolean; setAuto: (value: boolean) => void; onPlan: (plan: Plan, edited?: QType) => void; onZero: () => void }) {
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
    const essays = partScore(plan, 'written', mixed) * 4, odd = live && Math.abs(essays - Math.round(essays)) > 1e-6;
    const edit = (field: PlanField, type: QType, value: number) => {
        const result = editPlan(plan, field, type, value, live, scale, mixed);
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
    const [expanded,expand] = useState(true);
    const icons={trac_nghiem:ListChecks,dung_sai:CircleCheck,tu_luan:TextCursorInput,written:PenLine};
    return <section className="structure" aria-labelledby="mt-cau">
      <div className="secTitle">
        <h2 id="mt-cau"><button type="button" onClick={()=>expand(!expanded)} aria-expanded={expanded}>Số câu và điểm<ChevronDown size={17}/></button></h2>
        <div className="autoExplain" title={auto?'Bảng đã đủ ' + vn(scale) + ' điểm mà sửa một dạng thì Trắc nghiệm hoặc Trả lời ngắn tự bù cho khỏi lệch. Chưa đủ thì web để yên.':"Nhập cả số câu và điểm để xem phần thiếu hoặc dư."}><Toggle checked={auto} onChange={setAuto} label={'Tự cân đủ ' + vn(scale) + ' điểm'}/></div>
        <Wipe label="Đưa số câu về 0" ask="Đưa số câu về 0?" note="Câu trong ma trận vẫn giữ nguyên." yes="Đưa về 0" disabled={!questions} onWipe={onZero} />
      </div>
      {expanded && <table className="points">
       <colgroup><col style={{width:'37%'}}/><col style={{width:'18%'}}/><col style={{width:'22%'}}/><col style={{width:'23%'}}/></colgroup>
       <thead><tr><th>Dạng câu</th><th>Số câu</th><th>Điểm/câu</th><th>Điểm phần</th></tr></thead>
       <tbody>{TYPES.map(({type})=>{
        const Icon=icons[type];
        return <tr key={type}>
          <th scope="row"><span><Icon size={16} strokeWidth={1.8}/>{HEADS[type]}</span></th>
          <td>{box('cau',type,'Số câu',plan.wanted[type],1)}</td>
          <td>{box('gia',type,'Điểm mỗi câu',priceShown(type),type==='written'||type==='dung_sai'?.25:.05)}</td>
          <td>{priceShown(type)===undefined?vn(partScore(plan,type,mixed)):box('diem',type,'Điểm cả phần',partScore(plan,type,mixed),type==='written'||type==='dung_sai'?.5:.25)}</td>
        </tr>})}</tbody>
      </table>}
      <div className={'sum '+(gap?'mismatch':'')}><span>Tổng</span><strong>{questions} câu</strong><span/><strong>{vn(total)} điểm</strong></div>
        {ask ? <div className="border-t border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status"><p><strong>{ask.why}</strong>{ask.options.length ? ' Chọn một cách:' : ' Nhập số khác giúp nhé.'}</p>
            {ask.options.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{ask.options.map(option => <button key={JSON.stringify(option)} type="button" className={button + ' !px-3'} onClick={() => onPlan(option, ask.type)}>{ask.type === 'written' ? option.wanted.written + ' câu, mỗi câu ' + vn(essayPrice(option.points)) + ' điểm' : vn(partScore(option, ask.type, mixed)) + ' điểm, ' + option.wanted[ask.type] + ' câu'}</button>)}</div>}</div>
            : gap !== 0 && <div className="border-t border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950" role="status"><p><strong>{gap > 0 ? 'Còn thiếu ' + vn(gap) : 'Đang dư ' + vn(-gap)} điểm.</strong> {fixes.length ? 'Bấm để đổi số câu cho đủ:' : (odd ? 'Điểm Tự luận đang lẻ nên Trắc nghiệm, Trả lời ngắn không bù khít được. ' : '') + 'Sửa điểm hoặc số câu ở trên cho đủ.'}</p>
                {fixes.length > 0 && <div className="mt-1.5 flex flex-wrap gap-2">{fixes.map(fix => <button key={fix.type} type="button" className={button + ' !px-3'} onClick={() => onPlan({ ...plan, wanted: { ...plan.wanted, [fix.type]: fix.count + fix.by } }, fix.type)}>{fix.by > 0 ? <Plus aria-hidden="true" className="size-4" /> : <Minus aria-hidden="true" className="size-4" />}{Math.abs(fix.by)} câu {typeOf(fix.type).name}</button>)}</div>}</div>}
    </section>;
}

export function MatrixPane({ bank, exam, chosen, lessons, onLesson, sel, onSelect, wanted, auto, live, setAuto, onPlan, onCell, onQuestion, onAdd, points, scale, ratioOn, setRatioOn, ratio, setRatio, onMake, onFrame, onEmpty, onZero }: {
    bank: Bank; exam: Exam; chosen: readonly string[]; lessons: readonly number[]; onLesson: (lessons: readonly number[], on: boolean, name?: string) => void;
    sel?: Sel; onSelect: (sel?: Sel) => void; wanted: Wanted; auto: boolean; /** Đang tự bù: bật tự cân và bảng đã đủ điểm. */ live: boolean; setAuto: (value: boolean) => void; onPlan: (plan: Plan, edited?: QType) => void; onCell: (lesson: number, col: string, count: number) => void; onQuestion: (id: string) => void; onAdd: (sel: Sel) => void;
    points: Points; scale: number;
    ratioOn: boolean; setRatioOn: (value: boolean) => void; ratio: Ratio; setRatio: (value: Ratio) => void;
    onMake: () => void; onFrame: () => void; /** Xóa hết câu trong ma trận. */ onEmpty: () => void; /** Đưa số câu cả bốn dạng về 0. */ onZero: () => void;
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
    const { missing, surplus } = countGaps(wanted, shared);
    const inCell = sel ? exam.items.filter(item => { const candidate = bank.byId.get(item.id)!; return candidate.lesson === sel.lesson && candidate.col === sel.col; }) : [];
    const line = 'border-b border-r border-stone-200 ';


    const selectedLabel = sel ? cellName(sel.lesson, sel.col) : '';
    const [showMatrix,show]=useState(true);
    useEffect(()=>{if(sel?.id)show(true)},[sel?.id]);
    const [openExtras,extras]=useState(false);
    /** Tỉ lệ mức độ đang có của ma trận. Mở khung Tùy chỉnh thêm thì khung hiện đúng tỉ lệ này. */
    const share = levelShare([1, 2, 3].map(level => doc.levelScores[level]));
    return <div className="board">
        <Structure plan={plan} mixed={mixed} scale={scale} auto={auto} live={live} setAuto={setAuto} onPlan={onPlan} onZero={onZero} />
        <section className="matrix" aria-labelledby="mt-ten">
          <div className="secTitle">
            <h2 id="mt-ten"><button onClick={()=>show(!showMatrix)} aria-expanded={showMatrix}>Ma trận<ChevronDown size={17}/></button></h2>
            <div className="status" role="status">
              {missing&&<span className="short"><AlertCircle size={15}/>Thiếu {missing}</span>}
              {surplus&&<span className="over"><AlertCircle size={15}/>Dư {surplus}</span>}
              {!surplus&&!missing&&<span className="enough"><CircleCheck size={15}/>{exam.items.length?'Đủ '+exam.items.length+'/'+exam.items.length+' câu':'Chưa có câu'}</span>}
            </div>
            <button className="tune" title="Tùy chỉnh thêm" aria-label="Tùy chỉnh thêm" onClick={()=>{if(share)setRatio(share);extras(true)}}><SlidersHorizontal size={17} aria-hidden="true"/>Tùy chỉnh thêm</button>
            <Wipe label="Xóa hết câu trong ma trận" ask={'Xóa hết ' + chosen.length + ' câu trong ma trận?'} note="Bảng số câu và điểm vẫn giữ nguyên." yes="Xóa hết" disabled={!chosen.length} onWipe={onEmpty} />
          </div>
          {showMatrix&&<>
            <section className="focusBox" aria-live="polite">
              <div className="focusHead" title={selectedLabel || undefined}>
                <strong>{selectedLabel || 'Chưa chọn ô'}</strong>
                <button type="button" className="clearCell" aria-label="Bỏ chọn ô" disabled={!sel} onClick={() => onSelect(undefined)}><X size={16} /></button>
              </div>
              <div className="jump">
                {sel ? <>
                  {inCell.length ? <div className="links" data-many={inCell.length > 4}>
                    {inCell.map(item => <button type="button" aria-pressed={sel.id === item.id} key={item.id}
                      aria-label={'Câu ' + exam.numbers.get(item.id)}
                      title={item.qText} onClick={() => onQuestion(item.id)}><span>Câu&nbsp;</span>{exam.numbers.get(item.id)}</button>)}
                  </div> : <span>Ô này chưa có câu.</span>}
                  <button type="button" className="addPick" title="Tự chọn câu để thêm vào ô này" onClick={() => onAdd(sel)}>
                    <Plus size={15} />Tự chọn câu
                  </button>
                </> : <span>Chọn một ô trong bảng hoặc một câu trên đề để chỉnh sửa.</span>}
              </div>
            </section>
            <table ref={table} className="w-full table-fixed border-separate border-spacing-0 border-t border-stone-200 text-center text-sm">
                <colgroup><col className="w-[31%]" />{COLS.map(col => <col key={col.key} />)}</colgroup>
                <thead><tr><th rowSpan={2} className={line + 'bg-stone-100 px-2 text-left align-middle text-xs font-semibold'}>Bài học</th>
                    {TYPES.map(({ type, head }) => <th key={type} colSpan={COLS.filter(col => col.type === type).length} className={line + 'px-0.5 py-1.5 text-xs font-semibold leading-tight text-white ' + head}>{type==='dung_sai'?<>Đúng/<br/>Sai</>:HEADS[type]}</th>)}</tr>
                    <tr>{COLS.map(col => <th key={col.key} title={col.label} data-current={col.key===sel?.col} className={line + 'py-1 text-xs font-semibold ' + typeOf(col.type).band}>{SUBS[col.key]}</th>)}</tr>
</thead>
                <tbody>{CHAPTERS.map(chapter => { const own = LESSONS.filter(lesson => lesson.chapter === chapter), used = own.filter(lesson => lessons.includes(lesson.id)); return <Fragment key={chapter.id}>
                    {CHAPTERS.length > 1 && <tr className="chapterRow"><th scope="rowgroup" colSpan={COLS.length + 1} className={line + 'p-0 text-left'}>
                        <label className="flex cursor-pointer items-center">
                            <input type="checkbox" className="shrink-0" checked={used.length === own.length} ref={box => { if (box) box.indeterminate = used.length > 0 && used.length < own.length; }}
                                aria-label={'Đưa cả ' + chapter.title + ' vào đề'} onChange={event => onLesson(own.map(lesson => lesson.id), event.target.checked, chapter.title.split('.')[0])} />{chapter.title}</label></th></tr>}
                    {own.map(lesson => { const on = lessons.includes(lesson.id); return <tr key={lesson.id} data-lesson={lesson.id} data-active={sel?.lesson===lesson.id}>
                    <th scope="row" className={line + 'p-0 text-left font-normal ' + (sel?.lesson === lesson.id ? 'bg-amber-100' : '')}>
                        <label className="flex min-h-12 cursor-pointer items-center gap-2 px-2 py-1 hover:bg-stone-100" title={lesson.name}>
                            <input type="checkbox" className="size-[18px] shrink-0 accent-amber-800" checked={on} aria-label={'Đưa ' + lesson.name + ' vào đề'} onChange={event => onLesson([lesson.id], event.target.checked)} />
                            <span className={'min-w-0 ' + (on ? '' : 'text-stone-500')}><span className="block text-sm font-bold leading-tight">{lesson.short}</span><span className="hidden text-xs leading-tight sm:line-clamp-2">{lesson.title}</span></span></label></th>
                    {COLS.map(col => { const value = counts[lesson.id + '|' + col.key] ?? 0; return <td key={col.key} data-current={col.key===sel?.col} className={line + 'p-0 ' + typeOf(col.type).body}>
                        {on || value ? <Cell label={cellName(lesson.id, col.key)} value={value} on={sel?.lesson === lesson.id && sel.col === col.key}
                            onSelect={() => onSelect({ lesson: lesson.id, col: col.key })} onCount={count => onCell(lesson.id, col.key, count)} /> : <span className="text-stone-400" aria-hidden="true">–</span>}</td>; })}</tr>; })}</Fragment>; })}</tbody>
            <tfoot>                    <tr className="tabular-nums"><th scope="row" className={line + 'bg-stone-50 px-2 py-1 text-left text-xs font-semibold'}>Đã chia</th>{TYPES.map(({ type, name }) => <td key={type} colSpan={COLS.filter(col => col.type === type).length} aria-label={'Đã chia ' + shared[type] + ' trên ' + wanted[type] + ' câu ' + name}
                        title={shared[type]===wanted[type]?'Đủ câu':shared[type]>wanted[type]?'Dư '+(shared[type]-wanted[type])+' câu':'Thiếu '+(wanted[type]-shared[type])+' câu'} className={line + 'py-1 text-sm font-bold ' + (shared[type] === wanted[type] ? 'bg-emerald-50 text-emerald-800' : shared[type] > wanted[type] ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>{shared[type]}/{wanted[type]}</td>)}</tr></tfoot></table>
            <div className="distribution">
              <div className="track" aria-hidden="true">{[1,2,3].map(level=><div key={level} style={{width:(total?doc.levelScores[level]/total*100:0)+'%'}}/>)}</div>
              <ul>{[1,2,3].map(level=><li key={level}><span/>{LEVEL_NAMES[level]} <b>{vn(share?.[level-1]??0,1)}%</b></li>)}</ul>
            </div>
          </>}
        </section>
        {openExtras&&<Modal title="Tùy chỉnh thêm" onClose={()=>extras(false)}>
        <More count={TYPES.reduce((sum, { type }) => sum + wanted[type], 0)} ratioOn={ratioOn} setRatioOn={setRatioOn} ratio={ratio} setRatio={setRatio} onMake={()=>{onMake();extras(false)}} onFrame={onFrame} filled={!!share} /></Modal>}
    </div>;
}

/** Các chức năng ít dùng hơn: tỉ lệ mức độ, chia giúp, đặt lại số câu. */
function More({ count, filled, ratioOn, setRatioOn, ratio, setRatio, onMake, onFrame }: {
    count: number; /** Ma trận đang có câu. */ filled: boolean;
    ratioOn: boolean; setRatioOn: (value: boolean) => void; ratio: Ratio; setRatio: (value: Ratio) => void;
    onMake: () => void; onFrame: () => void;
}) {
    const setLevel = (index: 0 | 1, value: number) => { const next: Ratio = [...ratio]; next[index] = Math.min(100 - ratio[index ? 0 : 1], value); next[2] = Math.round((100 - next[0] - next[1]) * 10) / 10; setRatio(next); };
    const row = 'flex items-center justify-between gap-3 text-sm';
    return <>
        <div className="space-y-4 border-t border-stone-200 p-3">
            <div className="space-y-2.5"><h3 className="text-sm font-bold">Nhờ web chia giúp</h3>
                <p className="text-xs text-stone-600">Web chỉ chia câu vào ma trận khi bấm nút này. Các câu đang có trong ma trận sẽ được thay.</p>
                <Toggle checked={ratioOn} onChange={setRatioOn} label="Theo tỉ lệ mức độ" hint={ratioOn ? filled ? 'Đây là tỉ lệ đang có của ma trận. Đổi số rồi bấm Chia giúp.' : 'Muốn bao nhiêu thì đặt bấy nhiêu.' : 'Đang tắt: web không theo tỉ lệ nào.'} />
                {ratioOn && <>{([0, 1] as const).map(index => <div key={index} className={row}><span><span className={'mr-2 inline-block size-2.5 rounded-sm ' + LEVEL_COLORS[index + 1]} aria-hidden="true" />{LEVEL_NAMES[index + 1]}</span><Stepper label={'Tỉ lệ ' + LEVEL_NAMES[index + 1] + ' (%)'} value={ratio[index]} step={5} digits={1} max={Math.round((100 - ratio[index ? 0 : 1]) * 10) / 10} suffix="%" onChange={value => setLevel(index, value)} /></div>)}
                    <div className={row}><span><span className={'mr-2 inline-block size-2.5 rounded-sm ' + LEVEL_COLORS[3]} aria-hidden="true" />{LEVEL_NAMES[3]} (phần còn lại)</span><strong className="tabular-nums">{vn(ratio[2])}%</strong></div></>}
                <button type="button" className={primary + ' w-full'} disabled={!count} onClick={onMake}><Shuffle aria-hidden="true" className="size-4" />Chia giúp {count} câu</button>
                <button type="button" className={button + ' w-full'} onClick={onFrame}><Wand2 aria-hidden="true" className="size-4" />Đưa bảng điểm về khung mẫu 12 – 2 – 4 – 2</button>
                <p className="text-xs text-stone-600">Khung mẫu lấy điểm từng phần (3 – 2 – 2 – 3) và mức độ (40 – 30 – 30) theo phụ lục tham khảo của Công văn 7991. Sửa số nào cũng được.</p></div>
        </div>
    </>;
}
