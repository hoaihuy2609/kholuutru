import { applyExamImageWidths, type ExamImageWidths } from './examImageSizes';
import { hasParts, questionLevels } from './cognitiveLevels';
import { partPoints, readMarking, WRITTEN_POINTS } from './writtenQuestion';
import { readStudyImages } from './studyImages';
import { lessonPool, lessonSelections, lessonTopics, lessonUnits, type LessonCandidate } from './lessonSpec';
import { buildMatrixExport, defaultMatrixExportSettings, levelShare, type MatrixExportSettings, type LevelShare } from './matrixExport';
import { TRUE_FALSE_POINTS } from './matrixPoints';
import { readEssay, type Essay, type Mark, type Marks } from './essayMarks';
import { EXAM_CHAPTERS, opensAllChapters } from '../data/examChapters';
import { LESSON_LINES, specLessons, lessonTopicId } from '../data/lessonLines';
import type { MatrixAllocation } from './matrixPlan';
import type { SelectedQuestionItem } from '../services/examLatexService';

/** Chương đang mở: link thường chỉ có chương đầu, ?full=2 mở đủ. */
export const CHAPTERS = typeof location !== 'undefined' && opensAllChapters(location.search) ? EXAM_CHAPTERS : EXAM_CHAPTERS.slice(0, 1);
const CHAPTER_IDS = CHAPTERS.map(chapter => chapter.id);
export const LESSONS = CHAPTERS.flatMap(chapter => specLessons(chapter.id).map(lesson => ({ id: lesson.id, chapter, name: lesson.name,
    short: 'Bài ' + lesson.id, title: lesson.name.replace(/^Bài \d+\.\s*/, '') })));

export type QType = 'trac_nghiem' | 'dung_sai' | 'tu_luan' | 'written';
export const TYPES: { type: QType; part: string; name: string; head: string; band: string; body: string }[] = [
    { type: 'trac_nghiem', part: 'I', name: 'Trắc nghiệm', head: 'bg-blue-700', band: 'bg-blue-100 text-blue-950', body: 'bg-blue-50' },
    { type: 'dung_sai', part: 'II', name: 'Đúng/Sai', head: 'bg-violet-700', band: 'bg-violet-100 text-violet-950', body: 'bg-violet-50' },
    { type: 'tu_luan', part: 'III', name: 'Trả lời ngắn', head: 'bg-amber-800', band: 'bg-amber-100 text-amber-950', body: 'bg-amber-50' },
    { type: 'written', part: 'IV', name: 'Tự luận', head: 'bg-emerald-800', band: 'bg-emerald-100 text-emerald-950', body: 'bg-emerald-50' },
];
/** Số câu còn thiếu, đang dư so với bảng số câu, ghi rõ từng dạng: "1 câu Trắc nghiệm, 2 Tự luận"; đủ thì để trống. */
export function countGaps(wanted: Readonly<Record<QType, number>>, have: Readonly<Record<QType, number>>) {
    const list = (sign: number) => TYPES.map(({ type, name }) => ({ name, count: sign * (wanted[type] - have[type]) })).filter(({ count }) => count > 0)
        .map(({ name, count }, index) => count + (index ? ' ' : ' câu ') + name).join(', ');
    return { missing: list(1), surplus: list(-1) };
}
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
    /** Vị trí trong kho của từng ý, khi câu tự luận trong đề đã bỏ bớt ý. */
    origin?: number[];
}

export type Points = Record<string, number>;
/** Mặc định mỗi câu Đúng/Sai 1 điểm, mỗi câu Tự luận 1,5 điểm; dạng nào giáo viên cũng đổi được. */
export const pointOf = (col: { key: string; type: string }, points: Points) =>
    points[col.key] ?? (col.type === 'dung_sai' ? TRUE_FALSE_POINTS : col.type === 'written' ? WRITTEN_POINTS : 0.25);
export const essayPrice = (points: Points) => pointOf({ key: 'written:0', type: 'written' }, points);

/** Ghi lại dòng yêu cầu cần đạt và nhóm năng lực theo các ý của câu. */
const traced = (candidate: Cand): Cand => ({ ...candidate, lines: lessonUnits(candidate).flatMap(unit => unit.line ? [unit.line.id] : []),
    groups: [...new Set((candidate.competencies ?? []).flatMap(code => code ? [Number(code[0])] : []))] });

/** Câu trong kho như trang ma trận đang dùng; `sourceNote` ghi nguồn hoặc “Câu do AI hỗ trợ biên soạn”. */
export interface BankEntry extends LessonCandidate { sourceNote?: string }

/** Kho cho bản một trang: chỉ câu của các chương đang mở, đã gắn đủ bài, mức độ và dòng yêu cầu cần đạt. */
export function loadBank(entries: readonly BankEntry[]) {
    const all = entries.flatMap(entry => {
        if (!entry.chapterId || !CHAPTER_IDS.includes(entry.chapterId) || !entry.lesson) return [];
        const item = { ...entry.item, questionImages: readStudyImages(entry.item.questionImages), solutionImages: readStudyImages(entry.item.solutionImages) };
        const levels = questionLevels(item);
        return [traced({ ...entry, item, lesson: entry.lesson, note: entry.sourceNote ?? '', levels, col: item.type + ':' + (hasParts(item.type) ? 0 : levels[0]), lines: [], groups: [] })];
    });
    const pool = lessonPool(all, CHAPTER_IDS);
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
        result[level - 1] += type === 'dung_sai' ? pointOf({ key: candidate.col, type }, points) / candidate.levels.length : type === 'written' ? partPoints(statements?.[index])
            : pointOf({ key: candidate.col, type }, points);
    });
    return result;
}
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const tidy = (value: number) => Math.round(value * 1e6) / 1e6;

/** Câu tự luận đúng như trong đề: bỏ các ý giáo viên đã bỏ, thay điểm các bước chấm. Đề, hướng dẫn chấm, ma trận đều đọc từ đây. */
export function applyEssay(candidate: Cand, essay: Essay): Cand {
    const statements = candidate.item.statements ?? [], { kept, parts, base } = essay;
    if (!essay.drop.length && parts.every((part, index) => part.every((value, step) => value === base[index][step]))) return candidate;
    return traced({ ...candidate, origin: kept, levels: kept.map(index => candidate.levels[index]),
        specLines: candidate.specLines && kept.map(index => candidate.specLines![index]), competencies: candidate.competencies && kept.map(index => candidate.competencies![index]),
        item: { ...candidate.item, statements: kept.map((index, at) => ({ ...statements[index], label: 'abcd'[at] ?? '',
            marking: readMarking(statements[index].marking).map((step, line) => ({ ...step, points: parts[index][line] })) })) } });
}
export const essayOf = (candidate: Cand, points: Points, marks: Marks) =>
    readEssay(candidate.item.statements ?? [], candidate.levels, essayPrice(points), marks[candidate.item.id]);

/** Các câu tự luận trong đề. `own` là phần chênh so với điểm chung, chỉ có khi có câu mang điểm riêng. */
export function readEssays(bank: Bank, chosen: readonly string[], points: Points, marks: Marks) {
    const essays = new Map<string, Essay>();
    for (const id of chosen) { const candidate = bank.byId.get(id); if (candidate?.item.type === 'written') essays.set(id, essayOf(candidate, points, marks)); }
    const gaps = [...essays.values()].map(essay => tidy(essay.total - essayPrice(points)));
    return { essays, own: gaps.some(Boolean) ? tidy(sum(gaps)) : undefined };
}
/** Câu thay cho câu cũ giữ điểm riêng của câu cũ; điểm của câu không còn trong đề thì bỏ. */
export function carryMarks(marks: Marks, before: readonly string[], after: readonly string[], essays: ReadonlyMap<string, Essay>): Marks {
    const next: Marks = Object.fromEntries(Object.entries(marks).filter(([id]) => after.includes(id)));
    if (before.length === after.length) before.forEach((id, index) => {
        const essay = essays.get(id), mark = marks[id];
        if (after[index] !== id && !after.includes(id) && !before.includes(after[index]) && essay && (mark?.parts || mark?.want !== undefined)) next[after[index]] = { want: essay.total };
    });
    return next;
}
const distance = (a: readonly number[], b: readonly number[]) => sum(a.map((value, index) => Math.abs(value - b[index])));

export { levelShare };
export type Ratio = LevelShare;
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
    const vectors = new Map(bank.list.map(candidate => [candidate, levelPoints(candidate.item.type === 'written' ? applyEssay(candidate, essayOf(candidate, points, {})) : candidate, points)]));
    const jitter = new Map(bank.list.map(candidate => [candidate, Math.random() * 0.6 + (avoid.has(candidate.item.id) ? 1.2 : 0) + (last.has(candidate.item.id) ? 4 : 0)]));
    const total = sum(picks.map(candidate => sum(vectors.get(candidate)!))) || 1;
    const groupsWanted = [1, 2, 3].filter(group => bank.list.some(candidate => lessons.includes(candidate.lesson) && wanted[candidate.item.type as QType] && candidate.groups.includes(group)));
    /** Độ lệch so với tỉ lệ đã đặt, và mức coi trọng nó so với các tiêu chí khác. */
    let off = 0, weight = 1.6;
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
        off = ratio ? distance(level.map(score => score / total * 100), ratio) : 0;
        value += off * weight;
        for (const lesson of lessons) {
            value += Math.abs((perLesson[lesson] ?? 0) - total / lessons.length) * 5;
            for (const { type } of TYPES) if (wanted[type]) value += Math.abs((perCell[type + lesson] ?? 0) - wanted[type] / lessons.length) * 1.2;
        }
        value += (groupsWanted.length - groupsWanted.filter(group => groups.has(group)).length) * 5;
        return value;
    };
    const search = () => {
        let current = cost(picks);
        let best = { cost: current, off, set: [...picks] };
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
                if (after < best.cost) best = { cost: after, off, set: [...picks] };
            } else picks[at] = old;
        }
        return best;
    };
    let best = search();
    /** Đổi một hoặc hai câu để ra đúng tỉ lệ, trong các cách đổi được thì lấy cách ít ảnh hưởng tiêu chí khác nhất. */
    const settle = (set: readonly Cand[]) => {
        const code = (vector: readonly number[]) => vector.map(value => Math.round(value * 1e4)).join();
        const have = new Set(set.map(candidate => candidate.item.id)), kinds = new Map<QType, Map<string, Cand[]>>();
        for (const [type, list] of byType) {
            const kind = new Map<string, Cand[]>();
            for (const candidate of list) if (!have.has(candidate.item.id)) { const key = code(vectors.get(candidate)!); kind.set(key, [...(kind.get(key) ?? []), candidate]); }
            kind.forEach(same => same.sort((a, b) => jitter.get(a)! - jitter.get(b)!));
            kinds.set(type, kind);
        }
        const typed = (at: number) => kinds.get(set[at].item.type as QType)!;
        const gap = [0, 1, 2].map(level => ratio![level] * total / 100 - sum(set.map(candidate => vectors.get(candidate)![level])));
        let found: { cost: number; off: number; set: Cand[] } | undefined;
        const take = (...swaps: [number, Cand | undefined][]) => {
            if (swaps.some(([, candidate]) => !candidate)) return;
            const next = [...set];
            swaps.forEach(([at, candidate]) => { next[at] = candidate!; });
            const value = cost(next);
            if (!found || value < found.cost) found = { cost: value, off, set: next };
        };
        const wantedOf = (at: number, left: readonly number[]) => code(left.map((value, level) => value + vectors.get(set[at])![level]));
        set.forEach((_, at) => typed(at).get(wantedOf(at, gap))?.slice(0, 6).forEach(candidate => take([at, candidate])));
        if (!found) set.forEach((old, at) => typed(at).forEach(([first]) => {
            const left = gap.map((value, level) => value + vectors.get(old)![level] - vectors.get(first)![level]);
            for (let other = at + 1; other < set.length; other++) take([at, first], [other, typed(other).get(wantedOf(other, left))?.find(candidate => candidate !== first)]);
        }));
        return found;
    };
    // Chưa đúng tỉ lệ thì đổi thêm một hai câu, hoặc tìm lại và coi trọng tỉ lệ hơn; vẫn không được nghĩa là số câu và điểm này không ra được tỉ lệ đó.
    for (const heavier of [0, 8, 40, 40]) {
        if (!ratio || best.off < 0.05) break;
        let again = best;
        if (heavier) {
            weight = heavier;
            picks.splice(0, picks.length, ...best.set);
            used.clear(); picks.forEach(candidate => used.add(candidate.item.id));
            again = search();
        }
        if (again.off >= 0.05) again = settle(again.set) ?? again;
        if (again.off < best.off - 1e-6) best = again;
    }
    return { ids: best.set.map(candidate => candidate.item.id), short };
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
    outcomes: Record<string, string>, widths: ExamImageWidths, marks: Marks = {}) {
    const { essays, own } = readEssays(bank, chosen, points, marks);
    const cands = chosen.flatMap(id => { const candidate = bank.byId.get(id), essay = essays.get(id); return candidate ? [essay ? applyEssay(candidate, essay) : candidate] : []; });
    const byId = new Map(cands.map(candidate => [candidate.item.id, candidate]));
    const counts: Record<string, number> = {};
    for (const candidate of cands) counts[cellOf(candidate)] = (counts[cellOf(candidate)] ?? 0) + 1;
    const allocations = LESSONS.flatMap(lesson => COLS.flatMap(col => {
        const count = counts[lesson.id + '|' + col.key];
        return count ? [{ chapterId: lesson.chapter.id, chapter: lesson.chapter.name, topicId: lessonTopicId(lesson.id), topic: lesson.name, type: col.type,
            level: col.level, count, ...(hasParts(col.type) ? {} : { points: pointOf(col, points) }) } as MatrixAllocation] : [];
    }));
    const topics = lessonTopics(allocations) ?? [];
    const { selections } = lessonSelections(allocations, topics, new Set(chosen), byId);
    // Trong mỗi ô, câu đứng theo thứ tự đã chọn: đổi một câu thì câu mới ở đúng chỗ câu cũ.
    const place = new Map(chosen.map((id, index) => [id, index]));
    const cells = new Map<string, typeof selections>();
    for (const selection of selections) {
        const key = cellOf(byId.get(selection.item.id)!);
        cells.set(key, [...(cells.get(key) ?? []), selection]);
    }
    for (const list of cells.values()) {
        const slots = list.map(selection => selection.slot);
        const sorted = list.map(selection => ({ ...selection })).sort((a, b) => place.get(a.item.id)! - place.get(b.item.id)!);
        list.forEach((selection, index) => Object.assign(selection, sorted[index], { slot: slots[index] }));
    }
    const base = defaultMatrixExportSettings();
    const full: MatrixExportSettings = { ...base, points: { ...base.points, dung_sai: pointOf(colOf('dung_sai:0'), points) }, ...settings };
    const plain = buildMatrixExport(allocations, selections, full);
    // YCCĐ sửa tay lưu theo câu và ý, nên đổi số câu trong ma trận không làm mất chỗ đã sửa.
    const stable = (key: string) => { const [id, index] = key.split('|').slice(-2); return id + '|' + (byId.get(id)?.origin?.[Number(index)] ?? index); };
    const edited = Object.fromEntries(plain.units.flatMap(unit => outcomes[stable(unit.key)] ? [[unit.key, outcomes[stable(unit.key)]]] : []));
    const doc = Object.keys(edited).length ? buildMatrixExport(allocations, selections, full, edited) : plain;
    const order: Record<QType, SelectedQuestionItem[]> = { trac_nghiem: [], dung_sai: [], tu_luan: [], written: [] };
    selections.forEach(selection => order[selection.item.type as QType].push(selection.item));
    const items = applyExamImageWidths(TYPES.flatMap(({ type }) => order[type]), widths);
    const numbers = new Map<string, number>();
    TYPES.forEach(({ type }) => order[type].forEach((item, index) => numbers.set(item.id, index + 1)));
    const lessonScores = Object.fromEntries(LESSONS.map(lesson => [lesson.id, 0]));
    cands.forEach(candidate => { lessonScores[candidate.lesson] += sum(levelPoints(candidate, points)); });
    return { counts, doc, items, numbers, lessonScores, editedKeys: new Set(Object.keys(edited)), stable, byId, essays, own };
}
export type Exam = ReturnType<typeof deriveExam>;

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
        const text = outcomes[candidate.item.id + '|' + (candidate.origin?.[unit.index] ?? unit.index)] ?? unit.line?.text ?? '';
        if (!text) continue;
        const same = goals.find(goal => goal.text === text);
        if (same) { same.labels.push(unit.label); if (!same.levels.includes(unit.level)) same.levels.push(unit.level); }
        else goals.push({ labels: unit.label ? [unit.label] : [], levels: [unit.level], text });
    }
    return goals;
}
/** Tên ghi trên dải dưới mỗi câu. Ô trắc nghiệm đã có mức độ trong tên; các dạng khác thì ghi mức của các ý trong câu. */
export function questionLabel(candidate: Cand, goals: { levels: number[] }[]) {
    const levels = candidate.item.type === 'trac_nghiem' ? [] : [...new Set(goals.flatMap(goal => goal.levels))].sort();
    return [cellName(candidate.lesson, candidate.col), levels.map(level => LEVEL_NAMES[level]).join(', ')].filter(Boolean).join(' · ');
}
/** Chữ đậm đầu dòng yêu cầu cần đạt: câu nhiều ý thì ghi rõ ý nào, mức nào. */
export const goalLabel = ({ labels, levels }: { labels: string[]; levels: number[] }) => labels.length
    ? 'Ý ' + labels.map(label => label.replace(')', '')).join(', ') + ' (' + levels.map(level => LEVEL_SHORT[level]).join(', ') + '): ' : 'Yêu cầu cần đạt: ';

/**
 * Đề tương đương: giữ nguyên số câu ở mọi ô của ma trận, thay hết câu. Ô nào kho hết câu thì giữ câu cũ.
 * Câu Đúng/Sai, Tự luận có nhiều ý ở nhiều mức, nên các câu này được chọn cùng lúc để tổng điểm từng mức vẫn như đề cũ;
 * kho không có cách nào như vậy thì lấy cách gần nhất.
 */
export function twinExam(bank: Bank, chosen: readonly string[], points: Points, seen: ReadonlySet<string>, marks: Marks = {}) {
    const next = new Map<string, Cand>(), lines = new Set<string>();
    const olds = chosen.map(id => bank.byId.get(id)!), whole = olds.filter(old => hasParts(old.item.type));
    let kept = 0;
    for (const old of olds) {
        if (whole.includes(old)) continue;
        const found = pickOne(bank, old.lesson, old.col, [...chosen, ...[...next.values()].map(candidate => candidate.item.id)], points, seen, old);
        if (!found) kept++;
        next.set(old.item.id, found ?? old);
        (found ?? old).lines.forEach(line => lines.add(line));
    }
    const vector = (candidate: Cand, mark?: Mark) => levelPoints(candidate.item.type === 'written'
        ? applyEssay(candidate, essayOf(candidate, points, mark ? { [candidate.item.id]: mark } : {})) : candidate, points);
    const code = (value: readonly number[]) => value.map(score => Math.round(score * 1e4)).join();
    const add = (one: readonly number[], other: readonly number[]) => one.map((score, level) => score + other[level]);
    interface Way { cost: number; level: number[]; picks: Cand[] }
    let ways = new Map<string, Way>([['', { cost: 0, level: [0, 0, 0], picks: [] }]]), target = [0, 0, 0];
    for (const old of whole) {
        const mark = marks[old.item.id], before = vector(old, mark);
        const carried = old.item.type === 'written' && mark ? { want: tidy(sum(before)) } : undefined;
        target = add(target, before);
        const kinds = new Map<string, { level: number[]; list: { candidate: Cand; cost: number }[] }>();
        for (const candidate of bank.list) {
            if (cellOf(candidate) !== cellOf(old) || chosen.includes(candidate.item.id)) continue;
            const level = vector(candidate, carried), key = code(level), kind = kinds.get(key) ?? { level, list: [] };
            kind.list.push({ candidate, cost: (seen.has(candidate.item.id) ? 3 : 0) + distance(level, before) * 0.5 + sum(candidate.lines.map(line => lines.has(line) ? 0.2 : 0)) + Math.random() });
            kinds.set(key, kind);
        }
        if (!kinds.size) { kept++; kinds.set(code(before), { level: before, list: [{ candidate: old, cost: 0 }] }); }
        kinds.forEach(kind => kind.list.sort((one, other) => one.cost - other.cost));
        const after = new Map<string, Way>();
        for (const way of ways.values()) for (const { level, list } of kinds.values()) {
            const found = list.find(({ candidate }) => !way.picks.includes(candidate));
            if (!found) continue;
            const reached = add(way.level, level), key = code(reached), cost = way.cost + found.cost;
            if (cost < (after.get(key)?.cost ?? Infinity)) after.set(key, { cost, level: reached, picks: [...way.picks, found.candidate] });
        }
        // Ô có nhiều câu hơn số câu còn lại của kho thì câu cuối giữ nguyên.
        if (!after.size) { kept++; for (const [key, way] of ways) after.set(key, { ...way, level: add(way.level, before), picks: [...way.picks, old] }); }
        ways = after.size <= 1500 ? after : new Map([...after].sort(([, one], [, other]) => one.cost - other.cost).slice(0, 1500));
    }
    const best = ways.get(code(target)) ?? [...ways.values()].sort((one, other) => distance(one.level, target) * 10 + one.cost - distance(other.level, target) * 10 - other.cost)[0];
    whole.forEach((old, index) => next.set(old.item.id, best.picks[index]));
    return { chosen: chosen.map(id => next.get(id)!.item.id), kept };
}
// ---- Số câu và điểm giáo viên định ra, tách khỏi ma trận: ma trận do giáo viên tự chia, web không đụng vào. ----
/** `own`: phần chênh của các câu tự luận mang điểm riêng; không có nghĩa là mọi câu theo điểm chung. */
export interface Plan { wanted: Wanted; points: Points; own?: number }
export const MAX_COUNT = 40;
const MAX_ESSAY = 10;
const whole = (value: number) => Math.abs(value - Math.round(value)) < 1e-6;
/** Điểm một câu của dạng; undefined khi trắc nghiệm để điểm riêng từng mức. */
export function priceOf(type: QType, points: Points) {
    const prices = [...new Set(COLS.filter(col => col.type === type).map(col => pointOf(col, points)))];
    return prices.length === 1 ? prices[0] : undefined;
}
/** Điểm cả phần. `mixed`: điểm trắc nghiệm tính theo ma trận, dùng khi mỗi mức một điểm riêng. */
export const partScore = (plan: Plan, type: QType, mixed: number) => { const price = priceOf(type, plan.points); return price === undefined ? mixed : tidy(plan.wanted[type] * price + (type === 'written' ? plan.own ?? 0 : 0)); };
export const planTotal = (plan: Plan, mixed: number) => tidy(sum(TYPES.map(({ type }) => partScore(plan, type, mixed))));
const withPart = (plan: Plan, type: QType, count: number, price?: number): Plan => ({ wanted: { ...plan.wanted, [type]: count },
    points: price === undefined ? plan.points : { ...plan.points, ...Object.fromEntries(COLS.filter(col => col.type === type).map(col => [col.key, price])) },
    // Đặt điểm chung cho Tự luận thì mọi câu theo điểm đó, không còn câu mang điểm riêng.
    ...(plan.own === undefined || type === 'written' && price !== undefined ? {} : { own: plan.own }) });
/** Số câu cho vừa số điểm: giữ điểm mỗi câu nếu chia hết, không thì dùng câu 0,25 điểm. */
const fitCount = (score: number, price: number) => [price, 0.25].flatMap(each => whole(score / each) && score / each <= MAX_COUNT + 1e-6 ? [{ count: Math.round(score / each), price: each }] : [])[0];

/** Dạng dùng để bù điểm: phải đang có câu. Dạng đang 0 câu thì web không tự thêm vào. */
const fillers = (plan: Plan, edited?: QType) => (['trac_nghiem', 'tu_luan'] as const).filter(type => type !== edited && plan.wanted[type] > 0 && priceOf(type, plan.points) !== undefined);
export const canBalance = (plan: Plan, edited?: QType) => fillers(plan, edited).length > 0;

/** Bù cho đủ thang điểm bằng Trắc nghiệm, rồi tới Trả lời ngắn; không đổi phần giáo viên vừa sửa. Dạng nào bù vừa khít mà vẫn giữ điểm mỗi câu thì dùng trước. Không bù tới mức xóa sạch một dạng. */
export function balancePlan(plan: Plan, edited: QType | undefined, scale: number, mixed: number): Plan {
    let next = plan;
    for (const exact of [true, false]) for (const type of fillers(plan, edited)) {
        const price = priceOf(type, next.points)!, gap = tidy(scale - planTotal(next, mixed));
        if (!gap) continue;
        const score = tidy(partScore(next, type, mixed) + gap), found = score > 0 ? fitCount(score, price) : undefined;
        if (found && (!exact || found.price === price)) next = withPart(next, type, found.count, found.price);
    }
    return next;
}
export type PlanField = 'diem' | 'cau' | 'gia';
/** Điểm cao nhất của một câu tự luận: bằng thang điểm, ít nhất là 10. */
export const mostEssay = (scale: number) => Math.max(MAX_ESSAY, scale);
/** Đúng/Sai, Tự luận: đổi điểm mỗi câu thì giữ số câu, gõ bao nhiêu cũng nhận; đổi điểm cả phần thì giữ điểm mỗi câu nếu chia hết, không thì để giáo viên chọn. */
function editWholePlan(plan: Plan, field: PlanField, type: 'dung_sai' | 'written', value: number, auto: boolean, most: number, done: (plan: Plan) => Plan): { plan?: Plan; why?: string; options: Plan[] } {
    const count = plan.wanted[type], price = priceOf(type, plan.points)!, say = (number: number) => String(tidy(number)).replace('.', ',');
    const set = (items: number, each: number) => done(withPart(plan, type, items, tidy(each)));
    if (field === 'gia') {
        return value <= most ? { plan: set(count, value), options: [] } : { why: 'Mỗi câu ' + typeOf(type).name + ' nhiều nhất ' + say(most) + ' điểm.', options: [] };
    }
    if (!value) return { plan: set(0, price), options: [] };
    if ((auto || !count) && whole(value / price) && value / price <= MAX_COUNT) return { plan: set(Math.round(value / price), price), options: [] };
    if (!auto && count && whole(value / count / 0.01) && value / count <= most) return { plan: set(count, value / count), options: [] };
    // Đúng/Sai: giữ số câu, chia lại điểm mỗi câu nếu ra số tròn.
    if (type === 'dung_sai' && count && whole(value / count / 0.05) && value / count <= most) return { plan: set(count, value / count), options: [] };
    // Cách chia ra điểm tròn đứng trước, rồi tới số câu gần nhất.
    const rough = (each: number) => whole(each / 0.25) ? 0 : whole(each / 0.05) ? 1 : 2;
    const all = [1, 2, 3, 4, 5, 6].map(items => ({ items, each: value / items })).filter(({ each }) => whole(each / 0.01) && each <= most);
    const usual = all.filter(({ each }) => type === 'written' ? each >= 1 && each <= 5 : each >= 0.25 && each <= 2);
    const ways = (usual.length ? usual : all).sort((a, b) => rough(a.each) - rough(b.each) || Math.abs(a.items - count) - Math.abs(b.items - count) || Math.abs(a.each - price) - Math.abs(b.each - price)).slice(0, 3).sort((a, b) => a.items - b.items);
    return { why: say(value) + ' điểm không chia chẵn cho ' + (auto || !count ? 'câu ' + say(price) + ' điểm.' : count + ' câu.'), options: ways.map(({ items, each }) => set(items, each)) };
}
/** Giáo viên sửa một ô của bảng số câu và điểm. Số không chia chẵn thì trả về các cách gần nhất để giáo viên chọn, không tự làm tròn. */
export function editPlan(plan: Plan, field: PlanField, type: QType, value: number, auto: boolean, scale: number, mixed: number): { plan?: Plan; why?: string; options: Plan[] } {
    const price = priceOf(type, plan.points), count = plan.wanted[type], score = partScore(plan, type, mixed), { name } = typeOf(type);
    const say = (number: number) => String(tidy(number)).replace('.', ',');
    const near = (counts: number[], make: (count: number) => Plan) => [...new Set(counts)].filter(item => item > 0 && item <= MAX_COUNT).map(make);
    const done = (next: Plan) => auto ? balancePlan(next, type, scale, mixed) : next;
    if (field === 'cau') return { plan: done(withPart(plan, type, Math.min(MAX_COUNT, Math.max(0, Math.round(value))))), options: [] };
    if (type === 'written' || type === 'dung_sai') return editWholePlan(plan, field, type, value, auto, mostEssay(scale), done);
    if (field === 'gia') {
        if (!auto || !score || price === undefined || whole(score / value) && score / value <= MAX_COUNT) return { plan: done(withPart(plan, type, auto && score && price !== undefined ? Math.round(score / value) : count, value)), options: [] };
        return { why: say(score) + ' điểm không chia chẵn cho câu ' + say(value) + ' điểm.', options: near([Math.floor(score / value), Math.ceil(score / value)], item => done(withPart(plan, type, item, value))) };
    }
    if (auto || !count || !value) {
        const found = fitCount(value, price ?? 0.25);
        if (found) return { plan: done(withPart(plan, type, found.count, found.price)), options: [] };
        const step = 0.25;
        return { why: say(value) + ' điểm không chia chẵn thành câu được.',
            options: near([Math.floor(value / step), Math.ceil(value / step)], item => { const fit = fitCount(tidy(item * step), price ?? 0.25); return done(withPart(plan, type, fit?.count ?? item, fit?.price ?? step)); }) };
    }
    // Tự nhập cả số câu và điểm: điểm mỗi câu là kết quả, lấy tới 0,05.
    if (whole(value / count / 0.05)) return { plan: withPart(plan, type, count, tidy(value / count)), options: [] };
    const good = (item: number) => whole(value / item / 0.05);
    const list = Array.from({ length: MAX_COUNT }, (_, index) => index + 1).filter(good);
    return { why: say(value) + ' điểm chia cho ' + count + ' câu không chẵn.', options: near([...list.filter(item => item < count).slice(-1), ...list.filter(item => item > count).slice(0, 1)], item => withPart(plan, type, item, tidy(value / item))) };
}
