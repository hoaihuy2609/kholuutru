import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXAM_STYLE, generateExamLatex } from '../services/examLatexService';
import { examHeaderDifferences, examHeaderFromMatrix, loadMatrixExport, MATRIX_EXPORT_STORAGE_KEY } from '../utils/examHeader';
import { defaultMatrixExportSettings } from '../utils/matrixExport';

const settings = { ...defaultMatrixExportSettings(), title: 'KIỂM TRA GIỮA HỌC KÌ II', school: ' THPT VĨNH TRẠCH ', examCode: '111', duration: 45 };

describe('exam header from the matrix', () => {
    afterEach(() => { vi.unstubAllGlobals(); });

    it('prints the school, code, name and time typed in the matrix on the exam', () => {
        const header = examHeaderFromMatrix(settings);
        expect(header).toEqual({ schoolName: 'THPT VĨNH TRẠCH', examCode: '111', examName: 'KIỂM TRA GIỮA HỌC KÌ II', duration: 45 });
        const tex = generateExamLatex([], { ...DEFAULT_EXAM_STYLE, ...header });
        for (const text of ['THPT VĨNH TRẠCH', 'Mã đề thi: 111', 'KIỂM TRA GIỮA HỌC KÌ II', 'Thời gian làm bài: 45 phút']) expect(tex).toContain(text);
        for (const text of [DEFAULT_EXAM_STYLE.examName, DEFAULT_EXAM_STYLE.schoolName, '50 phút']) expect(tex).not.toContain(text);
    });

    it('keeps the value of the exam for what the matrix leaves empty and names what differs', () => {
        const header = examHeaderFromMatrix({ ...settings, school: '', examCode: ' ', duration: Number.NaN });
        expect(header).toEqual({ examName: 'KIỂM TRA GIỮA HỌC KÌ II' });
        expect(examHeaderFromMatrix(undefined)).toEqual({});
        const full = examHeaderFromMatrix(settings);
        const config = { ...DEFAULT_EXAM_STYLE, ...full };
        expect(examHeaderDifferences(full, config)).toEqual([]);
        expect(examHeaderDifferences(full, { ...config, examCode: '112', duration: 50 })).toEqual(['mã đề', 'thời gian']);
    });

    it('reads the saved matrix settings and survives blocked or broken storage', () => {
        const store: Record<string, string> = { [MATRIX_EXPORT_STORAGE_KEY]: JSON.stringify({ settings, outcomes: {} }) };
        vi.stubGlobal('localStorage', { getItem: (key: string) => store[key] ?? null });
        expect(examHeaderFromMatrix(loadMatrixExport().settings).examCode).toBe('111');
        store[MATRIX_EXPORT_STORAGE_KEY] = '{';
        expect(loadMatrixExport()).toEqual({});
        vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
        expect(loadMatrixExport()).toEqual({});
    });
});
