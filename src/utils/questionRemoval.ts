import type { BlogPost, StudyLesson } from '../../types';
import { readOutcomeQuestions } from './outcomeExchange';
import { STUDY_QUESTION_GROUPS } from './studyLibrary';

/** Xóa hàng loạt câu của một chương theo từng bài trong kho, và hoàn tác. */
type Item = BlogPost | StudyLesson;
const isLesson = (record: Item): record is StudyLesson => 'kind' in record && record.kind === 'study_lesson';

export interface LessonRow { /** Mã bài; câu chưa xếp vào bài nào thì gộp theo loại câu. */ key: string; title: string; type: string; count: number; pendingImages: boolean }
export interface RemoveBatch {
  id: string; chapter_id: string; created_at: string; count: number;
  /** Bản ghi đã xóa kèm vị trí cũ trong kho; hoàn tác xong thì bỏ. */
  removed: { at: number; record: Item }[];
  undone_at?: string;
}

function questionCount(blog: BlogPost) {
  try { return readOutcomeQuestions(blog).questions.length; } catch { return 1; }
}

/** Khóa của bài mà bản ghi thuộc về; không thuộc chương thì trả về undefined. */
function rowKeys(records: readonly Item[], chapterId: string) {
  const lessons = new Set(records.flatMap(record => isLesson(record) && record.studySection.chapterId === chapterId ? [record.id] : []));
  return (record: Item) => {
    if (isLesson(record)) return lessons.has(record.id) ? record.id : undefined;
    if (record.studySection?.chapterId !== chapterId || record.category === 'exam_paper') return undefined;
    const { lessonId, questionType } = record.studySection;
    return lessonId && lessons.has(lessonId) ? lessonId : 'chua-xep:' + questionType;
  };
}

/** Các bài của chương kèm số câu, theo thứ tự trong kho. */
export function chapterLessonRows(records: readonly Item[], chapterId: string): LessonRow[] {
  const keyOf = rowKeys(records, chapterId);
  const rows = new Map<string, LessonRow>();
  for (const record of records) {
    if (!isLesson(record) || !keyOf(record)) continue;
    const group = STUDY_QUESTION_GROUPS.find(item => item.value === record.questionGroup)?.label;
    rows.set(record.id, { key: record.id, title: record.title + (group ? ' · ' + group : ''), type: record.studySection.questionType, count: 0, pendingImages: false });
  }
  for (const record of records) {
    const key = keyOf(record);
    if (isLesson(record) || !key) continue;
    const row = rows.get(key) ?? { key, title: 'Câu chưa xếp vào bài', type: record.studySection!.questionType, count: 0, pendingImages: false };
    row.count += questionCount(record);
    row.pendingImages ||= !!(record as { pendingImages?: unknown }).pendingImages;
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** Bỏ các bài đã chọn cùng mọi câu trong đó; bài và câu khác giữ nguyên từng chữ. */
export function removeLessonRows<T extends Item>(records: readonly T[], chapterId: string, keys: ReadonlySet<string>) {
  const keyOf = rowKeys(records, chapterId);
  const removed = records.flatMap((record, at) => keys.has(keyOf(record) ?? '') ? [{ at, record }] : []);
  const gone = new Set<Item>(removed.map(item => item.record));
  return { kept: records.filter(record => !gone.has(record)), removed };
}

/** Đưa các bản ghi đã xóa về đúng chỗ cũ; bản ghi nào đã có lại trong kho thì thôi. */
export function restoreRemoved(records: readonly Item[], batch: RemoveBatch): Item[] {
  const next = [...records], have = new Set(records.map(record => record.id));
  for (const { at, record } of batch.removed) if (!have.has(record.id)) next.splice(Math.min(at, next.length), 0, record);
  return next;
}
