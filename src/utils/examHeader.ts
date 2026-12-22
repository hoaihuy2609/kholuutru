import type { ExamStyleConfig } from '../services/examLatexService';
import type { MatrixExportSettings } from './matrixExport';

/** Phần giáo viên gõ ở hộp xuất ma trận (thông tin bài kiểm tra, YCCĐ sửa tay), lưu trên máy này, không ghi vào kho. */
export const MATRIX_EXPORT_STORAGE_KEY = 'pv_matrix_export_v1';
export function loadMatrixExport(): { settings?: Partial<MatrixExportSettings>; outcomes?: Record<string, string> } {
    try {
        const value = JSON.parse(localStorage.getItem(MATRIX_EXPORT_STORAGE_KEY) ?? '{}');
        return value && typeof value === 'object' ? value : {};
    } catch { return {}; }
}

/** Các mục đầu đề phải giống ma trận và bản đặc tả. */
export type ExamHeader = Partial<Pick<ExamStyleConfig, 'schoolName' | 'examCode' | 'examName' | 'duration'>>;
const KEYS = ['schoolName', 'examCode', 'examName', 'duration'] as const;
const LABELS: Record<keyof ExamHeader, string> = { schoolName: 'tên trường', examCode: 'mã đề', examName: 'tên đề', duration: 'thời gian' };

/** Đầu đề lấy từ "Thông tin bài kiểm tra" của ma trận. Mục để trống ở ma trận thì không có, đề giữ giá trị của nó. */
export function examHeaderFromMatrix(settings: Partial<MatrixExportSettings> | undefined): ExamHeader {
    const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
    const schoolName = text(settings?.school);
    const examCode = text(settings?.examCode);
    const examName = text(settings?.title);
    const duration = settings?.duration;
    return { ...(schoolName ? { schoolName } : {}), ...(examCode ? { examCode } : {}), ...(examName ? { examName } : {}),
        ...(typeof duration === 'number' && Number.isInteger(duration) && duration > 0 ? { duration } : {}) };
}

/** Tên các mục đã lấy từ ma trận, và các mục trong đề đang khác ma trận. */
export const examHeaderLabels = (header: ExamHeader) => KEYS.filter(key => header[key] !== undefined).map(key => LABELS[key]);
export const examHeaderDifferences = (header: ExamHeader, config: ExamStyleConfig) =>
    KEYS.filter(key => header[key] !== undefined && header[key] !== config[key]).map(key => LABELS[key]);
