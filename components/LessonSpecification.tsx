import { useId, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { SelectedQuestionItem } from '../src/services/examLatexService';
import { PHYSICS_10_CURRICULUM_SOURCE } from '../src/data/physics10Curriculum';
import { competency, competencyLabel } from '../src/data/competencies';
import { LESSON_LINES, type LessonLine } from '../src/data/lessonLines';
import { COGNITIVE_LEVELS, hasParts, questionLevels } from '../src/utils/cognitiveLevels';
import { statementCounts, statementCountsLabel, type MatrixAllocation } from '../src/utils/matrixPlan';
import { LESSON_TYPE_LABELS, lessonIssues, lessonPool, lessonSelections, lessonStatus, lessonTotals, lessonUnits, suggestLessons,
    type LessonPool, type LessonTopic, type LessonType, type LessonUnit, type WholeType } from '../src/utils/lessonSpec';
import type { MatrixCandidate } from './ExamMatrixBuilder';
import { MatrixDialog, MatrixQuestionCard, MatrixSolutionDialog } from './MatrixQuestionCard';
import MatrixExportDialog from './MatrixExportDialog';

const button = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-sm font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50';
const primary = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-amber-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50';
const LEVELS = [1, 2, 3] as const;
const levelTab = ['', 'aria-pressed:border-sky-600 aria-pressed:bg-sky-50 aria-pressed:text-sky-950',
    'aria-pressed:border-amber-600 aria-pressed:bg-amber-50 aria-pressed:text-amber-950',
    'aria-pressed:border-rose-600 aria-pressed:bg-rose-50 aria-pressed:text-rose-950'];
const codeColor: Record<LessonType, string> = { trac_nghiem: 'bg-blue-50 text-blue-900', dung_sai: 'bg-violet-50 text-violet-900', tu_luan: 'bg-amber-50 text-amber-950', written: 'bg-emerald-50 text-emerald-950' };

/** Mở chọn câu cho một dòng YCCĐ (hoặc các câu chưa khớp dòng nào, line = undefined) của một bài, ở một mức; hoặc mục Đúng/Sai, Trả lời ngắn, Tự luận của bài. */
type Open = { topic: LessonTopic; level: number; line?: LessonLine } | { topic: LessonTopic; kind: 'dung_sai' | 'tu_luan' | 'written' };

export default function LessonSpecification({ allocations, topics, candidates, onCompose, compact = false, scale }: {
    allocations: MatrixAllocation[];
    topics: LessonTopic[];
    candidates: MatrixCandidate[];
    onCompose: (questions: SelectedQuestionItem[]) => void;
    /** Gọn: ẩn phần giới thiệu, các bước, tiến độ và ghi chú; chỉ giữ nút gợi ý và xóa. */
    compact?: boolean;
    /** Thang điểm đặt trên ma trận. */
    scale?: number;
}) {
    const id = useId();
    const chapterIds = useMemo(() => [...new Set(topics.map(topic => topic.chapterId))], [topics]);
    const pool = useMemo(() => lessonPool(candidates, chapterIds), [candidates, chapterIds]);
    const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
    const [note, setNote] = useState('');
    const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(topics.slice(0, 1).map(topic => topic.key)));
    const [levels, setLevels] = useState<Record<string, number>>({});
    /** Bài đang mở phần trắc nghiệm (mặc định thu gọn). */
    const [choiceOpen, setChoiceOpen] = useState<ReadonlySet<string>>(() => new Set());
    const [open, setOpen] = useState<Open>();
    const byId = pool.byId;
    const issues = lessonIssues(topics, chosen, byId);
    const { selections, codes } = lessonSelections(allocations, topics, chosen, byId);
    const needOf = (topic: LessonTopic, type: LessonType) => type === 'dung_sai' || type === 'written' ? topic.whole[type] : topic.need[type].reduce((a, b) => a + b, 0);
    const types = (['trac_nghiem', 'dung_sai', 'tu_luan', 'written'] as const).filter(type => topics.some(topic => needOf(topic, type)));
    const unassigned = candidates.filter(candidate => candidate.chapterId && chapterIds.includes(candidate.chapterId) && !byId.has(candidate.item.id)).length;
    const code = (candidate: MatrixCandidate) => codes.get(candidate.item.id);

    const parts = types.map(type => ({ type, need: topics.reduce((sum, topic) => sum + needOf(topic, type), 0),
        done: [...chosen].filter(questionId => byId.get(questionId)?.item.type === type).length }));

    function suggest() {
        const next = suggestLessons(topics, pool);
        setChosen(next.chosen);
        setNote(next.notes.length ? next.notes.join(' ') : 'Đã chọn đủ câu theo ma trận. Giáo viên rà lại từng dòng trước khi xuất.');
    }

    function toggle(questionId: string) {
        setChosen(previous => {
            const next = new Set(previous);
            if (next.has(questionId)) next.delete(questionId); else next.add(questionId);
            return next;
        });
    }

    return (
        <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4 sm:p-5" aria-labelledby={id} data-tour="spec">
            {compact ? <h2 id={id} className="sr-only">Bản đặc tả theo bài</h2> : <header className="space-y-2">
                <h2 id={id} className="text-lg font-bold">Bản đặc tả theo bài</h2>
                <p className="max-w-3xl text-sm text-stone-600">Mỗi bài có yêu cầu cần đạt ở ba mức. Câu nào thuộc mức nào thì nằm ở mức đó. Trắc nghiệm: bấm vào bài, chọn mức, rồi bấm "Chọn câu" ở dòng yêu cầu. Đúng/Sai, Trả lời ngắn và Tự luận chọn trong mục riêng ở cuối mỗi bài.</p>
                <ol className="flex flex-wrap gap-2 text-sm">
                    {['Mở bài và chọn mức', 'Chọn câu theo từng dòng yêu cầu', 'Xuất ma trận và bản đặc tả'].map((step, index) =>
                        <li key={step} className="inline-flex items-center gap-2 rounded-full border border-stone-200 px-3 py-1">
                            <span className="grid size-5 place-items-center rounded-full bg-amber-800 text-xs font-bold text-white">{index + 1}</span>{step}
                        </li>)}
                </ol>
            </header>}

            <div className={'flex flex-wrap items-center gap-3 ' + (compact ? 'justify-end' : 'justify-between rounded-xl bg-stone-50 p-3')}>
                {!compact && <ul className="flex flex-wrap gap-2" aria-label="Tiến độ chọn câu">
                    {parts.map(part => <li key={part.type} className={'rounded-full px-3 py-1 text-sm font-semibold tabular-nums '
                        + (part.done === part.need ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950')}>
                        {LESSON_TYPE_LABELS[part.type]} {part.done}/{part.need} câu</li>)}
                    <li className={'rounded-full px-3 py-1 text-sm font-semibold ' + (!chosen.size ? 'bg-stone-200 text-stone-700'
                        : issues.length ? 'bg-red-100 text-red-900' : 'bg-emerald-100 text-emerald-900')}>
                        {!chosen.size ? 'Chưa chọn câu' : issues.length ? issues.length + ' mục chưa khớp ma trận' : 'Đã khớp ma trận'}</li>
                </ul>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={primary} onClick={suggest} data-tour="suggest">Gợi ý chọn câu</button>
                    <button type="button" className={button} disabled={!chosen.size}
                        onClick={() => { setChosen(new Set()); setNote('Đã xóa. Mở từng bài để tự chọn câu.'); }}>Xóa để tự chọn</button>
                </div>
            </div>
            {note && <p className="text-sm text-stone-700" role="status">{note}</p>}

            <div className="space-y-3">
                {topics.map(topic => {
                    const status = lessonStatus(topic, chosen, byId);
                    const isOpen = expanded.has(topic.key);
                    const level = levels[topic.key] ?? (LEVELS.find(value => topic.need.trac_nghiem[value - 1]) ?? 1);
                    const panelId = id + '-' + topic.key;
                    return <section key={topic.key} className="overflow-hidden rounded-xl border border-stone-200">
                        <h3>
                            <button type="button" aria-expanded={isOpen} aria-controls={panelId}
                                className="grid min-h-12 w-full grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 px-4 py-2.5 text-left hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-amber-700 sm:grid-cols-[1.25rem_minmax(0,1fr)_auto]"
                                onClick={() => setExpanded(previous => {
                                    const next = new Set(previous);
                                    if (next.has(topic.key)) next.delete(topic.key); else next.add(topic.key);
                                    return next;
                                })}>
                                <ChevronDown aria-hidden="true" className={'size-4 text-stone-500 ' + (isOpen ? '' : '-rotate-90')} />
                                <span className="font-bold">{topic.lesson.name}</span>
                                <span className={'col-start-2 text-sm font-semibold sm:col-start-3 '
                                    + (!status.needed || !status.questions ? 'text-stone-500' : status.done ? 'text-emerald-800' : 'text-red-700')}>
                                    {!status.needed ? 'Không lấy câu' : !status.questions ? 'Chưa chọn · cần ' + status.needed + ' câu'
                                        : status.done ? 'Đủ ' + status.questions + ' câu'
                                        : [status.missing.length && 'Còn thiếu ' + status.missing.join(', '), status.over.length && 'Thừa ' + status.over.join(', ')].filter(Boolean).join(' · ')}
                                </span>
                            </button>
                        </h3>
                        <div id={panelId} hidden={!isOpen} className="border-t border-stone-200">
                            <ChoiceRow topic={topic} chosen={chosen} pool={pool} code={code} open={choiceOpen.has(topic.key)} panelId={panelId + '-tn'}
                                onToggle={() => setChoiceOpen(previous => {
                                    const next = new Set(previous);
                                    if (next.has(topic.key)) next.delete(topic.key); else next.add(topic.key);
                                    return next;
                                })} />
                            <div id={panelId + '-tn'} hidden={!choiceOpen.has(topic.key)} className="border-t border-blue-100">
                                <LevelTabs topic={topic} level={level} chosen={chosen} pool={pool} onSelect={value => setLevels(previous => ({ ...previous, [topic.key]: value }))} />
                                <LineList topic={topic} level={level} chosen={chosen} pool={pool} code={code} onOpen={setOpen} />
                            </div>
                            <WholeRow type="dung_sai" topic={topic} chosen={chosen} pool={pool} code={code} onOpen={() => setOpen({ topic, kind: 'dung_sai' })} />
                            <ShortAnswerRow topic={topic} chosen={chosen} pool={pool} code={code} onOpen={() => setOpen({ topic, kind: 'tu_luan' })} />
                            <WholeRow type="written" topic={topic} chosen={chosen} pool={pool} code={code} onOpen={() => setOpen({ topic, kind: 'written' })} />
                        </div>
                    </section>;
                })}
            </div>

            {chosen.size > 0 && issues.length > 0 && <details className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-950" open={issues.length <= 6}>
                <summary className="cursor-pointer font-semibold">{issues.length} mục chưa khớp ma trận</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
            </details>}

            {!compact && <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-stone-600">
                <li>Yêu cầu cần đạt lấy nguyên văn mục tiêu bài học SGV Vật lí 10 (Kết nối tri thức). Chỗ SGV mỏng, dòng là vế nguyên văn YCCĐ của {PHYSICS_10_CURRICULUM_SOURCE}</li>
                <li>Một số dòng là YCCĐ của chương trước mà ý hỗ trợ trong câu dùng tới, hoặc do người soạn viết (giáo viên đã duyệt) cho phần SGV và Chương trình chưa có câu chữ ở đúng mức.</li>
                <li>Vế trích từ một câu YCCĐ dài được viết thành câu trọn, giữ nguyên chữ; chữ thêm vào để vế đủ nghĩa lấy từ chính câu YCCĐ đó.</li>
                <li>Mức của câu, ý: nhắc lại là Nhận biết; định tính, không tính ra số là Thông hiểu; có tính toán ra số là Vận dụng.</li>
                {unassigned > 0 && <li>{unassigned} câu của chương chưa gắn dòng YCCĐ theo bài hoặc nằm ngoài chương trình nên không hiện ở đây.</li>}
            </ul>}

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-4">
                <p className="text-sm text-stone-700">{issues.length ? 'Đã chọn ' + selections.length + ' câu. Có thể xuất bản nháp để xem trước.' : 'Đã chọn đủ câu. Bước tiếp: xuất ma trận, bản đặc tả và biên soạn đề.'}</p>
                <div className="flex flex-wrap gap-2">
                    <MatrixExportDialog allocations={allocations} selections={selections} scale={scale} />
                    <button type="button" className={issues.length ? button : primary} disabled={!selections.length} data-tour="compose"
                        onClick={() => onCompose(selections.map(selection => selection.item))}>Biên soạn đề ({selections.length} câu)</button>
                </div>
            </footer>

            {open && ('level' in open
                ? <LinePicker open={open} chosen={chosen} pool={pool} code={code} onToggle={toggle} onClose={() => setOpen(undefined)} />
                : open.kind !== 'tu_luan'
                    ? <WholePicker type={open.kind} topic={open.topic} chosen={chosen} pool={pool} code={code} onToggle={toggle} onClose={() => setOpen(undefined)} />
                    : <ShortAnswerPicker topic={open.topic} chosen={chosen} pool={pool} code={code} onToggle={toggle} onClose={() => setOpen(undefined)} />)}
        </section>
    );
}

function chosenUnits(units: readonly LessonUnit<MatrixCandidate>[] | undefined, chosen: ReadonlySet<string>) {
    return (units ?? []).filter(unit => chosen.has(unit.candidate.item.id));
}

/** Dòng YCCĐ theo bài và mã năng lực của câu (Đúng/Sai, Tự luận: của từng ý), đúng như sẽ in ra bản đặc tả. */
function Requirements({ candidate }: { candidate: MatrixCandidate }) {
    return <ul className="space-y-1">
        {lessonUnits(candidate).map(unit => <li key={unit.index} className="leading-snug">
            {hasParts(candidate.item.type) && <span className="font-semibold">{unit.label && unit.label + ') '}{COGNITIVE_LEVELS[unit.level]}: </span>}
            {unit.line ? unit.line.text
                : <span className="text-stone-500">chưa gắn dòng yêu cầu cần đạt</span>}
            {unit.competency && <span className="ml-1 whitespace-nowrap font-semibold" title={competency(unit.competency)?.text}>{competencyLabel(unit.competency)}</span>}
        </li>)}
    </ul>;
}

function LevelTabs({ topic, level, chosen, pool, onSelect }: {
    topic: LessonTopic; level: number; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>; onSelect: (level: number) => void;
}) {
    const totals = lessonTotals(topic.lesson.id, chosen, pool.byId);
    return <div className="grid grid-cols-3 gap-2 p-3" role="group" aria-label={'Mức độ của ' + topic.lesson.name}>
        {LEVELS.map(value => {
            const need = topic.need.trac_nghiem[value - 1];
            const got = totals.trac_nghiem[value - 1];
            return <button key={value} type="button" aria-pressed={level === value} onClick={() => onSelect(value)}
                className={'min-h-12 rounded-lg border border-stone-200 bg-white px-3 py-2 text-left hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700 ' + levelTab[value]}>
                <span className="block text-sm font-bold">{COGNITIVE_LEVELS[value]}</span>
                <span className={'block text-xs tabular-nums ' + (need && got && got !== need ? 'text-amber-800' : 'text-stone-600')}>
                    {need ? 'đã chọn ' + got + '/' + need + ' câu' : got ? 'đã chọn ' + got + ', ma trận không cần' : 'ma trận không cần'}
                </span>
            </button>;
        })}
    </div>;
}

/** Câu trắc nghiệm của bài ở một mức; Đúng/Sai và trả lời ngắn chọn trong mục riêng của bài. */
const levelUnits = (pool: LessonPool<MatrixCandidate>, topic: LessonTopic, level: number) =>
    (pool.units.get(topic.lesson.id) ?? []).filter(unit => unit.level === level && unit.candidate.item.type === 'trac_nghiem');

function LineList({ topic, level, chosen, pool, code, onOpen }: {
    topic: LessonTopic; level: number; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onOpen: (open: Open) => void;
}) {
    const units = levelUnits(pool, topic, level);
    // Chỉ hiện dòng có câu trắc nghiệm; ý Đúng/Sai của các dòng khác vẫn chọn ở mục Đúng/Sai của bài.
    const own = LESSON_LINES.filter(line => line.chapterId === topic.chapterId && line.lesson === topic.lesson.id && line.level === level && !line.alias
        && units.some(unit => unit.line?.id === line.id));
    const extra = LESSON_LINES.filter(line => line.chapterId === topic.chapterId && line.lesson !== topic.lesson.id && line.level === level
        && units.some(unit => unit.line?.id === line.id));
    const others = units.filter(unit => !unit.line);
    const picked = chosenUnits(others, chosen);
    const row = (line: LessonLine) => {
        const mine = units.filter(unit => unit.line?.id === line.id);
        const taken = chosenUnits(mine, chosen);
        return <li key={line.id} className="grid gap-2 border-b border-stone-200 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
            <p className="text-sm leading-snug">
                {line.lesson !== topic.lesson.id && <span className="mr-1.5 rounded bg-stone-100 px-1.5 py-px text-[11px] font-semibold text-stone-700">{line.lesson ? 'Bài ' + line.lesson : 'Chương trước'}</span>}
                {line.text}
            </p>
            <span className="flex flex-wrap gap-1">{taken.map(unit => <span key={unit.candidate.item.id}
                className={'rounded px-1.5 py-px font-mono text-[11px] font-semibold ' + codeColor[unit.candidate.item.type]}>
                {code(unit.candidate) ?? '·'}</span>)}</span>
            <button type="button" className={button} aria-haspopup="dialog" onClick={() => onOpen({ topic, level, line })}>
                Chọn câu <span className="font-normal text-stone-500">({mine.length})</span></button>
        </li>;
    };
    return <div>
        <ul className="border-t border-stone-200">
            {own.map(row)}
            {extra.length > 0 && <li className="border-b border-stone-200 bg-stone-50 px-4 py-2 text-xs font-semibold text-stone-600">Câu của bài này đo YCCĐ bài khác hoặc chương trước</li>}
            {extra.map(row)}
            {!own.length && !extra.length && <li className="px-4 py-3 text-sm text-stone-600">Kho chưa có câu trắc nghiệm ở mức {COGNITIVE_LEVELS[level]} của bài này.</li>}
        </ul>
        {others.length > 0 && <p className="px-4 py-2.5 text-sm">
            <button type="button" className="font-semibold text-amber-900 underline-offset-2 hover:underline" aria-haspopup="dialog"
                onClick={() => onOpen({ topic, level })}>Xem thêm câu cùng mức chưa gắn dòng yêu cầu ({others.length})</button>
            {picked.length > 0 && <span className="text-stone-600"> · đã chọn {picked.map(unit => code(unit.candidate) ?? '·').join(', ')}</span>}
        </p>}
    </div>;
}

/** Mục Trắc nghiệm 4 đáp án của bài: bấm để mở các mức và dòng yêu cầu. */
function ChoiceRow({ topic, chosen, pool, code, open, panelId, onToggle }: {
    topic: LessonTopic; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; open: boolean; panelId: string; onToggle: () => void;
}) {
    const totals = lessonTotals(topic.lesson.id, chosen, pool.byId).trac_nghiem;
    const need = topic.need.trac_nghiem.reduce((a, b) => a + b, 0);
    const got = totals.reduce((a, b) => a + b, 0);
    const taken = [...new Map((pool.units.get(topic.lesson.id) ?? []).filter(unit => unit.candidate.item.type === 'trac_nghiem'
        && chosen.has(unit.candidate.item.id)).map(unit => [unit.candidate.item.id, unit.candidate])).values()];
    const levels = LEVELS.filter(level => topic.need.trac_nghiem[level - 1] || totals[level - 1])
        .map(level => COGNITIVE_LEVELS[level] + ' ' + totals[level - 1] + '/' + topic.need.trac_nghiem[level - 1]).join(' · ');
    return <div className="grid gap-2 bg-blue-50/40 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <p className="text-sm">
            <span className="font-bold">Trắc nghiệm 4 đáp án của bài</span>
            <span className={'ml-2 tabular-nums ' + (got && got !== need ? 'font-semibold text-amber-800' : 'text-stone-600')}>đã chọn {got}/{need} câu</span>
            {levels && <span className="block text-xs text-stone-600">{levels}</span>}
        </p>
        <span className="flex flex-wrap gap-1">{taken.map(candidate => <span key={candidate.item.id}
            className={'rounded px-1.5 py-px font-mono text-[11px] font-semibold ' + codeColor.trac_nghiem}>{code(candidate) ?? '·'}</span>)}</span>
        <button type="button" className={button} aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
            {open ? 'Thu gọn' : 'Chọn câu trắc nghiệm'}
            <ChevronDown aria-hidden="true" className={'size-4 ' + (open ? 'rotate-180' : '')} />
        </button>
    </div>;
}

/** Dạng chọn nguyên câu: chữ trên màn hình và màu của mục. */
const WHOLE: Record<WholeType, { name: string; band: string; badge: string }> = {
    dung_sai: { name: 'Đúng/Sai', band: 'bg-violet-50/40', badge: 'bg-violet-50 text-violet-900' },
    written: { name: 'Tự luận', band: 'bg-emerald-50/40', badge: 'bg-emerald-50 text-emerald-950' },
};

/** Dòng Đúng/Sai, Tự luận của bài: chọn nguyên câu, đủ số câu của ma trận. */
function WholeRow({ type, topic, chosen, pool, code, onOpen }: {
    type: WholeType; topic: LessonTopic; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onOpen: () => void;
}) {
    const need = topic.whole[type];
    const { name, band } = WHOLE[type];
    const all = wholeOf(pool, topic, type);
    const taken = all.filter(candidate => chosen.has(candidate.item.id));
    if (!need && !taken.length) return null;
    return <div className={'grid gap-2 border-t border-stone-200 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center ' + band}>
        <p className="text-sm">
            <span className="font-bold">{name} của bài</span>
            <span className={'ml-2 tabular-nums ' + (taken.length && taken.length !== need ? 'font-semibold text-amber-800' : 'text-stone-600')}>
                đã chọn {taken.length}/{need} câu</span>
            <span className="block text-xs text-stone-600">Chọn nguyên câu. Các ý của câu tự nằm ở đúng mức và dòng yêu cầu trong bản đặc tả.</span>
        </p>
        <span className="flex flex-wrap gap-1">{taken.map(candidate => <span key={candidate.item.id}
            className={'rounded px-1.5 py-px font-mono text-[11px] font-semibold ' + codeColor[type]}>{code(candidate) ?? '·'}</span>)}</span>
        {all.length ? <button type="button" className={button} aria-haspopup="dialog" onClick={onOpen}>
            Chọn câu {name} <span className="font-normal text-stone-500">({all.length})</span></button>
            : <span className="text-xs text-stone-500">kho chưa có câu</span>}
    </div>;
}

const wholeOf = (pool: LessonPool<MatrixCandidate>, topic: LessonTopic, type: WholeType) => [...new Map((pool.units.get(topic.lesson.id) ?? [])
    .filter(unit => unit.candidate.item.type === type).map(unit => [unit.candidate.item.id, unit.candidate])).values()];

const statusText = (status: ReturnType<typeof lessonStatus>) => !status.questions ? 'Bài chưa chọn câu · cần ' + status.needed + ' câu'
    : status.done ? 'Bài đã đủ câu theo ma trận'
    : [status.missing.length && 'Bài còn thiếu ' + status.missing.join(', '), status.over.length && 'Thừa ' + status.over.join(', ')].filter(Boolean).join(' · ');

function WholePicker({ type, topic, chosen, pool, code, onToggle, onClose }: {
    type: WholeType; topic: LessonTopic; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onToggle: (questionId: string) => void; onClose: () => void;
}) {
    const [preview, setPreview] = useState<MatrixCandidate>();
    const status = lessonStatus(topic, chosen, pool.byId);
    const { name, badge } = WHOLE[type];
    const need = topic.whole[type];
    const taken = lessonTotals(topic.lesson.id, chosen, pool.byId)[type];
    const list = wholeOf(pool, topic, type).sort((a, b) => Number(chosen.has(b.item.id)) - Number(chosen.has(a.item.id)));
    return <MatrixDialog title={topic.lesson.name.replace(/\..*$/, '') + ' · ' + name} subtitle={topic.lesson.name + ' · chọn nguyên câu'} closeLabel="Đóng chọn câu" onClose={onClose}>
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
                <span className="font-semibold tabular-nums">Đã chọn {taken}/{need} câu {name}</span>
                <span className={!status.questions ? 'text-stone-600' : status.done ? 'text-emerald-800' : 'text-red-700'}>{statusText(status)}</span>
            </div>
            <p className="text-xs text-stone-600">Nhãn màu ghi số ý ở từng mức của câu. Khi xuất, mỗi ý được ghi vào đúng mức và dòng yêu cầu của nó.</p>
            {list.length ? <div className="grid items-start gap-3 lg:grid-cols-2">
                {list.map(candidate => {
                    const loose = lessonUnits(candidate).filter(unit => !unit.line).map(unit => unit.label).join(', ');
                    return <MatrixQuestionCard key={candidate.item.id} candidate={candidate} score={0} evidence={[]} showOutcomes
                        selected={chosen.has(candidate.item.id)} used={false} requirements={<Requirements candidate={candidate} />}
                        blockedLabel={chosen.has(candidate.item.id) || taken < need ? undefined
                            : need ? 'Bài đã đủ ' + need + ' câu ' + name : 'Ma trận không cần câu ' + name}
                        badges={<>
                            {code(candidate) && <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900">{code(candidate)} trong đề</span>}
                            <span className={'rounded px-2 py-0.5 font-semibold ' + badge}>{statementCountsLabel(statementCounts(questionLevels(candidate.item)))}</span>
                            {loose && <span className="rounded bg-orange-50 px-2 py-0.5 font-semibold text-orange-900">ý {loose} chưa gắn dòng yêu cầu</span>}
                        </>}
                        onPreview={() => setPreview(candidate)} onChoose={() => onToggle(candidate.item.id)} />;
                })}
            </div> : <p className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-600">Kho chưa có câu {name} của bài này.</p>}
        </div>
        {preview && <MatrixSolutionDialog candidate={preview} onClose={() => setPreview(undefined)} />}
    </MatrixDialog>;
}

/** Mục Trả lời ngắn của bài: chọn câu theo số câu từng mức của ma trận. */
function ShortAnswerRow({ topic, chosen, pool, code, onOpen }: {
    topic: LessonTopic; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onOpen: () => void;
}) {
    const all = shortAnswerOf(pool, topic);
    const taken = all.filter(candidate => chosen.has(candidate.item.id));
    const need = topic.need.tu_luan.reduce((a, b) => a + b, 0);
    if (!need && !taken.length) return null;
    const totals = lessonTotals(topic.lesson.id, chosen, pool.byId).tu_luan;
    const levels = LEVELS.filter(level => topic.need.tu_luan[level - 1] || totals[level - 1])
        .map(level => COGNITIVE_LEVELS[level] + ' ' + totals[level - 1] + '/' + topic.need.tu_luan[level - 1]).join(' · ');
    return <div className="grid gap-2 border-t border-stone-200 bg-amber-50/40 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
        <p className="text-sm">
            <span className="font-bold">Trả lời ngắn của bài</span>
            <span className={'ml-2 tabular-nums ' + (taken.length && taken.length !== need ? 'font-semibold text-amber-800' : 'text-stone-600')}>
                đã chọn {taken.length}/{need} câu</span>
            <span className="block text-xs text-stone-600">{levels}</span>
        </p>
        <span className="flex flex-wrap gap-1">{taken.map(candidate => <span key={candidate.item.id}
            className={'rounded px-1.5 py-px font-mono text-[11px] font-semibold ' + codeColor.tu_luan}>{code(candidate) ?? '·'}</span>)}</span>
        {all.length ? <button type="button" className={button} aria-haspopup="dialog" onClick={onOpen}>
            Chọn câu Trả lời ngắn <span className="font-normal text-stone-500">({all.length})</span></button>
            : <span className="text-xs text-stone-500">kho chưa có câu</span>}
    </div>;
}

const shortAnswerOf = (pool: LessonPool<MatrixCandidate>, topic: LessonTopic) => (pool.units.get(topic.lesson.id) ?? [])
    .filter(unit => unit.candidate.item.type === 'tu_luan').map(unit => unit.candidate);

function ShortAnswerPicker({ topic, chosen, pool, code, onToggle, onClose }: {
    topic: LessonTopic; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onToggle: (questionId: string) => void; onClose: () => void;
}) {
    const [preview, setPreview] = useState<MatrixCandidate>();
    const all = shortAnswerOf(pool, topic);
    const levelOf = (candidate: MatrixCandidate) => lessonUnits(candidate)[0]?.level ?? 0;
    const levels = LEVELS.filter(level => topic.need.tu_luan[level - 1] || all.some(candidate => levelOf(candidate) === level));
    const [filter, setFilter] = useState<number>(0);
    const totals = lessonTotals(topic.lesson.id, chosen, pool.byId).tu_luan;
    const status = lessonStatus(topic, chosen, pool.byId);
    const list = all.filter(candidate => !filter || levelOf(candidate) === filter)
        .sort((a, b) => Number(chosen.has(b.item.id)) - Number(chosen.has(a.item.id)) || levelOf(a) - levelOf(b));
    const blocked = (candidate: MatrixCandidate) => {
        if (chosen.has(candidate.item.id)) return undefined;
        const level = levelOf(candidate);
        const need = topic.need.tu_luan[level - 1] ?? 0;
        return totals[level - 1] < need ? undefined : need ? 'Bài đã đủ ' + need + ' câu ' + COGNITIVE_LEVELS[level] : 'Ma trận không cần câu ' + COGNITIVE_LEVELS[level];
    };
    return <MatrixDialog title={topic.lesson.name.replace(/\..*$/, '') + ' · Trả lời ngắn'} subtitle={topic.lesson.name} closeLabel="Đóng chọn câu" onClose={onClose}>
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
                <span className={!status.questions ? 'text-stone-600' : status.done ? 'font-semibold text-emerald-800' : 'font-semibold text-red-700'}>{statusText(status)}</span>
                <div className="ml-auto inline-flex flex-wrap gap-1" role="group" aria-label="Lọc theo mức">
                    {[0, ...levels].map(level => <button key={level} type="button" aria-pressed={filter === level} onClick={() => setFilter(level)}
                        className="min-h-9 rounded-lg border border-stone-200 px-3 text-sm font-semibold tabular-nums hover:bg-stone-100 aria-pressed:border-amber-700 aria-pressed:bg-amber-50 aria-pressed:text-amber-950">
                        {level ? COGNITIVE_LEVELS[level] + ' ' + totals[level - 1] + '/' + topic.need.tu_luan[level - 1] : 'Tất cả (' + all.length + ')'}</button>)}
                </div>
            </div>
            {list.length ? <div className="grid items-start gap-3 lg:grid-cols-2">
                {list.map(candidate => <MatrixQuestionCard key={candidate.item.id} candidate={candidate} score={0} evidence={[]} showOutcomes
                    selected={chosen.has(candidate.item.id)} used={false} blockedLabel={blocked(candidate)}
                    requirements={<Requirements candidate={candidate} />}
                    badges={code(candidate) && <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900">{code(candidate)} trong đề</span>}
                    onPreview={() => setPreview(candidate)} onChoose={() => onToggle(candidate.item.id)} />)}
            </div> : <p className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-600">Kho chưa có câu trả lời ngắn ở mức này.</p>}
        </div>
        {preview && <MatrixSolutionDialog candidate={preview} onClose={() => setPreview(undefined)} />}
    </MatrixDialog>;
}

function LinePicker({ open, chosen, pool, code, onToggle, onClose }: {
    open: Extract<Open, { level: number }>; chosen: ReadonlySet<string>; pool: LessonPool<MatrixCandidate>;
    code: (candidate: MatrixCandidate) => string | undefined; onToggle: (questionId: string) => void; onClose: () => void;
}) {
    const { topic, level, line } = open;
    const units = levelUnits(pool, topic, level).filter(unit => unit.line?.id === line?.id);
    const questions = units.map(unit => unit.candidate);
    const [preview, setPreview] = useState<MatrixCandidate>();
    const totals = lessonTotals(topic.lesson.id, chosen, pool.byId);
    const status = lessonStatus(topic, chosen, pool.byId);
    const list = [...questions].sort((a, b) => Number(chosen.has(b.item.id)) - Number(chosen.has(a.item.id)) || Number(!!code(a)) - Number(!!code(b)));
    const blocked = (candidate: MatrixCandidate) => {
        if (chosen.has(candidate.item.id)) return undefined;
        const need = topic.need.trac_nghiem[level - 1];
        return totals.trac_nghiem[level - 1] < need ? undefined : need ? 'Bài đã đủ ' + need + ' câu ' + COGNITIVE_LEVELS[level] : 'Ma trận không cần câu này';
    };
    const title = topic.lesson.name.replace(/\..*$/, '') + ' · ' + COGNITIVE_LEVELS[level];
    const subtitle = line ? line.text
        : 'Câu cùng mức nhưng chưa gắn dòng yêu cầu cần đạt nào.';
    return <MatrixDialog title={title} subtitle={subtitle} closeLabel="Đóng chọn câu" onClose={onClose}>
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 bg-white p-3 text-sm">
                <span className="font-semibold tabular-nums">Trắc nghiệm {COGNITIVE_LEVELS[level]}: đã chọn {totals.trac_nghiem[level - 1]}/{topic.need.trac_nghiem[level - 1]} câu</span>
                <span className={!status.questions ? 'text-stone-600' : status.done ? 'text-emerald-800' : 'text-red-700'}>{statusText(status)}</span>
            </div>
            {list.length ? <div className="grid items-start gap-3 lg:grid-cols-2">
                {list.map(candidate => <MatrixQuestionCard key={candidate.item.id} candidate={candidate} score={0} evidence={[]} showOutcomes
                    selected={chosen.has(candidate.item.id)} used={false} blockedLabel={blocked(candidate)}
                    requirements={<Requirements candidate={candidate} />}
                    badges={<>
                        {code(candidate) && <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900">{code(candidate)} trong đề</span>}
                    </>}
                    onPreview={() => setPreview(candidate)} onChoose={() => onToggle(candidate.item.id)} />)}
            </div> : <p className="rounded-lg border border-stone-200 bg-white p-4 text-sm text-stone-600">Kho chưa có câu cho dòng này.</p>}
        </div>
        {preview && <MatrixSolutionDialog candidate={preview} onClose={() => setPreview(undefined)} />}
    </MatrixDialog>;
}
