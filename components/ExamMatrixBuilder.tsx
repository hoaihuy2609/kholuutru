import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronLeft, FileUp, Pencil, Plus, Table2, Trash2 } from 'lucide-react';
import type { StudyQuestionGroup } from '../types';
import { isStudyQuestionType, STUDY_GRADES, STUDY_QUESTION_TYPES } from '../src/utils/studyLibrary';
import { ENERGY_MATRIX_CHAPTER_ID, energyMatrixTopic, isMatrixLevelHeading, MATRIX_LEVELS, matrixCandidateFit, matrixOutcomeOptions, matrixReferences, matrixSlots, normalizeMatrixText, type MatrixQuestionDraft, type MatrixQuestionType, type MatrixRow } from '../src/utils/examMatrix';
import type { SelectedQuestionItem } from '../src/services/examLatexService';
import { MatrixQuestionCard, MatrixSolutionDialog } from './MatrixQuestionCard';
import MatrixPlanner from './MatrixPlanner';
import MatrixTour from './MatrixTour';
import type { ProgrammeMatch } from '../src/data/programmeRows';

export interface MatrixCandidate {
    item: SelectedQuestionItem;
    grade?: number;
    chapterId?: string;
    topic: string;
    lessonTitle?: string;
    energyTopic?: ReturnType<typeof energyMatrixTopic>;
    groups?: StudyQuestionGroup[];
    outcomes: string[];
    /** Dòng YCCĐ chương trình mà câu được rót vào (programmeRows), nếu đã gắn. */
    programmeRow?: string;
    programmeMatch?: ProgrammeMatch;
    /** Bài SGK của câu (bản đặc tả theo bài), suy ra từ YCCĐ chương trình mà câu được rót vào. */
    lesson?: number;
    /** Dòng YCCĐ theo bài (lessonLines) của câu; Đúng/Sai có một dòng cho mỗi ý a, b, c, d. */
    specLines?: (string | undefined)[];
    /** Mã năng lực vật lí của câu; Đúng/Sai có một mã cho mỗi ý a, b, c, d. */
    competencies?: (string | undefined)[];
    preview: () => string;
}

interface Props {
    candidates: MatrixCandidate[];
    onClose: () => void;
    onCompose: (questions: SelectedQuestionItem[]) => void;
    onCreateQuestion?: (draft: MatrixQuestionDraft) => void;
    recentQuestion?: { slotId: string; candidateId: string };
    /** Chỉ lập ma trận mới: ẩn nút quay lại, tiêu đề và lựa chọn nạp PDF / bản đặc tả. */
    planOnly?: boolean;
}

/** Trang chính chỉ lập ma trận cho chương đã có bản đặc tả theo bài. */
const PLAN_ONLY_CHAPTERS = [ENERGY_MATRIX_CHAPTER_ID];

const questionTypes = [
    { value: '', label: 'Chưa rõ loại' },
    ...STUDY_QUESTION_TYPES,
    { value: 'written', label: 'Tự luận (chưa có trong kho)' },
];
const typeLabel = (type: MatrixQuestionType) => questionTypes.find(option => option.value === type)?.label;
const input = 'w-full rounded-md border border-stone-200 bg-white px-2.5 py-2 text-sm text-stone-900';
const growingInput = input + ' min-w-0 whitespace-pre-wrap [grid-area:1/1] [overflow-wrap:anywhere]';

function MatrixTextarea({ value, ...props }: Pick<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'aria-label' | 'onChange'> & { value: string }) {
    return (
        <div className="grid">
            {/* The hidden copy sizes the grid even when the table changes width. */}
            <div aria-hidden="true" className={growingInput + ' invisible'}>{value + ' '}</div>
            <textarea {...props} value={value} rows={1} className={growingInput + ' resize-none overflow-hidden'} />
        </div>
    );
}
const button = 'inline-flex items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm font-semibold hover:bg-stone-100 disabled:opacity-50';
const primary = 'rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50';
let rowKey = 0;
const editable = (row: MatrixRow) => ({ ...row, key: ++rowKey, referenceText: row.references.join(', ') });
const emptyRow = () => editable({ section: '', topic: '', outcome: '', type: '', level: 0, count: 1, references: [] });

function reviewMatrixSections(rows: ReturnType<typeof editable>[]) {
    const groups = new Map<string, { name: string; entries: { row: typeof rows[number]; index: number }[] }>();
    rows.forEach((row, index) => {
        const key = normalizeMatrixText(row.section);
        const group = groups.get(key) ?? { name: key ? row.section.trim() : 'Chưa rõ phần', entries: [] };
        group.entries.push({ row, index });
        groups.set(key, group);
    });
    const firstNumber = (row: MatrixRow) => Math.min(...row.references.map(reference => Number(reference.match(/\d+/)?.[0])));
    return [...groups].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, 'vi', { numeric: true }))
        .map(([key, group]) => {
            const entries = group.entries.sort((a, b) => firstNumber(a.row) - firstNumber(b.row) || a.index - b.index);
            const sectionRows = entries.map(({ row }) => row);
            const { slots, pendingStatements } = matrixSlots(sectionRows);
            const label = [group.name, ...new Set(sectionRows.map(row => typeLabel(row.type)))].filter(Boolean).join(' · ');
            const count = [slots.length > 0 && `${slots.length} câu`, pendingStatements > 0 && `${pendingStatements} ý chưa ghép`]
                .filter(Boolean).join(' · ');
            return { key, entries, label, count: count || '0 câu' };
        });
}

export default function ExamMatrixBuilder({ candidates, onClose, onCompose, onCreateQuestion, recentQuestion, planOnly = false }: Props) {
    const [rows, setRows] = useState(() => [emptyRow()]);
    const [grade, setGrade] = useState(0);
    const [reviewing, setReviewing] = useState(true);
    // Mở sẵn phần lập ma trận mới; nạp PDF / bản đặc tả là lựa chọn thứ hai.
    const [planning, setPlanning] = useState(true);
    const [source, setSource] = useState<File>();
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [selection, setSelection] = useState<Record<string, string>>({});
    const [activeId, setActiveId] = useState('');
    const [openSection, setOpenSection] = useState<string | null>(null);
    const [collapsedReviewSections, setCollapsedReviewSections] = useState<Set<string>>(() => new Set());
    const [reviewTarget, setReviewTarget] = useState<{ label: string; rowKeys: Set<number> }>();
    const reviewTable = useRef<HTMLTableElement>(null);
    const slotTitle = useRef<HTMLButtonElement>(null);
    const returningToSlot = useRef(false);
    const [previewId, setPreviewId] = useState('');
    const [limit, setLimit] = useState(15);
    const [draftChoices, setDraftChoices] = useState<string[]>();

    const { slots, pendingStatements } = useMemo(() => matrixSlots(rows), [rows]);
    const reviewSections = useMemo(() => reviewMatrixSections(rows), [rows]);
    const slotSections = useMemo(() => {
        const groups = new Map<string, { section: string; entries: typeof slots }>();
        for (const entry of slots) {
            const { section, type } = entry.rows[0];
            const key = normalizeMatrixText(section) || type;
            const group = groups.get(key) ?? { section: section.trim(), entries: [] };
            group.entries.push(entry);
            groups.set(key, group);
        }
        return [...groups].map(([key, { section, entries }]) => ({
            key, entries,
            label: [section, ...new Set(entries.flatMap(entry => entry.rows.map(row => typeLabel(row.type))))]
                .filter(Boolean).join(' · '),
        }));
    }, [slots]);
    const slot = slots.find(entry => entry.id === activeId) ?? slots[0];
    const mixedLevels = new Set(slot?.rows.map(row => row.level).filter(Boolean)).size > 1;
    const slotType = slot?.rows[0]?.type;
    const outcomeOptions = slot?.rows.map(row => matrixOutcomeOptions(row.outcome)) ?? [];
    const canCreateQuestion = !!onCreateQuestion && isStudyQuestionType(slotType) && !mixedLevels
        && slot?.rows.every(row => row.type === slotType) && outcomeOptions.every(options => options.length > 0);
    const recentId = recentQuestion?.slotId === slot?.id ? recentQuestion?.candidateId : undefined;
    const candidatesById = useMemo(() => new Map(candidates.map(candidate => [candidate.item.id, candidate])), [candidates]);
    const chosenIds = useMemo(() => new Set(Object.values(selection)), [selection]);
    const chosen = slots.flatMap(entry => {
        const candidate = candidatesById.get(selection[entry.id]);
        return candidate ? [candidate.item] : [];
    });
    const available = useMemo(() => {
        if (reviewing || !slot) return [];
        return candidates.flatMap(candidate => {
            const { item } = candidate;
            if (grade && candidate.grade !== grade) return [];
            const match = matrixCandidateFit(slot.rows, {
                type: item.type, level: item.level, statements: item.statements, outcomes: candidate.outcomes,
                chapterId: candidate.chapterId, energyTopic: candidate.energyTopic,
            }, grade);
            if (!match) return [];
            const topic = normalizeMatrixText(candidate.topic);
            const topicMatch = slot.rows.some(row => row.topic && topic.includes(normalizeMatrixText(row.topic)));
            return [{ candidate, ...match, topicMatch }];
        }).sort((a, b) => Number(b.candidate.item.id === recentId) - Number(a.candidate.item.id === recentId)
            || b.score - a.score || Number(b.sameContent) - Number(a.sameContent) || Number(b.topicMatch) - Number(a.topicMatch));
    }, [candidates, grade, reviewing, slot, recentId]);
    const visibleMatches = available.slice(0, limit);
    const matchingLines = new Set(visibleMatches.flatMap(result =>
        result.evidence.map(match => `${match.rowIndex}:${match.lineIndex}`)));
    const previewCandidate = candidatesById.get(previewId);
    const sections = [...new Set(rows.filter(row => !row.type && row.section).map(row => row.section))];
    const incomplete = rows.some(row => !row.outcome.trim() || !row.type || row.count < 1
        || (!!row.referenceText.trim() && (row.references.length !== row.count
            || (row.countUnit === 'statement' && row.references.some(reference => !/[a-d]$/.test(reference))))));

    useEffect(() => {
        const target = reviewing
            ? reviewTarget && reviewTable.current?.querySelector<HTMLTableRowElement>('tr[data-review-target]')
            : returningToSlot.current ? slotTitle.current : null;
        returningToSlot.current = false;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: reviewing ? 'start' : 'nearest', inline: 'nearest' });
    }, [reviewing, reviewTarget]);

    function reviseRows(update: (current: ReturnType<typeof editable>[]) => ReturnType<typeof editable>[]) {
        setRows(update);
        setSelection({});
    }

    const updateRow = (key: number, update: Partial<ReturnType<typeof editable>>) =>
        reviseRows(current => current.map(row => row.key === key ? { ...row, ...update } : row));

    function expandReviewSection(section: string) {
        setCollapsedReviewSections(current => {
            if (!current.has(section)) return current;
            const next = new Set(current);
            next.delete(section);
            return next;
        });
    }

    async function importPdf(file: File) {
        setBusy(true);
        setNotice('');
        try {
            const { readPdfMatrix } = await import('../src/services/pdfExamReader');
            const result = await readPdfMatrix(file);
            setSource(file);
            if (result.rows.length) {
                setRows(result.rows.map(editable));
                setGrade(result.grades.length === 1 ? result.grades[0] : 0);
                setSelection({});
                setActiveId('');
                setCollapsedReviewSections(new Set());
                setReviewTarget(undefined);
            }
            const summary = result.rows.length
                ? `Đọc được ${result.rows.length} dòng yêu cầu. Hãy đối chiếu với PDF, nhất là loại và số lượng câu.`
                : 'Chưa nhận diện được bảng đặc tả trong PDF này. Bạn có thể nhập hoặc sửa các dòng bên dưới.';
            const gradeNote = result.grades.length > 1
                ? ` PDF ghi nhiều khối (${result.grades.join(', ')}). Hãy chọn khối theo phạm vi đề.` : '';
            const pageNote = result.unreadPages.length ? ` Trang không có lớp chữ: ${result.unreadPages.join(', ')}.` : '';
            setNotice(summary + gradeNote + pageNote);
        } catch {
            setNotice('Không đọc được PDF. Hãy thử lại hoặc nhập yêu cầu trong bảng.');
        } finally {
            setBusy(false);
        }
    }

    function openSource() {
        if (!source) return;
        const url = URL.createObjectURL(source);
        window.open(url, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }

    function activate(id: string) {
        setActiveId(id);
        setOpenSection(slotSections.find(group => group.entries.some(entry => entry.id === id))?.key ?? null);
        setPreviewId('');
        setLimit(15);
        setDraftChoices(undefined);
    }

    function createQuestion(outcomes: string[]) {
        if (!slot || !isStudyQuestionType(slotType) || outcomes.some(outcome => !outcome)) return;
        setDraftChoices(undefined);
        onCreateQuestion?.({
            slotId: slot.id, label: slot.label, grade, type: slotType,
            level: slot.rows.find(row => row.level)?.level ?? 0,
            topic: [...new Set(slot.rows.map(row => row.topic).filter(Boolean))].join(' · '),
            outcomes: [...new Set(outcomes)],
            rows: slot.rows,
        });
    }

    function reviewActiveSlot() {
        if (!slot) return;
        const targetRows = rows.filter(row => slot.rows.includes(row));
        for (const row of targetRows) expandReviewSection(normalizeMatrixText(row.section));
        setReviewTarget({ label: slot.label, rowKeys: new Set(targetRows.map(row => row.key)) });
        setReviewing(true);
    }

    function startSelecting() {
        if (!slot || busy || incomplete) return;
        returningToSlot.current = !!reviewTarget;
        activate(slot.id);
        setReviewTarget(undefined);
        setReviewing(false);
    }

    function choose(id: string) {
        if (!slot) return;
        setSelection(previous => {
            if (previous[slot.id] === id) {
                const next = { ...previous };
                delete next[slot.id];
                return next;
            }
            return Object.values(previous).includes(id) ? previous : { ...previous, [slot.id]: id };
        });
        if (selection[slot.id] !== id) {
            const navigation = slotSections.flatMap(group => group.entries);
            const next = navigation.slice(navigation.indexOf(slot) + 1).find(entry => !selection[entry.id]);
            if (next) activate(next.id);
        }
    }

    return (
        <main className="mx-auto max-w-[1720px] space-y-5 p-4 text-stone-900 md:p-8">
            {!planOnly && <button className={button} onClick={onClose}><ChevronLeft className="size-4" /> Góc Học Tập</button>}
            {planOnly && <MatrixTour />}
            {planOnly ? <h1 className="sr-only">Soạn đề theo ma trận</h1> : <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold">Soạn đề theo ma trận</h1>
                    <p className="mt-1 text-sm text-stone-600">{planning
                        ? 'Chọn nội dung kiểm tra và phân bổ số câu.'
                        : 'Rà bản đặc tả, rồi chọn câu trong kho cho từng vị trí.'}</p>
                </div>
                {!reviewing && <button className={button} onClick={() => {
                    setReviewTarget(undefined);
                    setReviewing(true);
                }}>Rà lại ma trận</button>}
            </div>}

            {reviewing && !planOnly && <div className="flex flex-wrap gap-2" role="group" aria-label="Cách chuẩn bị ma trận">
                <button type="button" aria-pressed={planning} className={planning ? primary : button}
                    onClick={() => setPlanning(true)}>Lập ma trận mới</button>
                <button type="button" aria-pressed={!planning} className={planning ? button : primary}
                    onClick={() => setPlanning(false)}>Nhập PDF / Bản đặc tả</button>
            </div>}
            <div hidden={!planning} className="space-y-4"><MatrixPlanner candidates={candidates} onCompose={onCompose}
                chapterIds={planOnly ? PLAN_ONLY_CHAPTERS : undefined} withWritten={!planOnly} compact={planOnly} /></div>

            {planning ? null : reviewing ? <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
                <div className="flex flex-wrap items-center gap-3">
                    <label className={button + (busy ? ' pointer-events-none opacity-50' : ' cursor-pointer')}>
                        <FileUp className="size-4" aria-hidden="true" /> {busy ? 'Đang đọc PDF…' : 'Nạp ma trận PDF'}
                        <input type="file" className="sr-only" accept=".pdf,application/pdf" disabled={busy}
                            onChange={event => {
                                const file = event.currentTarget.files?.[0];
                                if (file) void importPdf(file);
                                event.currentTarget.value = '';
                            }} />
                    </label>
                    {source && <button className={button} onClick={openSource}>Mở PDF gốc</button>}
                    <label className="flex items-center gap-2 text-sm font-semibold">
                        Khối lớp
                        <select className={input} value={grade} onChange={event => {
                            setGrade(Number(event.target.value));
                            setSelection({});
                        }}>
                            <option value={0}>Tất cả</option>
                            {STUDY_GRADES.map(value => <option key={value} value={value}>Lớp {value}</option>)}
                        </select>
                    </label>
                </div>
                {notice && <p role="status" className="rounded-md bg-amber-50 p-2 text-sm text-amber-950">{notice}</p>}
                {pendingStatements > 0 && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-950">
                    Còn {pendingStatements} ý Đúng/Sai chưa được ghép thành câu. Mỗi câu cần đủ bốn mã, ví dụ C1a, C1b, C1c, C1d.
                </p>}
                {sections.map(section => <label className="flex flex-wrap items-center gap-2 text-sm" key={section}>
                    Gán loại cho các dòng chưa rõ của {section}
                    <select className={input + ' max-w-xs'} value="" onChange={event => {
                        const type = event.target.value as MatrixQuestionType;
                        if (type) reviseRows(current => current.map(row => row.section === section && !row.type ? { ...row, type } : row));
                    }}>
                        {questionTypes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                </label>)}
                <div className="overflow-x-auto">
                    <table ref={reviewTable} className="w-full min-w-[900px] border-collapse text-left text-sm">
                        <thead className="bg-stone-100 text-stone-700"><tr>
                            {['Phần', 'Chủ đề', 'Yêu cầu cần đạt', 'Loại câu', 'Mức độ', 'Số câu / ý', 'Vị trí', ''].map(label =>
                                <th className="px-2 py-2 font-semibold" key={label}>{label}</th>)}
                        </tr></thead>
                        {reviewSections.map(group => {
                            const expanded = !collapsedReviewSections.has(group.key);
                            return <tbody key={group.key}>
                                <tr className="border-y border-stone-200 bg-amber-50">
                                    <th colSpan={8} scope="rowgroup" className="p-0">
                                        <button type="button" aria-expanded={expanded}
                                            onClick={() => setCollapsedReviewSections(current => {
                                                const next = new Set(current);
                                                if (next.has(group.key)) next.delete(group.key);
                                                else next.add(group.key);
                                                return next;
                                            })}
                                            className="flex w-full items-center gap-2 px-3 py-2.5 text-left font-semibold text-stone-900 hover:bg-amber-100">
                                            <ChevronDown aria-hidden="true" className={'size-4 shrink-0 text-amber-800 ' + (expanded ? '' : '-rotate-90')} />
                                            <span>{group.label}</span>
                                            <span className="rounded bg-white px-2 py-0.5 text-xs tabular-nums text-stone-700">{group.count}</span>
                                        </button>
                                    </th>
                                </tr>
                                {expanded && group.entries.map(({ row, index }) => {
                                    const targeted = reviewTarget?.rowKeys.has(row.key);
                                    return <tr key={row.key} data-review-target={targeted || undefined}
                                        tabIndex={targeted ? -1 : undefined}
                                        className={'scroll-mt-24 border-b align-top ' + (targeted ? 'border-amber-200 bg-amber-50' : 'border-stone-100')}>
                                        <td className="w-24 p-1"><input className={input} aria-label={`Phần dòng ${index + 1}`} defaultValue={row.section}
                                            onKeyDown={event => {
                                                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
                                            }}
                                            onBlur={event => {
                                                const section = event.currentTarget.value.trim();
                                                if (section === row.section) return;
                                                expandReviewSection(normalizeMatrixText(section));
                                                updateRow(row.key, { section });
                                            }} />
                                            {row.page && <span className="px-1 text-xs text-stone-500">Trang {row.page}</span>}
                                            {targeted && <div className="space-y-1 px-1 pt-1 text-xs text-amber-900">
                                                <p className="font-semibold">Đối chiếu {reviewTarget?.label}</p>
                                                <button type="button" disabled={busy || incomplete || !slot} onClick={startSelecting}
                                                    className="text-left font-semibold underline underline-offset-2 disabled:opacity-50">Về chọn câu</button>
                                            </div>}
                                        </td>
                                        <td className="w-44 p-1"><MatrixTextarea aria-label={`Chủ đề dòng ${index + 1}`} value={row.topic}
                                            onChange={event => updateRow(row.key, { topic: event.target.value })} /></td>
                                        <td className="min-w-52 p-1"><MatrixTextarea aria-label={`Yêu cầu cần đạt dòng ${index + 1}`} value={row.outcome}
                                            onChange={event => updateRow(row.key, { outcome: event.target.value })} />
                                            {row.sourceNote && <p className="text-xs text-amber-900">{row.sourceNote}</p>}</td>
                                        <td className="w-44 p-1"><select className={input} aria-label={`Loại câu dòng ${index + 1}`} value={row.type}
                                            onChange={event => updateRow(row.key, { type: event.target.value as MatrixQuestionType })}>
                                            {questionTypes.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                                        </select></td>
                                        <td className="w-36 p-1"><select className={input} aria-label={`Mức độ dòng ${index + 1}`} value={row.level}
                                            onChange={event => updateRow(row.key, { level: Number(event.target.value) })}>
                                            {MATRIX_LEVELS.map((level, value) => <option key={level} value={value}>{level}</option>)}
                                        </select></td>
                                        <td className="w-20 p-1"><input type="number" min={1} max={99} className={input} aria-label={`Số câu dòng ${index + 1}`}
                                            value={row.count || ''} onChange={event => updateRow(row.key, { count: Math.min(99, Math.max(0, Math.trunc(Number(event.target.value)))) })} /></td>
                                        <td className="w-28 p-1"><input className={input} placeholder="C6, C7" aria-label={`Vị trí dòng ${index + 1}`} value={row.referenceText}
                                            onChange={event => {
                                                const referenceText = event.target.value;
                                                updateRow(row.key, { referenceText, references: matrixReferences(referenceText) });
                                            }} /></td>
                                        <td className="p-1"><button className={button} aria-label={`Xóa dòng ${index + 1}`}
                                            onClick={() => reviseRows(current => current.filter(entry => entry.key !== row.key))}><Trash2 className="size-4" /></button></td>
                                    </tr>;
                                })}
                            </tbody>;
                        })}
                    </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <button className={button} onClick={() => {
                        expandReviewSection('');
                        reviseRows(current => [...current, emptyRow()]);
                    }}><Plus className="size-4" /> Thêm dòng</button>
                    {incomplete && <span className="text-sm text-stone-600">Kiểm tra yêu cầu, loại câu và số lượng vị trí. Với các dòng đếm theo ý, dùng mã như C1a, C1b.</span>}
                    <button className={primary} disabled={busy || !slots.length || incomplete} onClick={startSelecting}>Tìm câu theo ma trận</button>
                </div>
            </section> : slot && <div className="grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
                <aside className="rounded-xl border border-stone-200 bg-white">
                    <p className="border-b border-stone-200 px-4 py-3 text-sm font-bold" role="status">Đã chọn {chosen.length}/{slots.length} câu</p>
                    <div className="max-h-64 space-y-2 overflow-y-auto p-2 lg:max-h-[65vh]">
                        {slotSections.map((group, groupIndex) => {
                            const expanded = openSection === group.key;
                            const selectedCount = group.entries.filter(entry => candidatesById.has(selection[entry.id])).length;
                            const panelId = `matrix-section-${groupIndex}`;
                            return <div key={group.key} className="rounded-lg border border-stone-200">
                                <button type="button" aria-expanded={expanded} aria-controls={panelId}
                                    onClick={() => setOpenSection(expanded ? null : group.key)}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2.5 text-left text-sm font-semibold hover:bg-stone-50">
                                    <ChevronDown aria-hidden="true" className={'size-4 shrink-0 text-stone-500 ' + (expanded ? '' : '-rotate-90')} />
                                    <span className="min-w-0 flex-1">{group.label}</span>
                                    <span className="shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-xs tabular-nums text-stone-700">{selectedCount}/{group.entries.length}</span>
                                </button>
                                <div id={panelId} hidden={!expanded}
                                    className={expanded ? 'grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1.5 border-t border-stone-100 p-2' : undefined}>
                                    {expanded && group.entries.map((entry, index) => {
                                        const current = entry.id === slot.id;
                                        const selected = candidatesById.has(selection[entry.id]);
                                        const label = `${entry.label}${selected ? ', đã chọn' : ''}`;
                                        return <button key={entry.id} type="button" onClick={() => activate(entry.id)}
                                            aria-current={current ? 'step' : undefined} aria-label={label} title={label}
                                            className={'flex min-h-9 items-center justify-center gap-0.5 rounded-md border px-1 text-sm font-semibold tabular-nums ' +
                                                (current ? 'border-amber-600 bg-amber-100 text-amber-950'
                                                    : selected ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                                        : 'border-stone-200 text-stone-800 hover:bg-stone-100')}>
                                            <span>{entry.number ?? `#${index + 1}`}</span>
                                            {selected && <Check aria-hidden="true" className="size-3 shrink-0" />}
                                        </button>;
                                    })}
                                </div>
                            </div>;
                        })}
                    </div>
                    <div className="space-y-2 border-t border-stone-200 p-3">
                        <button className={primary + ' w-full'} disabled={!chosen.length} onClick={() => onCompose(chosen)}>
                            Biên soạn {chosen.length} câu đã chọn
                        </button>
                        {chosen.length < slots.length && <p className="text-xs text-stone-600">Còn {slots.length - chosen.length} vị trí chưa có câu.</p>}
                        {pendingStatements > 0 && <p className="text-xs text-amber-900">Còn {pendingStatements} ý Đúng/Sai cần ghép câu trong bảng rà soát.</p>}
                    </div>
                </aside>
                <section className="space-y-3">
                    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
                        <h2 className="text-lg font-bold">
                            <button ref={slotTitle} type="button" onClick={reviewActiveSlot} aria-label={`Đối chiếu ${slot.label} trong bảng ma trận`}
                                className="inline-flex items-center gap-2 rounded text-left hover:text-amber-800 hover:underline">
                                {slot.label}
                                <Table2 aria-hidden="true" className="size-4 shrink-0 text-amber-800" />
                            </button>
                        </h2>
                        {slot.rows.map((row, rowIndex) => <div className="space-y-0.5 text-sm" key={rowIndex}>
                            <p className="text-stone-600">{[row.topic, typeLabel(row.type), row.level ? MATRIX_LEVELS[row.level] : 'Mọi mức độ'].filter(Boolean).join(' · ')}</p>
                            {row.outcome.split('\n').map((line, lineIndex) => line.trim() && (
                                <p key={lineIndex} className={isMatrixLevelHeading(line) ? 'font-semibold' : undefined}>
                                    {matchingLines.has(`${rowIndex}:${lineIndex}`)
                                        ? <mark className="rounded bg-amber-100 px-1 font-semibold text-amber-950">{line}</mark>
                                        : line}
                                </p>
                            ))}
                        </div>)}
                        {canCreateQuestion && (draftChoices ? (
                            <div className="space-y-2 border-t border-stone-100 pt-3">
                                {outcomeOptions.map((options, index) => options.length > 1 && (
                                    <label key={index} className="block space-y-1 text-sm font-medium">
                                        <span>Yêu cầu cần đạt{outcomeOptions.length > 1 ? ` · Mục ${index + 1}` : ''}</span>
                                        <select className={input} value={draftChoices[index]} onChange={event => {
                                            const value = event.target.value;
                                            setDraftChoices(draftChoices.map((choice, position) => position === index ? value : choice));
                                        }}>
                                            <option value="">Chọn yêu cầu cần đánh giá</option>
                                            {options.map(outcome => <option key={outcome}>{outcome}</option>)}
                                        </select>
                                    </label>
                                ))}
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={primary} disabled={draftChoices.some(choice => !choice)}
                                        onClick={() => createQuestion(draftChoices)}>Mở trình soạn câu</button>
                                    <button type="button" className={button} onClick={() => setDraftChoices(undefined)}>Hủy</button>
                                </div>
                            </div>
                        ) : (
                            <button type="button" className={button} onClick={() => {
                                const defaults = outcomeOptions.map(options => options.length === 1 ? options[0] : '');
                                if (defaults.every(Boolean)) createQuestion(defaults);
                                else setDraftChoices(defaults);
                            }}><Pencil aria-hidden="true" className="size-4" /> Soạn câu cho vị trí này</button>
                        ))}
                    </div>
                    {!available.length && <p className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
                        {slot.rows.some(row => row.type === 'written')
                            ? 'Kho câu hỏi hiện chưa có dạng tự luận. Vị trí này được giữ trong ma trận để theo dõi.'
                            : mixedLevels
                            ? 'Câu này có nhiều mức độ theo từng ý. Kho hiện chỉ lưu một mức độ cho mỗi câu.'
                            : 'Chưa có câu phù hợp. Kiểm tra lại yêu cầu của vị trí này hoặc gắn yêu cầu cần đạt cho câu trong kho.'}
                    </p>}
                    {visibleMatches.length > 0 && <div className={'grid items-start gap-3 ' + (visibleMatches.length > 1 ? 'xl:grid-cols-2' : '')}>
                        {visibleMatches.map(({ candidate, score, evidence }) => {
                            const { item } = candidate;
                            const selected = selection[slot.id] === item.id;
                            return <MatrixQuestionCard key={`${slot.id}:${item.id}`} candidate={candidate} score={score} evidence={evidence}
                                selected={selected} used={chosenIds.has(item.id) && !selected} recent={item.id === recentId}
                                onPreview={() => setPreviewId(item.id)} onChoose={() => choose(item.id)} />;
                        })}
                    </div>}
                    {available.length > limit && <button className={button} onClick={() => setLimit(limit + 15)}>Xem thêm câu phù hợp</button>}
                    {previewCandidate && <MatrixSolutionDialog candidate={previewCandidate} onClose={() => setPreviewId('')} />}
                </section>
            </div>}
        </main>
    );
}
