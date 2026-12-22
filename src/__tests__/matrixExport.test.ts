import { describe, expect, it } from 'vitest';
import { buildMatrixExport, defaultMatrixExportSettings, matrixSpecificationRows, type MatrixExportSelection } from '../utils/matrixExport';
import { matrixExportHtml, specificationPages } from '../utils/matrixExportPrint';
import { matrixPlanSlots, type MatrixAllocation } from '../utils/matrixPlan';

const allocation: MatrixAllocation = { chapterId: 'g10-ch3', chapter: 'Công, năng lượng, công suất',
    topicId: 'work', topic: 'Công và năng lượng', type: 'trac_nghiem', level: 1, count: 2 };
const makeSelections = (allocations: MatrixAllocation[]): MatrixExportSelection[] => matrixPlanSlots(allocations)
    .filter(slot => slot.canChoose).map((slot, index) => ({ slot, outcome: 'Nêu được đơn vị đo công.', item: {
        id: 'question-' + index, questionNo: 'Câu ' + (90 + index), qText: 'Đề',
        type: slot.type as 'trac_nghiem' | 'dung_sai' | 'tu_luan', level: slot.level,
        ...(slot.type === 'dung_sai' ? { statements: [2, 1, 3, 1].map((level, index) => ({
            label: String.fromCharCode(97 + index), claim: 'Mệnh đề ' + index, cognitive_level: level,
        })) } : {}),
    } }));

describe('matrix and specification export', () => {
    it('scores the national physics paper structure 18 + 4 + 6 at 10 points by default', () => {
        const { points } = defaultMatrixExportSettings();
        expect(18 * points.trac_nghiem + 4 * points.dung_sai + 6 * points.tu_luan).toBe(10);
    });

    it('groups shared outcomes, counts every question once and assigns new per-section references', () => {
        const allocations = [allocation, { ...allocation, type: 'tu_luan' as const, count: 1 }];
        const settings = { ...defaultMatrixExportSettings(), targetScore: 0.75 };
        const selections = makeSelections(allocations);
        const result = buildMatrixExport(allocations, selections, settings);
        expect(result.issues).toEqual([]);
        expect(result).toMatchObject({ questionCount: 3, unitCount: 3, totalScore: 0.75, levelCounts: [0, 3, 0, 0] });
        const rows = matrixSpecificationRows(result.units);
        expect(rows).toHaveLength(1);
        expect(rows[0].references).toEqual({ trac_nghiem: ['C1', 'C2'], dung_sai: [], tu_luan: ['C1'], written: [] });
        expect(result.units.map(unit => unit.fullReference)).toEqual(['Phần I - C1', 'Phần I - C2', 'Phần III - C1']);
        expect(selections[0].item.questionNo).toBe('Câu 90');
    });

    it('scores each question with the points of its matrix cell and true-false at 1 point', () => {
        const allocations = [{ ...allocation, count: 2, points: 0.75 }, { ...allocation, type: 'dung_sai' as const, level: 0, count: 1, points: 3 }];
        const selections = makeSelections(allocations);
        const settings = { ...defaultMatrixExportSettings(), targetScore: 2.5 };
        const result = buildMatrixExport(allocations, selections, settings);
        expect(result.totalScore).toBe(2.5);
        expect(result.issues.some(issue => issue.includes('Tổng điểm'))).toBe(false);
        expect(buildMatrixExport([{ ...allocation, points: 0 }], [], settings).issues).toContain('Phân bổ không hợp lệ: Công và năng lượng.');
    });

    it('takes true-false entered as whole questions and counts their statements at their own levels', () => {
        const allocations = [{ ...allocation, type: 'dung_sai' as const, level: 0, count: 2 }];
        const slots = matrixPlanSlots(allocations);
        expect(slots.map(slot => [slot.type, slot.canChoose, slot.statementBudget])).toEqual([['dung_sai', true, undefined], ['dung_sai', true, undefined]]);
        const selections = makeSelections(allocations).map(selection => ({ ...selection, statementOutcomes: ['A', 'B', 'C', 'D'] }));
        const result = buildMatrixExport(allocations, selections, { ...defaultMatrixExportSettings(), targetScore: 2 });
        expect(result.issues).toEqual([]);
        expect(result.topics[0].actual.dung_sai).toEqual([0, 4, 2, 2]);
        expect(result.units.map(unit => unit.outcome).slice(0, 4)).toEqual(['A', 'B', 'C', 'D']);
        const short = buildMatrixExport(allocations, selections.slice(0, 1), { ...defaultMatrixExportSettings(), targetScore: 1 });
        expect(short.issues).toContain('Phần II - C2: chưa chọn câu.');
    });

    it('puts every part of a written question at its own level with the points of its marking guide', () => {
        const allocations = [{ ...allocation, type: 'written' as const, level: 0, count: 2 }];
        const marking = (...points: number[]) => points.map((value, index) => ({ text: 'Bước ' + index, points: value }));
        const [first, second] = matrixPlanSlots(allocations);
        const item = (id: string, statements: unknown[]) => ({ id, questionNo: id, qText: 'Đề', type: 'written' as const, level: 0, statements }) as MatrixExportSelection['item'];
        const selections: MatrixExportSelection[] = [
            { slot: first, outcome: '', statementOutcomes: ['A', 'B', 'C'], item: item('w1', [
                { label: 'a', claim: 'Giải thích', cognitive_level: 2, marking: marking(0.5) },
                { label: 'b', claim: 'Tính công', cognitive_level: 3, marking: marking(0.25, 0.25) },
                { label: 'c', claim: 'Tính lực', cognitive_level: 3, marking: marking(0.25, 0.25) }]) },
            { slot: second, outcome: '', statementOutcomes: ['D'], item: item('w2', [{ label: 'a', claim: 'Tính độ cao', cognitive_level: 3, marking: marking(0.5, 0.5, 0.5) }]) },
        ];
        const result = buildMatrixExport(allocations, selections, { ...defaultMatrixExportSettings(), targetScore: 3 });
        expect(result.issues).toEqual([]);
        expect(result).toMatchObject({ questionCount: 2, totalScore: 3 });
        expect(result.units.map(unit => [unit.fullReference, unit.level, unit.points, unit.outcome])).toEqual([
            ['Phần IV - C1a', 2, 0.5, 'A'], ['Phần IV - C1b', 3, 0.5, 'B'], ['Phần IV - C1c', 3, 0.5, 'C'], ['Phần IV - C2', 3, 1.5, 'D']]);
        expect(result.topics[0].actual.written).toEqual([0, 0, 1, 3]);
        const unmarked = buildMatrixExport(allocations, [{ ...selections[1], item: item('w3', [{ label: 'a', claim: 'X', cognitive_level: 3 }]) }], defaultMatrixExportSettings());
        expect(unmarked.issues.join(' ')).toContain('chưa có điểm trong hướng dẫn chấm');
    });

    it('uses the actual statement order for mixed levels and requires a separate reviewed outcome for every statement', () => {
        const allocations = [
            { ...allocation, type: 'dung_sai' as const, level: 1, count: 2 },
            { ...allocation, type: 'dung_sai' as const, level: 2, count: 1 },
            { ...allocation, type: 'dung_sai' as const, level: 3, count: 1 },
        ];
        const selections = makeSelections(allocations);
        const settings = { ...defaultMatrixExportSettings(), targetScore: 1 };
        const draft = buildMatrixExport(allocations, selections, settings);
        expect(draft.units.map(unit => [unit.reference, unit.level, unit.outcome])).toEqual([
            ['C1a', 2, ''], ['C1b', 1, ''], ['C1c', 3, ''], ['C1d', 1, ''],
        ]);
        expect(draft.issues).toHaveLength(4);
        const outcomes = Object.fromEntries(draft.units.map(unit => [unit.key, 'Yêu cầu của mức ' + unit.level]));
        const result = buildMatrixExport(allocations, selections, settings, outcomes);
        expect(result.issues).toEqual([]);
        expect(result).toMatchObject({ questionCount: 1, unitCount: 4, totalScore: 1, levelScores: [0, 0.5, 0.25, 0.25] });
        expect(matrixSpecificationRows(result.units)[0].references.dung_sai).toEqual(['C1b', 'C1d']);
        expect(result.topics[0].actual.dung_sai).toEqual([0, 2, 1, 1]);
    });

    it('does not silently finalize missing selections, incomplete true-false groups or written questions', () => {
        const allocations = [allocation, { ...allocation, type: 'dung_sai' as const, count: 3 },
            { ...allocation, type: 'written' as const, count: 1 }];
        const result = buildMatrixExport(allocations, [], defaultMatrixExportSettings());
        expect(result.issues.join(' ')).toContain('Phần I - C1: chưa chọn câu');
        expect(result.issues.join(' ')).toContain('3 ý Đúng/Sai');
        expect(result.issues.join(' ')).toContain('Phần IV - C1: chưa chọn câu');
        expect(result.questionCount).toBe(0);
        expect(result.totalScore).toBe(0);
    });

    it('rejects changed levels and duplicate questions, and never reuses edits for a replacement question', () => {
        const selections = makeSelections([allocation]);
        const settings = { ...defaultMatrixExportSettings(), targetScore: 0.5 };
        const original = buildMatrixExport([allocation], selections, settings);
        const outcomes = { [original.units[0].key]: 'YCCĐ riêng đã sửa' };
        const replacement = buildMatrixExport([allocation], [{ ...selections[0], item: { ...selections[0].item, id: 'replacement' } }, selections[1]], settings, outcomes);
        expect(replacement.units[0].outcome).toBe(selections[0].outcome);
        const duplicate = buildMatrixExport([allocation], [selections[0], { ...selections[1], item: selections[0].item }], settings);
        expect(duplicate.issues.join(' ')).toContain('trùng');
        expect(duplicate.questionCount).toBe(1);
        const changed = buildMatrixExport([allocation], [{ ...selections[0], item: { ...selections[0].item, level: 2 } }, selections[1]], settings);
        expect(changed.issues.join(' ')).toContain('không còn đúng loại hoặc mức độ');
    });

    it('validates points, periods and score target without rewriting question data', () => {
        const selections = makeSelections([allocation]);
        const before = JSON.stringify(selections);
        const settings = defaultMatrixExportSettings();
        settings.points.trac_nghiem = NaN;
        settings.periods['g10-ch3:work'] = -1;
        const result = buildMatrixExport([allocation], selections, settings);
        expect(result.invalidSettings).toBe(true);
        expect(result.issues.join(' ')).toContain('Số tiết không hợp lệ');
        expect(result.issues.join(' ')).toContain('Điểm mỗi câu');
        expect(JSON.stringify(selections)).toBe(before);
    });

    it('keeps distinct mathematical requirements separate and escapes user content in the print document', () => {
        const selections = makeSelections([allocation]);
        selections[0].outcome = 'Xác định A > 0';
        selections[1].outcome = 'Xác định A < 0';
        const settings = { ...defaultMatrixExportSettings(), title: '<script>alert(1)</script>', targetScore: 0.5 };
        const result = buildMatrixExport([allocation], selections, settings);
        expect(matrixSpecificationRows(result.units)).toHaveLength(2);
        const html = matrixExportHtml(result);
        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;');
        expect(html).toContain('A &gt; 0');
        expect(html).toContain('A &lt; 0');
        expect(html).toContain('A4 landscape');
        expect(html).toContain('table-header-group');
        expect(html).toContain('rowspan="2"');
        // A content keeps one frame: its number and name span the level heading and both requirement rows.
        expect(html.match(/class="topic" rowspan="3"/g)).toHaveLength(2);
        expect(html).not.toContain('(tiếp)');
        expect(matrixExportHtml(result, true)).toContain('BẢN NHÁP');
        expect(html).not.toContain('BẢN NHÁP');
    });

    it('prints the competency codes under the number of questions with a legend of the codes in use', () => {
        const allocations = [{ ...allocation, count: 3 }, { ...allocation, type: 'tu_luan' as const, level: 3, count: 1 }];
        const plain = makeSelections(allocations);
        const settings = { ...defaultMatrixExportSettings(), targetScore: 1 };
        const before = matrixExportHtml(buildMatrixExport(allocations, plain, settings));
        expect(before).not.toContain('class="nl"');
        expect(before).not.toContain('năng lực');
        const codes = ['2.4', '1.1', '2.4', undefined];
        const result = buildMatrixExport(allocations, plain.map((selection, index) => ({ ...selection, competencies: [codes[index]] })), settings);
        // Câu chưa gắn mã không làm đề thành bản nháp.
        expect(result.issues).toEqual([]);
        const html = matrixExportHtml(result);
        expect(html).toContain('<td>3<br><span class="nl">[1.1]</span>, <span class="nl">[2.4]</span></td>');
        expect(html).toContain('<td>1</td>');
        expect(html).toContain('Số câu/ý [năng lực]');
        expect(html).toContain('<dt>[2.4]</dt><dd>Thực hiện kế hoạch.</dd>');
        expect(html).not.toContain('[3.1]');
    });

    it('sums questions, points and percentages per physics competency, keeping the ones without questions', () => {
        const allocations = [{ ...allocation, count: 3, points: 0.25 }, { ...allocation, type: 'dung_sai' as const, level: 0, count: 1 }];
        const settings = { ...defaultMatrixExportSettings(), targetScore: 1.75 };
        const summary = (codes: (string | undefined)[][]) => {
            const selections = makeSelections(allocations).map((selection, index) => ({ ...selection,
                statementOutcomes: selection.slot.type === 'dung_sai' ? ['A', 'B', 'C', 'D'] : undefined, competencies: codes[index] }));
            const html = matrixExportHtml(buildMatrixExport(allocations, selections, settings));
            const table = html.match(/<div class="competency-summary">[\s\S]*?<\/div>/)?.[0];
            return table?.split('<tbody>')[1].split('</tr>').slice(0, -1)
                .map(row => (row.includes('class="missing"') ? '!' : '') + [...row.matchAll(/<(?:th|td)[^>]*>([^<]*)</g)].map(cell => cell[1]).join('|'));
        };
        expect(summary([['1.1'], ['1.4'], ['3.1'], ['1.5', '3.1', '3.1', '3.2']])).toEqual([
            '1. Nhận thức vật lí|[1.1], [1.4], [1.5]|2|1|3|0,75|42,9',
            '!2. Tìm hiểu thế giới tự nhiên dưới góc độ vật lí|-|-|-|0|0|0',
            '3. Vận dụng kiến thức, kĩ năng đã học|[3.1], [3.2]|1|3|4|1|57,1',
            'Tổng|3|4|7|1,75|100',
        ]);
        // Câu chưa gắn mã có dòng riêng để cộng lại vẫn đủ câu, đủ điểm.
        expect(summary([['1.1'], [undefined], ['2.4'], ['1.5', '3.1', undefined, '3.2']])?.slice(-2)).toEqual([
            'Chưa gắn mã năng lực|-|1|1|2|0,5|28,6', 'Tổng|3|4|7|1,75|100',
        ]);
        expect(summary([[undefined], [undefined], [undefined], []])).toBeUndefined();
    });

    it('starts a new specification page when the next block does not fit, counting the height of the lesson name', () => {
        const block = (height: number, topic?: number, topicHeight = 0) => ({ height, topic, topicHeight });
        expect(specificationPages([], 100, 100)).toEqual([]);
        expect(specificationPages([block(40, 0), block(40, 0), block(20, 1)], 100, 100)).toEqual([0]);
        // Trang đầu chật hơn vì có tiêu đề; mỗi trang sau tính lại từ đầu.
        expect(specificationPages([block(40, 0), block(40, 0), block(60, 1), block(40, 1), block(1)], 70, 100)).toEqual([0, 1, 3]);
        // Tên bài cao hơn các hàng của bài thì khung lấy theo tên bài.
        expect(specificationPages([block(20, 0, 50), block(60, 1)], 100, 100)).toEqual([0, 1]);
        expect(specificationPages([block(60, 0), block(20, 1, 50)], 100, 100)).toEqual([0, 1]);
        // Khối cao hơn cả trang vẫn được xếp, không lặp vô hạn.
        expect(specificationPages([block(300, 0), block(10, 0)], 100, 100)).toEqual([0, 1]);
    });

    it('splits one question into its own requirement row when its outcome is typed differently, and merges it back on equal text', () => {
        const selections = makeSelections([allocation]);
        const settings = { ...defaultMatrixExportSettings(), targetScore: 0.5 };
        const shared = buildMatrixExport([allocation], selections, settings);
        expect(matrixSpecificationRows(shared.units)).toHaveLength(1);
        const second = shared.units[1].key;
        const split = buildMatrixExport([allocation], selections, settings, { [second]: 'Yêu cầu riêng của câu 2' });
        const rows = matrixSpecificationRows(split.units);
        expect(rows.map(row => row.references.trac_nghiem)).toEqual([['C1'], ['C2']]);
        expect(rows[1].units.map(unit => unit.key)).toEqual([second]);
        const merged = buildMatrixExport([allocation], selections, settings, { [second]: 'Nêu được đơn vị đo công.' });
        expect(matrixSpecificationRows(merged.units)).toHaveLength(1);
        // Only the on-screen review is editable; the printed document is plain.
        const editable = matrixExportHtml(split, false, { editable: true, edited: new Set([second]) });
        expect(editable).toContain('contenteditable="true"');
        expect(editable).toContain('class="edited"');
        expect(editable).toContain('data-question="question-1"');
        expect(matrixExportHtml(split)).not.toContain('contenteditable');
    });

    it('accepts true-false questions with different level mixes when together they match the content', () => {
        const allocations = [
            { ...allocation, type: 'dung_sai' as const, level: 2, count: 6 },
            { ...allocation, type: 'dung_sai' as const, level: 3, count: 2 },
        ];
        const settings = { ...defaultMatrixExportSettings(), targetScore: 2 };
        const build = (mixes: number[][]) => {
            const slots = matrixPlanSlots(allocations).filter(slot => slot.canChoose);
            const selections = slots.map((slot, index): MatrixExportSelection => ({ slot, outcome: 'YCCĐ', item: {
                id: 'tf-' + index, questionNo: 'Câu ' + index, qText: 'Đề', type: 'dung_sai', level: 0,
                statements: mixes[index].map((level, statement) => ({ label: 'abcd'[statement], claim: 'Ý', cognitive_level: level })),
            } }));
            const outcomes = Object.fromEntries(slots.flatMap((slot, index) => [0, 1, 2, 3].map(statement =>
                [slot.id + '|tf-' + index + '|' + statement, 'YCCĐ ý'])));
            return buildMatrixExport(allocations, selections, settings, outcomes);
        };
        expect(build([[2, 2, 2, 2], [2, 2, 3, 3]]).issues).toEqual([]);
        expect(build([[2, 2, 2, 3], [3, 2, 2, 2]]).issues).toEqual([]);
        expect(build([[2, 2, 2, 2], [2, 2, 2, 2]]).issues).toEqual(
            ['Công và năng lượng: các câu Đúng/Sai đã chọn gồm 8 Thông hiểu, ma trận cần 6 Thông hiểu · 2 Vận dụng.']);
        expect(build([[2, 2, 2, 2], [1, 2, 2, 2]]).issues.join(' ')).toContain('không còn đúng loại hoặc mức độ');
        expect(build([[2, 2, 3, 3], [2, 2, 3, 2]]).issues).toEqual(
            ['Công và năng lượng: các câu Đúng/Sai đã chọn gồm 5 Thông hiểu · 3 Vận dụng, ma trận cần 6 Thông hiểu · 2 Vận dụng.']);
    });
});
