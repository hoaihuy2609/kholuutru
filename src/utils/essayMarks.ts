import { readMarking } from './writtenQuestion';

/**
 * Điểm câu tự luận trong đề đang soạn. Giáo viên đổi điểm câu, điểm từng ý, từng bước chấm hoặc bỏ bớt ý, gõ bao nhiêu
 * cũng được; câu trong kho giữ nguyên. Khi web tự chia thì ưu tiên bậc 0,25 cho dễ chấm, không đủ mới chia nhỏ hơn.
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
/** Các bậc điểm khi web tự chia, lấy bậc lớn nhất vừa chia hết điểm vừa đủ cho mọi bước chấm. */
const GRAINS = [0.25, 0.05, 0.01];
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;

/** Chia `goal` bậc theo tỉ lệ `weights`, mỗi phần ít nhất `least`; `pairs` thì cộng từng hai bậc để điểm ý tròn hơn. */
function share(weights: readonly number[], least: readonly number[], goal: number, prefer: (a: number, b: number) => number, pairs: boolean) {
    const now = [...least], all = sum(weights);
    const gap = (index: number) => goal * weights[index] - now[index] * all;
    for (let left = goal - sum(now); left > 0;) {
        const at = weights.map((_, index) => index).filter(index => weights[index]).sort((a, b) => gap(b) - gap(a) || prefer(a, b))[0];
        const add = pairs && left > 1 && now[at] % 2 === 0 ? 2 : 1;
        now[at] += add; left -= add;
    }
    return now;
}

const grainOf = (total: number, count: number) => GRAINS.find(grain => { const units = total / grain; return Math.abs(units - Math.round(units)) < 1e-6 && Math.round(units) >= count; });

/** Chia lại điểm các bước chấm cho đủ `total`, giữ tỉ lệ giữa các ý; phần dư dành cho ý khó hơn, rồi tới ý sau. */
export function spreadMarks(steps: readonly (readonly number[])[], levels: readonly number[], total: number): number[][] {
    const count = sum(steps.map(part => part.length));
    if (!count || Math.abs(sum(steps.flat()) - total) < 1e-6) return steps.map(part => [...part]);
    // Ít điểm hơn cả bậc nhỏ nhất cho mỗi bước thì có bước 0 điểm.
    const found = grainOf(total, count), grain = found ?? 0.01, least = found ? 1 : 0, goal = Math.round(total / grain);
    const parts = share(steps.map(sum), steps.map(part => part.length * least), goal, (a, b) => levels[b] - levels[a] || b - a, true);
    return steps.map((part, index) => share(part, part.map(() => least), parts[index], (a, b) => b - a, false).map(value => tidy(value * grain)));
}

/** Một câu tự luận trong đề: điểm hiện tại của mọi ý và ý nào còn. */
export interface Essay {
    /** Điểm từng bước trong kho. */
    base: number[][];
    levels: number[];
    /** Điểm từng bước đang dùng, kể cả ý đã bỏ (để lấy lại đúng như cũ). */
    parts: number[][];
    drop: number[];
    kept: number[];
    total: number;
    /** Nhiều bước chấm mà ít điểm, web phải chia có bước dưới 0,25. Chỉ để nhắc, không chặn. */
    fine: boolean;
}

export function readEssay(statements: readonly { marking?: unknown }[], levels: readonly number[], price: number, mark: Mark = {}): Essay {
    const base = statements.map(part => readMarking(part.marking).map(step => step.points));
    const all = base.map((_, index) => index);
    const dropped = all.filter(index => mark.drop?.includes(index));
    // Luôn còn ít nhất một ý, kể cả khi bản lưu trên máy bị lệch với kho.
    const drop = dropped.length < all.length ? dropped : [], kept = all.filter(index => !drop.includes(index));
    const own = mark.parts?.length === base.length && mark.parts.every((part, index) => Array.isArray(part) && part.length === base[index].length && part.every(value => value >= 0)) ? mark.parts : undefined;
    const fit = own ? [] : spreadMarks(kept.map(index => base[index]), kept.map(index => levels[index]), mark.want ?? price);
    const parts = own ?? base.map((part, index) => fit[kept.indexOf(index)] ?? part);
    return { base, levels: [...levels], parts, drop, kept, total: tidy(sum(kept.map(index => sum(parts[index])))), fine: fit.flat().some(value => value < GRAINS[0]) };
}

export const partTotal = (essay: Essay, part: number) => tidy(sum(essay.parts[part]));

const withDrop = (drop: readonly number[], mark: Mark): Mark => ({ ...(drop.length ? { drop: [...drop].sort((a, b) => a - b) } : {}), ...mark });

/** Đổi điểm một ý; các bước của ý chia lại theo tỉ lệ trong kho. */
export function setPart(essay: Essay, part: number, value: number): Mark {
    const [next] = spreadMarks([essay.base[part]], [essay.levels[part]], value);
    return withDrop(essay.drop, { parts: essay.parts.map((steps, index) => index === part ? next : [...steps]) });
}
export const setStep = (essay: Essay, part: number, step: number, value: number): Mark =>
    withDrop(essay.drop, { parts: essay.parts.map((steps, index) => steps.map((old, at) => index === part && at === step ? value : old)) });
/** Bỏ một ý. Các ý còn lại giữ điểm; riêng câu đang phải chia bước dưới 0,25 thì giữ điểm cả câu, chia lại cho tròn hơn. */
export const dropPart = (essay: Essay, part: number, mark: Mark = {}): Mark =>
    withDrop([...essay.drop, part], essay.fine ? (mark.want === undefined ? {} : { want: mark.want }) : { parts: essay.parts.map(steps => [...steps]) });
export const restorePart = (essay: Essay, part: number, mark: Mark = {}): Mark => {
    const { drop: _, ...rest } = mark;
    return withDrop(essay.drop.filter(index => index !== part), rest);
};
/** Bỏ mọi điểm riêng để theo lại điểm chung; ý đã bỏ thì vẫn bỏ. */
export const followPrice = (marks: Marks): Marks => Object.fromEntries(Object.entries(marks).flatMap(([id, mark]) => mark.drop?.length ? [[id, { drop: mark.drop }]] : []));
