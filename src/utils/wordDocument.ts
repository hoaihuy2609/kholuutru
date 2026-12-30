/** Viết file Word (.docx) từ các đoạn văn và bảng. Không đọc trang web nên kiểm thử được riêng; phần đọc trang nằm ở htmlToWord. */

export interface WordRun { text: string; bold?: boolean; italic?: boolean; /** Cỡ chữ, tính bằng pt. */ size: number; color?: string; raise?: 'superscript' | 'subscript'; /** Xuống dòng trước chữ này. */ breakBefore?: boolean }
export interface WordParagraph {
    kind: 'paragraph'; runs: WordRun[]; align: 'left' | 'right' | 'center' | 'both';
    /** Khoảng cách trên, dưới; thụt lề của các dòng sau dòng đầu. Đơn vị twip (1/20 pt). */
    before?: number; after?: number; hanging?: number;
    keepNext?: boolean; pageBreak?: boolean; heading?: 1 | 2 | 3;
}
export interface WordCell { blocks: WordBlock[]; colSpan: number; rowSpan: number; fill?: string; middle?: boolean; /** Lề trên, phải, dưới, trái của ô (twip). */ padding: [number, number, number, number] }
export interface WordTable { kind: 'table'; /** Bề rộng từng cột (twip). */ columns: number[]; rows: { header?: boolean; cells: WordCell[] }[]; /** Màu đường kẻ; bỏ trống thì bảng không kẻ. */ border?: string }
export type WordBlock = WordParagraph | WordTable;

/** 1 mm = 1440 / 25,4 twip. */
export const TWIP_PER_MM = 1440 / 25.4;
const mm = (value: number) => Math.round(value * TWIP_PER_MM);
/** A4 ngang, cùng lề với bản in PDF: trên 12, trái phải 10, dưới 14 mm. */
const PAGE = { width: 16838, height: 11906, top: mm(12), side: mm(10), bottom: mm(14) };
export const WORD_TEXT_WIDTH = PAGE.width - 2 * PAGE.side;

const FONT = 'Times New Roman';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
// Ký tự điều khiển không được phép có trong XML, Word sẽ báo file hỏng.
const escape = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

const runXml = (run: WordRun) => {
    const size = Math.max(2, Math.round(run.size * 2));
    return `<w:r><w:rPr>${run.bold ? '<w:b/><w:bCs/>' : ''}${run.italic ? '<w:i/><w:iCs/>' : ''}${run.color ? `<w:color w:val="${run.color}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${run.raise ? `<w:vertAlign w:val="${run.raise}"/>` : ''}</w:rPr>`
        + (run.breakBefore ? '<w:br/>' : '') + run.text.split('\t').map(part => part && `<w:t xml:space="preserve">${escape(part)}</w:t>`).join('<w:tab/>') + '</w:r>';
};
const paragraphXml = (paragraph: WordParagraph) => '<w:p><w:pPr>'
    + (paragraph.keepNext || paragraph.heading ? '<w:keepNext/>' : '') + (paragraph.pageBreak ? '<w:pageBreakBefore/>' : '')
    + (paragraph.hanging ? `<w:tabs><w:tab w:val="left" w:pos="${paragraph.hanging}"/></w:tabs>` : '')
    + `<w:spacing w:before="${paragraph.before ?? 0}" w:after="${paragraph.after ?? 0}"/>`
    + (paragraph.hanging ? `<w:ind w:left="${paragraph.hanging}" w:hanging="${paragraph.hanging}"/>` : '')
    + `<w:jc w:val="${paragraph.align}"/>` + (paragraph.heading ? `<w:outlineLvl w:val="${paragraph.heading - 1}"/>` : '')
    + '</w:pPr>' + paragraph.runs.map(runXml).join('') + '</w:p>';
const EMPTY = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>';

function tableXml(table: WordTable): string {
    const { columns } = table;
    const width = (from: number, span: number) => columns.slice(from, from + span).reduce((total, value) => total + value, 0);
    // Ô gộp nhiều hàng: Word cần một ô "nối tiếp" ở mỗi hàng bên dưới, đúng cột và đúng bề rộng.
    const open: ({ cell: WordCell; left: number; start: number } | undefined)[] = columns.map(() => undefined);
    const rows = table.rows.map(row => {
        const queue = [...row.cells];
        let xml = '';
        for (let column = 0; column < columns.length;) {
            const above = open[column];
            const cell = above ? above.cell : queue.shift();
            if (!cell) { column++; continue; }
            const span = Math.min(cell.colSpan, columns.length - column), [top, right, bottom, left] = cell.padding;
            const merge = above ? '<w:vMerge/>' : cell.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : '';
            xml += `<w:tc><w:tcPr><w:tcW w:w="${width(column, span)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${merge}`
                + (cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : '')
                + `<w:tcMar><w:top w:w="${top}" w:type="dxa"/><w:left w:w="${left}" w:type="dxa"/><w:bottom w:w="${bottom}" w:type="dxa"/><w:right w:w="${right}" w:type="dxa"/></w:tcMar>`
                + (cell.middle ? '<w:vAlign w:val="center"/>' : '') + '</w:tcPr>' + (above ? '<w:p/>' : blocksXml(cell.blocks)) + '</w:tc>';
            if (above) { if (--above.left === 0) open[column] = undefined; }
            else if (cell.rowSpan > 1) open[column] = { cell, left: cell.rowSpan - 1, start: column };
            column += span;
        }
        return `<w:tr><w:trPr><w:cantSplit/>${row.header ? '<w:tblHeader/>' : ''}</w:trPr>${xml}</w:tr>`;
    });
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => table.border
        ? `<w:${side} w:val="single" w:sz="6" w:space="0" w:color="${table.border}"/>` : `<w:${side} w:val="nil"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${width(0, columns.length)}" w:type="dxa"/><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>`
        + `<w:tblGrid>${columns.map(value => `<w:gridCol w:w="${value}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

/** Hai bảng liền nhau sẽ bị Word nhập làm một, và ô phải kết thúc bằng một đoạn văn; chỗ đó chèn một đoạn rất thấp. */
function blocksXml(blocks: WordBlock[]): string {
    const last = blocks[blocks.length - 1];
    return blocks.map((block, index) => block.kind === 'paragraph' ? paragraphXml(block)
        : tableXml(block) + (blocks[index + 1]?.kind === 'table' ? EMPTY : '')).join('') + (!last || last.kind === 'table' ? EMPTY : '');
}

export const wordBodyXml = (blocks: WordBlock[]) => blocksXml(blocks);

export async function wordFile(blocks: WordBlock[], title: string): Promise<Blob> {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip(), type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const relation = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    const fonts = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/>`;
    zip.file('[Content_Types].xml', HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${type}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}styles+xml"/><Override PartName="/word/settings.xml" ContentType="${type}settings+xml"/><Override PartName="/word/footer1.xml" ContentType="${type}footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`, { createFolders: false });
    zip.file('_rels/.rels', HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`, { createFolders: false });
    zip.file('docProps/core.xml', HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escape(title)}</dc:title></cp:coreProperties>`, { createFolders: false });
    zip.file('word/_rels/document.xml.rels', HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${relation}settings" Target="settings.xml"/><Relationship Id="rId3" Type="${relation}footer" Target="footer1.xml"/></Relationships>`, { createFolders: false });
    zip.file('word/styles.xml', HEAD + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`, { createFolders: false });
    zip.file('word/settings.xml', HEAD + `<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`, { createFolders: false });
    const small = '<w:rPr><w:i/><w:iCs/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>';
    zip.file('word/footer1.xml', HEAD + `<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>${small}<w:t xml:space="preserve">Trang </w:t></w:r><w:r>${small}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${small}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r>${small}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${small}<w:t>1</w:t></w:r><w:r>${small}<w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`, { createFolders: false });
    zip.file('word/document.xml', HEAD + `<w:document ${NS}><w:body>${blocksXml(blocks)}<w:sectPr><w:footerReference w:type="default" r:id="rId3"/><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}" w:orient="landscape"/><w:pgMar w:top="${PAGE.top}" w:right="${PAGE.side}" w:bottom="${PAGE.bottom}" w:left="${PAGE.side}" w:header="340" w:footer="340" w:gutter="0"/></w:sectPr></w:body></w:document>`, { createFolders: false });
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: type + 'document' });
}
