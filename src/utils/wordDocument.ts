/** Viết file Word (.docx) từ các đoạn văn và bảng. Không đọc trang web nên kiểm thử được riêng; phần đọc trang nằm ở htmlToWord. */

export interface WordRun { text: string; bold?: boolean; italic?: boolean; /** Cỡ chữ, tính bằng pt. */ size: number; color?: string; raise?: 'superscript' | 'subscript'; /** Xuống dòng trước chữ này. */ breakBefore?: boolean }
/** Equation của Word (thẻ m:oMath đã dựng sẵn). */
export interface WordMath { math: string; breakBefore?: boolean }
/** Hình; `source` là khóa của file ảnh trong danh sách kèm theo. Đơn vị px của trang in. */
export interface WordImage { image: string; width: number; height: number; alt: string; breakBefore?: boolean }
export type WordInline = WordRun | WordMath | WordImage;
export interface WordParagraph {
    kind: 'paragraph'; runs: WordInline[]; align: 'left' | 'right' | 'center' | 'both';
    /** Khoảng cách trên, dưới; thụt lề của các dòng sau dòng đầu. Đơn vị twip (1/20 pt). */
    before?: number; after?: number; hanging?: number;
    /** Thụt cả đoạn; các mốc tab; đường kẻ dưới đoạn. */
    indent?: number; tabs?: number[]; rule?: string;
    keepNext?: boolean; pageBreak?: boolean; heading?: 1 | 2 | 3;
    /** Đoạn rất thấp chỉ để ngăn cách. */
    thin?: boolean;
}
export interface WordCell { blocks: WordBlock[]; colSpan: number; rowSpan: number; fill?: string; middle?: boolean; /** Màu đường kẻ riêng của ô: cả bốn cạnh, hoặc chỉ cạnh dưới. */ border?: string; rule?: string; /** Lề trên, phải, dưới, trái của ô (twip). */ padding: [number, number, number, number] }
export interface WordTable { kind: 'table'; /** Bề rộng từng cột (twip). */ columns: number[]; rows: { header?: boolean; /** Chiều cao cố định (twip). */ height?: number; cells: WordCell[] }[]; /** Màu đường kẻ; bỏ trống thì bảng không kẻ. */ border?: string; indent?: number; /** Khoảng trống trên, dưới bảng. */ before?: number; after?: number }
export type WordBlock = WordParagraph | WordTable;

/** 1 mm = 1440 / 25,4 twip. */
export const TWIP_PER_MM = 1440 / 25.4;
const mm = (value: number) => Math.round(value * TWIP_PER_MM);
/** Cả ba file chỉ dùng hai cỡ chữ (pt): tên đề, tên tài liệu một cỡ, mọi chữ còn lại một cỡ. */
export const WORD_SIZE = { text: 12, title: 14 };

export interface WordPage { width: number; height: number; top: number; side: number; bottom: number; /** Ghi "Trang n" ở chân trang. */ numbered?: boolean }
/** Cùng khổ giấy và lề với bản in PDF. */
export const WORD_PAGES = {
    /** Ma trận và bản đặc tả: A4 ngang. */
    ngang: { width: 16838, height: 11906, top: mm(12), side: mm(10), bottom: mm(14), numbered: true } as WordPage,
    /** Đề, đáp án: A4 dọc. */
    doc: { width: 11906, height: 16838, top: mm(18), side: mm(15), bottom: mm(18) } as WordPage,
};
export interface WordExtras { page?: WordPage; /** Ảnh đi kèm: khóa trong WordImage và dữ liệu PNG hoặc JPEG. */ images?: Map<string, { data: Blob | Uint8Array; type: 'png' | 'jpeg' }>; watermark?: string }

const FONT = 'Times New Roman';
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
// Ký tự điều khiển không được phép có trong XML, Word sẽ báo file hỏng.
const escape = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

const runXml = (run: WordRun) => {
    const size = Math.max(2, Math.round(run.size * 2));
    return `<w:r><w:rPr>${run.bold ? '<w:b/><w:bCs/>' : ''}${run.italic ? '<w:i/><w:iCs/>' : ''}${run.color ? `<w:color w:val="${run.color}"/>` : ''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${run.raise ? `<w:vertAlign w:val="${run.raise}"/>` : ''}</w:rPr>`
        + (run.breakBefore ? '<w:br/>' : '') + run.text.split('\t').map(part => part && `<w:t xml:space="preserve">${escape(part)}</w:t>`).join('<w:tab/>') + '</w:r>';
};
/** 1 px = 9525 EMU, đơn vị đo hình của Word. */
const emu = (px: number) => Math.round(px * 9525);
let drawing = 0;
function imageXml(item: WordImage) {
    const id = ++drawing, size = `cx="${emu(item.width)}" cy="${emu(item.height)}"`;
    const names = `<wp:docPr id="${id}" name="Hình ${id}" descr="${escape(item.alt)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>`;
    const picture = `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="Hình ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${item.image}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/><wp:effectExtent l="0" t="0" r="0" b="0"/>${names}${picture}</wp:inline></w:drawing></w:r>`;
}
const inlineXml = (item: WordInline) => 'text' in item ? runXml(item) : (item.breakBefore ? '<w:r><w:br/></w:r>' : '') + ('math' in item ? item.math : imageXml(item));

function paragraphXml(paragraph: WordParagraph) {
    if (paragraph.thin) return `<w:p><w:pPr>${paragraph.keepNext ? '<w:keepNext/>' : ''}${paragraph.pageBreak ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${paragraph.before ?? 0}" w:after="${paragraph.after ?? 0}" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/><w:szCs w:val="2"/></w:rPr></w:pPr></w:p>`;
    const { indent = 0, hanging = 0 } = paragraph, tabs = [...(hanging ? [indent + hanging] : []), ...(paragraph.tabs ?? [])];
    return '<w:p><w:pPr>' + (paragraph.keepNext || paragraph.heading ? '<w:keepNext/><w:keepLines/>' : '') + (paragraph.pageBreak ? '<w:pageBreakBefore/>' : '')
        + (paragraph.rule ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${paragraph.rule}"/></w:pBdr>` : '')
        + (tabs.length ? `<w:tabs>${tabs.map(at => `<w:tab w:val="left" w:pos="${at}"/>`).join('')}</w:tabs>` : '')
        + `<w:spacing w:before="${paragraph.before ?? 0}" w:after="${paragraph.after ?? 0}"/>`
        + (indent || hanging ? `<w:ind w:left="${indent + hanging}"${hanging ? ` w:hanging="${hanging}"` : ''}/>` : '')
        + `<w:jc w:val="${paragraph.align}"/>` + (paragraph.heading ? `<w:outlineLvl w:val="${paragraph.heading - 1}"/>` : '')
        + '</w:pPr>' + paragraph.runs.map(inlineXml).join('') + '</w:p>';
}
const EMPTY = paragraphXml({ kind: 'paragraph', align: 'left', runs: [], thin: true });

function tableXml(table: WordTable): string {
    const { columns } = table;
    const width = (from: number, span: number) => columns.slice(from, from + span).reduce((total, value) => total + value, 0);
    // Ô gộp nhiều hàng: Word cần một ô "nối tiếp" ở mỗi hàng bên dưới, đúng cột và đúng bề rộng.
    const open: ({ cell: WordCell; left: number; start: number } | undefined)[] = columns.map(() => undefined);
    const rows = table.rows.map(row => {
        const queue = [...row.cells];
        // Hàng phải đi liền hàng sau thì cả ô trống và ô nối tiếp cũng phải đánh dấu, nếu không Word bỏ qua. Ô trống để cỡ chữ thường, gõ thêm vào là đều.
        const keepNext = row.cells.some(cell => { const last = cell.blocks[cell.blocks.length - 1]; return last?.kind === 'paragraph' && last.keepNext; });
        const blank = paragraphXml({ kind: 'paragraph', align: 'center', runs: [], keepNext });
        let xml = '';
        for (let column = 0; column < columns.length;) {
            const above = open[column];
            const cell = above ? above.cell : queue.shift();
            if (!cell) { column++; continue; }
            const span = Math.min(cell.colSpan, columns.length - column), [top, right, bottom, left] = cell.padding;
            const merge = above ? '<w:vMerge/>' : cell.rowSpan > 1 ? '<w:vMerge w:val="restart"/>' : '';
            xml += `<w:tc><w:tcPr><w:tcW w:w="${width(column, span)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}${merge}`
                + (cell.border || cell.rule ? `<w:tcBorders>${(cell.border ? ['top', 'left', 'bottom', 'right'] : ['bottom']).map(side => `<w:${side} w:val="single" w:sz="${cell.border ? 6 : 12}" w:space="0" w:color="${cell.border ?? cell.rule}"/>`).join('')}</w:tcBorders>` : '')
                + (cell.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${cell.fill}"/>` : '')
                + `<w:tcMar><w:top w:w="${top}" w:type="dxa"/><w:left w:w="${left}" w:type="dxa"/><w:bottom w:w="${bottom}" w:type="dxa"/><w:right w:w="${right}" w:type="dxa"/></w:tcMar>`
                + (cell.middle ? '<w:vAlign w:val="center"/>' : '') + '</w:tcPr>' + (above || !cell.blocks.length ? blank : blocksXml(cell.blocks)) + '</w:tc>';
            if (above) { if (--above.left === 0) open[column] = undefined; }
            else if (cell.rowSpan > 1) open[column] = { cell, left: cell.rowSpan - 1, start: column };
            column += span;
        }
        return `<w:tr><w:trPr><w:cantSplit/>${row.height ? `<w:trHeight w:val="${row.height}" w:hRule="exact"/>` : ''}${row.header ? '<w:tblHeader/>' : ''}</w:trPr>${xml}</w:tr>`;
    });
    const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side => table.border
        ? `<w:${side} w:val="single" w:sz="6" w:space="0" w:color="${table.border}"/>` : `<w:${side} w:val="nil"/>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${width(0, columns.length)}" w:type="dxa"/><w:tblInd w:w="${table.indent ?? 0}" w:type="dxa"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>`
        + `<w:tblGrid>${columns.map(value => `<w:gridCol w:w="${value}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}

/** Hai bảng liền nhau sẽ bị Word nhập làm một, và ô phải kết thúc bằng một đoạn văn; chỗ đó chèn một đoạn rất thấp. */
function blocksXml(blocks: WordBlock[]): string {
    const last = blocks[blocks.length - 1];
    return blocks.map((block, index) => block.kind === 'paragraph' ? paragraphXml(block)
        : tableXml(block) + (blocks[index + 1]?.kind === 'table' ? EMPTY : '')).join('') + (!last || last.kind === 'table' ? EMPTY : '');
}

export const wordBodyXml = (blocks: WordBlock[]) => blocksXml(blocks);

export async function wordFile(blocks: WordBlock[], title: string, { page = WORD_PAGES.ngang, images, watermark }: WordExtras = {}): Promise<Blob> {
    drawing = 0;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip(), type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
    const relation = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    const pictures = [...images ?? []];
    const fonts = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/>`;
    zip.file('[Content_Types].xml', HEAD + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${type}document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${type}styles+xml"/><Override PartName="/word/settings.xml" ContentType="${type}settings+xml"/>${page.numbered ? `<Override PartName="/word/footer1.xml" ContentType="${type}footer+xml"/>` : ''}${watermark ? `<Override PartName="/word/header1.xml" ContentType="${type}header+xml"/>` : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`, { createFolders: false });
    zip.file('_rels/.rels', HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`, { createFolders: false });
    zip.file('docProps/core.xml', HEAD + `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${escape(title)}</dc:title></cp:coreProperties>`, { createFolders: false });
    zip.file('word/_rels/document.xml.rels', HEAD + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relation}styles" Target="styles.xml"/><Relationship Id="rId2" Type="${relation}settings" Target="settings.xml"/>${page.numbered ? `<Relationship Id="rId3" Type="${relation}footer" Target="footer1.xml"/>` : ''}${watermark ? `<Relationship Id="rId4" Type="${relation}header" Target="header1.xml"/>` : ''}${pictures.map(([key, { type: kind }]) => `<Relationship Id="${key}" Type="${relation}image" Target="media/${key}.${kind}"/>`).join('')}</Relationships>`, { createFolders: false });
    zip.file('word/styles.xml', HEAD + `<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="${WORD_SIZE.text * 2}"/><w:szCs w:val="${WORD_SIZE.text * 2}"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`, { createFolders: false });
    zip.file('word/settings.xml', HEAD + `<w:settings ${NS}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><m:mathPr><m:mathFont m:val="Cambria Math"/></m:mathPr></w:settings>`, { createFolders: false });
    const small = '<w:rPr><w:i/><w:iCs/></w:rPr>';
    if (page.numbered) zip.file('word/footer1.xml', HEAD + `<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r>${small}<w:t xml:space="preserve">Trang </w:t></w:r><w:r>${small}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${small}<w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r>${small}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${small}<w:t>1</w:t></w:r><w:r>${small}<w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`, { createFolders: false });
    // Hình mờ là khung chữ nghiêng nằm trong đầu trang, đúng cách Word tự làm.
    if (watermark) zip.file('word/header1.xml', HEAD + `<w:hdr ${NS}><w:p><w:r><w:pict><v:shapetype id="_x0000_t136" coordsize="21600,21600" o:spt="136" adj="10800" path="m@7,l@8,m@5,21600l@6,21600e"><v:formulas><v:f eqn="sum #0 0 10800"/><v:f eqn="prod #0 2 1"/><v:f eqn="sum 21600 0 @1"/><v:f eqn="sum 0 0 @2"/><v:f eqn="sum 21600 0 @3"/><v:f eqn="if @0 @3 0"/><v:f eqn="if @0 21600 @1"/><v:f eqn="if @0 0 @2"/><v:f eqn="if @0 @4 21600"/></v:formulas><v:path textpathok="t" o:connecttype="none"/><v:textpath on="t" fitshape="t"/></v:shapetype><v:shape id="HinhMo" type="#_x0000_t136" style="position:absolute;margin-left:0;margin-top:0;width:${Math.min(440, 24 * watermark.length)}pt;height:44pt;rotation:330;z-index:-251658752;mso-position-horizontal:center;mso-position-horizontal-relative:margin;mso-position-vertical:center;mso-position-vertical-relative:margin" o:allowincell="f" fillcolor="#dedede" stroked="f"><v:textpath style="font-family:&quot;${FONT}&quot;;font-size:1pt;font-weight:bold" string="${escape(watermark)}"/></v:shape></w:pict></w:r></w:p></w:hdr>`, { createFolders: false });
    for (const [key, { data, type: kind }] of pictures) zip.file(`word/media/${key}.${kind}`, data, { createFolders: false });
    zip.file('word/document.xml', HEAD + `<w:document ${NS}><w:body>${blocksXml(blocks)}<w:sectPr>${watermark ? '<w:headerReference w:type="default" r:id="rId4"/>' : ''}${page.numbered ? '<w:footerReference w:type="default" r:id="rId3"/>' : ''}<w:pgSz w:w="${page.width}" w:h="${page.height}"${page.width > page.height ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${page.top}" w:right="${page.side}" w:bottom="${page.bottom}" w:left="${page.side}" w:header="340" w:footer="340" w:gutter="0"/></w:sectPr></w:body></w:document>`, { createFolders: false });
    return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: type + 'document' });
}
