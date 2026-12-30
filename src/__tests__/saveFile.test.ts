import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { safeName, zipFiles } from '../utils/saveFile';

describe('tải nhiều file trong một file nén', () => {
    it('giữ đúng thư mục, tên tiếng Việt và nội dung từng file', async () => {
        const files = [['1. Đề kiểm tra/Mã đề 101.docx', 'đề 101'], ['1. Đề kiểm tra/Mã đề 102.docx', 'đề 102'], ['2. Đáp án và hướng dẫn chấm/Đáp án.docx', 'đáp án']];
        const zip = await JSZip.loadAsync(await (await zipFiles(files.map(([path, text]) => ({ path, blob: new Blob([text]) })))).arrayBuffer());
        const back = await Promise.all(Object.values(zip.files).filter(file => !file.dir).map(async file => [file.name, await file.async('string')]));
        expect(back).toEqual(files);
    });
    it('tên file bỏ kí tự cấm, không rỗng', () => {
        expect(safeName('Kiểm tra 15/12: "giữa kì"? - Mã đề 101.docx')).toBe('Kiểm tra 15 12 giữa kì - Mã đề 101.docx');
        expect(safeName('Đề số 1...')).toBe('Đề số 1');
        expect(safeName(' /:* ')).toBe('file');
    });
});
