import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ db: new Map<string, any>(), loaded: true, sync: vi.fn() }));
vi.mock('../lib/db', () => ({
    dbGet: async (key: string) => structuredClone(state.db.get(key)),
    dbUpdate: async (key: string, update: (value: any) => any) => state.db.set(key, update(structuredClone(state.db.get(key)))),
    dbUpdateBatch: async (keys: string[], update: (values: Record<string, any>) => Record<string, any>) => {
        for (const [key, value] of Object.entries(update(Object.fromEntries(keys.map(key => [key, structuredClone(state.db.get(key))]))))) state.db.set(key, value);
    },
}));
vi.mock('../services/blogService', () => ({ fetchBlogsForEditing: async () => ({ loaded: state.loaded }), getStudyLibrary: async () => ({ blogs: [], lessons: [] }), syncBlogs: state.sync }));
import { getRemoveHistory, removeChapterLessons, reviewChapterLessons, undoRemoveChapterLessons } from '../services/outcomeExchangeService';

const KEY = 'physivault_blogs_local', chapter = 'g10-ch4';
const lesson = (id: string, title: string, chapterId = chapter, more = {}) => ({ kind: 'study_lesson', id, title, grade: 10, studySection: { chapterId, questionType: 'trac_nghiem' }, is_published: false, ...more });
const post = (id: string, lessonId: string | undefined, count: number, chapterId = chapter, more = {}) => ({ id, title: id, category: 'Lời giải', is_published: true, studySection: { chapterId, questionType: 'trac_nghiem', lessonId },
    content: JSON.stringify({ type: 'physics_solution', data: { questions: Array.from({ length: count }, (_, index) => ({ question_text: id + index, type: 'trac_nghiem' })) } }), ...more });
const library = () => [post('a1', 'A', 3), lesson('A', 'BÀI 1.1', chapter, { questionGroup: 'ly_thuyet' }), post('khac', 'K', 5, 'g10-ch3'), post('a2', 'A', 1), lesson('B', 'BÀI 2'), post('b1', 'B', 2),
    post('le', undefined, 1), post('mat', 'không còn', 1), lesson('K', 'BÀI 1', 'g10-ch3')];

describe('xóa câu theo bài', () => {
    beforeEach(() => { state.db.clear(); state.db.set(KEY, library()); state.loaded = true; state.sync.mockReset().mockResolvedValue({ success: true }); });

    it('liệt kê bài của đúng chương, đếm đủ câu, gộp câu chưa có bài', async () => {
        expect((await reviewChapterLessons(chapter)).map(row => [row.title, row.count])).toEqual([['BÀI 1.1 · Lý thuyết', 4], ['BÀI 2', 2], ['Câu chưa xếp vào bài', 2]]);
    });

    it('chỉ xóa bài đã chọn, chương khác giữ nguyên; hoàn tác trả kho về đúng từng chữ, đúng thứ tự', async () => {
        await removeChapterLessons(chapter, ['A'], 4);
        expect(state.db.get(KEY)).toEqual(library().filter(record => !['A', 'a1', 'a2'].includes(record.id)));
        const [batch] = await getRemoveHistory(chapter);
        expect([batch.count, batch.removed.length, state.sync.mock.calls.length]).toEqual([4, 3, 1]);
        await undoRemoveChapterLessons(chapter, batch.id);
        expect(state.db.get(KEY)).toEqual(library());
        expect((await getRemoveHistory(chapter))[0].removed).toEqual([]);
        await expect(undoRemoveChapterLessons(chapter, batch.id)).rejects.toThrow('Không tìm thấy');
    });

    it('kho đổi giữa chừng, ảnh chưa tải xong hoặc chưa chắc là bản mới nhất thì không xóa gì', async () => {
        await expect(removeChapterLessons(chapter, ['A'], 3)).rejects.toThrow('Kho vừa thay đổi');
        await expect(removeChapterLessons(chapter, ['K'], 5)).rejects.toThrow('Kho vừa thay đổi');
        state.db.set(KEY, library().map(record => record.id === 'a2' ? { ...record, pendingImages: { files: [] } } : record));
        await expect(removeChapterLessons(chapter, ['A'], 4)).rejects.toThrow('ảnh đang tải lên');
        state.db.set(KEY, library()); state.loaded = false;
        await expect(removeChapterLessons(chapter, ['A'], 4)).rejects.toThrow('Chưa xác nhận được bản kho mới nhất');
        expect(state.db.get(KEY)).toEqual(library());
        expect(state.sync).not.toHaveBeenCalled();
    });
});
