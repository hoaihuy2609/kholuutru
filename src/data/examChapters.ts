/**
 * Các chương trang soạn đề ra được. Chương đầu có ở mọi link. Các chương sau chỉ hiện khi mở bằng ?full=2,
 * và nằm ở một file kho riêng để người mở link thường không phải tải.
 */
export interface ExamChapter {
    id: string;
    /** Tên ghi trong ma trận, bản đặc tả. */
    name: string;
    /** Tên theo SGK, ghi ở đầu nhóm bài. */
    title: string;
}

export const EXAM_CHAPTERS: readonly ExamChapter[] = [
    { id: 'g10-ch3', name: 'Công, năng lượng, công suất', title: 'Chương IV. Năng lượng, công, công suất' },
    { id: 'g10-ch4', name: 'Động lượng', title: 'Chương V. Động lượng' },
];

/** Chương để ở file kho thứ hai. */
export const isLaterChapter = (chapterId: string | undefined) => EXAM_CHAPTERS.slice(1).some(chapter => chapter.id === chapterId);

/** Link có ?full=2: mở đủ các chương. */
export const opensAllChapters = (search: string) => new URLSearchParams(search).get('full') === '2';
