import katex from 'katex';
import katexStyles from 'katex/dist/katex.min.css?inline';
import { COMPETENCY_GROUPS, COMPETENCY_SOURCE, COMPETENCY_SUMMARY_TITLE, competency, competencyLabel, uniqueCompetencies } from '../data/competencies';
import { hasParts } from './cognitiveLevels';
import { levelShare, matrixSpecificationRows, type MatrixExportDocument, type MatrixExportType } from './matrixExport';

const escape = (text: string) => text.replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const text = (value: string) => value.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\])/g)
    .map((part, index) => {
        if (index % 2 === 0) return escape(part).replace(/\n/g, '<br>');
        const displayMode = part.startsWith('$$') || part.startsWith('\\[');
        const delimiterLength = part.startsWith('$') && !displayMode ? 1 : 2;
        return katex.renderToString(part.slice(delimiterLength, -delimiterLength), { displayMode, throwOnError: false, trust: false });
    }).join('');
export const matrixExportNumber = (number: number) => Number.isFinite(number)
    ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format(number) : '-';
const n = matrixExportNumber;
/** Tỉ lệ phần trăm, 1 chữ số thập phân. */
const pct = (number: number) => Number.isFinite(number)
    ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(number) : '-';
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
/** Tên mức theo mẫu Công văn 7991. */
const LEVELS = ['', 'Biết', 'Hiểu', 'Vận dụng'];
const colors: Record<MatrixExportType, string> = {
    trac_nghiem: 'blue', dung_sai: 'violet', tu_luan: 'amber', written: 'green',
};

export interface MatrixExportHtmlOptions {
    /** Bản rà soát trên màn hình: ô YCCĐ gõ sửa được, mã câu bấm được. Không dùng khi in. */
    editable?: boolean;
    /** Khóa câu/ý đã được giáo viên sửa YCCĐ tay (đánh dấu trên màn hình). */
    edited?: ReadonlySet<string>;
    /** Chữ trong bảng 12,5pt thay cho 10,5pt; các cột chỉ có số hẹp lại nhường chỗ cho chữ. */
    large?: boolean;
}

/** Cỡ chữ và bề rộng cột của bản chữ lớn. Bề rộng tính bằng %, dùng cho cả bản in lẫn khung xem trước. */
const largeCss = (types: number) => {
    const count = [12, 8, 6.5, 5.3][types - 1] ?? 5.3;
    return `
        body { font-size: 12.5pt; } table { font-size: 12.5pt; } h2 { font-size: 13.5pt; }
        th, td { padding: 1.1mm .5mm; } th.left, td.left, td.outcome { padding: 1.1mm 1.2mm; }
        .blueprint thead tr:last-child th { padding: 1.1mm 0; }
        .blueprint col:nth-child(2) { width: 10% !important; } .blueprint col:nth-child(3) { width: 20% !important; } .blueprint col:last-child { width: 5% !important; }
        .specification col { width: ${count}% !important; } .specification col:first-child { width: 4% !important; }
        .specification col:nth-child(2) { width: 12% !important; } .specification col:nth-child(3) { width: ${84 - 2 * types * count}% !important; }
        .note, .parts-note { font-size: 11pt; } .competency-summary h3 { font-size: 12.5pt; } .codes dl { grid-template-columns: 9.5mm 1fr; }`;
};

/** Tên bài trong ô hẹp: cụm ngắn như "Năng lượng." không bị xuống dòng giữa chừng. */
const topicName = (name: string) => name.includes('$') || name.includes('\\') ? text(name)
    : name.split(/(?<=\.) /).map(part => part.length <= 16 ? `<span class="whole">${text(part)}</span>` : text(part)).join(' ');

export function matrixExportHtml(document: MatrixExportDocument, draft = false, options: MatrixExportHtmlOptions = {}) {
    const { editable = false, edited, large = false } = options;
    const { settings, formats, topics, units } = document;
    const hasStatements = formats.some(format => hasParts(format.type));
    const blueprintRows: string[] = [];
    const chapterIds = [...new Set(topics.map(topic => topic.chapterId))];
    const orderedTopics = chapterIds.flatMap(chapterId => topics.filter(topic => topic.chapterId === chapterId));
    const share = levelShare([1, 2, 3].map(level => document.levelScores[level])) ?? [0, 0, 0];
    const percent = (points: number) => pct(document.totalScore ? points / document.totalScore * 100 : 0);
    for (const [chapterIndex, chapterId] of chapterIds.entries()) {
        const chapterTopics = orderedTopics.filter(topic => topic.chapterId === chapterId);
        for (const [index, topic] of chapterTopics.entries()) {
            const levelTotal = (level: number) => sum(formats.map(({ type }) => topic.actual[type][level]));
            blueprintRows.push(`<tr>${index === 0 ? `<td rowspan="${chapterTopics.length}">${chapterIndex + 1}</td>
                <th class="left chapter" rowspan="${chapterTopics.length}">${text(topic.chapter)}</th>` : ''}
                <th class="left">${text(topic.topic)}</th>
                ${formats.map(({ type }) => [1, 2, 3].map(level => `<td class="${colors[type]}">${topic.actual[type][level] || ''}</td>`).join('')).join('')}
                ${[1, 2, 3].map(level => `<td>${levelTotal(level) || ''}</td>`).join('')}
                <td>${percent(sum(topic.units.map(unit => unit.points)))}</td></tr>`);
        }
    }
    const totals = formats.map(({ type }) => [1, 2, 3].map(level => units.filter(unit => unit.type === type && unit.level === level).length));
    const points = formats.map(({ type }) => sum(units.filter(unit => unit.type === type).map(unit => unit.points)));
    const usedCodes = uniqueCompetencies(units.map(unit => unit.competency));
    const specification: string[] = [];
    const widthCount = 3 + formats.length * 2;
    let topicNumber = 0;
    for (const chapterId of chapterIds) {
        const chapterTopics = orderedTopics.filter(topic => topic.chapterId === chapterId);
        specification.push(`<tr class="chapter-band"><th colspan="${widthCount}" class="left">${text(chapterTopics[0].chapter)}</th></tr>`);
        for (const topic of chapterTopics) {
            topicNumber++;
            const rows = matrixSpecificationRows(topic.units);
            let previousLevel = 0;
            let first = true;
            // One frame per content: its number and name sit in the middle of a cell that spans all its rows.
            // paginateSpecification cuts that cell at every page before printing.
            const height = Math.max(1, rows.length + new Set(rows.map(row => row.level)).size);
            const frame = () => {
                const cells = first ? `<td class="topic" rowspan="${height}">${topicNumber}</td><th class="topic" rowspan="${height}"><div>${topicName(topic.topic)}</div></th>` : '';
                first = false;
                return cells;
            };
            for (const row of rows) {
                // Each level has its own heading row; its requirements follow, one per row.
                if (row.level !== previousLevel) {
                    specification.push(`<tr class="level-row">${frame()}<td class="left"><strong>${text(LEVELS[row.level])}:</strong></td>
                        ${formats.map(() => '<td></td><td></td>').join('')}</tr>`);
                    previousLevel = row.level;
                }
                const editedRow = editable && row.units.some(unit => edited?.has(unit.key));
                const cellAttributes = editable ? ` contenteditable="true" spellcheck="false" title="Bấm để sửa YCCĐ của cả dòng"`
                    + ` data-keys="${escape(row.units.map(unit => unit.key).join('\n'))}" data-raw="${escape(row.outcome)}"` : '';
                const references = (type: MatrixExportType) => editable
                    ? row.units.filter(unit => unit.type === type).map(unit => `<span class="ref" data-question="${escape(unit.questionId)}" title="Xem câu này trong đề">${escape(unit.reference)}</span>`).join(', ')
                    : row.references[type].map(escape).join(', ');
                // Ô (n)(NL) của Công văn 7991: số câu/ý, dưới là các mã năng lực của những câu/ý đó.
                const count = (type: MatrixExportType) => {
                    const codes = uniqueCompetencies(row.units.filter(unit => unit.type === type).map(unit => unit.competency));
                    return (row.references[type].length || '-') + (codes.length ? '<br>' + codes.map(code => `<span class="nl">${escape(competencyLabel(code))}</span>`).join(', ') : '');
                };
                specification.push(`<tr${editedRow ? ' class="edited"' : ''}>${frame()}<td class="left outcome"${cellAttributes}>${text(row.outcome || 'Chưa xác định YCCĐ')}</td>
                    ${formats.map(({ type }) => `<td>${count(type)}</td>`).join('')}
                    ${formats.map(({ type }) => `<td class="references">${references(type) || '-'}</td>`).join('')}</tr>`);
            }
            if (!rows.length) specification.push(`<tr>${frame()}<td class="left">Chưa chọn câu.</td>${formats.map(() => '<td>-</td><td>-</td>').join('')}</tr>`);
        }
    }
    // Đủ bốn dạng thì nhường chỗ cho cột mã câu để chữ "Nhiều", "Đúng" không bị bẻ đôi.
    const outcomeWidth = formats.length > 3 ? 38 : 40;
    const countWidth = formats.length === 1 ? 12 : formats.length > 3 ? 5.5 : 6;
    const referenceWidth = (100 - 4 - 17 - outcomeWidth - formats.length * countWidth) / formats.length;
    const warnings = draft && document.issues.length
        ? `<aside class="draft-note"><strong>BẢN NHÁP - chưa chốt theo ma trận phân bổ.</strong><br>${document.issues.map(text).join('<br>')}</aside>` : '';
    const scope = settings.scope.trim() || [...new Set(topics.map(topic => topic.chapter))].join('; ');
    // Chú giải mã năng lực: mỗi mã một dòng, chữ thẳng cột sau mã. Nhóm 1 cột trái, nhóm 2 và 3 cột phải cho đỡ tốn trang.
    const codeGroup = (group: 1 | 2 | 3) => {
        const codes = usedCodes.filter(code => competency(code)!.group === group);
        return codes.length ? `<p><strong>${group}. ${escape(COMPETENCY_GROUPS[group])}</strong></p><dl>${codes.map(code =>
            `<dt>${escape(competencyLabel(code))}</dt><dd>${escape(competency(code)!.text)}.</dd>`).join('')}</dl>` : '';
    };
    const codeColumns = [codeGroup(1), codeGroup(2) + codeGroup(3)].filter(Boolean);
    const competencyNote = usedCodes.length ? `<div class="parts-note"><p>Mã trong ngoặc vuông dưới số câu/ý là thành tố năng lực vật lí (theo ${escape(COMPETENCY_SOURCE)}):</p>
            <div class="codes${codeColumns.length > 1 ? ' two' : ''}">${codeColumns.map(column => `<div>${column}</div>`).join('')}</div></div>` : '';
    // Đề đánh giá mỗi thành tố năng lực bằng bao nhiêu câu/ý và bao nhiêu điểm. Thành tố chưa có câu nào vẫn ghi một dòng.
    const summaryRow = (label: string, codes: string[], rowUnits: typeof units) => `<tr${rowUnits.length ? '' : ' class="missing"'}><th class="left">${escape(label)}</th>
                <td>${codes.map(code => escape(competencyLabel(code))).join(', ') || '-'}</td>
                ${formats.map(({ type }) => `<td>${rowUnits.filter(unit => unit.type === type).length || '-'}</td>`).join('')}
                <td>${rowUnits.length}</td><td>${n(sum(rowUnits.map(unit => unit.points)))}</td><td>${percent(sum(rowUnits.map(unit => unit.points)))}</td></tr>`;
    const untagged = units.filter(unit => !competency(unit.competency));
    const competencySummary = usedCodes.length ? `<div class="competency-summary"><h3>${escape(COMPETENCY_SUMMARY_TITLE)}</h3>
            <table><colgroup><col style="width:33%"><col style="width:17%">${formats.map(() => `<col style="width:${26 / formats.length}%">`).join('')}<col style="width:8%"><col style="width:8%"><col style="width:8%"></colgroup>
            <thead><tr><th>Thành tố năng lực vật lí</th><th>Mã có trong đề</th>${formats.map(({ type, label }) => `<th class="type-head ${colors[type]}">${text(label)}</th>`).join('')}<th>Tổng số<br>câu/ý</th><th>Điểm</th><th>Tỷ lệ %<br>điểm</th></tr></thead>
            <tbody>${([1, 2, 3] as const).map(group => summaryRow(`${group}. ${COMPETENCY_GROUPS[group]}`, usedCodes.filter(code => competency(code)!.group === group),
                units.filter(unit => competency(unit.competency)?.group === group))).join('')}${untagged.length ? summaryRow('Chưa gắn mã năng lực', [], untagged) : ''}</tbody>
            <tbody class="totals"><tr><th colspan="2" class="left">Tổng</th>${formats.map(({ type }) => `<td>${units.filter(unit => unit.type === type).length}</td>`).join('')}<td>${units.length}</td><td>${n(document.totalScore)}</td><td>${percent(document.totalScore)}</td></tr></tbody></table></div>` : '';
    const body = `<header class="document-header">
            ${settings.school.trim() ? `<p class="school">${text(settings.school)}</p>` : ''}
            <h1>MA TRẬN VÀ BẢN ĐẶC TẢ<br>${text(settings.title)}</h1>
        </header>${draft ? '<p class="draft-banner">BẢN NHÁP - SỐ LIỆU THEO CÂU ĐÃ CHỌN</p>' : ''}
        <section class="matrix-section"><h2>I. MA TRẬN ĐỀ KIỂM TRA</h2>
            <div class="exam-info"><p>Thời gian làm bài: ${n(settings.duration)} phút. Môn: Vật lí. Lớp: 10.${settings.examCode.trim() ? ' Mã đề: ' + text(settings.examCode) + '.' : ''}</p>
            ${settings.assessmentTime.trim() ? `<p>Thời điểm kiểm tra: ${text(settings.assessmentTime)}</p>` : ''}
            <p>Nội dung/phạm vi kiểm tra: ${text(scope)}</p>
            <p>Cấu trúc: ${document.questionCount} câu${hasStatements ? ', ' + document.unitCount + ' câu/ý được đánh giá' : ''}; ${n(document.totalScore)} điểm.</p>
            <p>Mức độ: ${[1, 2, 3].map(level => text(LEVELS[level]) + ' ' + pct(share[level - 1]) + '%').join('; ')}.</p></div>
            <table class="blueprint"><colgroup><col style="width:3%"><col style="width:12%"><col style="width:17%">
            ${Array.from({ length: formats.length * 3 + 3 }, () => `<col style="width:${62 / (formats.length * 3 + 3)}%">`).join('')}<col style="width:6%"></colgroup>
            <thead><tr><th rowspan="3">TT</th><th rowspan="3">Chủ đề/<br>Chương</th><th rowspan="3">Nội dung/<br>đơn vị kiến thức</th><th colspan="${formats.length * 3}">Mức độ đánh giá</th><th colspan="3" rowspan="2">Tổng</th><th rowspan="3">Tỷ lệ<br>%<br>điểm</th></tr>
            <tr>${formats.map(({ type, label }) => `<th colspan="3" class="type-head ${colors[type]}">${text(label)}</th>`).join('')}</tr>
            <tr>${formats.map(({ type }) => [1, 2, 3].map(level => `<th class="${colors[type]}">${LEVELS[level]}</th>`).join('')).join('')}${[1, 2, 3].map(level => `<th>${LEVELS[level]}</th>`).join('')}</tr></thead>
            <tbody>${blueprintRows.join('')}</tbody><tbody class="totals">
            <tr><th colspan="3" class="right">Tổng số câu/lệnh hỏi</th>${totals.map((counts, index) => counts.map(count => `<td class="${colors[formats[index].type]}">${count}</td>`).join('')).join('')}${[1, 2, 3].map(level => `<td>${document.levelCounts[level]}</td>`).join('')}<td class="blank"></td></tr>
            <tr><th colspan="3" class="right">Tổng số điểm</th>${points.map(point => `<td colspan="3">${n(point)}</td>`).join('')}${[1, 2, 3].map(level => { const score = n(document.levelScores[level]); return `<td${score.length > 4 ? ' style="font-size:80%;letter-spacing:-.4px;white-space:nowrap"' : ''}>${score}</td>`; }).join('')}<td></td></tr>
            <tr><th colspan="3" class="right">Tỷ lệ %</th>${points.map(point => `<td colspan="3">${percent(point)}</td>`).join('')}${share.map(value => `<td>${pct(value)}</td>`).join('')}<td></td></tr>
            </tbody></table>${warnings}
        </section>
        <section class="specification-section"><h2>II. BẢN ĐẶC TẢ ĐỀ KIỂM TRA</h2>
            <table class="specification"><colgroup><col style="width:4%"><col style="width:17%"><col style="width:${outcomeWidth}%">
            ${formats.map(() => `<col style="width:${countWidth}%">`).join('')}${formats.map(() => `<col style="width:${referenceWidth}%">`).join('')}</colgroup>
            <thead><tr><th rowspan="2">STT</th><th rowspan="2">Nội dung/<br>đơn vị kiến thức</th><th rowspan="2">Mức độ đánh giá / Yêu cầu cần đạt</th><th colspan="${formats.length}">Số câu/ý${usedCodes.length ? ' [năng lực]' : ''}</th><th colspan="${formats.length}">Mã câu/ý trong đề</th></tr>
            <tr>${[0, 1].map(() => formats.map(({ type, label }) => `<th class="type-head ${colors[type]}">${text(label)}</th>`).join('')).join('')}</tr></thead>
            <tbody>${specification.join('')}</tbody><tbody class="totals"><tr><th colspan="3" class="left">Tổng số câu/ý</th>${formats.map(({ type }) => `<td>${units.filter(unit => unit.type === type).length}</td>`).join('')}<td colspan="${formats.length}">${document.questionCount} câu / ${document.unitCount} câu, ý</td></tr></tbody></table>${competencySummary}
            <p class="parts-note">Mã câu/ý đánh số theo từng phần của đề: ${formats.map(({ part, label }) => 'Phần ' + part + ' – ' + text(label)).join('; ')}.</p>${competencyNote}
        </section>`;
    return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${escape(settings.title)} - Ma trận và đặc tả${draft ? ' - Bản nháp' : ''}</title><style>
        ${katexStyles}
        @page { size: A4 landscape; margin: 12mm 10mm 14mm; @top-left { content: ''; } @top-right { content: ''; } @bottom-left { content: ''; } @bottom-right { content: ''; } @bottom-center { content: "Trang " counter(page); font: italic 10pt "Times New Roman", serif; } }
        * { box-sizing: border-box; }
        body { margin: 0; color: #17243b; background: white; font: 11pt/1.25 "Times New Roman", serif; text-rendering: geometricPrecision; }
        h1 { margin: 0 0 3mm; text-align: center; font-size: 15pt; line-height: 1.25; }
        h2 { font-size: 12pt; margin: 2mm 0; break-after: avoid; }
        p { margin: .6mm 0; }
        .school { text-align: center; font-weight: bold; margin-bottom: 2mm; }
        .code { text-align: right; }
        .exam-info { margin-bottom: 3mm; }
        table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 10.5pt; }
        th, td { border: .25mm solid #73849c; padding: 1.1mm 1mm; text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
        th { font-weight: bold; }
        thead { display: table-header-group; background: #e0f2f1; }
        tr { break-inside: avoid; }
        .left { text-align: left; }
        .right { text-align: right; }
        .blank { background: #d9d9d9; }
        .topic div { text-wrap: balance; }
        .whole { white-space: nowrap; }
        .chapter { background: #f3f6fa; }
        .chapter-band { background: #e9e7f5; break-after: avoid; }
        .blue { background: #e5effc; } .violet { background: #efe7fc; }
        .amber { background: #fff2cf; } .green { background: #dbf3e7; }
        .totals { background: #f0f4f8; font-weight: bold; break-inside: avoid; }
        .level-summary { width: 66%; margin-top: 3mm; break-inside: avoid; }
        .level-summary th:first-child { width: 38%; }
        .note { font-size: 9.5pt; margin-top: 2mm; }
        td.outcome { line-height: 1.3; text-align: justify; }
        .type-head { font-style: italic; font-weight: normal; }
        .parts-note { font-size: 9.5pt; margin-top: 2mm; break-inside: avoid; }
        .competency-summary { margin-top: 3mm; break-inside: avoid; }
        .competency-summary h3 { margin: 0 0 1.5mm; font-size: 11pt; }
        .competency-summary .missing { background: #fff7ed; }
        .codes.two { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8mm; }
        .codes dl { display: grid; grid-template-columns: 8mm 1fr; row-gap: .3mm; margin: .3mm 0 1mm; }
        .codes dd { margin: 0; text-align: justify; }
        .nl { white-space: nowrap; }
        .level-row td:not(.topic) { background: #f7f5ee; }
        .level-row { break-after: avoid; }
        .references { font-weight: bold; }
        .draft-banner, .draft-note { padding: 2mm; border: .3mm solid #b45309; color: #92400e; }
        .draft-banner { text-align: center; font-weight: bold; }
        .draft-note { font-size: 10pt; margin-top: 3mm; }
        .specification-section { break-before: page; }
        .specification + .specification { break-before: page; }
        .katex { font-size: 1em; } .katex-display { margin: 1mm 0; }
        @media screen { body { width: 297mm; min-height: 210mm; padding: 12mm 10mm 14mm; } .specification-section { margin-top: 12mm; border-top: 1px dashed #aaa; padding-top: 3mm; } }${large ? largeCss(formats.length) : ''}
        ${editable ? `@media screen {
            .outcome[contenteditable] { cursor: text; outline: 1px dashed #d6b37a; outline-offset: -2px; }
            .outcome[contenteditable]:hover { background: #fffbeb; }
            .outcome[contenteditable]:focus { outline: 2px solid #b45309; background: #fff; }
            tr.edited > .outcome { box-shadow: inset 4px 0 0 #d97706; }
            .ref { cursor: pointer; text-decoration: underline dotted; text-underline-offset: 2px; }
            .ref:hover { color: #92400e; }
            .hl { background: #fde68a !important; }
            tr.hl-row > td, tr.hl-row > th { background: #fef3c7 !important; }
        }` : ''}
        @media print { * { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
    </style></head><body>${body}</body></html>`;
}

export interface SpecificationBlock {
    /** Chiều cao các hàng phải đi liền nhau, ví dụ hàng tên mức và YCCĐ đầu tiên của mức đó. */
    height: number;
    /** Bài mà khối thuộc về; undefined với hàng tổng. */
    topic?: number;
    /** Chiều cao của tên bài: phần khung của bài trên một trang không thấp hơn mức này. */
    topicHeight?: number;
}

/** Xếp các khối vào từng trang; trả về vị trí khối mở đầu mỗi trang. */
export function specificationPages(blocks: readonly SpecificationBlock[], firstRoom: number, room: number) {
    const starts = blocks.length ? [0] : [];
    let closed = 0;
    let open = 0;
    let topic: number | undefined;
    blocks.forEach((block, index) => {
        const same = index > 0 && block.topic !== undefined && block.topic === topic;
        const nextClosed = same ? closed : closed + Math.max(open, blocks[index - 1]?.topicHeight ?? 0);
        const nextOpen = (same ? open : 0) + block.height;
        const limit = starts.length === 1 ? firstRoom : room;
        if (index > starts[starts.length - 1] && nextClosed + Math.max(nextOpen, block.topicHeight ?? 0) > limit) {
            starts.push(index);
            closed = 0;
            open = block.height;
        } else {
            closed = nextClosed;
            open = nextOpen;
        }
        topic = block.topic;
    });
    return starts;
}

const MM = 96 / 25.4;
/** Khổ A4 ngang trừ lề của @page, chừa 5 mm vì chữ khi in có thể xuống dòng hơi khác trên màn hình. */
const PAGE_ROOM = (210 - 12 - 14 - 5) * MM;

/**
 * Chia bảng đặc tả thành mỗi trang một bảng trước khi in: khung của bài bị cắt qua trang vẫn khép kín, trang sau ghi lại
 * số thứ tự và tên bài, đều nằm giữa phần khung trên trang đó.
 */
export function paginateSpecification(doc: Document) {
    const table = doc.querySelector<HTMLTableElement>('table.specification');
    const heading = table?.closest('.specification-section')?.querySelector('h2');
    if (!table?.tHead || !heading) return;
    const heightOf = (element: Element) => element.getBoundingClientRect().height;
    interface Block extends SpecificationBlock { rows: HTMLTableRowElement[] }
    const blocks: Block[] = [];
    const frames: HTMLTableCellElement[][] = [];
    let left = 0;
    let glued = false;
    for (const row of [...table.tBodies].flatMap(body => [...body.rows])) {
        const cells = [...row.querySelectorAll<HTMLTableCellElement>(':scope > .topic')];
        if (cells.length) { frames.push(cells); left = cells[0].rowSpan; }
        const inTopic = left > 0;
        if (inTopic) left--;
        const height = heightOf(row);
        // Hàng tên chương, hàng tên mức đi liền với hàng ngay sau nó; hàng tổng đi liền với YCCĐ cuối.
        if (glued || (blocks.length && row.matches('.totals > tr'))) {
            const block = blocks[blocks.length - 1];
            block.rows.push(row);
            block.height += height;
        } else blocks.push({ rows: [row], height });
        if (inTopic) blocks[blocks.length - 1].topic = frames.length - 1;
        glued = row.matches('.chapter-band, .level-row');
    }
    for (const block of blocks) if (block.topic !== undefined) {
        const name = frames[block.topic][1].firstElementChild;
        block.topicHeight = name ? heightOf(name) + 3 * MM : 0;
    }
    const head = heightOf(table.tHead);
    const above = table.getBoundingClientRect().top - heading.getBoundingClientRect().top + 2 * MM;
    const starts = specificationPages(blocks, PAGE_ROOM - above - head, PAGE_ROOM - head);
    const colgroup = table.querySelector('colgroup');
    const fragment = doc.createDocumentFragment();
    starts.forEach((start, page) => {
        const sheet = table.cloneNode(false) as HTMLTableElement;
        if (colgroup) sheet.append(colgroup.cloneNode(true));
        sheet.append(table.tHead!.cloneNode(true));
        let body: HTMLElement | undefined;
        let source: Element | null = null;
        const pageBlocks = blocks.slice(start, starts[page + 1]);
        pageBlocks.forEach((block, index) => {
            const { topic } = block;
            const opens = topic !== undefined && (index === 0 || pageBlocks[index - 1].topic !== topic);
            const span = opens ? pageBlocks.filter(other => other.topic === topic)
                .reduce((total, other) => total + other.rows.filter(row => !row.matches('.chapter-band, .totals > tr')).length, 0) : 0;
            const copies = block.rows.map(row => {
                if (!body || row.parentElement !== source) {
                    source = row.parentElement;
                    body = source!.cloneNode(false) as HTMLElement;
                    sheet.append(body);
                }
                const copy = row.cloneNode(true) as HTMLTableRowElement;
                copy.querySelectorAll(':scope > .topic').forEach(cell => cell.remove());
                body.append(copy);
                return copy;
            });
            if (!opens) return;
            copies.find(row => !row.matches('.chapter-band'))!.prepend(...frames[topic].map(cell => {
                const copy = cell.cloneNode(true) as HTMLTableCellElement;
                copy.rowSpan = span;
                return copy;
            }));
        });
        fragment.append(sheet);
    });
    table.replaceWith(fragment);
}
