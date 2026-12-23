import { MARKING_STEP, readMarking } from './writtenQuestion';

/**
 * Điểm câu tự luận trong đề đang soạn. Giáo viên đổi điểm câu, điểm từng ý, từng bước chấm hoặc bỏ bớt ý; câu trong kho
 * giữ nguyên. Điểm đi theo bậc 0,25 và mỗi bước chấm được ít nhất một bậc, nên câu nhiều bước có mức điểm thấp nhất.
 */
export interface Mark {
    /** Ý đã bỏ, theo vị trí của ý trong kho. */
    drop?: number[];
    /** Điểm riêng của câu, khác điểm chung ở bảng số câu và điểm. */
    want?: number;
    /** Điểm từng bước chấm của từng ý (theo vị trí trong kho) khi giáo viên tự chia. */
    parts?: number[][];
}
export type Marks = Record<string, Mark>;

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const units = (value: number) => Math.round(value / MARKING_STEP);
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;

/** Chia `goal` bậc theo tỉ lệ `weights`, mỗi phần ít nhất `least`; `pairs` thì cộng từng 0,5 để điểm ý tròn hơn. */
function share(weights: readonly number[], least: readonly number[], goal: number, prefer: (a: number, b: number) => number, pairs: boolean) {
    const now = [...least], all = sum(weights);
    const gap = (index: number) => goal * weights[index] - now[index] * all;
    for (let left = goal - sum(now); left > 0;) {
        const at = weights.map((_, index) => index).filter(index => least[index]).sort((a, b) => gap(b) - gap(a) || prefer(a, b))[0];
        const add = pairs && left > 1 && now[at] % 2 === 0 ? 2 : 1;
        now[at] += add; left -= add;
    }
    return now;
}

/**
 * Chia lại điểm các bước chấm cho đủ `total`, giữ tỉ lệ giữa các ý; phần dư dành cho ý khó hơn, rồi tới ý sau. Trả về
 * undefined khi `total` không đủ mỗi bước một bậc.
 */
export function spreadMarks(steps: readonly (readonly number[])[], levels: readonly number[], total: number): number[][] | undefined {
    const weights = steps.map(part => part.map(units)), goal = units(total), count = sum(steps.map(part => part.length));
    if (!count || Math.abs(sum(steps.flat()) - total) < 1e-6) return steps.map(part => [...part]);
    if (goal < count) return undefined;
    const parts = share(weights.map(sum), weights.map(part => part.length), goal, (a, b) => levels[b] - levels[a] || b - a, true);
    return weights.map((part, index) => share(part, part.map(() => 1), parts[index], (a, b) => b - a, false).map(value => tidy(value * MARKING_STEP)));
}

/** Một câu tự luận trong đề: điểm hiện tại của mọi ý, ý nào còn, và câu có xuống được mức điểm muốn đặt không. */
export interface Essay {
    /** Điểm từng bước trong kho. */
    base: number[][];
    levels: number[];
    /** Điểm từng bước đang dùng, kể cả ý đã bỏ (để lấy lại đúng như cũ). */
    parts: number[][];
    drop: number[];
    kept: number[];
    total: number;
    /** Điểm giáo viên muốn cho câu; khác `total` khi `short`. */
    target: number;
    /** Số bước chấm của các ý còn lại nhiều hơn điểm muốn đặt: phải bỏ bớt ý. */
    short: boolean;
}

export function readEssay(statements: readonly { marking?: unknown }[], levels: readonly number[], price: number, mark: Mark = {}): Essay {
    const base = statements.map(part => readMarking(part.marking).map(step => step.points));
    const all = base.map((_, index) => index);
    const dropped = all.filter(index => mark.drop?.includes(index));
    // Luôn còn ít nhất một ý, kể cả khi bản lưu trên máy bị lệch với kho.
    const drop = dropped.length < all.length ? dropped : [], kept = all.filter(index => !drop.includes(index));
    const own = mark.parts?.length === base.length && mark.parts.every((part, index) => Array.isArray(part) && part.length === base[index].length && part.every(value => value > 0)) ? mark.parts : undefined;
    const target = mark.want ?? price;
    const fit = own ? undefined : spreadMarks(kept.map(index => base[index]), kept.map(index => levels[index]), target);
    // Không đủ điểm cho mọi bước thì tạm để mỗi bước một bậc, chờ giáo viên bỏ ý.
    const parts = own ?? base.map((part, index) => { const at = kept.indexOf(index); return at < 0 ? part : fit?.[at] ?? part.map(() => MARKING_STEP); });
    const total = tidy(sum(kept.map(index => sum(parts[index]))));
    return { base, levels: [...levels], parts, drop, kept, total, target: own ? total : target, short: !own && !fit };
}

export const partTotal = (essay: Essay, part: number) => tidy(sum(essay.parts[part]));
/** Điểm thấp nhất của một ý: mỗi bước chấm một bậc. */
export const partLeast = (essay: Essay, part: number) => tidy(essay.base[part].length * MARKING_STEP);

const withDrop = (drop: readonly number[], mark: Mark): Mark => ({ ...(drop.length ? { drop: [...drop].sort((a, b) => a - b) } : {}), ...mark });

/** Đổi điểm một ý; các bước của ý chia lại theo tỉ lệ trong kho. */
export function setPart(essay: Essay, part: number, value: number): Mark {
    const next = spreadMarks([essay.base[part]], [essay.levels[part]], value)?.[0];
    return withDrop(essay.drop, { parts: essay.parts.map((steps, index) => index === part && next ? next : [...steps]) });
}
export const setStep = (essay: Essay, part: number, step: number, value: number): Mark =>
    withDrop(essay.drop, { parts: essay.parts.map((steps, index) => steps.map((old, at) => index === part && at === step ? value : old)) });
/** Bỏ một ý. Các ý còn lại giữ điểm; riêng câu đang chưa xuống được mức muốn đặt thì chia lại cho vừa mức đó. */
export const dropPart = (essay: Essay, part: number, mark: Mark = {}): Mark =>
    withDrop([...essay.drop, part], essay.short ? (mark.want === undefined ? {} : { want: mark.want }) : { parts: essay.parts.map(steps => [...steps]) });
export const restorePart = (essay: Essay, part: number, mark: Mark = {}): Mark => {
    const { drop: _, ...rest } = mark;
    return withDrop(essay.drop.filter(index => index !== part), rest);
};
/** Bỏ mọi điểm riêng để theo lại điểm chung; ý đã bỏ thì vẫn bỏ. */
export const followPrice = (marks: Marks): Marks => Object.fromEntries(Object.entries(marks).flatMap(([id, mark]) => mark.drop?.length ? [[id, { drop: mark.drop }]] : []));
