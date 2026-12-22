import { normalizeQuestionTable, type QuestionTableData } from './questionTable';

/**
 * Câu tự luận: đề chung và các ý a, b, c (lưu ở `statements`, như Đúng/Sai). Mỗi ý có mức độ, dòng YCCĐ, năng lực và
 * các bước chấm; điểm của ý là tổng điểm các bước, điểm của câu là tổng điểm các ý.
 */
export interface MarkingStep { text: string; points: number }

export interface WrittenPart {
    label: string;
    claim: string;
    cognitive_level?: number;
    marking?: MarkingStep[];
    /** Bảng số liệu đi ngay sau lời của ý. */
    table?: QuestionTableData;
}

/** Điểm của một câu tự luận trong đề. */
export const WRITTEN_POINTS = 1.5;
/** Bước điểm nhỏ nhất của hướng dẫn chấm. */
export const MARKING_STEP = 0.25;
export const MAX_WRITTEN_PARTS = 4;

const round = (value: number) => Math.round(value * 10000) / 10000;
/** Điểm viết kiểu Việt Nam: 1.5 thành "1,5". */
export const pointText = (value: number) => String(round(value)).replace('.', ',');

export function readMarking(value: unknown): MarkingStep[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap(step => step && typeof step === 'object' && typeof step.text === 'string'
        ? [{ text: step.text, points: Number.isFinite(step.points) && step.points > 0 ? Number(step.points) : 0 }] : []);
}

export function partPoints(part: { marking?: unknown } | undefined) {
    return round(readMarking(part?.marking).reduce((sum, step) => sum + step.points, 0));
}

export function writtenPoints(question: { statements?: readonly { marking?: unknown }[] }) {
    return round((question.statements ?? []).reduce((sum, part) => sum + partPoints(part), 0));
}

/** Chữ của ý; câu chỉ có một ý thì không ghi chữ. */
export const partLabel = (parts: readonly unknown[] | undefined, index: number) =>
    (parts?.length ?? 0) > 1 ? 'abcd'[index] ?? '' : '';

export const partTable = (part: { table?: unknown } | undefined) => normalizeQuestionTable(part?.table);

/** Các dòng của bảng hướng dẫn chấm; `first` là dòng đầu của ý, kèm số dòng của ý để gộp ô. */
export function markingRows(parts: readonly WrittenPart[] | undefined) {
    return (parts ?? []).flatMap((part, index) => {
        const steps = readMarking(part.marking);
        return steps.map((step, at) => ({ ...step, label: partLabel(parts, index), first: at === 0, span: steps.length }));
    });
}
