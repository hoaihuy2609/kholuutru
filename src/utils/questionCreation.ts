import type { BlogPost, StudyLesson, StudyQuestionType } from '../../types';
import { competencyLabel, readCompetency } from '../data/competencies';
import { lessonLine } from '../data/lessonLines';
import { programmeRow, readProgrammeMatch } from '../data/programmeRows';
import { hasParts } from './cognitiveLevels';
import { normalizeQuestionTable } from './questionTable';
import { getStudyChapter, isStudyQuestionType, nextStudyQuestionNumber } from './studyLibrary';
import { MARKING_STEP, MAX_WRITTEN_PARTS, pointText, WRITTEN_POINTS, writtenPoints } from './writtenQuestion';

/**
 * Nạp câu mới vào kho từ JSON (physivault.questions.create.v1). Mỗi nhóm là một bài trong kho (theo tên và loại câu);
 * bài chưa có thì được tạo. Mỗi nhóm thành một bài viết chứa các câu, đánh số tiếp theo số câu đã có của bài.
 * Câu được kiểm tra đủ trường theo loại, mức độ, dòng YCCĐ, mã năng lực và YCCĐ chương trình trước khi lưu.
 */

export const QUESTION_CREATE_SCHEMA = 'physivault.questions.create.v1';
type Obj = Record<string, any>;
const object = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 20000) => typeof value === 'string' && !!value.trim() && value.length <= max;
const level = (value: unknown) => value === 1 || value === 2 || value === 3;

export interface QuestionCreateGroup { lesson_title: string; type: StudyQuestionType; questions: Obj[] }
export interface QuestionCreateFile {
  schema: typeof QUESTION_CREATE_SCHEMA; chapter_id: string; import_id: string; source_note?: string; groups: QuestionCreateGroup[];
}
export interface QuestionCreateBatch {
  id: string; import_id: string; chapter_id: string; created_at: string; blog_ids: string[]; lesson_ids: string[];
  count: number; undone_at?: string;
}

const QUESTION_KEYS = ['type', 'question_text', 'choices', 'correctChoice', 'statements', 'cognitive_level', 'solution',
  'short_answer', 'spec_line', 'competency', 'programme_row', 'programme_match', 'learning_outcomes', 'image_svg', 'tikz_code', 'image_layout', 'image_width',
  'question_table', 'solution_images', 'source_note'];
export const validSvg = (value: unknown) => typeof value === 'string' && /^<svg[\s>]/.test(value.trim()) && value.length <= 200000;
export const validTikz = (value: unknown) => value === undefined || (text(value, 20000) && /\\begin\{tikzpicture\}/.test(value as string));

/** Lỗi của một câu (rỗng khi hợp lệ), viết để giáo viên đọc. */
function questionErrors(question: unknown, type: StudyQuestionType, chapterId: string): string[] {
  if (!object(question)) return ['không phải một câu hỏi.'];
  const errors: string[] = [];
  const unknown = Object.keys(question).filter(key => !QUESTION_KEYS.includes(key));
  if (unknown.length) errors.push('có trường lạ: ' + unknown.join(', ') + '.');
  if (question.type !== type) errors.push('loại câu khác loại của nhóm.');
  if (!text(question.question_text)) errors.push('thiếu đề bài.');
  if (type === 'written' ? question.solution !== undefined && !text(question.solution) : !text(question.solution)) errors.push('thiếu lời giải.');
  const line = (value: unknown, need: number) => {
    const found = lessonLine(value);
    if (!found || found.chapterId !== chapterId) return 'dòng YCCĐ không thuộc chương.';
    return found.level === need ? '' : 'mức của dòng YCCĐ khác mức của câu.';
  };
  const badCode = (value: unknown) => value !== undefined && !readCompetency(value) ? 'mã năng lực không có trong tài liệu: ' + competencyLabel(String(value)) + '.' : '';
  if (type === 'dung_sai') {
    if (question.competency !== undefined) errors.push('câu Đúng/Sai ghi mã năng lực ở từng ý.');
    const statements = question.statements;
    if (!Array.isArray(statements) || statements.length !== 4) errors.push('cần đủ 4 ý a, b, c, d.');
    else statements.forEach((item: unknown, index: number) => {
      const label = 'abcd'[index];
      if (!object(item) || item.label !== label || !text(item.claim, 3000) || typeof item.verdict !== 'boolean' || !level(item.cognitive_level)) {
        errors.push('ý ' + label + ' thiếu nội dung, đáp án Đúng/Sai hoặc mức độ.');
      } else {
        for (const problem of [item.spec_line === undefined ? '' : line(item.spec_line, item.cognitive_level), badCode(item.competency)]) {
          if (problem) errors.push('ý ' + label + ': ' + problem);
        }
      }
    });
  } else if (type === 'written') {
    if (question.competency !== undefined || question.cognitive_level !== undefined || question.spec_line !== undefined) {
      errors.push('câu Tự luận ghi mức độ, dòng YCCĐ và mã năng lực ở từng ý.');
    }
    // Bài của câu trong ma trận lấy từ dòng chương trình; thiếu dòng này thì câu không hiện ra để chọn.
    if (question.programme_row === undefined) errors.push('thiếu dòng chương trình (programme_row).');
    const parts = question.statements;
    if (!Array.isArray(parts) || !parts.length || parts.length > MAX_WRITTEN_PARTS) errors.push('cần từ 1 đến ' + MAX_WRITTEN_PARTS + ' ý.');
    else {
      parts.forEach((item: unknown, index: number) => {
        const label = 'abcd'[index];
        if (!object(item) || item.label !== label || !text(item.claim, 3000) || !level(item.cognitive_level)) {
          errors.push('ý ' + label + ' thiếu nội dung hoặc mức độ.');
          return;
        }
        const marking: unknown = item.marking;
        const steps = Array.isArray(marking) && marking.length > 0 && marking.every((step: unknown) => object(step) && text(step.text, 3000)
          && typeof step.points === 'number' && step.points > 0 && Number.isInteger(step.points / MARKING_STEP));
        for (const problem of [item.spec_line === undefined ? 'thiếu dòng YCCĐ.' : line(item.spec_line, item.cognitive_level), badCode(item.competency),
          steps ? '' : 'hướng dẫn chấm cần các bước có nội dung và điểm (bội của 0,25).',
          item.table === undefined || normalizeQuestionTable(item.table) ? '' : 'bảng số liệu không hợp lệ.']) {
          if (problem) errors.push('ý ' + label + ': ' + problem);
        }
      });
      const total = writtenPoints(question);
      if (total !== WRITTEN_POINTS) errors.push('tổng điểm hướng dẫn chấm là ' + pointText(total) + ', cần ' + pointText(WRITTEN_POINTS) + '.');
    }
  } else {
    if (!level(question.cognitive_level)) errors.push('thiếu mức độ 1, 2 hoặc 3.');
    if (question.spec_line !== undefined) {
      const problem = line(question.spec_line, question.cognitive_level);
      if (problem) errors.push(problem);
    }
    const problem = badCode(question.competency);
    if (problem) errors.push(problem);
  }
  if (type === 'trac_nghiem') {
    if (!Array.isArray(question.choices) || question.choices.length !== 4 || !question.choices.every((choice: unknown) => text(choice, 3000))) {
      errors.push('cần đủ 4 phương án A, B, C, D.');
    }
    if (!['A', 'B', 'C', 'D'].includes(question.correctChoice)) errors.push('thiếu đáp án đúng A, B, C hoặc D.');
  }
  if (type === 'tu_luan' && !text(question.short_answer, 40)) errors.push('thiếu đáp số trả lời ngắn.');
  if (question.programme_row !== undefined && (programmeRow(question.programme_row)?.chapterId !== chapterId
    || !readProgrammeMatch(question.programme_match))) errors.push('YCCĐ chương trình không thuộc chương hoặc thiếu mức khớp.');
  if (question.image_svg !== undefined && !validSvg(question.image_svg)) errors.push('hình vẽ phải là mã SVG.');
  if (question.solution_images !== undefined && !(Array.isArray(question.solution_images) && question.solution_images.length <= 4
    && question.solution_images.every((image: unknown) => object(image) && validSvg(image.svg)))) errors.push('hình của lời giải phải là mã SVG.');
  // Mã TikZ đi kèm để sửa hình ngay trên web; hình hiển thị vẫn là SVG.
  if (!validTikz(question.tikz_code) || (question.tikz_code !== undefined && question.image_svg === undefined)
    || (Array.isArray(question.solution_images) && question.solution_images.some((image: unknown) => object(image) && !validTikz(image.tikz)))) {
    errors.push('mã TikZ không hợp lệ hoặc thiếu hình SVG đi kèm.');
  }
  if (question.question_table !== undefined && !normalizeQuestionTable(question.question_table)) errors.push('bảng trong đề bài không hợp lệ.');
  if (question.source_note !== undefined && !text(question.source_note, 500)) errors.push('ghi chú nguồn không hợp lệ.');
  if (question.image_layout !== undefined && !['auto', 'right', 'bottom'].includes(question.image_layout)) errors.push('kiểu đặt hình không hợp lệ.');
  if (question.learning_outcomes !== undefined && !(Array.isArray(question.learning_outcomes)
    && question.learning_outcomes.every((item: unknown) => text(item, 3000)))) errors.push('YCCĐ của câu không hợp lệ.');
  return errors;
}

export function parseQuestionCreateFile(input: string): QuestionCreateFile {
  const data = JSON.parse(input.replace(/^﻿/, ''));
  if (!object(data) || data.schema !== QUESTION_CREATE_SCHEMA || typeof data.chapter_id !== 'string' || !getStudyChapter(data.chapter_id)
    || !text(data.import_id, 200) || !Array.isArray(data.groups) || !data.groups.length || data.groups.length > 100
    || (data.source_note !== undefined && !text(data.source_note, 500))) {
    throw new Error('Cần file câu mới với schema ' + QUESTION_CREATE_SCHEMA + ', chapter_id, import_id và groups.');
  }
  const errors: string[] = [];
  data.groups.forEach((group: unknown, index: number) => {
    const name = 'Nhóm ' + (index + 1);
    if (!object(group) || !text(group.lesson_title, 200) || !isStudyQuestionType(group.type)
      || !Array.isArray(group.questions) || !group.questions.length || group.questions.length > 200) {
      errors.push(name + ': cần tên bài, loại câu và danh sách câu.');
      return;
    }
    group.questions.forEach((question: unknown, at: number) => {
      for (const problem of questionErrors(question, group.type, data.chapter_id)) errors.push(group.lesson_title + ' · câu ' + (at + 1) + ': ' + problem);
    });
  });
  if (errors.length) throw new Error(errors.slice(0, 20).join('\n') + (errors.length > 20 ? '\n… và ' + (errors.length - 20) + ' lỗi khác.' : ''));
  return data as QuestionCreateFile;
}

/** Câu lưu trong kho, cùng cách ghi với câu soạn trên web: lời giải chép sang các bước; trả lời ngắn ghi đáp số cuối lời giải;
 * tự luận để hướng dẫn chấm ở từng ý. */
function storedQuestion(question: Obj, number: number, sourceNote?: string): Obj {
  const steps = (body: string) => [{ title: '', text: body, formula: '', formula2: '' }];
  const solution = question.type === 'tu_luan' ? question.solution.trim() + '\nTrả lời ngắn: ' + question.short_answer.trim() + '.' : question.solution ?? '';
  const stored: Obj = {
    question_no: 'Câu ' + number, question_text: question.question_text, question_latex: '', type: question.type,
    solution, tikz_code: question.tikz_code ?? '', image_svg: question.image_svg ?? '', image_url: '', image_telegram_file_id: '',
    image_layout: question.image_layout ?? 'auto',
    steps: question.type === 'tu_luan' ? steps(solution) : [],
    statements: question.type === 'dung_sai' ? question.statements.map((item: Obj) => ({
      label: item.label, claim: item.claim, claim_latex: '', verdict: item.verdict, steps: steps(''), cognitive_level: item.cognitive_level,
      ...(item.spec_line ? { spec_line: item.spec_line } : {}), ...(item.competency ? { competency: item.competency } : {}),
    })) : question.type === 'written' ? question.statements.map((item: Obj) => ({
      label: item.label, claim: item.claim, claim_latex: '', verdict: null, steps: [], cognitive_level: item.cognitive_level,
      spec_line: item.spec_line, ...(item.competency ? { competency: item.competency } : {}), ...(item.table ? { table: item.table } : {}),
      marking: item.marking.map((step: Obj) => ({ text: step.text, points: step.points })),
    })) : [],
    choices: question.type === 'trac_nghiem' ? question.choices : [],
    correctChoice: question.type === 'trac_nghiem' ? question.correctChoice : '',
    solutionSteps: question.type === 'trac_nghiem' ? steps(solution) : [],
  };
  if (!hasParts(question.type)) stored.cognitive_level = question.cognitive_level;
  if (question.spec_line) stored.spec_line = question.spec_line;
  if (question.competency) stored.competency = question.competency;
  if (question.programme_row) { stored.programme_row = question.programme_row; stored.programme_match = question.programme_match; }
  if (question.learning_outcomes) stored.learning_outcomes = question.learning_outcomes;
  if (typeof question.image_width === 'number') stored.image_width = question.image_width;
  if (question.question_table) stored.question_table = question.question_table;
  if (question.solution_images?.length) stored.solution_images = question.solution_images;
  if (question.source_note ?? sourceNote) stored.source_note = question.source_note ?? sourceNote;
  return stored;
}

export interface QuestionCreatePlan {
  lessons: StudyLesson[];
  blogs: BlogPost[];
  groups: { title: string; type: StudyQuestionType; newLesson: boolean; first: number; questions: Obj[] }[];
}

/** Bài, bài viết và câu sẽ thêm vào kho; không đổi bản ghi nào đã có. */
export function planQuestionCreate(records: readonly (BlogPost | StudyLesson)[], file: QuestionCreateFile,
  history: readonly QuestionCreateBatch[], now = new Date().toISOString(), newId: () => string = () => crypto.randomUUID()): QuestionCreatePlan {
  if (history.some(batch => batch.import_id === file.import_id && batch.chapter_id === file.chapter_id && !batch.undone_at)) {
    throw new Error('File này đã được nạp. Hoàn tác đợt trước nếu muốn nạp lại.');
  }
  const chapter = getStudyChapter(file.chapter_id)!;
  const existing = records.filter((record): record is StudyLesson => 'kind' in record && record.kind === 'study_lesson');
  const blogs = records.filter((record): record is BlogPost => !('kind' in record && record.kind === 'study_lesson'));
  const plan: QuestionCreatePlan = { lessons: [], blogs: [], groups: [] };
  for (const group of file.groups) {
    const same = (lesson: StudyLesson) => lesson.studySection.chapterId === chapter.id && lesson.studySection.questionType === group.type
      && lesson.title.trim() === group.lesson_title.trim();
    let lesson = existing.find(same) ?? plan.lessons.find(same);
    const newLesson = !lesson;
    if (!lesson) {
      lesson = { kind: 'study_lesson', id: newId(), title: group.lesson_title.trim(), grade: chapter.grade,
        studySection: { chapterId: chapter.id, questionType: group.type }, is_published: false };
      plan.lessons.push(lesson);
    }
    const studySection = { ...lesson.studySection, lessonId: lesson.id };
    const first = nextStudyQuestionNumber([...blogs, ...plan.blogs], studySection);
    const questions = group.questions.map((question, index) => storedQuestion(question, first + index, file.source_note));
    plan.blogs.push({ id: newId(), title: lesson.title, summary: questions[0].question_text.slice(0, 150),
      content: JSON.stringify({ type: 'physics_solution', data: { exam_name: lesson.title, ...questions[0], questions } }),
      cover_image: '', category: 'Lời giải', tags: file.source_note ? [file.source_note] : [], is_published: true,
      grade: chapter.grade, level: 0, studySection, created_at: now, updated_at: now });
    plan.groups.push({ title: lesson.title, type: group.type, newLesson, first, questions });
  }
  return plan;
}

/** Gỡ một đợt câu mới: xóa các bài viết của đợt (còn nguyên như lúc nạp) và các bài đã tạo nếu không còn câu nào khác. */
export function undoQuestionCreate(records: readonly (BlogPost | StudyLesson)[], batch: QuestionCreateBatch) {
  const isLesson = (record: BlogPost | StudyLesson): record is StudyLesson => 'kind' in record && record.kind === 'study_lesson';
  const ours = new Set(batch.blog_ids);
  const changed = records.filter(record => !isLesson(record) && ours.has(record.id) && record.updated_at !== batch.created_at);
  if (changed.length) throw new Error('Có ' + changed.length + ' bài của đợt này đã được sửa sau khi nạp. Hãy xóa tay các câu đó.');
  const kept = records.filter(record => isLesson(record) || !ours.has(record.id));
  const lessons = new Set(batch.lesson_ids);
  return kept.filter(record => !isLesson(record) || !lessons.has(record.id)
    || kept.some(other => !isLesson(other) && other.studySection?.lessonId === record.id));
}
