import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlogPost } from '../../types';

const state = vi.hoisted(() => ({
  db: new Map<string, any>(), loaded: true, failCommit: false,
  sync: vi.fn(), beforeTransaction: undefined as (() => void) | undefined,
}));
vi.mock('../lib/db', () => ({
  dbGet: async (key: string) => structuredClone(state.db.get(key)),
  dbUpdate: async (key: string, updater: (value: any) => any) => state.db.set(key, updater(structuredClone(state.db.get(key)))),
  dbUpdateBatch: async (keys: string[], updater: (values: Record<string, any>) => Record<string, any>) => {
    state.beforeTransaction?.();
    const next = updater(Object.fromEntries(keys.map(key => [key, structuredClone(state.db.get(key))])));
    if (state.failCommit) throw new Error('Disk quota exceeded');
    for (const [key, value] of Object.entries(next)) state.db.set(key, value);
  },
}));
vi.mock('../services/blogService', () => ({
  fetchBlogsForEditing: async () => ({ loaded: state.loaded }),
  getStudyLibrary: async () => ({ blogs: structuredClone(state.db.get('physivault_blogs_local') ?? []).filter((r: any) => !r.kind), lessons: [] }),
  syncBlogs: state.sync,
}));
import { exportChapterFigures } from '../services/figureExportService';
import { applyChapterOutcomes, exportChapterOutcomes, getOutcomeHistory, reviewChapterOutcomes,
  reviewOutcomeUndo, undoChapterOutcomes, OUTCOME_SYNC_KEY, reviewChapterCorrections, applyChapterCorrections,
  getCorrectionHistory, undoChapterCorrections, reviewChapterCognitive, applyChapterCognitive,
  getCognitiveHistory, undoChapterCognitive } from '../services/outcomeExchangeService';

const KEY = 'physivault_blogs_local';
const chapter = 'g10-ch3';
const fixture = (): BlogPost => ({ id: 'post', title: 'Bài công', summary: '', cover_image: 'cover', tags: [],
  grade: 10, level: 2, category: 'Lời giải', is_published: true, created_at: 'old', updated_at: 'old',
  studySection: { chapterId: chapter, questionType: 'trac_nghiem' },
  content: JSON.stringify({ type: 'physics_solution', data: {
    type: 'trac_nghiem', question_text: 'Tính công', choices: ['1', '2', '3', '4'], correctChoice: 'A',
    image_telegram_file_id: 'original-image', solution: 'Lời giải', learning_outcomes: ['Cũ'],
  } }),
});
async function prepare() {
  const exported = await exportChapterOutcomes(chapter);
  const text = JSON.stringify({ schema: 'physivault.outcomes.update.v1', export_id: exported.manifest.export_id,
    chapter_id: chapter, updates: [{ question_id: 'post:0', learning_outcomes: ['Tính được công.'] }] });
  return { exported, text, review: await reviewChapterOutcomes(chapter, text) };
}

describe('outcome exchange transactions', () => {
  beforeEach(() => {
    state.db.clear(); state.loaded = true; state.failCommit = false; state.beforeTransaction = undefined;
    state.sync.mockReset().mockResolvedValue({ success: true });
    state.db.set(KEY, [fixture(), { id: 'lesson', kind: 'study_lesson', title: 'Bài công' }]);
  });

  it('export and preview never change source records or schedule publication', async () => {
    const original = structuredClone(state.db.get(KEY));
    const { exported, review } = await prepare();
    expect(exported.manifest.sources).toHaveLength(1);
    expect(review.preview.changes).toHaveLength(1);
    expect(state.db.get(KEY)).toEqual(original);
    expect(state.sync).not.toHaveBeenCalled();
  });

  it('commits patch, backup and durable pending marker together; supports reload and guarded undo', async () => {
    const original = structuredClone(state.db.get(KEY));
    const { review } = await prepare();
    const batch = await applyChapterOutcomes(chapter, review.result);
    expect(state.db.get(OUTCOME_SYNC_KEY)).toBe(batch.id);
    expect(await getOutcomeHistory(chapter)).toEqual([batch]);
    expect(state.sync).toHaveBeenCalledTimes(1);
    const current = state.db.get(KEY);
    expect(current[1]).toEqual(original[1]);
    expect(JSON.parse(current[0].content).data.image_telegram_file_id).toBe('original-image');
    expect(JSON.parse(current[0].content).data.learning_outcomes).toEqual(['Tính được công.']);
    expect((await reviewOutcomeUndo(chapter, batch.id)).errors).toEqual([]);
    await undoChapterOutcomes(chapter, batch.id);
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(JSON.parse(original[0].content));
    expect((await getOutcomeHistory(chapter))[0].undone_at).toBeTruthy();
    await expect(undoChapterOutcomes(chapter, batch.id)).rejects.toThrow();
  });

  it('writes nothing when committing the journal fails', async () => {
    const { review } = await prepare();
    const original = structuredClone(state.db.get(KEY));
    state.failCommit = true;
    await expect(applyChapterOutcomes(chapter, review.result)).rejects.toThrow('Disk quota');
    expect(state.db.get(KEY)).toEqual(original);
    expect(await getOutcomeHistory(chapter)).toEqual([]);
    expect(state.db.get(OUTCOME_SYNC_KEY)).toBeUndefined();
    expect(state.sync).not.toHaveBeenCalled();
  });

  it('patches exact question indices and mirrored text, then restores the edits without replacing images or later YCCĐ', async () => {
    const post = fixture();
    const doc = JSON.parse(post.content);
    const q1 = { ...doc.data, question_text: 'Đề 1 [image:h1]',
      question_images: [{ key: 'h1', file_id: 'img-q1' }],
      solution_images: [{ file_id: 'img-lg1' }] };
    const q2 = { ...doc.data, question_text: 'Đề 2', solutionSteps: [{ text: doc.data.solution }] };
    doc.data = { question_text: q1.question_text, questions: [q1, q2] };
    state.db.set(KEY, [{ ...post, content: JSON.stringify(doc) }]);
    const { manifest } = await exportChapterOutcomes(chapter);
    const packet = { schema: 'physivault.questions.update.v1', chapter_id: chapter, export_id: manifest.export_id,
      updates: [
        { question_id: 'post:0', set: { question_text: 'Đề 1 đã sửa [image:h1]' } },
        { question_id: 'post:1', set: { correctChoice: 'B', solution: 'Cách giải mới' } },
      ] };
    const preview = await reviewChapterCorrections(chapter, JSON.stringify(packet));
    expect(preview.errors).toEqual([]);
    expect(preview.changes).toHaveLength(2);
    expect(state.sync).not.toHaveBeenCalled();
    const movedImage = structuredClone(packet);
    movedImage.updates[0].set.question_text = 'Mất điểm chèn ảnh';
    expect((await reviewChapterCorrections(chapter, JSON.stringify(movedImage))).errors).toHaveLength(1);
    await applyChapterCorrections(chapter, preview.input);
    const records = state.db.get(KEY);
    const updated = JSON.parse(records[0].content);
    expect(updated.data.question_text).toBe('Đề 1 đã sửa [image:h1]');
    expect(updated.data.questions[0]).toMatchObject({ question_images: q1.question_images, solution_images: q1.solution_images });
    expect(updated.data.questions[1]).toMatchObject({ correctChoice: 'B', solution: 'Cách giải mới', solutionSteps: [{ text: 'Cách giải mới' }] });
    const [batch] = await getCorrectionHistory(chapter);
    expect(state.db.get(OUTCOME_SYNC_KEY)).toBe(batch.id);
    updated.data.questions[1].learning_outcomes = ['YCCĐ nhập sau'];
    records[0].content = JSON.stringify(updated);
    await undoChapterCorrections(chapter, batch.id);
    doc.data.questions[1].learning_outcomes = ['YCCĐ nhập sau'];
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(doc);
  });

  it('exports every figure with its slot, replaces only the listed ones and restores them on undo', async () => {
    const [post] = state.db.get(KEY);
    const q0 = { type: 'trac_nghiem', question_text: 'Đề [image:h1]', choices: ['1', '2', '3', '4'], correctChoice: 'A', solution: 'Giải',
      image_telegram_file_id: 'main', image_url: '', image_width: 40, image_layout: 'right',
      question_images: [{ key: 'h1', file_id: 'inline', layout: 'bottom', width: 50 }], solution_images: [{ key: 'lg', url: 'https://x/lg.png' }, { svg: '<svg old/>' }] };
    const q1 = { type: 'trac_nghiem', question_text: 'Không hình', choices: ['1', '2', '3', '4'], correctChoice: 'A', solution: '' };
    const doc = { type: 'physics_solution', data: { ...q0, questions: [q0, q1] } };
    post.content = JSON.stringify(doc);
    state.db.set(KEY, [post]);

    const read = vi.fn(async (src: string) => { if (src.endsWith('lg.png')) return 'data:image/jpeg;base64,AA'; throw new Error('Mất mạng.'); });
    const exported = await exportChapterFigures(chapter, undefined, read);
    expect(exported).toMatchObject({ withFigures: 1, total: 4, failed: 2 });
    expect(exported.file.questions.map(question => question.figures.map(figure => figure.slot))).toEqual([['main', 'question:0', 'solution:0', 'solution:1'], []]);
    expect(exported.file.questions[0].figures[2]).toMatchObject({ image: 'data:image/jpeg;base64,AA' });
    expect(exported.file.questions[0].figures[3]).toMatchObject({ svg: '<svg old/>' });

    const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
    const tikz = '\\begin{tikzpicture}\\end{tikzpicture}';
    const packet = (figures: unknown, question_id = 'post:0') => JSON.stringify({ schema: 'physivault.questions.update.v1', chapter_id: chapter,
      export_id: exported.file.export_id, updates: [{ question_id, set: { figures } }] });
    for (const bad of [[], [{ slot: 'main', svg: 'x' }], [{ slot: 'main', svg, tikz: 'x' }], [{ slot: 'choice:0', svg }], [{ slot: 'main', svg, width: 5 }],
      [{ slot: 'main', svg }, { slot: 'main', svg }]]) await expect(reviewChapterCorrections(chapter, packet(bad))).rejects.toThrow('không hợp lệ');
    expect((await reviewChapterCorrections(chapter, packet([{ slot: 'main', svg }], 'post:1'))).errors[0]).toContain('Không thấy hình cần thay');

    const preview = await reviewChapterCorrections(chapter, packet([{ slot: 'main', svg, tikz }, { slot: 'question:0', svg, tikz, width: 60 }, { slot: 'solution:1', svg, tikz }]));
    expect(preview.errors).toEqual([]);
    await applyChapterCorrections(chapter, preview.input);
    const saved = JSON.parse(state.db.get(KEY)[0].content).data;
    const expected = { question_text: q0.question_text, solution: q0.solution, image_svg: svg, tikz_code: tikz, image_telegram_file_id: '', image_width: null,
      image_layout: 'right', question_images: [{ key: 'h1', layout: 'bottom', svg, tikz, width: 60 }], solution_images: [q0.solution_images[0], { svg, tikz }] };
    expect(saved.questions[0]).toMatchObject(expected);
    expect(saved).toMatchObject(expected);
    expect(saved.questions[1]).toEqual(q1);
    await undoChapterCorrections(chapter, (await getCorrectionHistory(chapter))[0].id);
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(doc);
  });

  it('rejects the entire content batch when a question changes after preview', async () => {
    const { manifest } = await exportChapterOutcomes(chapter);
    const preview = await reviewChapterCorrections(chapter, JSON.stringify({
      schema: 'physivault.questions.update.v1', chapter_id: chapter, export_id: manifest.export_id,
      updates: [{ question_id: 'post:0', set: { correctChoice: 'B' } }],
    }));
    state.beforeTransaction = () => {
      const records = state.db.get(KEY);
      const doc = JSON.parse(records[0].content);
      doc.data.solution = 'Người dùng vừa sửa';
      records[0].content = JSON.stringify(doc);
    };
    await expect(applyChapterCorrections(chapter, preview.input)).rejects.toThrow('đã đổi');
    expect(JSON.parse(state.db.get(KEY)[0].content).data.correctChoice).toBe('A');
    expect(await getCorrectionHistory(chapter)).toEqual([]);
    expect(state.sync).not.toHaveBeenCalled();
  });

  it('uses the exact prior correction batch to apply a combined revision and roll it back', async () => {
    const { manifest } = await exportChapterOutcomes(chapter);
    const reference = { chapter_id: chapter, export_id: manifest.export_id };
    const packet = {
      schema: 'physivault.outcomes.revision.v1', ...reference,
      corrected_question_ids: ['post:0'],
      corrections: [{ question_id: 'post:0', set: { question_text: 'Tính công đã làm tròn' } }],
      updates: [{ question_id: 'post:0', learning_outcomes: ['Tính được công.'] }],
    };
    const review = () => reviewChapterOutcomes(chapter, JSON.stringify(packet));
    await expect(review()).rejects.toThrow('đợt sửa nội dung trước');
    await applyChapterCorrections(chapter, { schema: 'physivault.questions.update.v1', ...reference,
      updates: [{ question_id: 'post:0', set: { question_text: 'Tính công mới' } }] });
    const before = JSON.parse(state.db.get(KEY)[0].content);
    const draft = await review();
    expect(draft.preview).toMatchObject({ errors: [], changes: [expect.anything()], corrections: [expect.anything()] });
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(before);
    const batch = await applyChapterOutcomes(chapter, draft.result);
    expect(JSON.parse(state.db.get(KEY)[0].content).data).toMatchObject({
      question_text: 'Tính công đã làm tròn', learning_outcomes: ['Tính được công.'], image_telegram_file_id: 'original-image',
    });
    expect((await reviewOutcomeUndo(chapter, batch.id)).errors).toEqual([]);
    await undoChapterOutcomes(chapter, batch.id);
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(before);

    const records = state.db.get(KEY);
    before.data.question_text = 'Sửa bên ngoài đợt nhập';
    records[0].content = JSON.stringify(before);
    await expect(applyChapterOutcomes(chapter, draft.result)).rejects.toThrow('đã đổi');
    expect(JSON.parse(state.db.get(KEY)[0].content).data.learning_outcomes).toEqual(['Cũ']);
  });

  it('revalidates changes inside the write transaction after a successful preview', async () => {
    const { review } = await prepare();
    state.beforeTransaction = () => {
      const records = state.db.get(KEY); const doc = JSON.parse(records[0].content);
      doc.data.solution = 'Lời giải vừa sửa'; records[0].content = JSON.stringify(doc);
    };
    await expect(applyChapterOutcomes(chapter, review.result)).rejects.toThrow('đã đổi');
    expect(JSON.parse(state.db.get(KEY)[0].content).data.learning_outcomes).toEqual(['Cũ']);
    expect(await getOutcomeHistory(chapter)).toEqual([]);
    expect(state.sync).not.toHaveBeenCalled();
  });

  it('blocks unfamiliar exports, other chapters, partial invalid batches and outdated cached libraries', async () => {
    const { review } = await prepare();
    await expect(applyChapterOutcomes('g10-ch4', review.result)).rejects.toThrow('chương khác');
    await expect(applyChapterOutcomes(chapter, { ...review.result, export_id: 'unknown' })).rejects.toThrow('bản đối chiếu');
    await expect(applyChapterOutcomes(chapter, { ...review.result, updates: [...review.result.updates,
      { question_id: 'unknown', learning_outcomes: ['Mới'] }] })).rejects.toThrow('không có');
    expect(JSON.parse(state.db.get(KEY)[0].content).data.learning_outcomes).toEqual(['Cũ']);
    state.loaded = false;
    await expect(exportChapterOutcomes(chapter)).rejects.toThrow('bản kho mới nhất');
    await expect(applyChapterOutcomes(chapter, review.result)).rejects.toThrow('bản kho mới nhất');
    expect(state.sync).not.toHaveBeenCalled();
  });

  it('commits cognitive metadata and its journal atomically, rechecks concurrent edits and supports rollback', async () => {
    const { manifest } = await exportChapterOutcomes(chapter);
    const text = JSON.stringify({ schema: 'physivault.cognitive.update.v1', chapter_id: chapter,
      export_id: manifest.export_id, updates: [{ question_id: 'post:0', cognitive_level: 3 }] });
    const review = await reviewChapterCognitive(chapter, text);
    expect(review.preview.errors).toEqual([]);
    const original = structuredClone(state.db.get(KEY));
    state.failCommit = true;
    await expect(applyChapterCognitive(chapter, review.result)).rejects.toThrow('quota');
    expect(state.db.get(KEY)).toEqual(original);
    expect(await getCognitiveHistory(chapter)).toEqual([]);
    state.failCommit = false;
    await applyChapterCognitive(chapter, review.result);
    expect(JSON.parse(state.db.get(KEY)[0].content).data.cognitive_level).toBe(3);
    const [batch] = await getCognitiveHistory(chapter);
    expect(state.db.get(OUTCOME_SYNC_KEY)).toBe(batch.id);
    await undoChapterCognitive(chapter, batch.id);
    expect(JSON.parse(state.db.get(KEY)[0].content)).toEqual(JSON.parse(original[0].content));
    state.beforeTransaction = () => {
      const records = state.db.get(KEY);
      const doc = JSON.parse(records[0].content);
      doc.data.question_text = 'Vừa sửa đề';
      records[0].content = JSON.stringify(doc);
    };
    await expect(applyChapterCognitive(chapter, review.result)).rejects.toThrow('đã đổi');
    expect(JSON.parse(state.db.get(KEY)[0].content).data.cognitive_level).toBeUndefined();
  });

  it('rejects an intervening level edit after the displayed cognitive preview', async () => {
    const { manifest } = await exportChapterOutcomes(chapter);
    const review = await reviewChapterCognitive(chapter, JSON.stringify({
      schema: 'physivault.cognitive.update.v1', chapter_id: chapter, export_id: manifest.export_id,
      updates: [{ question_id: 'post:0', cognitive_level: 3 }],
    }));
    state.beforeTransaction = () => {
      const records = state.db.get(KEY);
      const doc = JSON.parse(records[0].content);
      doc.data.cognitive_level = 1;
      records[0].content = JSON.stringify(doc);
    };
    await expect(applyChapterCognitive(chapter, review.result, review.preview.changes)).rejects.toThrow('thay đổi');
    expect(await getCognitiveHistory(chapter)).toEqual([]);
    expect(JSON.parse(state.db.get(KEY)[0].content).data.cognitive_level).toBe(1);
  });
});
