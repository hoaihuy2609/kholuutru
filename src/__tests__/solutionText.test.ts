import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM_STYLE, generateExamLatex, type SelectedQuestionItem } from '../services/examLatexService';
import { AI_SOLUTIONS_NOTE, hasAiSolution, sourceLine, tidySolution } from '../utils/solutionText';

const AI = '\n(Lời giải do AI hỗ trợ biên soạn.)';

describe('lời giải hiện ra không nhắc lại đáp án và ghi chú AI', () => {
    it('bỏ câu "Chọn C." cuối bài và ghi chú AI, giữ nguyên phần giải', () => {
        expect(tidySolution({ solution: 'Bàn là không có động cơ.\nChọn C.' + AI, correctChoice: 'C' })).toBe('Bàn là không có động cơ.');
        expect(tidySolution({ solution: '$P=\\dfrac{A}{t}$. Chọn B.', correctChoice: 'B' })).toBe('$P=\\dfrac{A}{t}$.');
    });
    it('không bỏ khi chữ khác đáp án, nằm giữa bài, hoặc là toàn bộ lời giải', () => {
        expect(tidySolution({ solution: 'Tính được 5 J. Chọn A.', correctChoice: 'C' })).toBe('Tính được 5 J. Chọn A.');
        expect(tidySolution({ solution: 'Chọn C. Vì công bằng 0.', correctChoice: 'C' })).toBe('Chọn C. Vì công bằng 0.');
        expect(tidySolution({ solution: 'Nhiều bạn chọn C', correctChoice: 'C' })).toBe('Nhiều bạn chọn C');
        expect(tidySolution({ solution: 'Chọn C.' + AI, correctChoice: 'C' })).toBe('Chọn C.');
        expect(tidySolution({})).toBe('');
    });
    it('trả lời ngắn: chỉ bỏ dòng đáp số khi đáp số đã hiện phía trên', () => {
        const question = { solution: '$H=80\\%$.' + AI + '\nTrả lời ngắn: 1,5.' };
        expect(tidySolution(question)).toBe('$H=80\\%$.\nTrả lời ngắn: 1,5.');
        expect(tidySolution(question, '1,5')).toBe('$H=80\\%$.');
        expect(tidySolution(question, '115')).toContain('Trả lời ngắn');
    });
    it('dòng nguồn nhắc AI đúng một lần và không làm mất ghi chú', () => {
        const byAi = { solution: 'Giải.' + AI };
        expect(sourceLine(byAi, 'Phỏng theo SGK. Câu do AI hỗ trợ biên soạn.')).toBe('Phỏng theo SGK. Câu và lời giải do AI hỗ trợ biên soạn.');
        expect(sourceLine(byAi, 'Theo SGK')).toBe('Theo SGK. Lời giải do AI hỗ trợ biên soạn.');
        expect(sourceLine(byAi)).toBe('Lời giải do AI hỗ trợ biên soạn.');
        expect(sourceLine({ solution: 'Giải.' }, 'Theo SGK.')).toBe('Theo SGK.');
    });
    it('file đáp án ghi chú AI một lần, và chỉ khi có lời giải do AI hỗ trợ', () => {
        const question = (id: string, solution: string) => ({ id, type: 'trac_nghiem', qText: 'Câu ' + id, choices: ['1', '2', '3', '4'], correctChoice: 'A', solution }) as SelectedQuestionItem;
        const tex = (questions: SelectedQuestionItem[]) => generateExamLatex(questions, { ...DEFAULT_EXAM_STYLE, exportDetailedSolution: true });
        const both = tex([question('a', 'Giải. Chọn A.' + AI), question('b', 'Giải. Chọn A.' + AI)]);
        expect(both.split(AI_SOLUTIONS_NOTE)).toHaveLength(2);
        expect(both).not.toContain('Chọn A.');
        expect(tex([question('a', 'Giải. Chọn A.')])).not.toContain('AI hỗ trợ');
        expect([hasAiSolution({ solution: 'x' + AI }), hasAiSolution({ solution: 'x' + AI }), hasAiSolution({})]).toEqual([true, true, false]);
    });
});
