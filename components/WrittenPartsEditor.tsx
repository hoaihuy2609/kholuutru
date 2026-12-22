import { Layers, Plus, Trash2 } from 'lucide-react';
import type { SolutionStatement } from '../types';
import { COGNITIVE_LEVELS, readCognitiveLevel } from '../src/utils/cognitiveLevels';
import { MARKING_STEP, MAX_WRITTEN_PARTS, partLabel, partPoints, partTable, pointText, readMarking, WRITTEN_POINTS, writtenPoints } from '../src/utils/writtenQuestion';

const LABELS = ['a', 'b', 'c', 'd'] as const;
const POINTS = [1, 2, 3, 4, 5, 6].map(step => step * MARKING_STEP);
const field = 'block w-full resize-y rounded-lg border border-stone-200 px-2.5 py-2 text-sm leading-relaxed text-stone-800 outline-none [field-sizing:content] focus:border-amber-600';
const link = 'inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-40';
const remove = 'grid size-8 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-40';

export const emptyWrittenPart = (level = 0): SolutionStatement => ({
    label: 'a', claim: '', claim_latex: '', verdict: null, steps: [], cognitive_level: level, marking: [{ text: '', points: MARKING_STEP }],
});

/** Các ý có nội dung, đánh lại chữ a, b, c, d theo thứ tự. */
export const writtenParts = (parts: readonly SolutionStatement[]): SolutionStatement[] => parts
    .filter(part => part.claim.trim() || readMarking(part.marking).some(step => step.text.trim()))
    .slice(0, MAX_WRITTEN_PARTS)
    .map((part, index) => ({ ...part, label: LABELS[index], verdict: null, steps: [], marking: readMarking(part.marking).filter(step => step.text.trim()) }));

/** Soạn các ý của câu tự luận: lời của ý, mức độ và các bước chấm có điểm. Dòng YCCĐ, năng lực gắn qua JSON được giữ nguyên. */
export default function WrittenPartsEditor({ title, parts, solution, onParts, onSolution, onFocus }: {
    title: string;
    parts: SolutionStatement[];
    solution: string;
    onParts: (parts: SolutionStatement[]) => void;
    onSolution: (text: string) => void;
    onFocus: (fieldId: string, element: HTMLTextAreaElement) => void;
}) {
    const total = writtenPoints({ statements: parts });
    const update = (index: number, change: Partial<SolutionStatement>) => onParts(parts.map((part, at) => at === index ? { ...part, ...change } : part));
    return <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-3.5 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <Layers aria-hidden="true" className="size-4 text-amber-800" /> Các ý và hướng dẫn chấm — {title}
            </h3>
            <span role="status" className={'text-xs font-semibold ' + (total === WRITTEN_POINTS ? 'text-emerald-800' : 'text-amber-800')}>
                Tổng {pointText(total)} điểm{total === WRITTEN_POINTS ? '' : ', cần ' + pointText(WRITTEN_POINTS) + ' điểm'}
            </span>
        </div>
        {parts.map((part, index) => {
            const name = 'Ý ' + (partLabel(parts, index) || 'duy nhất');
            const marking = readMarking(part.marking);
            const setMarking = (next: typeof marking) => update(index, { marking: next });
            return <fieldset key={index} className="space-y-2 rounded-lg border border-stone-200 p-3">
                <legend className="sr-only">{name}</legend>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-stone-800">{name}</span>
                    <span className="text-xs tabular-nums text-stone-600">{pointText(partPoints(part))} điểm</span>
                    <select aria-label={'Mức độ ' + name} className="ml-auto rounded-md border border-stone-200 bg-white p-1.5 text-xs"
                        value={readCognitiveLevel(part.cognitive_level)} onChange={event => update(index, { cognitive_level: Number(event.target.value) })}>
                        {COGNITIVE_LEVELS.map((label, value) => <option key={value} value={value}>{label}</option>)}
                    </select>
                    <button type="button" className={remove} aria-label={'Xóa ' + name} disabled={parts.length === 1}
                        onClick={() => { if (!part.claim.trim() || window.confirm('Xóa ' + name + '?')) onParts(parts.filter((_, at) => at !== index)); }}>
                        <Trash2 aria-hidden="true" className="size-4" /></button>
                </div>
                <textarea rows={2} className={field} aria-label={'Nội dung ' + name} placeholder="Câu hỏi của ý (hỗ trợ công thức $…$)"
                    value={part.claim} onChange={event => update(index, { claim: event.target.value })} onFocus={event => onFocus('part-' + index, event.target)} />
                {partTable(part) && <p className="text-xs text-stone-600">Ý này có bảng số liệu, được giữ nguyên khi lưu.</p>}
                <p className="text-xs font-semibold text-stone-700">Các bước chấm</p>
                {marking.map((step, at) => <div key={at} className="flex items-start gap-1.5">
                    <textarea rows={1} className={field + ' min-w-0 flex-1'} aria-label={'Bước ' + (at + 1) + ' của ' + name} value={step.text}
                        onChange={event => setMarking(marking.map((item, i) => i === at ? { ...item, text: event.target.value } : item))}
                        onFocus={event => onFocus('marking-' + index + '-' + at, event.target)} />
                    <select aria-label={'Điểm bước ' + (at + 1) + ' của ' + name} className="min-h-9 rounded-lg border border-stone-200 bg-white px-1.5 text-sm tabular-nums"
                        value={step.points} onChange={event => setMarking(marking.map((item, i) => i === at ? { ...item, points: Number(event.target.value) } : item))}>
                        {[...new Set([...POINTS, step.points])].sort((a, b) => a - b).map(value => <option key={value} value={value}>{pointText(value)}</option>)}
                    </select>
                    <button type="button" className={remove} aria-label={'Xóa bước ' + (at + 1) + ' của ' + name} disabled={marking.length === 1}
                        onClick={() => setMarking(marking.filter((_, i) => i !== at))}><Trash2 aria-hidden="true" className="size-4" /></button>
                </div>)}
                <button type="button" className={link} onClick={() => setMarking([...marking, { text: '', points: MARKING_STEP }])}>
                    <Plus aria-hidden="true" className="size-3.5" /> Thêm bước chấm</button>
            </fieldset>;
        })}
        <button type="button" className={link} disabled={parts.length >= MAX_WRITTEN_PARTS} onClick={() => onParts([...parts, emptyWrittenPart()])}>
            <Plus aria-hidden="true" className="size-3.5" /> Thêm ý</button>
        <label className="block space-y-1 border-t border-stone-100 pt-3 text-xs font-semibold text-stone-700">Ghi chú chấm (không bắt buộc)
            <textarea rows={1} className={field + ' font-normal'} value={solution} onChange={event => onSolution(event.target.value)}
                onFocus={event => onFocus('q-sol', event.target)} />
        </label>
    </div>;
}
