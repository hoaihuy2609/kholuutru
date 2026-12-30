import { describe, expect, it } from 'vitest';
import type { SelectedQuestionItem } from '../services/examLatexService';
import { LESSON_LINES } from '../data/lessonLines';
import { dropPart, followPrice, restorePart, setPart, setStep, type Marks } from '../utils/essayMarks';
import { balancePlan, canBalance, carryMarks, countGaps, deriveExam, editPlan, goalsOf, LESSONS, levelShare, loadBank, makeExam, pickOne, planTotal, sortIds, twinExam, TYPES,
    type BankEntry, type Plan, type PlanField, type QType, type Wanted } from '../utils/onePageExam';

const frame: Plan = { wanted: { trac_nghiem: 12, dung_sai: 2, tu_luan: 4, written: 2 },
    points: { 'trac_nghiem:1': 0.25, 'trac_nghiem:2': 0.25, 'trac_nghiem:3': 0.25, 'tu_luan:3': 0.5 } };
const plan = (wanted: Partial<Wanted>): Plan => ({ ...frame, wanted: { ...frame.wanted, ...wanted } });

/** Kho thử: mỗi bài, mỗi mức có ba câu trắc nghiệm, một câu trả lời ngắn mức Vận dụng. */
const entries: BankEntry[] = LESSONS.flatMap(lesson => [1, 2, 3].flatMap(level => {
    const line = LESSON_LINES.find(item => item.lesson === lesson.id && item.level === level);
    if (!line) return [];
    const make = (type: 'trac_nghiem' | 'tu_luan', index: number): BankEntry => ({ chapterId: 'g10-ch3', grade: 10, lesson: lesson.id, programmeMatch: 'direct',
        specLines: [line.id], competencies: ['1.1'], outcomes: [line.text], sourceNote: index ? undefined : 'Câu do AI hỗ trợ biên soạn',
        item: { id: [type, lesson.id, level, index].join('-'), questionNo: 'Câu ' + index, qText: 'Nội dung', type, level } as unknown as SelectedQuestionItem });
    return [0, 1, 2].map(index => make('trac_nghiem', index)).concat(level === 3 ? make('tu_luan', 0) : []);
}));

describe('bảng số câu và điểm', () => {
    it('tự bù bằng trắc nghiệm cho đủ 10 điểm, không đổi dạng khác', () => {
        const next = editPlan(frame, 'cau', 'dung_sai', 3, true, 10, 0).plan!;
        expect(next.wanted).toEqual({ trac_nghiem: 8, dung_sai: 3, tu_luan: 4, written: 2 });
        expect(planTotal(next, 0)).toBe(10);
    });
    it('điểm không chia chẵn thì hỏi lại chứ không tự làm tròn', () => {
        const result = editPlan(frame, 'diem', 'written', 2, true, 10, 0);
        expect(result.plan).toBeUndefined();
        expect(result.options.map(option => option.wanted.written)).toEqual([1, 2]);
    });
    it('tắt tự cân thì giữ nguyên mọi số giáo viên nhập', () => {
        expect(editPlan(frame, 'cau', 'dung_sai', 4, false, 10, 0).plan).toEqual(plan({ dung_sai: 4 }));
    });
    it('dạng đang 0 câu thì không tự thêm, dạng đang có câu thì không tự xóa sạch', () => {
        const only = plan({ trac_nghiem: 40, dung_sai: 0, tu_luan: 0, written: 0 });
        const less = editPlan(only, 'cau', 'trac_nghiem', 12, true, 10, 0).plan!;
        expect(less.wanted).toEqual({ trac_nghiem: 12, dung_sai: 0, tu_luan: 0, written: 0 });
        expect(canBalance(less, 'trac_nghiem')).toBe(false);
        const more = editPlan(frame, 'cau', 'dung_sai', 5, true, 10, 0).plan!;
        expect(more.wanted).toEqual({ ...frame.wanted, dung_sai: 5 });
        expect(editPlan(more, 'cau', 'dung_sai', 2, true, 10, 0).plan).toEqual(frame);
    });
    it('đã đủ điểm thì không đổi gì', () => expect(balancePlan(frame, undefined, 10, 0)).toBe(frame));
    it('gõ số bất kì: số câu luôn nguyên, không âm, không tự đổi Đúng/Sai và Tự luận', () => {
        let seed = 7;
        const random = (max: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * max); };
        let now = frame;
        for (let step = 0; step < 3000; step++) {
            const { type } = TYPES[random(4)], field = (['diem', 'cau'] as PlanField[])[random(2)];
            const result = editPlan(now, field, type, field === 'cau' ? random(12) : random(16) / 4, true, 10, 0);
            const next = result.plan ?? result.options[0] ?? now;
            expect(Object.values(next.wanted).every(count => Number.isInteger(count) && count >= 0 && count <= 40)).toBe(true);
            const others = TYPES.filter(item => item.type !== type && item.type !== 'trac_nghiem' && item.type !== 'tu_luan');
            for (const other of others) expect(next.wanted[other.type]).toBe(now.wanted[other.type]);
            now = next;
        }
    });
});

/** Câu tự luận ba ý, mỗi ý hai bước 0,25 điểm, như phần lớn câu trong kho. */
const essay = (id: string, lesson = 25): BankEntry => {
    const lines = [2, 3, 3].map(level => LESSON_LINES.find(item => item.lesson === lesson && item.level === level)!);
    return { chapterId: 'g10-ch3', grade: 10, lesson, programmeMatch: 'direct', specLines: lines.map(line => line.id), competencies: ['1.1', '2.1', '3.1'], outcomes: lines.map(line => line.text),
        item: { id, questionNo: 'Câu 1', qText: 'Đề', type: 'written', statements: ['mot', 'hai', 'ba'].map((claim, index) => ({ label: 'abc'[index], claim, cognitive_level: lines[index].level,
            marking: [{ text: claim + ' 1', points: 0.25 }, { text: claim + ' 2', points: 0.25 }] })) } as unknown as SelectedQuestionItem };
};
const totals = (exam: { doc: { totalScore: number; units: { points: number }[] } }) => [exam.doc.totalScore, ...exam.doc.units.map(unit => unit.points)];

describe('báo thiếu, dư câu', () => {
    const wanted = { trac_nghiem: 16, dung_sai: 2, tu_luan: 4, written: 2 };
    it('ghi rõ thiếu, dư ở dạng nào', () => {
        expect(countGaps(wanted, { ...wanted, trac_nghiem: 15 })).toEqual({ missing: '1 câu Trắc nghiệm', surplus: '' });
        expect(countGaps(wanted, { trac_nghiem: 18, dung_sai: 0, tu_luan: 3, written: 2 })).toEqual({ missing: '2 câu Đúng/Sai, 1 Trả lời ngắn', surplus: '2 câu Trắc nghiệm' });
        expect(countGaps(wanted, wanted)).toEqual({ missing: '', surplus: '' });
    });
});

describe('điểm tự luận', () => {
    const bank = loadBank([essay('x'), essay('y')]);
    const at = (price: number) => ({ ...frame.points, 'written:0': price });
    const exam = (price: number, marks: Marks = {}, outcomes = {}, ids = ['x']) => deriveExam(bank, ids, at(price), { targetScore: 10 }, outcomes, {}, marks);
    it('mặc định 1,5 điểm, đúng như hướng dẫn chấm trong kho', () => {
        const now = deriveExam(bank, ['x'], frame.points, {}, {}, {});
        expect(totals(now)).toEqual([1.5, 0.5, 0.5, 0.5]);
        expect(now.items[0].statements).toEqual(bank.byId.get('x')!.item.statements);
    });
    it('đổi điểm chung: mức nào cũng chia đủ, từ 1,5 trở lên thì chia bậc 0,25, không đụng câu trong kho', () => {
        const before = JSON.stringify(bank.byId.get('x')!.item);
        for (let cents = 1; cents <= 1000; cents++) {
            const price = cents / 100, now = exam(price), steps = now.items[0].statements!.flatMap(part => part.marking!.map(step => step.points));
            expect(now.doc.totalScore).toBe(price);
            expect(steps.every(value => value >= 0 && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6)).toBe(true);
            if (price >= 0.06) expect(Math.min(...steps)).toBeGreaterThan(0);
            if (price >= 1.5 && cents % 25 === 0) expect(steps.every(value => Number.isInteger(value / 0.25))).toBe(true);
            expect(now.essays.get('x')!.fine).toBe(steps.some(value => value < 0.25));
        }
        expect(totals(exam(2))).toEqual([2, 0.5, 0.5, 1]);
        expect(totals(exam(3))).toEqual([3, 1, 1, 1]);
        expect(JSON.stringify(bank.byId.get('x')!.item)).toBe(before);
    });
    it('1 điểm mà có 6 bước chấm thì chia bước nhỏ hơn; bỏ một ý thì vẫn 1 điểm, chia lại tròn; lấy lại thì như cũ', () => {
        const now = exam(1), read = now.essays.get('x')!;
        expect(now.items[0].statements!.flatMap(part => part.marking!.map(step => step.points)).sort()).toEqual([0.15, 0.15, 0.15, 0.15, 0.2, 0.2]);
        expect([read.fine, read.total, now.own]).toEqual([true, 1, undefined]);
        const mark = dropPart(read, 1), done = exam(1, { x: mark });
        expect(totals(done)).toEqual([1, 0.5, 0.5]);
        expect(done.items[0].statements!.map(part => part.label + part.claim)).toEqual(['amot', 'bba']);
        expect(done.own).toBeUndefined();
        expect(restorePart(done.essays.get('x')!, 1, mark)).toEqual({});
    });
    it('gõ điểm lẻ hoặc 0 cho một ý, một bước đều nhận', () => {
        const start = exam(1.5).essays.get('x')!;
        expect(totals(exam(1.5, { x: setPart(start, 0, 0.35) }))).toEqual([1.35, 0.35, 0.5, 0.5]);
        expect(totals(exam(1.5, { x: setPart(start, 0, 0) }))).toEqual([1, 0, 0.5, 0.5]);
        const step = exam(1.5, { x: setStep(start, 2, 0, 0) });
        expect(step.items[0].statements![2].marking!.map(item => item.points)).toEqual([0, 0.25]);
        expect(step.own).toBe(-0.25);
        const again = setPart(exam(1.5, { x: setPart(start, 0, 0) }).essays.get('x')!, 0, 0.5);
        expect(totals(exam(1.5, { x: again }))).toEqual([1.5, 0.5, 0.5, 0.5]);
    });
    it('bỏ ý thì dòng yêu cầu cần đạt và chỗ sửa tay vẫn đúng ý', () => {
        const now = exam(1, { x: { drop: [0] } }, { 'x|1': 'Sửa tay ý b' });
        expect(now.doc.units.map(unit => unit.outcome)).toEqual(['Sửa tay ý b', LESSON_LINES.find(line => line.id === bank.byId.get('x')!.specLines![2])!.text]);
        expect(goalsOf(now.byId.get('x')!, { 'x|1': 'Sửa tay ý b' })[0].text).toBe('Sửa tay ý b');
        expect(now.stable(now.doc.units[0].key)).toBe('x|1');
    });
    it('đổi điểm một ý, một bước: hai câu khác điểm nhau', () => {
        const start = exam(1.5, {}, {}, ['x', 'y']), first = setPart(start.essays.get('x')!, 2, 1);
        const now = exam(1.5, { x: first }, {}, ['x', 'y']);
        expect(totals(now)).toEqual([3.5, 0.5, 0.5, 1, 0.5, 0.5, 0.5]);
        expect(now.own).toBe(0.5);
        expect(planTotal({ ...frame, own: now.own }, 0)).toBe(10.5);
        const step = exam(1.5, { x: setStep(now.essays.get('x')!, 2, 0, 0.25) }, {}, ['x', 'y']);
        expect(step.items[0].statements![2].marking!.map(item => item.points)).toEqual([0.25, 0.5]);
        expect(followPrice({ x: { drop: [1], parts: first.parts }, y: first })).toEqual({ x: { drop: [1] } });
    });
    it('câu thay thế giữ điểm riêng của câu cũ', () => {
        const marks = { x: setPart(exam(1.5).essays.get('x')!, 2, 1) };
        const next = carryMarks(marks, ['x'], ['y'], exam(1.5, marks).essays);
        expect(next).toEqual({ y: { want: 2 } });
        expect(exam(1.5, next, {}, ['y']).doc.totalScore).toBe(2);
        expect(carryMarks(marks, ['x'], [], exam(1.5, marks).essays)).toEqual({});
    });
    it('bảng 1: đổi điểm mỗi câu thì giữ số câu, trắc nghiệm bù lại', () => {
        const next = editPlan(frame, 'gia', 'written', 2, true, 10, 0).plan!;
        expect(next.wanted).toEqual({ trac_nghiem: 8, dung_sai: 2, tu_luan: 4, written: 2 });
        expect(planTotal(next, 0)).toBe(10);
        expect(editPlan({ ...frame, own: 0.5 }, 'gia', 'written', 1.5, false, 10, 0).plan).not.toHaveProperty('own');
        const odd = editPlan(frame, 'gia', 'written', 1.55, true, 10, 0).plan!;
        expect([odd.points['written:0'], odd.wanted.trac_nghiem, planTotal(odd, 0)]).toEqual([1.55, 12, 10.1]);
        expect(planTotal(editPlan(odd, 'gia', 'written', 2, true, 10, 0).plan!, 0)).toBe(10);
        expect(editPlan(frame, 'gia', 'written', 10.5, true, 10, 0).plan).toBeUndefined();
        expect(editPlan(frame, 'gia', 'written', 10.5, true, 20, 0).plan!.points['written:0']).toBe(10.5);
        const ways = (value: number) => editPlan(frame, 'diem', 'written', value, true, 10, 0).options.map(option => [option.wanted.written, option.points['written:0']]);
        expect([ways(4), ways(3.1), ways(0.5)]).toEqual([[[1, 4], [2, 2], [4, 1]], [[1, 3.1], [2, 1.55]], [[1, 0.5], [2, 0.25], [5, 0.1]]]);
        expect(editPlan(frame, 'diem', 'written', 4, false, 10, 0).plan!.points['written:0']).toBe(2);
    });
    it('bù bằng dạng giữ được điểm mỗi câu trước, không tự đổi điểm trắc nghiệm giáo viên đã đặt', () => {
        const own: Plan = { wanted: { trac_nghiem: 15, dung_sai: 2, tu_luan: 8, written: 2 }, points: { ...frame.points, 'trac_nghiem:1': 0.2, 'trac_nghiem:2': 0.2, 'trac_nghiem:3': 0.2, 'tu_luan:3': 0.25 }, own: 0.5 };
        const next = balancePlan(own, 'written', 10, 0);
        expect(next.wanted).toEqual({ trac_nghiem: 15, dung_sai: 2, tu_luan: 6, written: 2 });
        expect(planTotal(next, 0)).toBe(10);
    });
    it('bản lưu lệch với kho thì vẫn mở được', () => {
        expect(totals(exam(1.5, { x: { drop: [0, 1, 2], parts: [[1]] } }))).toEqual([1.5, 0.5, 0.5, 0.5]);
    });
});

describe('kho và ma trận', () => {
    const bank = loadBank(entries);
    it('chỉ nhận câu của chủ đề, giữ ghi chú nguồn', () => {
        const more = loadBank([...entries, { ...entries[0], chapterId: 'g10-ch1', item: { ...entries[0].item, id: 'chuong-khac' } },
            { ...entries[0], lesson: undefined, item: { ...entries[0].item, id: 'chua-gan-bai' } }]);
        expect(more.list).toHaveLength(entries.length);
        expect(bank.byId.get(entries[0].item.id)!.note).toBe('Câu do AI hỗ trợ biên soạn');
    });
    it('câu lấy cho một ô đúng bài, đúng mức; ma trận đếm đúng', () => {
        const chosen: string[] = [];
        for (let index = 0; index < 3; index++) chosen.push(pickOne(bank, 25, 'trac_nghiem:2', chosen, frame.points, new Set())!.item.id);
        expect(pickOne(bank, 25, 'trac_nghiem:2', chosen, frame.points, new Set())).toBeUndefined();
        const exam = deriveExam(bank, chosen, frame.points, { targetScore: 10 }, {}, {});
        expect(exam.counts).toEqual({ '25|trac_nghiem:2': 3 });
        expect(exam.items.map(item => item.id)).toEqual(chosen);
        expect(exam.doc.totalScore).toBe(0.75);
    });
    it('đề khác, cùng ma trận: số câu từng ô giữ nguyên', () => {
        const wanted: Record<QType, number> = { trac_nghiem: 6, dung_sai: 0, tu_luan: 2, written: 0 };
        const chosen = sortIds(bank, makeExam(bank, LESSONS.map(lesson => lesson.id), wanted, undefined, frame.points, new Set()).ids);
        const count = (ids: readonly string[]) => deriveExam(bank, ids, frame.points, {}, {}, {}).counts;
        expect(chosen).toHaveLength(8);
        expect(count(twinExam(bank, chosen, frame.points, new Set(chosen)).chosen)).toEqual(count(chosen));
    });
    it('chia giúp ra đúng tỉ lệ mức độ đã đặt khi kho cho phép', () => {
        const wanted: Record<QType, number> = { trac_nghiem: 9, dung_sai: 0, tu_luan: 2, written: 0 };
        for (const ratio of [[15.4, 38.5, 46.1], [30.8, 15.4, 53.8]] as [number, number, number][]) {
            const { ids } = makeExam(bank, LESSONS.map(lesson => lesson.id), wanted, ratio, frame.points, new Set());
            const { doc } = deriveExam(bank, ids, frame.points, {}, {}, {});
            levelShare([1, 2, 3].map(level => doc.levelScores[level]))!.forEach((value, index) => expect(Math.abs(value - ratio[index])).toBeLessThan(0.15));
        }
    });
});

describe('tỉ lệ mức độ', () => {
    it('ba số cộng lại đúng 100, chưa có câu thì không có tỉ lệ', () => {
        expect(levelShare([4, 2.75, 3.25])).toEqual([40, 27.5, 32.5]);
        expect(levelShare([1, 1, 1])!.reduce((a, b) => a + b * 10, 0)).toBe(1000);
        expect(levelShare([0, 0, 0])).toBeUndefined();
    });
});

describe('đề khác, cùng ma trận với câu nhiều ý', () => {
    const line = LESSON_LINES.filter(item => item.lesson === 25)[0].id;
    const trueFalse = (id: string, levels: number[]) => ({ item: { id, questionNo: '1', qText: id, type: 'dung_sai',
        statements: levels.map((level, index) => ({ label: 'abcd'[index], claim: 'Ý', verdict: true, cognitive_level: level })) } as unknown as SelectedQuestionItem,
        chapterId: 'g10-ch3', grade: 10, outcomes: [], lesson: 25, specLines: levels.map(() => line), competencies: levels.map(() => '1.1') }) as unknown as BankEntry;
    const scores = (bank: ReturnType<typeof loadBank>, ids: string[]) => deriveExam(bank, ids, frame.points, {}, {}, {}).doc.levelScores;
    it('chọn các câu bù nhau để tổng điểm từng mức như đề cũ', () => {
        const bank = loadBank([trueFalse('a', [1, 1, 2, 3]), trueFalse('b', [1, 2, 2, 3]), trueFalse('c', [1, 1, 1, 3]), trueFalse('d', [2, 2, 2, 3]), trueFalse('e', [3, 3, 3, 3])]);
        for (let time = 0; time < 5; time++) {
            const { chosen, kept } = twinExam(bank, ['a', 'b'], frame.points, new Set(['a', 'b']));
            expect([...chosen].sort()).toEqual(['c', 'd']);
            expect(kept).toBe(0);
            expect(scores(bank, chosen)).toEqual(scores(bank, ['a', 'b']));
        }
    });
    it('kho không còn câu khác thì giữ câu cũ, không lặp câu', () => {
        const bank = loadBank([trueFalse('a', [1, 1, 2, 3]), trueFalse('b', [1, 2, 2, 3]), trueFalse('c', [1, 1, 1, 3])]);
        const { chosen, kept } = twinExam(bank, ['a', 'b'], frame.points, new Set());
        expect(new Set(chosen).size).toBe(2);
        expect(chosen).toContain('c');
        expect(kept).toBe(1);
    });
});

describe('điểm câu Đúng/Sai', () => {
    it('đổi điểm mỗi câu thì giữ số câu, dạng khác bù cho đủ thang điểm', () => {
        const half = editPlan(frame, 'gia', 'dung_sai', 0.5, true, 10, 0).plan!;
        expect(half.points['dung_sai:0']).toBe(0.5);
        expect(half.wanted).toEqual({ trac_nghiem: 16, dung_sai: 2, tu_luan: 4, written: 2 });
        expect(planTotal(half, 0)).toBe(10);
        expect(editPlan(frame, 'gia', 'dung_sai', 0.8, false, 10, 0).plan!.points['dung_sai:0']).toBe(0.8);
    });
    it('đổi điểm cả phần: chia hết thì đổi số câu, không thì chia lại điểm mỗi câu', () => {
        expect(editPlan(frame, 'diem', 'dung_sai', 3, true, 10, 0).plan!.wanted.dung_sai).toBe(3);
        const less = editPlan(frame, 'diem', 'dung_sai', 1.5, true, 10, 0).plan!;
        expect([less.wanted.dung_sai, less.points['dung_sai:0'], planTotal(less, 0)]).toEqual([2, 0.75, 10]);
    });
    it('điểm của câu chia đều cho các ý trong ma trận, bản đặc tả', () => {
        const statements = [1, 1, 2, 3].map((level, index) => ({ label: 'abcd'[index], claim: 'Ý ' + index, verdict: true, cognitive_level: level }));
        const lines = LESSON_LINES.filter(line => line.lesson === 25 && line.level === 1);
        const bank = loadBank([{ item: { id: 'ds', questionNo: '1', qText: 'x', type: 'dung_sai', statements } as unknown as SelectedQuestionItem, chapterId: 'g10-ch3', grade: 10, outcomes: [], lesson: 25,
            specLines: statements.map(() => lines[0].id), competencies: statements.map(() => '1.1') } as unknown as BankEntry]);
        const { doc } = deriveExam(bank, ['ds'], { ...frame.points, 'dung_sai:0': 0.8 }, {}, {}, {});
        expect(doc.totalScore).toBeCloseTo(0.8);
        expect(doc.units.map(unit => unit.points)).toEqual([0.2, 0.2, 0.2, 0.2]);
    });
});
