import type { SelectedQuestionItem } from '../services/examLatexService';

/** Ghi chú ở cuối những lời giải có AI hỗ trợ trong ngân hàng. */
const AI_LINE = /\n?[ \t]*\(Lời giải do AI hỗ trợ biên soạn\.?\)/gu;
export const hasAiSolution = (question: Pick<SelectedQuestionItem, 'solution'>) => (question.solution ?? '').search(AI_LINE) >= 0;

/** Trong file đáp án, ghi chú AI in một lần dưới tên phần giải thay vì lặp ở từng câu. */
export const AI_SOLUTIONS_NOTE = 'Lời giải có AI hỗ trợ biên soạn, thầy cô kiểm tra lại trước khi dùng.';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Lời giải để hiện ra: bỏ ghi chú AI (đã ghi chỗ khác) và câu "Chọn C." ở cuối, vì đáp án luôn có dòng riêng ngay cạnh.
 * `answer`: đáp án trả lời ngắn đang hiện sẵn phía trên thì bỏ luôn dòng "Trả lời ngắn: ..." cuối bài.
 * Chỉ bỏ khi đúng bằng đáp án của câu; ngân hàng không đổi.
 */
export function tidySolution(question: Pick<SelectedQuestionItem, 'solution' | 'correctChoice'>, answer?: string) {
    const text = (question.solution ?? '').replace(AI_LINE, '').trimEnd();
    const choice = question.correctChoice?.trim();
    let short = text;
    if (choice) short = short.replace(new RegExp(`(^|[.!?:;$)\\n])\\s*Chọn ${escapeRegExp(choice)}\\.?$`, 'u'), '$1');
    if (answer) short = short.replace(new RegExp(`(^|\\n)[ \\t]*Trả lời ngắn: ${escapeRegExp(answer.trim())}\\.?$`, 'u'), '');
    return short.trimEnd() || text;
}

/** Dòng nguồn dưới lời giải của một câu, nhắc AI đúng một lần. */
export function sourceLine(question: Pick<SelectedQuestionItem, 'solution'>, note = '') {
    note = note.trim().replace(/([^.!?])$/u, '$1.');
    if (!hasAiSolution(question)) return note;
    if (/Câu do AI hỗ trợ biên soạn/u.test(note)) return note.replace('Câu do AI hỗ trợ', 'Câu và lời giải do AI hỗ trợ');
    return (note && note + ' ') + 'Lời giải do AI hỗ trợ biên soạn.';
}
