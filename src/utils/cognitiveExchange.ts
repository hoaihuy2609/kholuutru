import type { BlogPost } from '../../types';
import { outcomeQuestionFingerprint, readOutcomeQuestions, sameOutcome, type OutcomeExport, type OutcomeValue } from './outcomeExchange';
import type { FieldChange, QuestionCorrection } from './questionCorrections';
import { programmeRow, readProgrammeMatch, type ProgrammeMatch } from '../data/programmeRows';
import { lessonLine } from '../data/lessonLines';
import { readCompetency } from '../data/competencies';
import { hasParts } from './cognitiveLevels';

type LevelUpdate = { question_id: string; cognitive_level?: number; statement_levels?: number[]; learning_outcomes?: string[];
  /** Dòng YCCĐ chương trình (programmeRows) mà câu được rót vào, kèm mức khớp. */
  programme_row?: string; programme_match?: ProgrammeMatch;
  /** Dòng YCCĐ theo bài (lessonLines) của câu trắc nghiệm, trả lời ngắn; Đúng/Sai, Tự luận dùng statement_lines (null: ý chưa có dòng). */
  spec_line?: string; statement_lines?: (string | null)[];
  /** Mã năng lực vật lí (competencies), cùng cách chia: cả câu, hoặc từng ý a, b, c, d (null: ý chưa có mã). */
  competency?: string; statement_competencies?: (string | null)[] };
export type CognitiveResult = {
  schema: 'physivault.cognitive.update.v1'; chapter_id: string; export_id: string; updates: LevelUpdate[];
};
export type CognitivePreview = { changes: QuestionCorrection[]; errors: string[]; unchanged: number };
type History = { export_id: string; chapter_id: string; created_at: string; undone_at?: string; changes: QuestionCorrection[] };
const object = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const only = (value: Record<string, any>, keys: string[]) => Object.keys(value).every(key => keys.includes(key));
/** Một giá trị cho mỗi ý: Đúng/Sai 4 ý, Tự luận 1 đến 4 ý (số ý được so lại với câu trong kho). */
const perPart = (value: unknown): value is unknown[] => Array.isArray(value) && value.length >= 1 && value.length <= 4;
const validLevel = (value: unknown) => typeof value === 'number' && [1, 2, 3].includes(value);
const snapshot = (value: Record<string, any>, key: string): OutcomeValue => Object.hasOwn(value, key)
  ? { present: true, value: value[key] } : { present: false };

export function parseCognitiveResult(text: string): CognitiveResult {
  const input = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!object(input) || !only(input, ['schema', 'chapter_id', 'export_id', 'updates'])
    || input.schema !== 'physivault.cognitive.update.v1' || typeof input.chapter_id !== 'string'
    || typeof input.export_id !== 'string' || !Array.isArray(input.updates) || !input.updates.length || input.updates.length > 10000) {
    throw new Error('Cần file mức độ với schema physivault.cognitive.update.v1, chapter_id, export_id và updates.');
  }
  const seen = new Set<string>();
  for (const update of input.updates) {
    if (!object(update) || !only(update, ['question_id', 'cognitive_level', 'statement_levels', 'learning_outcomes', 'programme_row', 'programme_match', 'spec_line', 'statement_lines', 'competency', 'statement_competencies'])
      || typeof update.question_id !== 'string' || !update.question_id || seen.has(update.question_id)
      || (('cognitive_level' in update) && ('statement_levels' in update))
      || !['cognitive_level', 'statement_levels', 'learning_outcomes', 'programme_row', 'spec_line', 'statement_lines', 'competency', 'statement_competencies'].some(key => key in update)
      || (('spec_line' in update) && ('statement_lines' in update))
      || ('spec_line' in update && lessonLine(update.spec_line)?.chapterId !== input.chapter_id)
      || ('statement_lines' in update && (!perPart(update.statement_lines)
        || !update.statement_lines.every((line: unknown) => line === null || lessonLine(line)?.chapterId === input.chapter_id)))
      || (('competency' in update) && ('statement_competencies' in update))
      || ('competency' in update && !readCompetency(update.competency))
      || ('statement_competencies' in update && (!perPart(update.statement_competencies)
        || !update.statement_competencies.every((code: unknown) => code === null || readCompetency(code))))
      || (('programme_row' in update) !== ('programme_match' in update))
      || ('programme_row' in update && programmeRow(update.programme_row)?.chapterId !== input.chapter_id)
      || ('programme_match' in update && !readProgrammeMatch(update.programme_match))
      || ('cognitive_level' in update && !validLevel(update.cognitive_level))
      || ('statement_levels' in update && (!perPart(update.statement_levels)
        || !update.statement_levels.every(validLevel)))
      || ('learning_outcomes' in update && (!Array.isArray(update.learning_outcomes) || !update.learning_outcomes.length
        || update.learning_outcomes.length > 30 || update.learning_outcomes.some((line: unknown) =>
          typeof line !== 'string' || !line.trim() || line.length > 3000)))) {
      throw new Error('Mã câu, mức độ, dòng YCCĐ hoặc mã năng lực không hợp lệ. Dùng mức 1, 2, 3; mã năng lực như 1.1, 2.4, 3.1; Đúng/Sai, Tự luận cần đủ mức độ, dòng YCCĐ và mã năng lực của từng ý; dòng YCCĐ phải thuộc chương này, dòng YCCĐ chương trình đi kèm programme_match.');
    }
    seen.add(update.question_id);
  }
  return input as CognitiveResult;
}

export function previewCognitiveResult(blogs: BlogPost[], manifest: OutcomeExport, result: CognitiveResult, history: History[]): CognitivePreview {
  if (result.chapter_id !== manifest.chapter_id || result.export_id !== manifest.export_id) throw new Error('File không thuộc chương hoặc lượt xuất này.');
  const sources = new Map(manifest.sources.map(source => [source.question_id, source]));
  const fingerprints = new Map(manifest.sources.map(source => [source.question_id, source.fingerprint]));
  const sourceErrors = new Set<string>();
  // Advance the original export only through corrections whose before/after fingerprints form a chain.
  for (const batch of [...history].filter(batch => !batch.undone_at
    && batch.export_id === result.export_id && batch.chapter_id === result.chapter_id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    for (const change of batch.changes) {
      const id = change.source.question_id;
      if (fingerprints.get(id) !== change.source.fingerprint) sourceErrors.add(id);
      else fingerprints.set(id, change.afterFingerprint);
    }
  }
  const blogMap = new Map(blogs.map(blog => [blog.id, blog]));
  if (blogs.length !== blogMap.size) throw new Error('Kho có mã bài trùng.');
  const changes: QuestionCorrection[] = [];
  const errors: string[] = [];
  let unchanged = 0;
  for (const update of result.updates) {
    const source = sources.get(update.question_id);
    if (!source) { errors.push('Mã câu không có trong lượt xuất: ' + update.question_id); continue; }
    try {
      if (sourceErrors.has(update.question_id)) throw new Error('Lịch sử sửa nội dung không liên tục. Cần xuất lại câu để rà.');
      const blog = blogMap.get(source.blogId);
      if (!blog || blog.studySection?.chapterId !== result.chapter_id) throw new Error('Câu đã xóa hoặc chuyển chương.');
      if ('pendingImages' in blog && blog.pendingImages) throw new Error('Ảnh đang chờ đồng bộ.');
      const { document, questions, array } = readOutcomeQuestions(blog);
      const question = questions[source.index];
      const fingerprint = question && outcomeQuestionFingerprint(blog, question, source.index, questions.length);
      if (fingerprint !== fingerprints.get(source.question_id)) throw new Error('Nội dung đã đổi ngoài các đợt sửa đã đối chiếu.');
      const patch: Record<string, unknown> = {};
      const levelGiven = update.cognitive_level !== undefined || update.statement_levels !== undefined;
      const parts = hasParts(question.type);
      if (parts ? update.spec_line : update.statement_lines) {
        throw new Error(parts ? 'Đúng/Sai, Tự luận cần statement_lines cho từng ý.' : 'Trắc nghiệm và trả lời ngắn cần spec_line.');
      }
      if (parts ? update.competency : update.statement_competencies) {
        throw new Error(parts ? 'Đúng/Sai, Tự luận cần statement_competencies cho từng ý.' : 'Trắc nghiệm và trả lời ngắn cần competency.');
      }
      if ((levelGiven || update.statement_lines || update.statement_competencies) && parts) {
        const count = Array.isArray(question.statements) ? question.statements.length : 0;
        if ((levelGiven && !update.statement_levels) || !count || (question.type === 'dung_sai' && count !== 4)
          || [update.statement_levels, update.statement_lines, update.statement_competencies].some(list => list && list.length !== count)
          || question.statements.some((st: any, index: number) => String(st.label).toLowerCase() !== 'abcd'[index])) {
          throw new Error(question.type === 'dung_sai' ? 'Không khớp bốn mệnh đề a, b, c, d.' : 'Không khớp các ý của câu tự luận.');
        }
        patch.statements = question.statements.map((statement: any, index: number) => {
          const next = { ...statement };
          if (update.statement_levels) next.cognitive_level = update.statement_levels[index];
          if (update.statement_lines) {
            const line = update.statement_lines[index];
            if (line) next.spec_line = line; else delete next.spec_line;
          }
          if (update.statement_competencies) {
            const code = update.statement_competencies[index];
            if (code) next.competency = code; else delete next.competency;
          }
          return next;
        });
      } else if (levelGiven) {
        if (update.cognitive_level === undefined) throw new Error('Trắc nghiệm và trả lời ngắn cần cognitive_level.');
        patch.cognitive_level = update.cognitive_level;
      }
      if (update.spec_line) patch.spec_line = update.spec_line;
      if (update.competency) patch.competency = update.competency;
      if (update.learning_outcomes) patch.learning_outcomes = update.learning_outcomes;
      if (update.programme_row) {
        patch.programme_row = update.programme_row;
        patch.programme_match = update.programme_match;
      }
      const fields: FieldChange[] = Object.entries(patch).flatMap(([key, value]) => {
        const before = snapshot(question, key);
        const after = { present: true, value };
        return sameOutcome(before, after) ? [] : [{ key, before, after }];
      });
      if (!fields.length) { unchanged++; continue; }
      const rootFields = array && source.index === 0 ? fields.filter(field =>
        sameOutcome(snapshot(document.data, field.key), field.before) && (field.before.present
          || document.data.type === question.type)) : [];
      changes.push({ source: { ...source, fingerprint }, afterFingerprint: fingerprint, fields, rootFields });
    } catch (error) {
      errors.push(source.lesson + ' · ' + source.label + ' · ' + (error as Error).message);
    }
  }
  return { changes, errors, unchanged };
}
