/**
 * Mã thành tố năng lực vật lí, giữ nguyên cách ghi [1.1], [2.4], [3.1]… và câu chữ của "Tài liệu tìm hiểu chương trình
 * môn Vật lí (Trong Chương trình Giáo dục phổ thông 2018)", Bộ GD&ĐT – Trường ĐHSP Hà Nội, 2019, tr. 17–18.
 * Mỗi câu (Đúng/Sai: mỗi ý) lưu một mã chính ở trường competency. Bản đặc tả ghi mã dưới số câu, ý theo ghi chú 6 của
 * mẫu bản đặc tả trong Công văn 7991.
 */
export interface Competency {
    code: string;
    group: 1 | 2 | 3;
    /** Câu chữ ngắn để chú thích: nhóm 2 là tên thành tố, nhóm 1 và 3 là nguyên câu. */
    text: string;
}

export const COMPETENCY_GROUPS = {
    1: 'Nhận thức vật lí',
    2: 'Tìm hiểu thế giới tự nhiên dưới góc độ vật lí',
    3: 'Vận dụng kiến thức, kĩ năng đã học',
} as const;
export const COMPETENCY_SOURCE = 'Tài liệu tìm hiểu chương trình môn Vật lí, Bộ GD&ĐT – Trường ĐHSP Hà Nội, 2019';
/** Tên bảng tổng hợp dưới bản đặc tả; phần đọc ma trận từ PDF dựa vào tên này để bỏ qua bảng. */
export const COMPETENCY_SUMMARY_TITLE = 'Phân bố câu/ý và điểm theo thành tố năng lực vật lí';

const LIST: [code: string, text: string][] = [
    ['1.1', 'Nhận biết và nêu được các đối tượng, khái niệm, hiện tượng, quy luật, quá trình vật lí'],
    ['1.2', 'Trình bày được các hiện tượng, quá trình vật lí; đặc điểm, vai trò của các hiện tượng, quá trình vật lí bằng các hình thức biểu đạt: nói, viết, đo, tính, vẽ, lập sơ đồ, biểu đồ'],
    ['1.3', 'Tìm được từ khoá, sử dụng được thuật ngữ khoa học, kết nối được thông tin theo logic có ý nghĩa, lập được dàn ý khi đọc và trình bày các văn bản khoa học'],
    ['1.4', 'So sánh, lựa chọn, phân loại, phân tích được các hiện tượng, quá trình vật lí theo các tiêu chí khác nhau'],
    ['1.5', 'Giải thích được mối quan hệ giữa các sự vật, hiện tượng, quá trình'],
    ['1.6', 'Nhận ra điểm sai và chỉnh sửa được nhận thức hoặc lời giải thích; đưa ra được những nhận định phê phán có liên quan đến chủ đề thảo luận'],
    ['1.7', 'Nhận ra được một số ngành nghề phù hợp với thiên hướng của bản thân'],
    ['2.1', 'Đề xuất vấn đề liên quan đến vật lí'],
    ['2.2', 'Đưa ra phán đoán và xây dựng giả thuyết'],
    ['2.3', 'Lập kế hoạch thực hiện'],
    ['2.4', 'Thực hiện kế hoạch'],
    ['2.5', 'Viết, trình bày báo cáo và thảo luận'],
    ['2.6', 'Ra quyết định và đề xuất ý kiến, giải pháp'],
    ['3.1', 'Giải thích, chứng minh được một vấn đề thực tiễn'],
    ['3.2', 'Đánh giá, phản biện được ảnh hưởng của một vấn đề thực tiễn'],
    ['3.3', 'Thiết kế được mô hình, lập được kế hoạch, đề xuất và thực hiện được một số phương pháp hay biện pháp mới'],
    ['3.4', 'Nêu được giải pháp và thực hiện được một số giải pháp để bảo vệ thiên nhiên, thích ứng với biến đổi khí hậu; có hành vi, thái độ hợp lí nhằm phát triển bền vững'],
];

export const COMPETENCIES: readonly Competency[] = LIST.map(([code, text]) => ({ code, group: Number(code[0]) as Competency['group'], text }));
const BY_CODE = new Map(COMPETENCIES.map(item => [item.code, item]));

export const competency = (code: unknown) => typeof code === 'string' ? BY_CODE.get(code) : undefined;
/** Mã hợp lệ của câu hoặc ý; undefined khi chưa gắn hoặc mã lạ. */
export const readCompetency = (code: unknown) => competency(code)?.code;
/** Cách ghi trong tài liệu, ví dụ "[1.1]". */
export const competencyLabel = (code: string) => '[' + code + ']';
/** Các mã khác nhau, theo thứ tự trong tài liệu. */
export function uniqueCompetencies(codes: readonly (string | undefined)[]) {
    const used = new Set(codes);
    return COMPETENCIES.filter(item => used.has(item.code)).map(item => item.code);
}
