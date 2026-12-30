import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { wordBodyXml, wordFile, WORD_PAGES, WORD_SIZE, type WordBlock, type WordCell, type WordParagraph } from '../utils/wordDocument';

const paragraph = (text: string, extra: Partial<WordParagraph> = {}): WordParagraph => ({ kind: 'paragraph', align: 'left', runs: [{ text, size: 11 }], ...extra });
const cell = (text: string, extra: Partial<WordCell> = {}): WordCell => ({ colSpan: 1, rowSpan: 1, padding: [0, 0, 0, 0], blocks: [paragraph(text)], ...extra });
const rowsOf = (xml: string) => xml.match(/<w:tr>.*?<\/w:tr>/g)!;

describe('file Word', () => {
    it('ô gộp nhiều hàng, nhiều cột vẫn đủ bề rộng ở mọi hàng', () => {
        const xml = wordBodyXml([{ kind: 'table', columns: [100, 200, 300, 400], rows: [
            { header: true, cells: [cell('TT', { rowSpan: 2 }), cell('Mức độ', { colSpan: 2 }), cell('Tổng', { rowSpan: 3 })] },
            { header: true, cells: [cell('Biết'), cell('Hiểu')] },
            { cells: [cell('1'), cell('5', { colSpan: 2 })] },
        ] }]);
        for (const row of rowsOf(xml)) expect([...row.matchAll(/<w:tcW w:w="(\d+)"/g)].reduce((total, match) => total + Number(match[1]), 0)).toBe(1000);
        expect(xml.match(/<w:vMerge w:val="restart"\/>/g)).toHaveLength(2);
        expect(xml.match(/<w:vMerge\/>/g)).toHaveLength(3);
        expect(xml.match(/<w:tblHeader\/>/g)).toHaveLength(2);
    });
    it('chữ có kí hiệu đặc biệt không làm hỏng file', () => {
        const xml = wordBodyXml([paragraph('A < 0 & B > 0\u0001')]);
        expect(xml).toContain('A &lt; 0 &amp; B &gt; 0</w:t>');
    });
    it('hai bảng liền nhau được tách ra, bảng cuối có đoạn văn theo sau', () => {
        const table = { kind: 'table' as const, columns: [100], rows: [{ cells: [cell('x')] }] };
        const xml = wordBodyXml([table, table]);
        expect(xml).not.toContain('</w:tbl><w:tbl>');
        expect(xml.endsWith('</w:p>')).toBe(true);
    });
    it('mở lại được, khổ A4 ngang, có số trang', async () => {
        const zip = await JSZip.loadAsync(await (await wordFile([paragraph('Ma trận')], 'Thử')).arrayBuffer());
        const xml = await zip.file('word/document.xml')!.async('string');
        expect(xml).toContain('w:orient="landscape"');
        expect(xml).toContain('Ma trận');
        expect(await zip.file('word/footer1.xml')!.async('string')).toContain(' PAGE ');
        // Bề rộng phần chữ đúng bằng bản in: ma trận 277 mm, đề 180 mm.
        for (const [page, width] of [[WORD_PAGES.ngang, 277], [WORD_PAGES.doc, 180]] as const) expect(Math.abs((page.width - 2 * page.side) / 1440 * 25.4 - width)).toBeLessThan(.2);
        expect(Object.values(zip.files).some(file => file.dir)).toBe(false);
    });
    it('cả file dùng một cỡ chữ, ô trống gõ vào cũng đúng cỡ đó, hàng giữ liền thì đánh dấu mọi ô', async () => {
        const cell = (blocks: WordBlock[]) => ({ colSpan: 1, rowSpan: 1, padding: [0, 0, 0, 0] as [number, number, number, number], blocks });
        const xml = wordBodyXml([{ kind: 'table', columns: [500, 500], rows: [
            { cells: [cell([{ kind: 'paragraph', align: 'left', keepNext: true, runs: [{ text: 'Vận dụng:', size: 12 }] }]), cell([])] },
            { cells: [cell([]), cell([])] },
        ] }]);
        const [first, second] = xml.split('</w:tr>');
        expect(first.match(/<w:keepNext\/>/g)).toHaveLength(2);
        expect(second).not.toContain('<w:keepNext/>');
        expect(second).not.toContain('w:val="2"');
        const zip = await JSZip.loadAsync(await (await wordFile([], 'Đề', { page: WORD_PAGES.doc })).arrayBuffer());
        expect(await zip.file('word/styles.xml')!.async('string')).toContain(`<w:sz w:val="${WORD_SIZE.text * 2}"/>`);
    });
});
