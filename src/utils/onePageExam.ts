import { applyExamImageWidths, type ExamImageWidths } from './examImageSizes';
import { hasParts, questionLevels } from './cognitiveLevels';
import { partPoints, WRITTEN_POINTS } from './writtenQuestion';
import { readStudyImages } from './studyImages';
import { lessonPool, lessonSelections, lessonTopics, lessonUnits, type LessonCandidate } from './lessonSpec';
import { buildMatrixExport, defaultMatrixExportSettings, type MatrixExportSettings } from './matrixExport';
import { fixedPoints } from './matrixPoints';
import { LESSON_LINES, specLessons, lessonTopicId } from '../data/lessonLines';
import type { MatrixAllocation } from './matrixPlan';
import type { SelectedQuestionItem } from '../services/examLatexService';

export const CHAPTER = 'g10-ch3';
export const CHAPTER_NAME = 'Công, năng lượng, công suất';
export const LESSONS = specLessons(CHAPTER).map(lesson => ({ id: lesson.id, name: lesson.name,
    short: 'Bài ' + lesson.id, title: lesson.name.replace(/^Bài \d+\.\s*/, '') }));

export type QType = 'trac_nghiem' | 'dung_sai' | 'tu_luan' | 'written';
export const TYPES: { type: QType; part: string; name: string; head: string; band: string; body: string }[] = [
    { type: 'trac_nghiem', part: 'I', name: 'Trắc nghiệm', head: 'bg-blue-700', band: 'bg-blue-100 text-blue-950', body: 'bg-blue-50' },
    { type: 'dung_sai', part: 'II', name: 'Đúng/Sai', head: 'bg-violet-700', band: 'bg-violet-100 text-violet-950', body: 'bg-violet-50' },
    { type: 'tu_luan', part: 'III', name: 'Trả lời ngắn', head: 'bg-amber-800', band: 'bg-amber-100 text-amber-950', body: 'bg-amber-50' },
    { type: 'written', part: 'IV', name: 'Tự luận', head: 'bg-emerald-800', band: 'bg-emerald-100 text-emerald-950', body: 'bg-emerald-50' },
];
export const typeOf = (type: string) => TYPES.find(item => item.type === type)!;
export const LEVEL_NAMES = ['', 'Nhận biết', 'Thông hiểu', 'Vận dụng'];
export const LEVEL_SHORT = ['', 'NB', 'TH', 'VD'];

/** Các cột của bảng ma trận, giống web: Đúng/Sai và Tự luận nhập theo số câu, Trả lời ngắn chỉ có Vận dụng. */
export const COLS: { key: string; type: QType; level: number; label: string }[] = [
    { key: 'trac_nghiem:1', type: 'trac_nghiem', level: 1, label: 'Nhận biết' },
    { key: 'trac_nghiem:2', type: 'trac_nghiem', level: 2, label: 'Thông hiểu' },
    { key: 'trac_nghiem:3', type: 'trac_nghiem', level: 3, label: 'Vận dụng' },
    { key: 'dung_sai:0', type: 'dung_sai', level: 0, label: 'Số câu' },
    { key: 'tu_luan:3', type: 'tu_luan', level: 3, label: 'Vận dụng' },
    { key: 'written:0', type: 'written', level: 0, label: 'Số câu' },
];

export interface Cand extends LessonCandidate {
    lesson: number;
    note: string;
    col: string;
    /** Số ý (hoặc câu) ở từng mức. */
    levels: number[];
    lines: string[];
    groups: number[];
}

export type Points = Record<string, number>;
export const pointOf = (col: { key: string; type: string }, points: Points) => fixedPoints(col.type) ?? points[col.key] ?? 0.25;

/** Câu trong kho như trang ma trận đang dùng; `sourceNote` ghi nguồn hoặc “Câu do AI hỗ trợ biên soạn”. */
export interface BankEntry extends LessonCandidate { sourceNote?: string }

/** Kho cho bản một trang: chỉ câu của chủ đề đã gắn đủ bài, mức độ và dòng yêu cầu cần đạt. */
export function loadBank(entries: readonly BankEntry[]) {
    const all = entries.flatMap(entry => {
        if (entry.chapterId !== CHAPTER || !entry.lesson) return [];
        const item = { ...entry.item, questionImages: readStudyImages(entry.item.questionImages), solutionImages: readStudyImages(entry.item.solutionImages) };
        const levels = questionLevels(item);
        const candidate: Cand = { ...entry, item, lesson: entry.lesson, note: entry.sourceNote ?? '', levels, col: item.type + ':' + (hasParts(item.type) ? 0 : levels[0]), lines: [],
            groups: [...new Set((entry.competencies ?? []).flatMap(code => code ? [Number(code[0])] : []))] };
        candidate.lines = lessonUnits(candidate).flatMap(unit => unit.line ? [unit.line.id] : []);
        return [candidate];
    });
    const pool = lessonPool(all, [CHAPTER]);
    const list = [...pool.byId.values()].filter(candidate => COLS.some(col => col.key === candidate.col));
    return { list, byId: pool.byId };
}
export type Bank = ReturnType<typeof loadBank>;

/** Điểm của câu ở mức 1, 2, 3 (vị trí 0 bỏ trống). */
export function levelPoints(candidate: Cand, points: Points): [number, number, number] {
    const { type, statements } = candidate.item;
    const result: [number, number, number] = [0, 0, 0];
    candidate.levels.forEach((level, index) => {
        if (level < 1) return;
        result[level - 1] += type === 'dung_sai' ? 1 / candidate.levels.length : type === 'written' ? partPoints(statements?.[index])
            : pointOf({ key: candidate.col, type }, points);
    });
    return result;
}
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const distance = (a: readonly number[], b: readonly number[]) => sum(a.map((value, index) => Math.abs(value - b[index])));

export type Ratio = [number, number, number];
export type Wanted = Record<QType, number>;

/**
 * Chọn đề: đủ số câu mỗi dạng, sát tỉ lệ mức độ giáo viên đặt (nếu có), rải đều các bài đã chọn, ít lặp YCCĐ và cố
 * có đủ ba thành tố năng lực. Tìm dần bằng cách đổi thử từng câu.
 */
export function makeExam(bank: Bank, lessons: readonly number[], wanted: Wanted, ratio: Ratio | undefined, points: Points, avoid: ReadonlySet<string>, last: ReadonlySet<string> = new Set()) {
    const short: string[] = [];
    const byType = new Map<QType, Cand[]>();
    const picks: Cand[] = [];
    const used = new Set<string>();
    for (const { type, name } of TYPES) {
        const list = bank.list.filter(candidate => candidate.item.type === type && lessons.includes(candidate.lesson)).sort(() => Math.random() - 0.5);
        byType.set(type, list);
        const take = list.slice(0, wanted[type]);
        if (take.length < wanted[type]) short.push(name + ' chỉ có ' + take.length + ' câu');
        take.forEach(candidate => { picks.push(candidate); used.add(candidate.item.id); });
    }
    if (!picks.length) return { ids: [] as string[], short };
    const vectors = new Map(bank.list.map(candidate => [candidate, levelPoints(candidate, points)]));
    const jitter = new Map(bank.list.map(candidate => [candidate, Math.random() * 0.6 + (avoid.has(candidate.item.id) ? 1.2 : 0) + (last.has(candidate.item.id) ? 4 : 0)]));
    const total = sum(picks.map(candidate => sum(vectors.get(candidate)!))) || 1;
    const groupsWanted = [1, 2, 3].filter(group => bank.list.some(candidate => lessons.includes(candidate.lesson) && wanted[candidate.item.type as QType] && candidate.groups.includes(group)));
    const cost = (set: readonly Cand[]) => {
        const level = [0, 0, 0];
        const perLesson: Record<number, number> = {};
        const perCell: Record<string, number> = {};
        const lines: Record<string, number> = {};
        const groups = new Set<number>();
        let value = 0;
        for (const candidate of set) {
            const vector = vectors.get(candidate)!;
            for (let index = 0; index < 3; index++) level[index] += vector[index];
            perLesson[candidate.lesson] = (perLesson[candidate.lesson] ?? 0) + sum(vector);
            const cell = candidate.item.type + candidate.lesson;
            perCell[cell] = (perCell[cell] ?? 0) + 1;
            for (const line of candidate.lines) { lines[line] = (lines[line] ?? 0) + 1; if (lines[line] > 1) value += 0.35; }
            candidate.groups.forEach(group => groups.add(group));
            value += jitter.get(candidate)!;
        }
        if (ratio) value += distance(level.map(score => score / total * 100), ratio) * 1.6;
        for (const lesson of lessons) {
            value += Math.abs((perLesson[lesson] ?? 0) - total / lessons.length) * 5;
            for (const { type } of TYPES) if (wanted[type]) value += Math.abs((perCell[type + lesson] ?? 0) - wanted[type] / lessons.length) * 1.2;
        }
        value += (groupsWanted.length - groupsWanted.filter(group => groups.has(group)).length) * 5;
        return value;
    };
    let current = cost(picks);
    let best = { cost: current, ids: picks.map(candidate => candidate.item.id) };
    const rounds = 9000;
    for (let step = 0; step < rounds; step++) {
        const at = Math.floor(Math.random() * picks.length);
        const old = picks[at];
        const list = byType.get(old.item.type as QType)!;
        const next = list[Math.floor(Math.random() * list.length)];
        if (used.has(next.item.id)) continue;
        picks[at] = next;
        const after = cost(picks);
        const heat = 5 * (1 - step / rounds) ** 2 + 0.01;
        if (after <= current || Math.random() < Math.exp((current - after) / heat)) {
            used.delete(old.item.id); used.add(next.item.id);
            current = after;
            if (after < best.cost) best = { cost: after, ids: picks.map(candidate => candidate.item.id) };
        } else picks[at] = old;
    }
    return { ids: best.ids, short };
}

/** Một câu để đổi hoặc thêm vào ô của ma trận: cùng bài, cùng dạng, cùng mức, ưu tiên câu giống mức nhất và YCCĐ chưa dùng. */
export function pickOne(bank: Bank, lesson: number, col: string, chosen: readonly string[], points: Points, seen: ReadonlySet<string>, like?: Cand) {
    const have = new Set(chosen);
    const lines = new Set(chosen.flatMap(id => bank.byId.get(id)?.lines ?? []));
    const options = bank.list.filter(candidate => candidate.lesson === lesson && candidate.col === col && !have.has(candidate.item.id));
    const fresh = options.filter(candidate => !seen.has(candidate.item.id));
    const list = fresh.length ? fresh : options;
    const target = like && levelPoints(like, points);
    const score = (candidate: Cand) => (target ? distance(levelPoints(candidate, points), target) * 10 : 0)
        + sum(candidate.lines.map(line => lines.has(line) ? 0.5 : 0)) + Math.random();
    return list.map(candidate => ({ candidate, score: score(candidate) })).sort((a, b) => a.score - b.score)[0]?.candidate;
}

const LINE_ORDER = new Map(LESSON_LINES.map((line, index) => [line.id, index]));
/** Thứ tự ban đầu của câu trong đề: mức thấp trước, rồi theo dòng YCCĐ. */
export function sortIds(bank: Bank, ids: readonly string[]) {
    const rank = (id: string) => { const candidate = bank.byId.get(id)!; return Math.min(...candidate.levels) * 1000 + (LINE_ORDER.get(candidate.lines[0]) ?? 999); };
    return [...ids].sort((a, b) => rank(a) - rank(b));
}

export const cellOf = (candidate: Cand) => candidate.lesson + '|' + candidate.col;

/** Từ các câu đã chọn dựng ra ma trận, thứ tự câu trong đề và bản đặc tả (dùng đúng phần tính của web). */
export function deriveExam(bank: Bank, chosen: readonly string[], points: Points, settings: Partial<MatrixExportSettings>,
    outcomes: Record<string, string>, widths: ExamImageWidths) {
    const cands = chosen.flatMap(id => bank.byId.get(id) ?? []);
    const counts: Record<string, number> = {};
    for (const candidate of cands) counts[cellOf(candidate)] = (counts[cellOf(candidate)] ?? 0) + 1;
    const allocations = LESSONS.flatMap(lesson => COLS.flatMap(col => {
        const count = counts[lesson.id + '|' + col.key];
        return count ? [{ chapterId: CHAPTER, chapter: CHAPTER_NAME, topicId: lessonTopicId(lesson.id), topic: lesson.name, type: col.type,
            level: col.level, count, ...(hasParts(col.type) ? {} : { points: pointOf(col, points) }) } as MatrixAllocation] : [];
    }));
    const topics = lessonTopics(allocations) ?? [];
    const { selections } = lessonSelections(allocations, topics, new Set(chosen), bank.byId);
    // Trong mỗi ô, câu đứng theo thứ tự đã chọn: đổi một câu thì câu mới ở đúng chỗ câu cũ.
    const place = new Map(chosen.map((id, index) => [id, index]));
    const cells = new Map<string, typeof selections>();
    for (const selection of selections) {
        const key = cellOf(bank.byId.get(selection.item.id)!);
        cells.set(key, [...(cells.get(key) ?? []), selection]);
    }
    for (const list of cells.values()) {
        const slots = list.map(selection => selection.slot);
        const sorted = list.map(selection => ({ ...selection })).sort((a, b) => place.get(a.item.id)! - place.get(b.item.id)!);
        list.forEach((selection, index) => Object.assign(selection, sorted[index], { slot: slots[index] }));
    }
    const full: MatrixExportSettings = { ...defaultMatrixExportSettings(), ...settings };
    const plain = buildMatrixExport(allocations, selections, full);
    // YCCĐ sửa tay lưu theo câu và ý, nên đổi số câu trong ma trận không làm mất chỗ đã sửa.
    const stable = (key: string) => key.split('|').slice(-2).join('|');
    const edited = Object.fromEntries(plain.units.flatMap(unit => outcomes[stable(unit.key)] ? [[unit.key, outcomes[stable(unit.key)]]] : []));
    const doc = Object.keys(edited).length ? buildMatrixExport(allocations, selections, full, edited) : plain;
    const order: Record<QType, SelectedQuestionItem[]> = { trac_nghiem: [], dung_sai: [], tu_luan: [], written: [] };
    selections.forEach(selection => order[selection.item.type as QType].push(selection.item));
    const items = applyExamImageWidths(TYPES.flatMap(({ type }) => order[type]), widths);
    const numbers = new Map<string, number>();
    TYPES.forEach(({ type }) => order[type].forEach((item, index) => numbers.set(item.id, index + 1)));
    const lessonScores = Object.fromEntries(LESSONS.map(lesson => [lesson.id, 0]));
    cands.forEach(candidate => { lessonScores[candidate.lesson] += sum(levelPoints(candidate, points)); });
    return { counts, doc, items, numbers, lessonScores, editedKeys: new Set(Object.keys(edited)), stable };
}
export type Exam = ReturnType<typeof deriveExam>;

export const FIXED_POINTS: Partial<Record<QType, number>> = { dung_sai: 1, written: WRITTEN_POINTS };

// ---- Bản một trang ----
/** Ô đang chọn: cùng một ô được đánh dấu ở ma trận và ở đề. */
export interface Sel { lesson: number; col: string; id?: string }
export const selOf = (candidate: Cand, withId = false): Sel => ({ lesson: candidate.lesson, col: candidate.col, ...(withId ? { id: candidate.item.id } : {}) });
export const colOf = (key: string) => COLS.find(col => col.key === key)!;
export const cellName = (lesson: number, key: string) => 'Bài ' + lesson + ' · ' + typeOf(colOf(key).type).name + (colOf(key).type === 'trac_nghiem' ? ' · ' + colOf(key).label : '');

/** Yêu cầu cần đạt mà câu đánh giá; câu nhiều ý thì gộp các ý cùng một yêu cầu. */
export function goalsOf(candidate: Cand, outcomes: Record<string, string>) {
    const goals: { labels: string[]; levels: number[]; text: string }[] = [];
    for (const unit of lessonUnits(candidate)) {
        const text = outcomes[candidate.item.id + '|' + unit.index] ?? unit.line?.text ?? '';
        if (!text) continue;
        const same = goals.find(goal => goal.text === text);
        if (same) { same.labels.push(unit.label); if (!same.levels.includes(unit.level)) same.levels.push(unit.level); }
        else goals.push({ labels: unit.label ? [unit.label] : [], levels: [unit.level], text });
    }
    return goals;
}

/** Đề tương đương: giữ nguyên số câu ở mọi ô của ma trận, thay hết câu. Ô nào kho hết câu thì giữ câu cũ. */
export function twinExam(bank: Bank, chosen: readonly string[], points: Points, seen: ReadonlySet<string>) {
    const next: string[] = [];
    let kept = 0;
    for (const id of chosen) {
        const old = bank.byId.get(id)!;
        const found = pickOne(bank, old.lesson, old.col, [...chosen, ...next], points, seen, old);
        if (found) next.push(found.item.id); else { next.push(id); kept++; }
    }
    return { chosen: next, kept };
}
// ---- Số câu và điểm giáo viên định ra, tách khỏi ma trận: ma trận do giáo viên tự chia, web không đụng vào. ----
export interface Plan { wanted: Wanted; points: Points }
export const MAX_COUNT = 40;
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;
const whole = (value: number) => Math.abs(value - Math.round(value)) < 1e-6;
/** Điểm một câu của dạng; undefined khi trắc nghiệm để điểm riêng từng mức. */
export function priceOf(type: QType, points: Points) {
    const prices = [...new Set(COLS.filter(col => col.type === type).map(col => pointOf(col, points)))];
    return prices.length === 1 ? prices[0] : undefined;
}
/** Điểm cả phần. `mixed`: điểm trắc nghiệm tính theo ma trận, dùng khi mỗi mức một điểm riêng. */
export const partScore = (plan: Plan, type: QType, mixed: number) => { const price = priceOf(type, plan.points); return price === undefined ? mixed : tidy(plan.wanted[type] * price); };
export const planTotal = (plan: Plan, mixed: number) => tidy(sum(TYPES.map(({ type }) => partScore(plan, type, mixed))));
const withPart = (plan: Plan, type: QType, count: number, price?: number): Plan => ({ wanted: { ...plan.wanted, [type]: count },
    points: price === undefined || FIXED_POINTS[type] !== undefined ? plan.points : { ...plan.points, ...Object.fromEntries(COLS.filter(col => col.type === type).map(col => [col.key, price])) } });
/** Số câu cho vừa số điểm: giữ điểm mỗi câu nếu chia hết, không thì dùng câu 0,25 điểm. */
const fitCount = (score: number, price: number) => [price, 0.25].flatMap(each => whole(score / each) && score / each <= MAX_COUNT + 1e-6 ? [{ count: Math.round(score / each), price: each }] : [])[0];

/** Bù cho đủ thang điểm bằng Trắc nghiệm, rồi tới Trả lời ngắn; không đổi phần giáo viên vừa sửa. */
export function balancePlan(plan: Plan, edited: QType | undefined, scale: number, mixed: number): Plan {
    let next = plan;
    for (const type of ['trac_nghiem', 'tu_luan'] as const) {
        const price = priceOf(type, next.points), gap = tidy(scale - planTotal(next, mixed));
        if (!gap || type === edited || price === undefined) continue;
        const found = fitCount(tidy(Math.max(0, partScore(next, type, mixed) + gap)), price);
        if (found) next = withPart(next, type, found.count, found.price);
    }
    return next;
}
export type PlanField = 'diem' | 'cau' | 'gia';
/** Giáo viên sửa một ô của bảng số câu và điểm. Số không chia chẵn thì trả về các cách gần nhất để giáo viên chọn, không tự làm tròn. */
export function editPlan(plan: Plan, field: PlanField, type: QType, value: number, auto: boolean, scale: number, mixed: number): { plan?: Plan; why?: string; options: Plan[] } {
    const fixed = FIXED_POINTS[type], price = priceOf(type, plan.points), count = plan.wanted[type], score = partScore(plan, type, mixed), { name } = typeOf(type);
    const say = (number: number) => String(tidy(number)).replace('.', ',');
    const near = (counts: number[], make: (count: number) => Plan) => [...new Set(counts)].filter(item => item > 0 && item <= MAX_COUNT).map(make);
    const done = (next: Plan) => auto ? balancePlan(next, type, scale, mixed) : next;
    if (field === 'cau') return { plan: done(withPart(plan, type, Math.min(MAX_COUNT, Math.max(0, Math.round(value))))), options: [] };
    if (field === 'gia') {
        if (!auto || !score || price === undefined || whole(score / value) && score / value <= MAX_COUNT) return { plan: done(withPart(plan, type, auto && score && price !== undefined ? Math.round(score / value) : count, value)), options: [] };
        return { why: say(score) + ' điểm không chia chẵn cho câu ' + say(value) + ' điểm.', options: near([Math.floor(score / value), Math.ceil(score / value)], item => done(withPart(plan, type, item, value))) };
    }
    if (fixed !== undefined || auto || !count || !value) {
        const found = fixed !== undefined ? (whole(value / fixed) && value / fixed <= MAX_COUNT ? { count: Math.round(value / fixed), price: fixed } : undefined) : fitCount(value, price ?? 0.25);
        if (found) return { plan: done(withPart(plan, type, found.count, found.price)), options: [] };
        const step = fixed ?? 0.25;
        return { why: fixed !== undefined ? 'Mỗi câu ' + name + ' ' + say(fixed) + ' điểm nên không ra ' + say(value) + ' điểm được.' : say(value) + ' điểm không chia chẵn thành câu được.',
            options: near([Math.floor(value / step), Math.ceil(value / step)], item => { const fit = fixed !== undefined ? { count: item, price: fixed } : fitCount(tidy(item * step), price ?? 0.25); return done(withPart(plan, type, fit?.count ?? item, fit?.price ?? step)); }) };
    }
    // Tự nhập cả số câu và điểm: điểm mỗi câu là kết quả, lấy tới 0,05.
    if (whole(value / count / 0.05)) return { plan: withPart(plan, type, count, tidy(value / count)), options: [] };
    const good = (item: number) => whole(value / item / 0.05);
    const list = Array.from({ length: MAX_COUNT }, (_, index) => index + 1).filter(good);
    return { why: say(value) + ' điểm chia cho ' + count + ' câu không chẵn.', options: near([...list.filter(item => item < count).slice(-1), ...list.filter(item => item > count).slice(0, 1)], item => withPart(plan, type, item, tidy(value / item))) };
}
