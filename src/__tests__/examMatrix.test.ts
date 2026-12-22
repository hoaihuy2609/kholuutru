import { describe, expect, it } from 'vitest';
import { energyMatrixTopic, importedQuestionOutcomes, matrixCandidateFit, matrixDraftPlacement, matrixMatch, matrixMatchScore, matrixOutcomeOptions, matrixReferences, matrixSlots, questionEnergyMatrixTopic, type MatrixQuestionDraft, type MatrixRow } from '../utils/examMatrix';
import { parsePdfMatrix, type MatrixPage } from '../utils/pdfExamMatrix';

describe('exam matrix', () => {
    it('normalizes imported requirements and rejects invalid JSON field values', () => {
        const first = 'Nêu được khái niệm từ trường';
        const second = 'Mô tả được từ phổ';
        expect(importedQuestionOutcomes([first, '', first, second])).toEqual([first, second]);
        expect(importedQuestionOutcomes(`${first}\r\n${second}`)).toEqual([first, second]);
        expect(() => importedQuestionOutcomes([first, 1])).toThrow('learning_outcomes');
        expect(() => importedQuestionOutcomes(null)).toThrow('learning_outcomes');
    });

    it('reports the exact matrix line and stored outcome that qualified a suggestion', () => {
        const row: MatrixRow = {
            section: 'Phần 1', topic: 'Điện trường', type: 'trac_nghiem', level: 1, count: 1, references: ['C1'],
            outcome: 'Nhận biết:\n- Nêu được đơn vị đo điện dung.\n- Nêu được biểu thức tính cường độ điện trường',
        };
        const outcome = 'Viết công thức tính cường độ điện trường';
        const candidate = { type: 'trac_nghiem' as const, level: 1, outcomes: [outcome] };
        const match = matrixMatch([row], candidate);
        expect(match.score).toBeGreaterThan(0);
        expect(match.score).toBeLessThan(1);
        expect(match.evidence).toEqual([{
            rowIndex: 0, lineIndex: 2, requirement: 'Nêu được biểu thức tính cường độ điện trường', outcome, score: match.score,
        }]);
        expect(matrixMatch([row, { ...row, outcome: 'Nêu được định luật Coulomb' }], candidate)).toEqual({ score: 0, evidence: [] });
        expect(matrixMatch([row], { ...candidate, level: 2 })).toEqual({ score: 0, evidence: [] });
    });

    it('maps Energy lessons and filters same-topic suggestions by the stored question type and level', () => {
        expect(energyMatrixTopic('BÀI 1.2: CÔNG CƠ HỌC')).toBe('work');
        expect(energyMatrixTopic('BÀI 1: NĂNG LƯỢNG VÀ CÔNG CƠ HỌC')).toBe('work');
        expect(energyMatrixTopic('BÀI 4.1: CƠ NĂNG - ĐỊNH LUẬT BẢO TOÀN CƠ NĂNG')).toBe('mechanical-energy');
        expect(energyMatrixTopic('BÀI 4.2: CON LẮC ĐƠN')).toBe('mechanical-energy');
        expect(energyMatrixTopic('BÀI 5: HIỆU SUẤT')).toBe('power');
        expect(energyMatrixTopic('BÀI 4.3: DAO ĐỘNG ĐIỀU HÒA')).toBeUndefined();

        const { rows } = parsePdfMatrix([{
            fragments: [
                [8, 64, 'Chương/Chủ đề'], [128, 64, 'Nội dung/đơn vị kiến thức'], [258, 64, 'Yêu cầu cần đạt'],
                [498, 64, 'Mức độ'], [568, 64, 'Nhiều lựa chọn'], [8, 19, 'Công, năng lượng, công suất'],
                [128, 19, 'Động năng và thế năng'], [258, 19, 'Vận dụng định luật bảo toàn cơ năng'],
                [498, 19, 'VD'], [568, 19, '1'],
            ].map(([x, y, text]) => ({ x: Number(x), y: Number(y), text: String(text), width: 45, height: 11 })),
            rules: [
                ...[0, 120, 250, 490, 560, 650].map(x => [x, 0, x, 90]),
                ...[0, 45, 90].map(y => [0, y, 650, y]),
            ],
        }]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ topic: 'Công, năng lượng, công suất · Động năng và thế năng', level: 3 });
        const candidate = { type: 'trac_nghiem' as const, level: 3, outcomes: [], energyTopic: energyMatrixTopic('Con lắc đơn') };
        expect(matrixCandidateFit(rows, candidate, 10)).toEqual({ score: 0, evidence: [], sameContent: true });
        expect(matrixCandidateFit(rows, { ...candidate, outcomes: [rows[0].outcome] }, 10)).toMatchObject({ score: 1, sameContent: true });
        expect(matrixCandidateFit(rows, { ...candidate, level: undefined }, 10)).toBeNull();
        expect(matrixCandidateFit(rows, { ...candidate, type: 'dung_sai' }, 10)).toBeNull();
        expect(matrixCandidateFit(rows, { ...candidate, energyTopic: 'power' }, 10)).toBeNull();
        expect(matrixCandidateFit(rows, { ...candidate, chapterId: 'g11-ch1', outcomes: [rows[0].outcome] }, 10)).toBeNull();
    });

    it('uses the selected matrix content for a question and restores the lesson default when cleared', () => {
        const title = 'Bài 4.2: Con lắc đơn';
        const row: MatrixRow = {
            section: 'Phần I', topic: 'Công và năng lượng', outcome: 'Nêu được ví dụ về công',
            type: 'trac_nghiem', level: 2, count: 1, references: [],
        };
        const savedQuestion = { matrix_topic: 'work' };
        const candidate = { type: 'trac_nghiem' as const, level: 2, outcomes: [], chapterId: 'g10-ch3' };

        expect(questionEnergyMatrixTopic('g10-ch3', title, savedQuestion.matrix_topic)).toBe('work');
        expect(matrixCandidateFit([row], {
            ...candidate, energyTopic: questionEnergyMatrixTopic(candidate.chapterId, title, savedQuestion.matrix_topic),
        }, 10)).toMatchObject({ sameContent: true });
        expect(questionEnergyMatrixTopic('g10-ch3', title, '')).toBe('mechanical-energy');
        expect(questionEnergyMatrixTopic('g10-ch3', title, 'unknown')).toBe('mechanical-energy');
        expect(questionEnergyMatrixTopic('g11-ch1', title, savedQuestion.matrix_topic)).toBeUndefined();
    });

    it('prefills a matrix draft from actual outcomes and a matching lesson in the same grade and format', () => {
        const outcome = 'Nhận biết:\n- Nêu được khái niệm từ trường.\nVận dụng và vận dụng cao:\n- Xác định được chiều đường sức từ.';
        const options = matrixOutcomeOptions(outcome);
        expect(options).toEqual(['Nêu được khái niệm từ trường.', 'Xác định được chiều đường sức từ.']);
        const draft: MatrixQuestionDraft = {
            slotId: 'phan 1:C1', label: 'Phần 1 · Câu 1', grade: 12, type: 'trac_nghiem',
            level: 0, topic: 'Bài 14: Từ trường', outcomes: [options[0]], rows: [],
        };
        expect(matrixDraftPlacement(draft, [{
            kind: 'study_lesson', id: 'magnetism', title: 'Bài 1. Từ trường', grade: 12, is_published: false,
            studySection: { chapterId: 'g12-ch3', questionType: 'trac_nghiem' },
        }])).toEqual({ chapterId: 'g12-ch3', questionType: 'trac_nghiem', lessonId: 'magnetism' });
        expect(matrixDraftPlacement(draft, [])).toEqual({ chapterId: 'g12-ch3', questionType: 'trac_nghiem' });
        expect(matrixDraftPlacement({ ...draft, grade: 11 }, [])).toBeUndefined();
    });

    it('reads counts from named columns without requiring question numbers', () => {
        const columns = [0, 125, 380, 475, 585];
        const page: MatrixPage = {
            rules: [
                ...columns.map(x => [x, 0, x, 90]),
                ...[0, 45, 90].map(y => [0, y, 585, y]),
            ],
            fragments: [
                [8, 64, 'Chủ đề'], [132, 64, 'Yêu cầu cần đạt'], [390, 64, 'Mức độ'],
                [480, 64, 'TN 4 PA'], [8, 19, 'Điện trường'], [132, 19, 'Nêu được khái niệm điện trường'],
                [390, 19, 'NB'], [480, 19, '2'],
            ].map(([x, y, text]) => ({ x: Number(x), y: Number(y), text: String(text), width: 45, height: 11 })),
        };
        const { rows } = parsePdfMatrix([page]);
        expect(rows).toEqual([{
            page: 1, section: '', topic: 'Điện trường', outcome: 'Nêu được khái niệm điện trường',
            level: 1, type: 'trac_nghiem', count: 2, references: [],
        }]);
        expect(matrixSlots(rows).slots).toHaveLength(2);
        const genericPage = {
            ...page,
            fragments: page.fragments.map(fragment => fragment.text === 'TN 4 PA' ? { ...fragment, text: 'TNKQ' } : fragment),
        };
        expect(parsePdfMatrix([genericPage]).rows[0]).toMatchObject({ section: 'TNKQ', type: '', count: 2 });
    });

    it('reads the app\'s own specification export, including a content cell cut by a page break', () => {
        const page: MatrixPage = {
            rules: [
                ...[0, 120, 360, 420, 560].map(x => [x, 0, x, 90]),
                ...[90, 45, 30].map(y => [0, y, 560, y]),
                // The content frame has no rule between its rows, nor at the foot of the page where it continues.
                ...[15, 0].map(y => [120, y, 560, y]),
            ],
            fragments: [
                [8, 64, 'Nội dung/ đơn vị kiến thức'], [128, 64, 'Mức độ đánh giá / Yêu cầu cần đạt'],
                [368, 64, 'Số câu/ý'], [428, 64, 'Mã câu/ý trong đề'],
                [8, 35, 'Công và năng lượng'], [128, 35, 'Nêu được biểu thức tính công'], [368, 35, '1'], [428, 35, 'C1'],
                [8, 20, 'Động năng và thế năng'], [128, 20, 'Nêu được công thức tính thế năng'], [368, 20, '1'], [428, 20, 'C2'],
                [128, 4, 'Vận dụng được định luật bảo toàn cơ năng'], [368, 4, '1'], [428, 4, 'C3'],
            ].map(([x, y, text]) => ({ x: Number(x), y: Number(y), text: String(text), width: 45, height: 11 })),
        };
        const { rows } = parsePdfMatrix([page]);
        expect(rows.map(row => [row.topic, row.references.join(), row.count])).toEqual([
            ['Công và năng lượng', 'C1', 1], ['Động năng và thế năng', 'C2', 1], ['Động năng và thế năng', 'C3', 1],
        ]);
    });

    it('groups subparts within a section and keeps question numbers from different sections separate', () => {
        const base: MatrixRow = {
            section: 'Phần I', topic: 'Điện trường', outcome: 'Nêu được khái niệm điện trường',
            type: 'trac_nghiem', level: 1, count: 1, references: ['C1'],
        };
        expect(matrixSlots([
            base,
            { ...base, section: 'Phần II', type: 'written', references: ['C1a'] },
            { ...base, section: 'Phần II', type: 'written', references: ['C1b'] },
        ]).slots.map(slot => slot.rows.length)).toEqual([1, 2]);
        expect(matrixReferences('Câu 6–8, C 9 a')).toEqual(['C6', 'C7', 'C8', 'C9a']);
    });

    it('reads counts from a part header and holds true/false statements until all four have positions', () => {
        const fragments = [
            { x: 5, y: 104, text: '+ Phần II. Trắc nghiệm đúng sai: 2 Câu = 8 ý' },
            { x: 5, y: 66, text: 'Mức độ đánh giá' },
            { x: 305, y: 66, text: 'Phần II' },
            { x: 5, y: 20, text: 'Nêu được khái niệm điện trường' },
            { x: 305, y: 20, text: '4' },
        ].map(fragment => ({ ...fragment, width: 40, height: 11 }));
        const { rows } = parsePdfMatrix([{
            fragments,
            rules: [
                ...[0, 300, 400].map(x => [x, 0, x, 90]),
                ...[0, 45, 90].map(y => [0, y, 400, y]),
            ],
        }]);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ type: 'dung_sai', count: 4, countUnit: 'statement' });
        expect(matrixSlots(rows)).toEqual({ slots: [], pendingStatements: 4 });
        expect(matrixSlots([{ ...rows[0], count: 2, references: ['C1a', 'C1b'] }]).pendingStatements).toBe(2);
        const grouped = matrixSlots([{ ...rows[0], references: ['C1a', 'C1b', 'C1c', 'C1d'] }]);
        expect(grouped.pendingStatements).toBe(0);
        expect(grouped.slots).toHaveLength(1);
    });

    it('reads Arabic-numbered parts with Roman-numbered notes and continues tables without repeated headers', () => {
        const columns = [0, 100, 350, 450];
        const gridPage = (top: number, edges: number[], items: [number, number, string][]): MatrixPage => ({
            rules: [
                ...columns.map(x => [x, 0, x, top]),
                ...edges.map(y => [0, y, 450, y]),
            ],
            fragments: items.map(([x, y, text]) => ({ x, y, text, width: 32, height: 10 })),
        });
        const notes = gridPage(0, [], [
            [10, 90, 'Phần I:'],
            [10, 72, 'Câu hỏi trắc nghiệm có 4 phương án lựa chọn'],
        ]);
        const start = gridPage(100, [0, 50, 100], [
            [8, 69, 'Nội dung'],
            [107, 69, 'Mức độ đánh giá'],
            [355, 83, 'Câu hỏi'],
            [355, 58, 'Phần 1'],
            [8, 33, 'Bài 14'],
            [107, 39, 'Nhận biết:'],
            [107, 25, '- Nêu được khái niệm từ'],
            [355, 30, 'C1, C2'],
        ]);
        start.rules.push([350, 75, 450, 75]);
        const continuation = gridPage(70, [0, 45, 70], [
            [107, 53, 'trường.'],
            [8, 25, 'Bài 15'],
            [107, 35, 'Nhận biết:'],
            [107, 21, '- Định nghĩa được cảm ứng từ.'],
            [355, 25, 'C3'],
        ]);
        const { rows } = parsePdfMatrix([notes, start, continuation]);
        expect(rows.map(row => row.references)).toEqual([['C1', 'C2'], ['C3']]);
        expect(rows.every(row => row.type === 'trac_nghiem' && row.level === 1)).toBe(true);
        expect(rows[0].outcome).toContain('khái niệm từ trường.');
        expect(rows[1].page).toBe(3);
    });

    it('ignores the competency summary that the app prints under its own specification', () => {
        const page = (offset: number, summary: boolean): MatrixPage => {
            const table = (bottom: number, edges: number[]) => [...[0, 100, 350, 450].map(x => [x, bottom, x, bottom + edges[edges.length - 1]]),
                ...edges.map(y => [0, bottom + y, 450, bottom + y])];
            const text = (x: number, y: number, value: string) => ({ x, y, text: value, width: 32, height: 10 });
            return {
                rules: [...table(offset, [0, 40, 80]), ...(summary ? table(0, [0, 40, 80]) : [])],
                fragments: [text(8, offset + 55, 'Nội dung'), text(107, offset + 55, 'Yêu cầu cần đạt'), text(355, offset + 55, 'Nhiều lựa chọn'),
                    text(8, offset + 15, 'Bài 23'), text(107, offset + 15, 'Nêu được đơn vị đo công.'), text(355, offset + 15, '2'),
                    ...(summary ? [text(8, 95, 'Phân bố câu/ý và điểm '), text(140, 95, 'theo thành tố năng lực vật lí'),
                        text(8, 15, '1. Nhận thức vật lí'), text(107, 15, '[1.1]'), text(355, 15, '2')] : [])],
            };
        };
        const { rows, unreadPages } = parsePdfMatrix([page(120, true)]);
        expect(rows).toEqual(parsePdfMatrix([page(120, false)]).rows);
        expect(rows.map(row => [row.topic, row.outcome, row.count])).toEqual([['Bài 23', 'Nêu được đơn vị đo công.', 2]]);
        // Bảng nằm riêng ở trang sau thì trang đó không bị báo là không đọc được.
        const alone = page(120, true);
        alone.fragments = alone.fragments.filter(fragment => fragment.y < 100);
        alone.rules = alone.rules.filter(rule => rule[1] < 100);
        const split = parsePdfMatrix([page(0, false), alone]);
        expect(split.rows).toHaveLength(1);
        expect(split.unreadPages).toEqual([]);
        expect(unreadPages).toEqual([]);
    });

    it('enforces type and level before comparing requirements that use different wording', () => {
        const row: MatrixRow = {
            section: 'Phần I', topic: 'Điện trường', outcome: 'Nêu được biểu thức tính cường độ điện trường',
            type: 'trac_nghiem', level: 1, count: 1, references: [],
        };
        const candidate = { type: 'trac_nghiem' as const, level: 1, outcomes: ['Viết công thức tính cường độ điện trường'] };
        expect(matrixMatchScore([row], candidate)).toBeGreaterThan(0);
        expect(matrixMatchScore([row], { ...candidate, type: 'dung_sai' })).toBe(0);
        expect(matrixMatchScore([row], { ...candidate, level: 2 })).toBe(0);
        expect(matrixMatchScore([row], { ...candidate, outcomes: ['Tính cường độ điện trường'] })).toBe(0);
        expect(matrixMatchScore([{
            ...row, outcome: '- Nêu được đơn vị đo điện dung.\n- Nêu được biểu thức tính cường độ điện trường',
        }], candidate)).toBeGreaterThan(0);
    });
});
