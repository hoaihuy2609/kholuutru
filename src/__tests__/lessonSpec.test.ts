import { describe, expect, it } from 'vitest';
import { LESSON_LINES, lessonLine, lessonOfProgrammeRow } from '../data/lessonLines';
import { lessonIssues, lessonPool, lessonSelections, lessonStatus, lessonTopics, lessonUnits, suggestLessons, type LessonCandidate } from '../utils/lessonSpec';
import { buildMatrixExport, defaultMatrixExportSettings } from '../utils/matrixExport';
import type { MatrixAllocation } from '../utils/matrixPlan';

const chapter = 'g10-ch3';
let next = 0;
function question(lesson: number, type: 'trac_nghiem' | 'tu_luan', level: number, line?: string): LessonCandidate;
function question(lesson: number, type: 'dung_sai' | 'written', levels: number[], lines: (string | undefined)[]): LessonCandidate;
function question(lesson: number, type: LessonCandidate['item']['type'], level: number | number[], line?: string | (string | undefined)[]): LessonCandidate {
    const id = 'q' + ++next;
    const statements = Array.isArray(level) ? level.map((value, index) => ({ label: 'abcd'[index], claim: id + 'abcd'[index], cognitive_level: value })) : undefined;
    return { chapterId: chapter, grade: 10, lesson, programmeMatch: 'direct',
        specLines: Array.isArray(line) ? line.map(value => value && 'g10-ch3-' + value) : [line && 'g10-ch3-' + line],
        item: { id, questionNo: id, type, level: Array.isArray(level) ? 0 : level, statements } as unknown as LessonCandidate['item'] };
}
const allocation = (lesson: number, type: MatrixAllocation['type'], level: number, count: number): MatrixAllocation =>
    ({ chapterId: chapter, chapter: 'Công, năng lượng, công suất', topicId: 'lesson-' + lesson, topic: 'Bài ' + lesson, type, level, count });

describe('lesson lines', () => {
    it('keeps the approved lines verbatim and finds the lesson of a programme row', () => {
        expect(LESSON_LINES.filter(line => line.chapterId === chapter && line.source === 'DX').map(line => line.id.slice(8)))
            .toEqual(['P23-B1', 'P23-B2', 'P24-H', 'P24-V', 'P25-B', 'P25-H', 'P25-H2', 'P25-V', 'P25-H3']);
        expect(new Set(LESSON_LINES.map(line => line.id)).size).toBe(LESSON_LINES.length);
        expect(LESSON_LINES.filter(line => line.chapterId === chapter && line.source === 'CTP').map(line => line.id)).toHaveLength(8);
        expect(lessonLine('g10-ch3-23-V2')?.text).toBe('Vận dụng được công thức tính công trong các bài tập đơn giản.');
        expect(lessonLine('g10-ch3-C1-15')?.text).toBe('Vận dụng được các công thức của chuyển động thẳng biến đổi đều.');
        expect(lessonOfProgrammeRow(chapter, 'g10-ch3-yc07b')).toBe(26);
        expect(lessonOfProgrammeRow(chapter, 'g10-ch3-yc10a')).toBe(27);
        expect(lessonOfProgrammeRow(chapter, 'g10-ch2-yc01')).toBeUndefined();
    });

    it('knows the approved momentum lines without mixing them into the energy chapter', () => {
        const momentum = LESSON_LINES.filter(line => line.chapterId === 'g10-ch4');
        expect(momentum).toHaveLength(30);
        expect([1, 2, 3, 0].map(level => momentum.filter(line => line.level === level).length)).toEqual([10, 7, 8, 5]);
        expect(momentum.filter(line => line.alias).every(line => lessonLine(line.alias)?.chapterId === 'g10-ch4')).toBe(true);
        expect(['yc01', 'yc04', 'yc02', 'yc06', 'yc07'].map(row => lessonOfProgrammeRow('g10-ch4', 'g10-ch4-' + row))).toEqual([28, 28, 29, 29, 30]);
        expect(LESSON_LINES.filter(line => line.chapterId === chapter)).toHaveLength(48);
    });

    it('drops a line whose level differs from the unit and counts alias lines under the SGV line', () => {
        const units = lessonUnits(question(24, 'dung_sai', [1, 3, 2, 3], ['24-B2', '24-V2', '24-V1', undefined]));
        expect(units.map(unit => unit.line?.id)).toEqual(['g10-ch3-24-B1', 'g10-ch3-24-V1', undefined, undefined]);
        expect(lessonUnits(question(27, 'tu_luan', 3, '27-V2'))[0].line?.id).toBe('g10-ch3-27-V1');
        // Tính thế năng khác với vận dụng liên hệ công, động năng, thế năng nên 25-V2 là dòng riêng.
        expect(lessonUnits(question(25, 'tu_luan', 3, '25-V2'))[0].line?.text)
            .toBe('Vận dụng được công thức tính thế năng trong một số trường hợp đơn giản.');
        expect(lessonUnits(question(25, 'dung_sai', [2, 3, 3, 2], ['P25-H2', 'P25-V', 'P25-H2', 'P25-V'])).map(unit => unit.line?.text))
            .toEqual(['Phân tích được sự phụ thuộc của động năng vào khối lượng, tốc độ và hệ quy chiếu.',
                'Vận dụng được công thức tính động năng trong một số trường hợp đơn giản.', undefined, undefined]);
        expect(lessonUnits(question(25, 'dung_sai', [2, 3, 2, 2], ['P25-H3', 'P25-H3', '25-H2', '25-V1'])).map(unit => unit.line?.id))
            .toEqual(['g10-ch3-P25-H3', undefined, 'g10-ch3-25-H2', undefined]);
    });
});

describe('specification by lesson', () => {
    it('uses lessons only when every content is a lesson with lines, counting true-false by question', () => {
        expect(lessonTopics([allocation(23, 'trac_nghiem', 1, 2), allocation(23, 'dung_sai', 0, 3)])?.[0])
            .toMatchObject({ lesson: { id: 23 }, need: { trac_nghiem: [2, 0, 0] }, whole: { dung_sai: 3, written: 0 } });
        expect(lessonTopics([allocation(23, 'trac_nghiem', 1, 2), { ...allocation(23, 'trac_nghiem', 1, 1), topicId: 'work' }])).toBeUndefined();
        expect(lessonTopics([allocation(23, 'dung_sai', 2, 4)])).toBeUndefined();
        expect(lessonTopics([allocation(23, 'written', 3, 1)])).toBeUndefined();
    });

    it('suggests questions spread over lines, true-false statements matching the matrix, and exports each statement at its own line', () => {
        const bank = [
            question(23, 'trac_nghiem', 1, '23-B1'), question(23, 'trac_nghiem', 1, '23-B1'), question(23, 'trac_nghiem', 1, 'P23-B1'),
            question(23, 'trac_nghiem', 1), question(23, 'tu_luan', 3, '23-V2'),
            question(23, 'dung_sai', [1, 1, 2, 3], ['23-B1', '23-B1', '23-H2', '26-V1']),
            question(23, 'dung_sai', [2, 2, 3, 3], ['23-H2', '23-H1', '23-V2', 'C1-15']),
            question(23, 'dung_sai', [1, 1, 1, 1], ['23-B1', '23-B1', '23-B1', '23-B1']),
            question(24, 'trac_nghiem', 1, '24-B1'),
        ];
        const allocations = [allocation(23, 'trac_nghiem', 1, 2), allocation(23, 'tu_luan', 3, 1), allocation(23, 'dung_sai', 0, 2)];
        const topics = lessonTopics(allocations)!;
        const pool = lessonPool(bank, [chapter]);
        const { chosen, notes } = suggestLessons(topics, pool, () => 0.5);
        expect(notes).toEqual([]);
        const picked = [...chosen].map(id => pool.byId.get(id)!);
        const lines = picked.filter(item => item.item.type === 'trac_nghiem').map(item => item.specLines![0]);
        expect(new Set(lines).size).toBe(2);
        expect(lines).not.toContain(undefined);
        // Đúng/Sai lấy đủ số câu của bài; ở đây giáo viên đổi sang hai câu có ý thuộc bài khác và chương trước.
        expect(picked.filter(item => item.item.type === 'dung_sai')).toHaveLength(2);
        for (const item of bank.filter(item => item.item.type === 'dung_sai')) chosen.delete(item.item.id);
        for (const item of [bank[5], bank[6]]) chosen.add(item.item.id);
        expect(lessonStatus(topics[0], chosen, pool.byId)).toMatchObject({ done: true, questions: 5 });
        expect(lessonIssues(topics, chosen, pool.byId)).toEqual([]);

        const { selections, codes } = lessonSelections(allocations, topics, chosen, pool.byId);
        expect(selections).toHaveLength(5);
        const doc = buildMatrixExport(allocations, selections, defaultMatrixExportSettings());
        const first = doc.units.filter(unit => unit.questionId === bank[5].item.id);
        expect(first.map(unit => unit.reference)).toEqual(['C1a', 'C1b', 'C1c', 'C1d'].map(ref => ref.replace('1', codes.get(bank[5].item.id)!.slice(1))));
        expect(first[0].outcome).toBe('Phát biểu được định nghĩa, viết được công thức tính công và đơn vị đo của công.');
        expect(first[3].outcome).toBe(lessonLine('g10-ch3-26-V1')!.text);
        const second = doc.units.filter(unit => unit.questionId === bank[6].item.id);
        expect(second[3].outcome).toBe(lessonLine('g10-ch3-C1-15')!.text);
        expect(doc.units.every(unit => unit.outcome)).toBe(true);
    });

    it('carries competency codes from the bank to every exported question and statement', () => {
        const choice = { ...question(23, 'trac_nghiem', 1, '23-B1'), competencies: ['1.1'] };
        const tf = { ...question(23, 'dung_sai', [1, 1, 2, 3], ['23-B1', '23-B1', '23-H2', '23-V2']), competencies: ['1.1', '1.2', '1.4', '3.1'] };
        expect(lessonUnits(tf).map(unit => unit.competency)).toEqual(['1.1', '1.2', '1.4', '3.1']);
        const allocations = [allocation(23, 'trac_nghiem', 1, 1), allocation(23, 'dung_sai', 0, 1)];
        const pool = lessonPool([choice, tf], [chapter]);
        const { selections } = lessonSelections(allocations, lessonTopics(allocations)!, new Set([choice.item.id, tf.item.id]), pool.byId);
        const doc = buildMatrixExport(allocations, selections, defaultMatrixExportSettings());
        expect(doc.units.map(unit => [unit.fullReference, unit.competency])).toEqual([['Phần I - C1', '1.1'],
            ['Phần II - C1a', '1.1'], ['Phần II - C1b', '1.2'], ['Phần II - C1c', '1.4'], ['Phần II - C1d', '3.1']]);
    });

    it('suggests true-false questions whose statements all have a line first', () => {
        const loose = question(26, 'dung_sai', [2, 2, 3, 3], ['26-H1', undefined, '26-V2', '26-V2']);
        const lined = question(26, 'dung_sai', [1, 2, 2, 3], ['26-B1', '26-H1', '26-H1', '26-V1']);
        const topics = lessonTopics([allocation(26, 'dung_sai', 0, 1)])!;
        for (const rng of [() => 0.1, () => 0.9]) {
            expect([...suggestLessons(topics, lessonPool([loose, lined], [chapter]), rng).chosen]).toEqual([lined.item.id]);
        }
        expect(suggestLessons(lessonTopics([allocation(26, 'dung_sai', 0, 3)])!, lessonPool([loose, lined], [chapter])).notes)
            .toEqual(['Bài 26. Cơ năng và định luật bảo toàn cơ năng · Đúng/Sai: kho thiếu 1 câu.']);
    });

    it('chooses written questions as a whole and puts each part at its own line', () => {
        const written = question(26, 'written', [2, 3, 3], ['26-H1', '26-V1', '26-V2']);
        const other = question(26, 'written', [3, 3], ['26-V1', '26-V1']);
        for (const item of [written, other]) for (const part of item.item.statements!) part.marking = [{ text: 'Bước', points: item === written ? 0.5 : 0.75 }];
        const allocations = [allocation(26, 'written', 0, 1)];
        const topics = lessonTopics(allocations)!;
        const pool = lessonPool([written, other], [chapter]);
        expect(lessonStatus(topics[0], new Set(), pool.byId)).toMatchObject({ missing: ['1 câu Tự luận'], needed: 1 });
        expect(lessonStatus(topics[0], new Set([written.item.id, other.item.id]), pool.byId)).toMatchObject({ done: false, over: ['1 câu Tự luận'] });
        expect(suggestLessons(topics, pool, () => 0.5).chosen.size).toBe(1);
        const chosen = new Set([written.item.id]);
        expect(lessonIssues(topics, chosen, pool.byId)).toEqual([]);
        const { selections } = lessonSelections(allocations, topics, chosen, pool.byId);
        const doc = buildMatrixExport(allocations, selections, { ...defaultMatrixExportSettings(), targetScore: 1.5 });
        expect(doc.issues).toEqual([]);
        expect(doc.units.map(unit => [unit.reference, unit.level, unit.outcome])).toEqual([['C1a', 2, lessonLine('g10-ch3-26-H1')!.text],
            ['C1b', 3, lessonLine('g10-ch3-26-V1')!.text], ['C1c', 3, lessonLine('g10-ch3-26-V2')!.text]]);
    });

    it('reports what is missing or over for a lesson', () => {
        const bank = [question(25, 'trac_nghiem', 2, '25-H2'), question(25, 'trac_nghiem', 2, '25-H2')];
        const topics = lessonTopics([allocation(25, 'trac_nghiem', 2, 1)])!;
        const pool = lessonPool(bank, [chapter]);
        const status = lessonStatus(topics[0], new Set(bank.map(item => item.item.id)), pool.byId);
        expect(status).toMatchObject({ done: false, missing: [], over: ['1 câu Nhiều lựa chọn Thông hiểu'] });
        expect(lessonStatus(topics[0], new Set(), pool.byId)).toMatchObject({ missing: ['1 câu Nhiều lựa chọn Thông hiểu'], questions: 0, needed: 1 });
        const trueFalse = lessonTopics([allocation(25, 'dung_sai', 0, 1)])!;
        expect(lessonStatus(trueFalse[0], new Set(), pool.byId).missing).toEqual(['1 câu Đúng/Sai']);
    });
});
