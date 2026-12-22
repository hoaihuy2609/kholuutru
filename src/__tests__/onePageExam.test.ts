import { describe, expect, it } from 'vitest';
import type { SelectedQuestionItem } from '../services/examLatexService';
import { LESSON_LINES } from '../data/lessonLines';
import { balancePlan, deriveExam, editPlan, LESSONS, loadBank, makeExam, pickOne, planTotal, sortIds, twinExam, TYPES,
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
});
