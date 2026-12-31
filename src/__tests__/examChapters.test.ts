import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BankEntry } from '../utils/onePageExam';

const entry = (id: string, chapterId: string, lesson: number, line: string) => ({ chapterId, grade: 10, lesson, programmeMatch: 'direct', specLines: [chapterId + '-' + line], competencies: ['1.1'], outcomes: [],
    item: { id, questionNo: id, qText: id, type: 'trac_nghiem', level: 1, choices: ['1', '2', '3', '4'], correctChoice: 'A' } }) as unknown as BankEntry;
const entries = [entry('nl', 'g10-ch3', 23, '23-B1'), entry('dl', 'g10-ch4', 28, '28-B1')];
const open = async (search?: string) => {
    vi.resetModules();
    if (search !== undefined) vi.stubGlobal('location', { search });
    return import('../utils/onePageExam');
};

describe('chương của trang soạn đề', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('link thường và ?full=1 chỉ có chương đầu, không nhận câu chương sau', async () => {
        for (const search of [undefined, '', '?full=1', '?full=0']) {
            const { LESSONS, loadBank } = await open(search);
            expect(LESSONS.map(lesson => lesson.id)).toEqual([23, 24, 25, 26, 27]);
            expect(loadBank(entries).list.map(candidate => candidate.item.id)).toEqual(['nl']);
        }
    });

    it('?full=2 có đủ hai chương, ma trận ghi đúng chương của từng bài', async () => {
        const { LESSONS, loadBank, deriveExam } = await open('?full=2');
        expect(LESSONS.map(lesson => lesson.id)).toEqual([23, 24, 25, 26, 27, 28, 29, 30]);
        const { doc } = deriveExam(loadBank(entries), ['nl', 'dl'], {}, {}, {}, {});
        expect(doc.topics.map(topic => [topic.chapter, topic.topic])).toEqual([['Công, năng lượng, công suất', 'Bài 23. Năng lượng. Công cơ học'], ['Động lượng', 'Bài 28. Động lượng']]);
        expect(doc.units.map(unit => unit.outcome)[1]).toContain('định nghĩa của động lượng');
    });
});
