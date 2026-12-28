import { describe, expect, it } from 'vitest';
import type { BlogPost } from '../../types';
import { displayChanges } from '../../components/ChapterQuestionCorrections';
import { makeOutcomeExport, readOutcomeQuestions } from '../utils/outcomeExchange';
import { parseQuestionCorrections, patchQuestionCorrections, previewQuestionCorrections } from '../utils/questionCorrections';

const chapter = 'g10-ch3';
const table = { headers: ['Máy', 'Công suất'], rows: [['Quạt', '50 W'], ['Đèn', '9 W']] };
const written = { type: 'written', question_no: 'Câu 1', question_text: 'Thả một quả cầu.', solution: '', image_svg: '<svg/>', image_layout: 'auto',
  question_table: table, statements: [
    { label: 'a', claim: 'Giải thích.', cognitive_level: 2, verdict: null, marking: [{ text: 'Nêu được lí do.', points: 0.5 }] },
    { label: 'b', claim: 'Tính công.', cognitive_level: 3, verdict: null, marking: [{ text: 'Viết công thức.', points: 0.25 }, { text: 'Tính ra 20 J.', points: 0.75 }] }] };
const truth = { type: 'dung_sai', question_no: 'Câu 2', question_text: 'Xét các phát biểu.', solution: 'Lời giải',
  statements: 'abcd'.split('').map(label => ({ label, claim: label, verdict: true })) };
const blog: BlogPost = { id: 'post', title: 'Bài công', grade: 10, level: 2, category: 'Lời giải', summary: '', cover_image: '', tags: [],
  is_published: true, created_at: 'old', updated_at: 'old', studySection: { chapterId: chapter, questionType: 'written' },
  content: JSON.stringify({ type: 'physics_solution', data: { questions: [written, truth] } }) };
const { manifest } = makeOutcomeExport([blog], [], chapter, 'exp');
const file = (set: Record<string, unknown>, id = 'post:0') => parseQuestionCorrections(JSON.stringify({
  schema: 'physivault.questions.update.v1', chapter_id: chapter, export_id: 'exp', updates: [{ question_id: id, set }] }));
const preview = (set: Record<string, unknown>, id?: string) => previewQuestionCorrections([blog], manifest, file(set, id));

describe('sửa ý tự luận, hướng dẫn chấm, bảng và chỗ đặt hình', () => {
  it('đổi đúng phần được sửa, giữ điểm và nhãn, xem được trước sau và hoàn tác về như cũ', () => {
    const rows = [['Quạt', '45 W'], ['Đèn', '9 W']];
    const { changes, errors } = preview({ image_layout: 'bottom', question_table: { headers: table.headers, rows },
      statements: [{ index: 0, claim: 'Giải thích vì sao.' }, { index: 1, marking: ['Viết công thức.', 'Tính ra 25 J.'] }] });
    expect(errors).toEqual([]);
    const after = patchQuestionCorrections([blog], chapter, changes);
    const { questions } = readOutcomeQuestions(after[0]);
    expect(questions[0]).toEqual({ ...written, image_layout: 'bottom', question_table: { headers: table.headers, rows }, statements: [
      { ...written.statements[0], claim: 'Giải thích vì sao.' },
      { ...written.statements[1], marking: [{ text: 'Viết công thức.', points: 0.25 }, { text: 'Tính ra 25 J.', points: 0.75 }] }] });
    expect(questions[1]).toEqual(truth);
    expect(displayChanges(changes[0], false).map(change => change.label).sort()).toEqual(['Bảng', 'Chỗ đặt hình', 'Ý A', 'Ý B']);
    expect(displayChanges(changes[0], false).find(change => change.label === 'Ý B')?.b).toContain('Tính ra 25 J.');
    expect(JSON.parse(patchQuestionCorrections(after, chapter, changes, true)[0].content)).toEqual(JSON.parse(blog.content));
  });

  it('từ chối phần không có trong câu', () => {
    expect(preview({ statements: [{ index: 1, marking: ['Thiếu một dòng.'] }] }).errors[0]).toContain('số dòng');
    expect(preview({ statements: [{ index: 0, verdict: true }] }).errors[0]).toContain('tự luận');
    expect(preview({ statements: [{ index: 2, claim: 'Ý không có.' }] }).errors[0]).toContain('mệnh đề c');
    expect(preview({ statements: [{ index: 0, marking: ['Dòng chấm.'] }] }, 'post:1').errors[0]).toContain('hướng dẫn chấm');
    expect(preview({ question_table: table }, 'post:1').errors[0]).toContain('bảng');
    expect(preview({ image_layout: 'bottom' }, 'post:1').errors[0]).toContain('hình');
  });

  it('từ chối file viết sai mẫu', () => {
    for (const set of [{ image_layout: 'left' }, { question_table: { headers: ['A'], rows: [['1', '2']] } }, { question_table: { ...table, note: 'x' } },
      { statements: [{ index: 0, marking: [] }] }, { statements: [{ index: 0, marking: [''] }] }, { statements: [{ index: 0 }] }]) {
      expect(() => file(set)).toThrow('không hợp lệ');
    }
  });
});
