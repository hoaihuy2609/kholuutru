// src/services/examLatexService.ts
// Engine sinh mã LaTeX chuẩn TeX/Overleaf & xử lý xuất bản đề thi
import renderMathInElement from 'katex/contrib/auto-render';
import katexStyles from 'katex/dist/katex.min.css?inline';
import latinModernStyles from '../fonts/latin-modern/latin-modern.css?inline';
import { normalizeQuestionImageWidth } from '../utils/questionImage';
import type { QuestionTableData } from '../utils/questionTable';
import { answerTableParts, examAnswerTableHtml, TRUE_FALSE_KEY_NOTE } from '../utils/examShuffle';
import { markingRows, partLabel, partTable, pointText, writtenPoints } from '../utils/writtenQuestion';
import { AI_SOLUTIONS_NOTE, hasAiSolution, tidySolution } from '../utils/solutionText';
import { layoutStudySolutionImages, studyImageParts, studyImageSrc, studyQuestionIllustrations, type StudyImage } from '../utils/studyImages';

export interface ExamStyleConfig {
  // 1. Mẫu giao diện & Bảng màu LaTeX
  themeColor: string; // #920000 Pimax Red, #000092...
  customColor: string;
  isCustomColor: boolean;
  mathColor: string; // #000000
  mathFont: string; // 'Latin Modern' | 'Computer Modern' | 'Times New Roman'

  // 2. Watermark
  enableWatermark: boolean;
  watermarkText: string;

  // 3. Thuộc tính khung đề (Box & Content)
  enableBox: boolean;
  boxStyle: string; // 'Mẫu 0 (Mặc định)'
  headerTitle: string; // 'SỞ GD&ĐT AN GIANG'
  examCode: string; // '101'
  schoolName: string; // 'PHỔ THÔNG THỰC HÀNH SƯ PHẠM'
  examName: string; // 'TIAD QUESTIONS-BANK'
  subject: string; // 'Vật lý'
  duration: number; // 50
  questionPrefix: string; // 'Câu'

  // Thư viện giao diện mẫu
  choice4Template: string;
  trueFalseTemplate: string;
  shortAnswerTemplate: string;
  sectionTemplate: string;

  // 4. Nội dung xuất kèm
  exportAnswerTable: boolean; // Xuất bảng đáp án ở cuối trang
  exportDetailedSolution: boolean; // Xuất lời giải chi tiết
  /** Kẻ 4 ô dưới mỗi câu trả lời ngắn để học sinh ghi đáp số (mỗi ô một kí tự: chữ số, dấu trừ, dấu phẩy). */
  shortAnswerBoxes: boolean;

  // 5. Tiêu đề phần thi
  enableSectionTitles: boolean;
  choice4Title: string;
  choice4Note: string;
  trueFalseTitle: string;
  trueFalseNote: string;
  shortAnswerTitle: string;
  shortAnswerNote: string;
  /** Phần IV (câu tự luận `written`); essayTitle, essayNote là tên cũ của Phần III. */
  writtenTitle: string;
  writtenNote: string;
  essayTitle: string;
  essayNote: string;
}

export const DEFAULT_EXAM_STYLE: ExamStyleConfig = {
  themeColor: '#920000',
  customColor: '#000092',
  isCustomColor: false,
  mathColor: '#000000',
  mathFont: 'Latin Modern',

  enableWatermark: false,
  watermarkText: 'PHYSI VAULT',

  enableBox: true,
  boxStyle: 'Mẫu 0 (Mặc định)',
  headerTitle: 'SỞ GD&ĐT AN GIANG',
  examCode: '101',
  schoolName: 'PHỔ THÔNG THỰC HÀNH SƯ PHẠM',
  examName: 'TIAD QUESTIONS-BANK',
  subject: 'Vật lý',
  duration: 50,
  questionPrefix: 'Câu',

  choice4Template: 'Mẫu 0 (Mặc định)',
  trueFalseTemplate: 'Mẫu 0 (Mặc định)',
  shortAnswerTemplate: 'Mẫu 0 (Mặc định)',
  sectionTemplate: 'Mẫu 0 (Mặc định)',

  exportAnswerTable: true,
  exportDetailedSolution: true,
  shortAnswerBoxes: true,

  enableSectionTitles: true,
  choice4Title: 'PHẦN I. CÂU TRẮC NGHIỆM NHIỀU PHƯƠNG ÁN LỰA CHỌN',
  choice4Note: 'Thí sinh trả lời từ câu 1 đến câu n. Mỗi câu hỏi thí sinh chỉ chọn một phương án.',
  trueFalseTitle: 'PHẦN II. CÂU TRẮC NGHIỆM ĐÚNG SAI',
  trueFalseNote: 'Thí sinh trả lời từ câu 1 đến câu n. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.',
  shortAnswerTitle: 'PHẦN III. CÂU TRẮC NGHIỆM TRẢ LỜI NGẮN',
  shortAnswerNote: 'Thí sinh trả lời từ câu 1 đến câu n. Mỗi câu hỏi thí sinh điền kết quả vào ô tương ứng.',
  writtenTitle: 'PHẦN IV. TỰ LUẬN',
  writtenNote: 'Thí sinh trình bày lời giải từ câu 1 đến câu n.',
  essayTitle: 'PHẦN III. CÂU TRẮC NGHIỆM TRẢ LỜI NGẮN',
  essayNote: 'Thí sinh trả lời từ câu 1 đến câu n. Mỗi câu hỏi thí sinh điền kết quả vào ô tương ứng.',
};

/** Số ô ghi đáp số của câu trả lời ngắn: mỗi ô một kí tự (chữ số, dấu trừ, dấu phẩy), như phiếu trả lời thi tốt nghiệp THPT. */
export const SHORT_ANSWER_BOX_COUNT = 4;
const SHORT_ANSWER_BOXES_HTML = '<div class="exam-answer-boxes">Đáp án: <span>'
  + '<i></i>'.repeat(SHORT_ANSWER_BOX_COUNT) + '</span></div>';

export interface SelectedQuestionItem {
  id: string;
  questionNo: string;
  qText: string;
  questionTable?: QuestionTableData;
  qFormula?: string;
  type: 'trac_nghiem' | 'dung_sai' | 'tu_luan' | 'written';
  solution?: string;
  questionImages?: StudyImage[];
  solutionImages?: StudyImage[];
  choices?: string[];
  correctChoice?: string;
  /** Các ý của câu Đúng/Sai, Tự luận; `marking` là hướng dẫn chấm của ý tự luận. */
  statements?: Array<{ label: string; claim: string; verdict?: boolean | null; steps?: any[]; cognitive_level?: number;
    marking?: { text: string; points: number }[]; table?: QuestionTableData }>;
  solutionSteps?: Array<{ title?: string; text?: string; formula?: string; formula2?: string }>;
  steps?: Array<{ title?: string; text?: string; formula?: string; formula2?: string }>;
  level?: number;
  tikzCode?: string;
  imageSvg?: string;
  imageUrl?: string;
  imageTelegramFileId?: string;
  imageLayout?: 'auto' | 'right' | 'bottom';
  imageWidth?: number;
}

/**
 * Thuật toán tính chiều ngang đáp án trắc nghiệm 4 phương án:
 * - 4 cột (1 dòng): nếu đáp án ngắn (số, đơn vị, từ đơn)
 * - 2 cột (2 dòng): nếu đáp án dài vừa phải
 * - 1 cột (4 dòng): nếu đáp án dài (câu lý thuyết hoặc công thức phức tạp)
 */
export function calculateChoiceLayout(choices: string[]): 1 | 2 | 4 {
  if (!choices || choices.length === 0) return 1;

  // Lược bỏ bớt cú pháp LaTeX để ước lượng độ dài chữ hiển thị thực tế
  const estimateDisplayLength = (s: string) => {
    if (!s) return 0;
    const stripped = s
      .replace(/\\[a-zA-Z]+/g, 'XX')
      .replace(/[\{\}\$\^_]/g, '')
      .trim();
    return stripped.length;
  };

  const lengths = choices.map(estimateDisplayLength);
  const maxLen = Math.max(...lengths, 0);

  // Nếu tất cả phương án <= 15 ký tự -> Dàn 4 cột trên 1 dòng
  if (maxLen <= 15) return 4;

  // Nếu tất cả phương án <= 40 ký tự -> Dàn 2 cột trên 2 dòng
  if (maxLen <= 40) return 2;

  // Nếu dài hơn -> Mỗi phương án 1 dòng riêng
  return 1;
}

export function formatExamSectionNote(note: string, questionCount: number): string {
  return note.replace(/(câu\s+)n(?![\p{L}\p{N}_])/giu, (_, prefix: string) => prefix + questionCount);
}

function getSolutionEntries(sections: { title: string; questions: SelectedQuestionItem[] }[], numberBySection: boolean) {
  const populatedSections = sections.filter(section => section.questions.length > 0);
  const showSectionTitle = numberBySection && populatedSections.length > 1;
  let nextNumber = 1;
  return populatedSections.flatMap(section => section.questions.map((question, index) => ({
    question,
    number: numberBySection ? index + 1 : nextNumber++,
    sectionTitle: showSectionTitle && index === 0 ? section.title : '',
  })));
}

const MARKING_NOTE = 'Học sinh làm theo cách khác mà đúng vẫn được đủ điểm của ý đó.';

// ── Xuất mã nguồn LaTeX (.tex) ──
const TEX_MATH = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\\])+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\])/g;
const VIETNAMESE = 'À-ÃÈ-ÊÌÍÒ-ÕÙÚÝà-ãè-êìíò-õùúýĂăĐđĨĩŨũƠơƯưẠ-ỹ';

/** Công thức giữ nguyên, trừ hai thứ làm pdfLaTeX mất chữ: chữ tiếng Việt (W_đ) phải nằm trong \text, dấu % phải có \ đứng trước. */
const mathTex = (math: string) => math.replace(/’/g, "'").replace(/(\\[\s\S])|%/g, (_, escaped) => escaped ?? '\\%')
  .replace(new RegExp(`\\\\mathrm\\{([^{}]*[${VIETNAMESE}][^{}]*)\\}`, 'g'), '\\text{$1}')
  .split(/(\\(?:text|textbf|textit|mbox)\{[^{}]*\})/g)
  .map((part, index) => index % 2 ? part : part.replace(new RegExp(`[${VIETNAMESE}]+`, 'g'), '{\\text{$&}}')).join('');

/** Chữ thường được thoát kí tự đặc biệt của LaTeX, công thức giữ nguyên. `line`: thứ thay cho chỗ xuống dòng. */
const tex = (value: string, line = ' ') => value.split(TEX_MATH)
  .map((part, index) => index % 2 ? mathTex(part) : part.replace(/\r/g, '').replace(/[\\{}%&#_$^~]/g, char =>
    char === '\\' ? '\\textbackslash{}' : char === '^' ? '\\textasciicircum{}' : char === '~' ? '\\textasciitilde{}' : '\\' + char)
    .replace(/\s*\n\s*/g, line)).join('');
/** Đoạn văn nhiều dòng: mỗi lần xuống dòng là một đoạn mới. */
const texLines = (value: string) => tex(value.trim(), '\\par\n');

/** Hình vẽ TikZ của kho là một file standalone: tách phần dùng chung lên đầu đề, phần riêng giữ trong nhóm của hình. */
function tikzParts(code: string) {
  const clean = code.replace(/\r/g, '').replace(/^%[^\n]*\n\\ifPDFTeX\\IfFileExists\{t5enc\.def\}\{\}\{%[\s\S]*?\n\}\\fi\n/m, '')
    .replace(/\\ifPDFTeX\\IfFileExists\{t5enc\.def\}\{\}\{%[\s\S]*?\n\}\\fi\n/, '');
  const [, head = '', body] = clean.match(/^([\s\S]*?)\\begin\{document\}([\s\S]*?)(?:\\end\{document\}[\s\S]*)?$/)
    ?? clean.match(/^([\s\S]*?)(\\begin\{(?:tikzpicture|circuitikz)\}[\s\S]*)$/) ?? ['', '', clean];
  const libraries: string[] = [], packages: string[] = [];
  const preamble = head.split('\n').filter(row => {
    if (/^\s*(\\documentclass|\\ifPDFTeX\\usepackage|\\IfFileExists\{lmodern)/.test(row)) return false;
    const library = row.match(/^\s*\\usetikzlibrary\{([^}]*)\}\s*$/);
    if (library) { libraries.push(...library[1].split(',').map(name => name.trim())); return false; }
    const used = row.match(/^\s*\\usepackage(?:\[[^\]]*\])?\{([^}]*)\}\s*$/);
    if (used) { packages.push(...used[1].split(',').map(name => name.trim())); return false; }
    return row.trim() !== '';
  });
  const size = head.match(/\\documentclass\[[^\]]*?\b(1[0-2])pt/)?.[1] ?? '10';
  return { preamble, libraries, packages, size, body: /\\begin\{(tikzpicture|circuitikz)\}/.test(body) ? body.trim() : `\\begin{tikzpicture}\n${body.trim()}\n\\end{tikzpicture}` };
}

/** Hình vẽ theo cỡ chữ của file standalone (kho dùng 11pt); đặt lại đúng cỡ đó trong đề 12pt, không thì chữ trong hình to hơn khung vẽ sẵn. */
const FIGURE_TEXT_SIZES: Record<string, { command: string; sizes: Record<string, string> }> = {
  10: { command: '\\cochuhinhmuoi', sizes: { normalsize: '{10}{12}', small: '{9}{11}', footnotesize: '{8}{9.5}', scriptsize: '{7}{8}', large: '{12}{14}', Large: '{14.4}{18}' } },
  11: { command: '\\cochuhinhmuoimot', sizes: { normalsize: '{10.95}{13.6}', small: '{10}{12}', footnotesize: '{9}{11}', scriptsize: '{8}{9.5}', large: '{12}{14}', Large: '{14.4}{18}' } },
};

/** Kí hiệu gõ (hay dán) thẳng trong chữ mà pdfLaTeX không tự hiểu; thiếu thì cả đề báo lỗi. */
const TEX_UNICODE: Record<string, string> = {
  '−': '-', '≈': '\\approx', '⇒': '\\Rightarrow', '⇔': '\\Leftrightarrow', '→': '\\rightarrow', '←': '\\leftarrow', '↔': '\\leftrightarrow', '↑': '\\uparrow', '↓': '\\downarrow',
  '≤': '\\le', '≥': '\\ge', '≠': '\\ne', '≡': '\\equiv', '∼': '\\sim', '∝': '\\propto', '×': '\\times', '÷': '\\div', '·': '\\cdot', '⋅': '\\cdot', '∙': '\\cdot', '±': '\\pm',
  '°': '{}^\\circ', '′': "{}'", '√': '\\surd', '∞': '\\infty', '∆': '\\Delta', '∑': '\\sum', '∫': '\\int', '⊥': '\\perp', '∥': '\\parallel', 'ℓ': '\\ell', 'µ': '\\mu', '\u2126': '\\Omega',
  ...Object.fromEntries([...'αβγδεζηθικλμνξπρστυφχψω'].map((char, index) => [char, '\\' + ('alpha beta gamma delta varepsilon zeta eta theta iota kappa lambda '
    + 'mu nu xi pi rho sigma tau upsilon varphi chi psi omega').split(' ')[index]])),
  ...Object.fromEntries([...'ΓΔΘΛΞΠΣΦΨΩ'].map((char, index) => [char, '\\' + 'Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega'.split(' ')[index]])),
  ...Object.fromEntries([...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻'].map((char, index) => [char, '{}^{' + '0123456789+-'[index] + '}'])),
  ...Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉₊₋'].map((char, index) => [char, '{}_{' + '0123456789+-'[index] + '}'])),
  '\u2009': '\\,', '\u202f': '\\,', '\u200b': '', '\u200c': '', '\u200d': '', '\ufeff': '',
};

const texTableColumns = (count: number) => count === 2 ? '|p{0.24\\linewidth}|p{0.66\\linewidth}|'
  : '|p{\\dimexpr\\linewidth/' + count + '-2\\tabcolsep-2\\arrayrulewidth\\relax}|'
    + ('p{\\dimexpr\\linewidth/' + count + '-2\\tabcolsep-\\arrayrulewidth\\relax}|').repeat(count - 1);

function tableTex(table?: QuestionTableData) {
  if (!table) return '';
  const rows = [table.headers.map(cell => '\\textbf{' + tex(cell) + '}').join(' & '), ...table.rows.map(row => row.map(cell => tex(cell)).join(' & '))];
  return '\\par\\smallskip\n\\begin{tabular}{' + texTableColumns(table.headers.length) + '}\n\\hline\n' + rows.join(' \\\\\n\\hline\n') + ' \\\\\n\\hline\n\\end{tabular}\\par\\smallskip\n';
}

const SHORT_ANSWER_BOXES_LATEX = '\\par\\vspace{1.5mm}\n\\textbf{Đáp án:}\\ \\begin{tabular}{|' + 'p{5mm}|'.repeat(SHORT_ANSWER_BOX_COUNT)
  + '}\\hline\\rule{0pt}{6mm}' + '&'.repeat(SHORT_ANSWER_BOX_COUNT - 1) + '\\\\\\hline\\end{tabular}\n';

const hasFigure = (image: StudyImage) => !!(image.tikz || studyImageSrc(image));

/** Mã LaTeX của đề, dán vào Overleaf là chạy bằng pdfLaTeX: hình nằm sẵn trong mã (TikZ), bố cục theo bản PDF của web. */
export function generateExamLatex(questions: SelectedQuestionItem[], config: ExamStyleConfig): string {
  const color = (config.isCustomColor ? config.customColor : config.themeColor).replace('#', '');
  const prefix = tex(config.questionPrefix || 'Câu');
  const by = (type: SelectedQuestionItem['type']) => questions.filter(question => question.type === type);
  const sections = [
    { type: 'trac_nghiem', title: config.choice4Title || DEFAULT_EXAM_STYLE.choice4Title, note: config.choice4Note, list: by('trac_nghiem') },
    { type: 'dung_sai', title: config.trueFalseTitle || DEFAULT_EXAM_STYLE.trueFalseTitle, note: config.trueFalseNote, list: by('dung_sai') },
    { type: 'tu_luan', title: config.shortAnswerTitle || config.essayTitle || DEFAULT_EXAM_STYLE.shortAnswerTitle, note: config.shortAnswerNote || config.essayNote || DEFAULT_EXAM_STYLE.shortAnswerNote, list: by('tu_luan') },
    { type: 'written', title: config.writtenTitle || DEFAULT_EXAM_STYLE.writtenTitle, note: config.writtenNote || DEFAULT_EXAM_STYLE.writtenNote, list: by('written') },
  ].filter(section => section.list.length);

  // Các dòng khai báo có ở mọi hình đưa lên đầu file một lần.
  const figures = new Map<string, ReturnType<typeof tikzParts>>();
  for (const question of questions) for (const code of [question.tikzCode, ...[...(question.questionImages ?? []), ...(config.exportDetailedSolution ? question.solutionImages ?? [] : [])].map(image => image.tikz)])
    if (code?.trim() && !figures.has(code)) figures.set(code, tikzParts(code));
  const parts = [...figures.values()];
  let shared = 0;
  if (parts.length) while (parts[0].preamble[shared] !== undefined && parts.every(part => part.preamble[shared] === parts[0].preamble[shared])) shared++;
  const open = (rows: string[]) => { const all = rows.join('\n').replace(/\\[{}]/g, ''); return all.split('{').length - all.split('}').length; };
  while (shared && open(parts[0].preamble.slice(0, shared))) shared--;
  const packages = [...new Set(parts.flatMap(part => part.packages))].filter(name => !['iftex', 'amsmath', 'amssymb', 'tikz', 'inputenc', 'fontenc', 'xcolor', 'graphicx', 'lmodern'].includes(name));
  const libraries = [...new Set(['arrows.meta', ...parts.flatMap(part => part.libraries)])];
  const figureSizes = [...new Set(parts.map(part => part.size))].flatMap(size => FIGURE_TEXT_SIZES[size] ?? []).map(({ command, sizes }) =>
    `\\newcommand${command}{${Object.entries(sizes).map(([name, size]) => `\\renewcommand\\${name}{\\fontsize${size}\\selectfont}`).join('')}\\normalsize}\n`).join('');

  const figure = (image: StudyImage) => {
    const part = image.tikz ? figures.get(image.tikz) : undefined;
    if (!part) return '\\fbox{\\parbox{0.8\\linewidth}{\\centering\\itshape Chèn hình của câu này vào đây}}';
    const width = image.width === undefined ? 'max width=\\linewidth' : `width=${image.width / 100}\\linewidth`;
    const own = part.preamble.slice(shared);
    return `{${FIGURE_TEXT_SIZES[part.size]?.command ?? ''}${own.length ? '\n' + own.join('\n') : ''}\n\\begin{adjustbox}{${width}}\n${part.body}\n\\end{adjustbox}}`;
  };
  const centered = (image: StudyImage) => `\\par\\vspace{1.5mm}\n{\\centering\n${figure(image)}\\par}\n\\vspace{1.5mm}\n`;
  const mixed = (list: (string | StudyImage)[]) => list.map(part => typeof part === 'string' ? texLines(part) : centered(part)).join('');
  const beside = (left: string, images: StudyImage[]) => `\\begin{minipage}[t]{0.6\\linewidth}\\vspace{0pt}\n${left}\\end{minipage}\\hfill\n`
    + `\\begin{minipage}[t]{0.37\\linewidth}\\vspace{0pt}\\centering\n${images.map(image => figure(image)).join('\\par\\vspace{2mm}\n')}\n\\end{minipage}\n`;

  const questionTex = (question: SelectedQuestionItem, label: string, answers: (narrow: boolean) => string) => {
    const { primary, extra } = studyQuestionIllustrations<StudyImage>(question.qText || '', { tikz: question.tikzCode || undefined, svg: question.imageSvg, url: question.imageUrl,
      file_id: question.imageTelegramFileId, width: question.imageWidth, layout: question.imageLayout ?? 'auto' }, question.questionImages);
    const inline = /\[image\]/i.test(question.qText || '');
    const side = hasFigure(primary) && primary.layout !== 'bottom' && !inline && !question.questionTable;
    const content = `\\textbf{${label}:} ` + mixed(studyImageParts(question.qText || '', inline && hasFigure(primary) ? [primary, ...extra] : extra)) + '\n'
      + (question.qFormula ? `\\[ ${mathTex(question.qFormula)} \\]\n` : '') + tableTex(question.questionTable);
    const body = side ? beside(content + answers(true), [primary]) : content + (hasFigure(primary) && !inline ? centered(primary) : '') + answers(false);
    return `\n\\begin{cauhoi}\n${body}\\end{cauhoi}\n`;
  };

  const choicesTex = (question: SelectedQuestionItem) => (narrow: boolean) => {
    const choices = Array.from({ length: 4 }, (_, index) => tex(question.choices?.[index] ?? ''));
    const layout = narrow ? 1 : calculateChoiceLayout(question.choices ?? []);
    const cell = (index: number, width: string) => `\\parbox[t]{${width}\\linewidth}{\\textbf{${'ABCD'[index]}.} ${choices[index]}}`;
    if (layout === 1) return '\\par\\vspace{1mm}\n' + choices.map((choice, index) => `\\textbf{${'ABCD'[index]}.} ${choice}`).join('\\par\\vspace{1mm}\n') + '\n';
    if (layout === 2) return `\\par\\vspace{1mm}\n${cell(0, '0.5')}${cell(1, '0.5')}\\par\\vspace{1.5mm}\n${cell(2, '0.5')}${cell(3, '0.5')}\n`;
    return `\\par\\vspace{1mm}\n${[0, 1, 2, 3].map(index => cell(index, '0.25')).join('')}\n`;
  };
  const statementsTex = (question: SelectedQuestionItem) => () => (question.statements ?? []).length
    ? '\\begin{enumerate}[label=\\textbf{\\alph*)}, leftmargin=20pt, itemsep=0.5mm, topsep=1mm]\n' + question.statements!.map(part => `  \\item ${tex(part.claim || '')}\n`).join('') + '\\end{enumerate}\n' : '';
  const writtenTex = (question: SelectedQuestionItem) => () => (question.statements ?? []).map((part, index) => {
    const label = partLabel(question.statements, index);
    return `\\par\\vspace{1mm}\n${label ? `\\textbf{${label})} ` : ''}${tex(part.claim || '')}\n` + tableTex(partTable(part));
  }).join('');

  let out = `% Đề này chạy bằng pdfLaTeX (mặc định của Overleaf). Hình vẽ nằm sẵn trong mã, không cần tải ảnh kèm.
\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T5]{fontenc}
\\usepackage{lmodern}
\\usepackage{amsmath,amssymb,icomma}
\\usepackage[a4paper,left=15mm,right=15mm,top=18mm,bottom=18mm]{geometry}
\\usepackage{xcolor}
\\usepackage{enumitem}
\\usepackage{longtable}
\\usepackage{graphicx,adjustbox}
\\usepackage{iftex,tikz}
${packages.map(name => `\\usepackage{${name}}\n`).join('')}\\usetikzlibrary{${libraries.join(',')}}
${parts.length ? '% Nét vẽ dùng chung cho các hình\n' + parts[0].preamble.slice(0, shared).join('\n') + '\n' : ''}${figureSizes && '% Cỡ chữ trong hình\n' + figureSizes}
% Kí hiệu gõ thẳng trong chữ
${Object.entries(TEX_UNICODE).map(([char, value]) => `\\DeclareUnicodeCharacter{${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}}{${value && `\\ensuremath{${value}}`}}`).join('\n')}

\\definecolor{primaryColor}{HTML}{${color}}
\\setlength{\\parindent}{0pt}
\\pagestyle{empty}
\\emergencystretch=2em
\\frenchspacing
% Dòng cao quá cỡ (có phân số) chừa khe hở với dòng trên và dòng dưới
\\normallineskip=3pt \\lineskip=\\normallineskip
% Mỗi câu hỏi, mỗi lời giải nằm trọn trên một trang; dài hơn một trang thì được ngắt
\\newsavebox{\\hopcau}
\\newenvironment{cauhoi}{\\par\\setbox\\hopcau=\\vbox\\bgroup}{\\par\\egroup
  \\ifdim\\dimexpr\\ht\\hopcau+\\dp\\hopcau\\relax>0.95\\textheight \\unvbox\\hopcau \\else \\box\\hopcau \\fi\\par\\vspace{4mm}}
% Bảng hướng dẫn chấm: #1 tên câu, #2 các dòng; nằm trọn một trang, dài hơn một trang mới ngắt
\\newcommand\\cotbangcham{|c|p{0.8\\linewidth}|c|}
\\newcommand\\bangcham[2]{\\par{\\renewcommand\\arraystretch{1.25}%
  \\setbox\\hopcau=\\vbox{\\textbf{#1}\\par\\vspace{2mm}\\begin{tabular}{\\cotbangcham}#2\\end{tabular}\\par}%
  \\ifdim\\dimexpr\\ht\\hopcau+\\dp\\hopcau\\relax>0.95\\textheight
    \\textbf{#1}\\par\\nopagebreak\\LTleft=0pt \\LTpre=2mm \\LTpost=0pt \\begin{longtable}{\\cotbangcham}#2\\end{longtable}%
  \\else\\box\\hopcau\\fi}\\par\\vspace{2mm}}

\\begin{document}
`;
  if (config.enableBox) out += `
% ── ĐẦU ĐỀ ──
\\begin{minipage}[t]{0.47\\linewidth}\\centering
\\textbf{${tex(config.headerTitle.toUpperCase())}}\\\\
{\\small\\textbf{${tex(config.schoolName)}}}\\\\
\\textit{(Đề thi có \\pageref{HetDe} trang)}\\\\
\\textbf{Mã đề thi: ${tex(config.examCode)}}
\\end{minipage}\\hfill
\\begin{minipage}[t]{0.5\\linewidth}\\centering
{\\large\\textbf{\\color{primaryColor}${tex(config.examName.toUpperCase())}}}\\\\
\\textbf{MÔN: ${tex(config.subject.toUpperCase())}}\\\\
\\textit{Thời gian làm bài: ${config.duration} phút}\\\\
\\textit{(không kể thời gian phát đề)}
\\end{minipage}
\\par\\vspace{2mm}\\rule{\\linewidth}{1pt}\\par\\vspace{3mm}
`;

  let next = 1;
  for (const { type, title, note, list } of sections) {
    if (config.enableSectionTitles) out += `
% ── ${title.replace(/\s+/g, ' ')} ──
\\begin{minipage}{\\linewidth}
\\textbf{\\color{primaryColor} ${tex(title)}}\\\\
{\\small\\itshape ${tex(formatExamSectionNote(note, list.length))}}
\\end{minipage}\\par\\nopagebreak\\vspace{3mm}
`;
    list.forEach((question, index) => {
      const number = config.enableSectionTitles ? index + 1 : next++;
      const label = `${prefix} ${number}` + (type === 'written' ? ` (${pointText(writtenPoints(question))} điểm)` : '');
      out += questionTex(question, label, type === 'trac_nghiem' ? choicesTex(question) : type === 'dung_sai' ? statementsTex(question)
        : type === 'written' ? writtenTex(question) : () => config.shortAnswerBoxes ? SHORT_ANSWER_BOXES_LATEX : '');
    });
  }
  // Nhãn đếm số trang nằm trong câu cuối, để không trôi sang trang sau.
  const last = out.lastIndexOf('\\end{cauhoi}');
  out = last < 0 ? out + '\n\\label{HetDe}\n' : out.slice(0, last) + '\\label{HetDe}' + out.slice(last);

  if (config.exportAnswerTable && sections.some(section => section.type !== 'written')) {
    out += `\n\\newpage\n{\\centering\\textbf{\\color{primaryColor}\\large BẢNG ĐÁP ÁN THAM KHẢO (MÃ ĐỀ: ${tex(config.examCode)})}\\par}\n\\vspace{3mm}\n`;
    answerTableParts(questions, !config.enableSectionTitles).forEach(({ type, part, label, first, answers }) => {
      const columns = Math.min(type === 'trac_nghiem' ? 10 : 5, answers.length);
      out += `\\textbf{PHẦN ${part}. ${tex(label.toUpperCase())}}\\par\\vspace{2mm}\n\\begin{tabular}{|${'c|'.repeat(columns)}}\n\\hline\n`;
      for (let from = 0; from < answers.length; from += columns) {
        const row = Array.from({ length: columns }, (_, index) => from + index);
        out += row.map(at => at < answers.length ? `\\textbf{${first + at}}` : '').join(' & ') + ' \\\\\n\\hline\n';
        out += row.map(at => at < answers.length ? tex(answers[at] || '-') : '').join(' & ') + ' \\\\\n\\hline\n';
      }
      out += '\\end{tabular}\\par' + (type === 'dung_sai' ? `\\vspace{1.5mm}\n{\\small\\itshape ${TRUE_FALSE_KEY_NOTE}}\\par` : '') + '\\vspace{4mm}\n\n';
    });
  }

  if (config.exportDetailedSolution && sections.length) {
    out += `\n\\newpage\n{\\centering\\textbf{\\color{primaryColor}\\Large HƯỚNG DẪN GIẢI CHI TIẾT}\\par}\n\\rule{\\linewidth}{0.6pt}\\par\\vspace{3mm}\n`
      + (sections.some(({ list }) => list.some(hasAiSolution)) ? `{\\centering\\small\\itshape ${AI_SOLUTIONS_NOTE}\\par}\\vspace{3mm}\n` : '');
    let count = 1;
    for (const { type, title, list } of sections) {
      if (config.enableSectionTitles && sections.length > 1) out += `\n\\textbf{\\color{primaryColor} ${tex(title)}}\\par\\nopagebreak\\vspace{2mm}\n`;
      if (type === 'written') out += `{\\small\\itshape ${MARKING_NOTE}}\\par\\nopagebreak\\vspace{2mm}\n`;
      list.forEach((question, index) => {
        const number = config.enableSectionTitles ? index + 1 : count++;
        const { body, sideImages } = layoutStudySolutionImages(tidySolution(question), question.solutionImages ?? []);
        const rich = mixed(body) + '\n';
        const solution = sideImages.length ? beside(rich, sideImages) : rich;
        if (type === 'written') {
          const rows = markingRows(question.statements).map(row => (row.first && row.label ? `\\textbf{${row.label})}` : '') + ` & ${tex(row.text)}${/\\d?frac/.test(row.text) ? '\\rule[-4.2mm]{0pt}{10.4mm}' : ''} & ${pointText(row.points)} \\\\\n\\hline\n`).join('');
          out += `\n\\bangcham{${prefix} ${number} (${pointText(writtenPoints(question))} điểm). Hướng dẫn chấm}{\\hline\n\\textbf{Ý} & \\textbf{Nội dung} & \\textbf{Điểm} \\\\\n\\hline\n${rows}`
            + ` & \\hfill\\textbf{Tổng} & \\textbf{${pointText(writtenPoints(question))}} \\\\\n\\hline\n}\n`
            + (question.solution || question.solutionImages?.length ? solution : '') + '\\par\\vspace{3mm}\n';
          return;
        }
        const steps = type === 'trac_nghiem' ? question.solutionSteps : question.steps;
        const verdicts = type === 'dung_sai' ? (question.statements ?? []).map(part => `\\textbf{${part.label})} ${part.verdict === true ? 'Đúng' : part.verdict === false ? 'Sai' : '?'}`).join('\\quad ') : '';
        const fallback = (steps ?? []).filter(step => step.title || step.text || step.formula).map(step =>
          (step.title ? `\\textbf{${tex(step.title)}:} ` : '') + tex(step.text || '') + (step.formula ? `\n\\[ ${mathTex(step.formula)} \\]` : '')).join('\\par\n');
        out += `\n\\begin{cauhoi}\n\\textbf{${prefix} ${number}:} ${texLines((question.qText || '').replace(/\[image[^\]]*\]/gi, ''))}\n${tableTex(question.questionTable)}`
          + `\\par\\nopagebreak\\vspace{1mm}{\\centering\\textbf{\\color{blue}Lời giải tham khảo:}\\par}\\nopagebreak\n`
          + (question.solution || !fallback ? solution : fallback + '\n')
          + (type === 'trac_nghiem' && question.correctChoice ? `\\par\\textbf{\\color{green!45!black}$\\Rightarrow$ Đáp án: ${tex(question.correctChoice)}}\n` : '')
          + (verdicts && !question.solution ? `\\par ${verdicts}\n` : '') + '\\end{cauhoi}\n';
      });
    }
  }
  return out + '\n\\end{document}\n';
}

/**
 * Tải file .tex về máy tính người dùng
 */
export function downloadTexFile(texContent: string, fileName = 'de_thi_vat_ly.tex') {
  const blob = new Blob([texContent], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Mở 1 click trên Overleaf (dùng Overleaf POST API)
 */
export function openInOverleaf(texContent: string) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://www.overleaf.com/docs';
  form.target = '_blank';

  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = 'snip';
  input.value = texContent;

  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();
  document.body.removeChild(form);
}


function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function renderStudyImageText(text: string, images: StudyImage[] = [], alt: string) {
  return renderStudyImageParts(studyImageParts(text, images), alt);
}

function renderStudyImageParts(parts: (string | StudyImage)[], alt: string) {
  return parts.map(part => {
    if (typeof part === 'string') return escapeHtml(part);
    const width = normalizeQuestionImageWidth(part.width);
    return `<img class="exam-question-figure" src="${escapeHtml(studyImageSrc(part))}" alt="${alt}"${width === undefined ? '' : ` style="width: ${width}%;"`} />`;
  }).join('');
}

/** Hình chính của câu (kho lưu riêng, ngoài danh sách questionImages). */
const primaryImage = (q: SelectedQuestionItem): StudyImage => ({
  svg: q.imageSvg, url: q.imageUrl, file_id: q.imageTelegramFileId, width: q.imageWidth, layout: q.imageLayout ?? 'auto',
});

function renderStudySolutionText(text: string, images: StudyImage[] = []) {
  const { body, sideImages } = layoutStudySolutionImages(text, images);
  const alt = 'Hình minh họa lời giải';
  const html = renderStudyImageParts(body, alt);
  return sideImages.length ? `<div class="exam-solution-with-image"><div>${html}</div><div>${renderStudyImageParts(sideImages, alt)}</div></div>` : html;
}

function renderQuestionTableHtml(table?: QuestionTableData): string {
  if (!table) return '';
  const cellStyle = 'border: 1px solid #888; padding: 4px 7px; vertical-align: top; white-space: pre-line; overflow-wrap: anywhere;';
  const header = table.headers.map((cell, index) =>
    `<th scope="col" style="${cellStyle}${table.headers.length === 2 && index === 0 ? 'width: 28%;' : ''}">${escapeHtml(cell)}</th>`).join('');
  const rows = table.rows.map(row =>
    `<tr>${row.map(cell => `<td style="${cellStyle}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
  return `<table style="width: 100%; table-layout: fixed; border-collapse: collapse; text-align: left; margin: 8px 0;"><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Bảng hướng dẫn chấm một câu tự luận: Ý, Nội dung, Điểm; hình và ghi chú của lời giải nằm dưới bảng. */
function renderMarkingHtml(question: SelectedQuestionItem): string {
  const rows = markingRows(question.statements).map(row => `<tr>${row.first ? `<td class="exam-marking-part" rowspan="${row.span}">${row.label}</td>` : ''}
    <td>${escapeHtml(row.text)}</td><td class="exam-marking-points">${pointText(row.points)}</td></tr>`).join('');
  return `<table class="exam-marking"><thead><tr><th>Ý</th><th>Nội dung</th><th>Điểm</th></tr></thead><tbody>${rows}
    <tr><td></td><td style="text-align: right;"><b>Tổng</b></td><td class="exam-marking-points"><b>${pointText(writtenPoints(question))}</b></td></tr></tbody></table>
    ${renderStudyImageText(question.solution ?? '', question.solutionImages, 'Hình minh họa hướng dẫn chấm')}`;
}

/** Phông chữ của đề in. Latin Modern dùng file phông thật (đủ chữ có dấu tiếng Việt), gắn trong examPrintDocument. */
export function examFontFamily(mathFont: string) {
  return mathFont === 'Times New Roman' ? "'Times New Roman', serif"
    : mathFont === 'Computer Modern' ? "'KaTeX_Main', 'Computer Modern', serif"
    : "'Latin Modern Roman', 'Times New Roman', serif";
}

/** Trình duyệt được phép xuống dòng ngay sau công thức, làm dấu câu rớt xuống đầu dòng: đưa dấu câu liền sau, ngoặc mở liền trước vào chung khối với công thức. */
function keepPunctuationWithFormulas(content: HTMLElement) {
  for (const formula of content.querySelectorAll('.katex')) {
    const bases = formula.querySelectorAll('.katex-html > .base');
    if (!bases.length || formula.closest('.katex-display')) continue;
    const move = (text: Node | null | undefined, pattern: RegExp, place: (mark: HTMLElement) => void) => {
      const found = text?.nodeType === Node.TEXT_NODE && text.nodeValue!.match(pattern)?.[0];
      if (!found) return;
      const mark = content.ownerDocument.createElement('span');
      mark.className = 'exam-punctuation';
      mark.style.fontFamily = content.style.fontFamily;
      mark.textContent = found;
      text.nodeValue = text.nodeValue!.replace(pattern, '');
      place(mark);
    };
    move(formula.parentNode?.nextSibling, /^[.,;:!?)\]”’"…]+/, mark => bases[bases.length - 1].append(mark));
    move(formula.parentNode?.previousSibling, /[(\[“‘"]+$/, mark => bases[0].prepend(mark));
  }
}

export function renderExamPrintBody(questions: SelectedQuestionItem[], config: ExamStyleConfig) {
  const primaryColor = config.isCustomColor ? config.customColor : config.themeColor;

  const renderQuestionImageHtml = (image: StudyImage, wrap: boolean) => {
    const imageUrl = studyImageSrc(image);
    if (!imageUrl) return '';
    const width = normalizeQuestionImageWidth(image.width);
    if (wrap) {
      const widthStyle = width === undefined ? '' : ` width: calc(min(38%, 260px) * ${width / 100});`;
      return `<img src="${escapeHtml(imageUrl)}" alt="Hình minh họa" style="float: right; max-width: min(38%, 260px); height: auto; margin: 0 0 8px 16px;${widthStyle}" />`;
    }
    const widthStyle = width === undefined ? '' : ` width: ${width}%;`;
    return `<div style="display: flex; justify-content: center; align-items: center; background: transparent;"><img src="${escapeHtml(imageUrl)}" alt="Hình minh họa" style="max-width: 100%; height: auto;${widthStyle}" /></div>`;
  };

  const renderQuestionHeaderPdf = (q: SelectedQuestionItem, qNum: number) => {
    // Câu tự luận ghi điểm ngay sau số câu.
    const label = `<b>${escapeHtml(config.questionPrefix || 'Câu')} ${qNum}${q.type === 'written' ? ` (${pointText(writtenPoints(q))} điểm)` : ''}:</b>`;
    const { primary, extra } = studyQuestionIllustrations<StudyImage>(q.qText || '', primaryImage(q), q.questionImages);
    const inlineImage = /\[image\]/i.test(q.qText || '');
    const sideLayout = primary.layout !== 'bottom';
    const tableHtml = renderQuestionTableHtml(q.questionTable);
    const imgHtml = renderQuestionImageHtml(primary, sideLayout && !inlineImage && !tableHtml);
    const wrapsImage = !!imgHtml && sideLayout && !inlineImage && !tableHtml;

    if (imgHtml && inlineImage) {
      const parts = (q.qText || '').split(/\[image\]/i);
      const before = parts[0] || '';
      const after = parts.slice(1).join('[image]') || '';
      return { wrapsImage, html: `
        <div class="exam-question-text">${label} ${escapeHtml(before)}</div>
        <div style="margin: 10px 0; text-align: center;">${imgHtml}</div>
        <div class="exam-question-text" style="margin-top: 4px;">${renderStudyImageText(after, extra, 'Hình minh họa đề bài')}</div>
        ${q.qFormula ? `<div style="text-align: center; margin: 6px 0;">$$${escapeHtml(q.qFormula)}$$</div>` : ''}
        ${tableHtml}
      ` };
    }

    const sideTable = !!tableHtml && !!imgHtml && sideLayout;
    return { wrapsImage, html: `
      ${wrapsImage ? imgHtml : ''}
      <div class="exam-question-text">${label} ${renderStudyImageText(q.qText || '', extra, 'Hình minh họa đề bài')}</div>
      ${q.qFormula ? `<div style="text-align: center; margin: 6px 0;">$$${escapeHtml(q.qFormula)}$$</div>` : ''}
      ${sideTable ? `<div style="display: grid; grid-template-columns: minmax(0, 1fr) 35%; gap: 16px; align-items: start;">${tableHtml}${imgHtml}</div>` : tableHtml}
      ${imgHtml && !wrapsImage && !sideTable ? `<div style="margin: 8px 0; text-align: center;">${imgHtml}</div>` : ''}
    ` };
  };

  const tracNghiemList = questions.filter(q => q.type === 'trac_nghiem');
  const dungSaiList = questions.filter(q => q.type === 'dung_sai');
  const tuLuanList = questions.filter(q => q.type === 'tu_luan');
  const writtenList = questions.filter(q => q.type === 'written');

  const shortAnswerTitle = config.shortAnswerTitle || config.essayTitle || DEFAULT_EXAM_STYLE.shortAnswerTitle;
  const shortAnswerNote = config.shortAnswerNote || config.essayNote || DEFAULT_EXAM_STYLE.shortAnswerNote;
  const writtenTitle = config.writtenTitle || DEFAULT_EXAM_STYLE.writtenTitle;
  const writtenNote = config.writtenNote || DEFAULT_EXAM_STYLE.writtenNote;
  let nextQuestionNumber = 1;

  let bodyHtml = config.enableBox ? `
    <!-- HEADER ĐỀ THI -->
    <div style="display: flex; justify-content: space-between; border-bottom: 2px solid #222; padding: 3px 0 12px; margin-bottom: 24px;">
      <div style="text-align: center; width: 45%;">
        <div style="font-weight: bold; font-size: 11pt; text-transform: uppercase;">${escapeHtml(config.headerTitle)}</div>
        <div style="font-size: 10.5pt; font-weight: bold;">${escapeHtml(config.schoolName)}</div>
        <div style="margin-top: 4px; font-size: 9.5pt;">Mã đề thi: <b>${escapeHtml(config.examCode)}</b></div>
      </div>
      <div style="text-align: center; width: 50%;">
        <div class="document-title" style="font-weight: bold; font-size: 13pt; text-transform: uppercase; color: ${primaryColor};">${escapeHtml(config.examName)}</div>
        <div style="font-size: 10.5pt;">Môn thi: <b>${escapeHtml(config.subject.toUpperCase())}</b></div>
        <div style="font-size: 10pt; font-style: italic;">Thời gian làm bài: ${config.duration} phút</div>
      </div>
    </div>
  ` : '';

  // PHẦN I: TRẮC NGHIỆM
  if (tracNghiemList.length > 0) {
    if (config.enableSectionTitles) {
      bodyHtml += `
        <div class="exam-part-heading" style="margin: 16px 0 10px 0;">
          <div style="font-weight: bold; font-size: 12pt; color: ${primaryColor};">${escapeHtml(config.choice4Title)}</div>
          <div style="font-size: 10pt; font-style: italic; color: #555;">${escapeHtml(formatExamSectionNote(config.choice4Note, tracNghiemList.length))}</div>
        </div>
      `;
    }

    tracNghiemList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;
      const choices = q.choices || ['', '', '', ''];
      const layout = calculateChoiceLayout(choices);
      const cols = layout === 4 ? '1fr 1fr 1fr 1fr' : layout === 2 ? '1fr 1fr' : '1fr';
      const header = renderQuestionHeaderPdf(q, qNum);
      const choiceLayout = header.wrapsImage ? '' : `display: grid; grid-template-columns: ${cols}; gap: 6px 16px;`;

      bodyHtml += `
        <div class="exam-question" data-question-id="${escapeHtml(q.id)}" style="text-align: justify;">
          ${header.html}
          <div${header.wrapsImage ? ' class="exam-wrapped-choices"' : ''} style="margin-top: 8px; ${choiceLayout}">
            <div><b>A.</b> ${escapeHtml(choices[0] || '')}</div>
            <div><b>B.</b> ${escapeHtml(choices[1] || '')}</div>
            <div><b>C.</b> ${escapeHtml(choices[2] || '')}</div>
            <div><b>D.</b> ${escapeHtml(choices[3] || '')}</div>
          </div>
        </div>
      `;
    });
  }

  // PHẦN II: ĐÚNG / SAI
  if (dungSaiList.length > 0) {
    if (config.enableSectionTitles) {
      bodyHtml += `
        <div class="exam-part-heading" style="margin: 20px 0 10px 0;">
          <div style="font-weight: bold; font-size: 12pt; color: ${primaryColor};">${escapeHtml(config.trueFalseTitle)}</div>
          <div style="font-size: 10pt; font-style: italic; color: #555;">${escapeHtml(formatExamSectionNote(config.trueFalseNote, dungSaiList.length))}</div>
        </div>
      `;
    }

    dungSaiList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;

      bodyHtml += `
        <div class="exam-question" data-question-id="${escapeHtml(q.id)}" style="text-align: justify;">
          ${renderQuestionHeaderPdf(q, qNum).html}
          <div class="exam-statements" style="margin-top: 6px; padding-left: 12px;">
            ${(q.statements || []).map(st => `<div><b>${escapeHtml(st.label)})</b> ${escapeHtml(st.claim || '')}</div>`).join('')}
          </div>
        </div>
      `;
    });
  }

  // PHẦN III: TRẢ LỜI NGẮN
  if (tuLuanList.length > 0) {
    if (config.enableSectionTitles) {
      bodyHtml += `
        <div class="exam-part-heading" style="margin: 20px 0 10px 0;">
          <div style="font-weight: bold; font-size: 12pt; color: ${primaryColor};">${escapeHtml(shortAnswerTitle)}</div>
          <div style="font-size: 10pt; font-style: italic; color: #555;">${escapeHtml(formatExamSectionNote(shortAnswerNote, tuLuanList.length))}</div>
        </div>
      `;
    }

    tuLuanList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;

      bodyHtml += `
        <div class="exam-question" data-question-id="${escapeHtml(q.id)}" style="text-align: justify;">
          ${renderQuestionHeaderPdf(q, qNum).html}
          ${config.shortAnswerBoxes ? SHORT_ANSWER_BOXES_HTML : ''}
        </div>
      `;
    });
  }

  // PHẦN IV: TỰ LUẬN
  if (writtenList.length > 0) {
    if (config.enableSectionTitles) {
      bodyHtml += `
        <div class="exam-part-heading" style="margin: 20px 0 10px 0;">
          <div style="font-weight: bold; font-size: 12pt; color: ${primaryColor};">${escapeHtml(writtenTitle)}</div>
          <div style="font-size: 10pt; font-style: italic; color: #555;">${escapeHtml(formatExamSectionNote(writtenNote, writtenList.length))}</div>
        </div>
      `;
    }

    writtenList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;

      bodyHtml += `
        <div class="exam-question" data-question-id="${escapeHtml(q.id)}" style="text-align: justify;">
          ${renderQuestionHeaderPdf(q, qNum).html}
          <div class="exam-statements" style="margin-top: 6px;">
            ${(q.statements || []).map((part, at) => {
              const partName = partLabel(q.statements, at);
              return `<div>${partName ? `<b>${partName})</b> ` : ''}${escapeHtml(part.claim || '')}${renderQuestionTableHtml(partTable(part))}</div>`;
            }).join('')}
          </div>
        </div>
      `;
    });
  }

  // BẢNG ĐÁP ÁN (NẾU BẬT)
  if (config.exportAnswerTable && (tracNghiemList.length > 0 || dungSaiList.length > 0 || tuLuanList.length > 0)) {
    bodyHtml += `
      <div style="margin-top: 30px; page-break-before: always;">
        <div style="text-align: center; font-weight: bold; font-size: 12pt; color: ${primaryColor}; margin-bottom: 12px;">
          BẢNG ĐÁP ÁN THAM KHẢO (MÃ ĐỀ: ${escapeHtml(config.examCode)})
        </div>
        ${examAnswerTableHtml(questions, { continuous: !config.enableSectionTitles })}
      </div>
    `;
  }

  // LỜI GIẢI CHI TIẾT (NẾU BẬT)
  if (config.exportDetailedSolution) {
    bodyHtml += `
      <div style="margin-top: 30px; page-break-before: always;">
        <div class="document-title" style="text-align: center; font-weight: bold; font-size: 14pt; color: ${primaryColor}; border-bottom: 2px solid ${primaryColor}; padding-bottom: 6px; margin-bottom: 18px;">
          HƯỚNG DẪN GIẢI CHI TIẾT
        </div>
        ${questions.some(hasAiSolution) ? `<p style="text-align: center; font-size: 10pt; font-style: italic; margin: -8px 0 16px;">${AI_SOLUTIONS_NOTE}</p>` : ''}
    `;

    const entries = getSolutionEntries([
      { title: config.choice4Title || DEFAULT_EXAM_STYLE.choice4Title, questions: tracNghiemList },
      { title: config.trueFalseTitle || DEFAULT_EXAM_STYLE.trueFalseTitle, questions: dungSaiList },
      { title: shortAnswerTitle, questions: tuLuanList },
      { title: writtenTitle, questions: writtenList },
    ], config.enableSectionTitles);
    entries.forEach(({ question: q, number: qNum, sectionTitle }) => {
      if (sectionTitle) bodyHtml += `<h3 class="exam-part-heading" style="font-size: 11pt; color: ${primaryColor};">${escapeHtml(sectionTitle)}</h3>`;
      if (q.type === 'written') {
        if (q === writtenList[0]) bodyHtml += '<p class="exam-part-heading" style="font-size: 10pt; font-style: italic; margin: 0 0 8px;">' + MARKING_NOTE + '</p>';
        bodyHtml += `
        <div data-question-id="${escapeHtml(q.id)}" style="margin-bottom: 18px; page-break-inside: avoid;">
          <div style="margin-bottom: 6px; font-weight: bold;">${escapeHtml(config.questionPrefix || 'Câu')} ${qNum} (${pointText(writtenPoints(q))} điểm). Hướng dẫn chấm</div>
          ${renderMarkingHtml(q)}
        </div>`;
        return;
      }
      bodyHtml += `
        <div data-question-id="${escapeHtml(q.id)}" style="margin-bottom: 18px; page-break-inside: avoid;">
          <div class="exam-question-text" style="margin-bottom: 6px;"><b>${escapeHtml(config.questionPrefix || 'Câu')} ${qNum}:</b> ${renderStudyImageText(q.qText || '', [primaryImage(q), ...(q.questionImages ?? [])], 'Hình minh họa đề bài')}</div>
          ${renderQuestionTableHtml(q.questionTable)}
          <div style="text-align: center; color: #0000ff; font-weight: bold; margin: 6px 0 8px 0;">Lời giải tham khảo:</div>
          <div style="padding-left: 12px; font-size: 11pt; text-align: justify; text-justify: inter-word;">
            ${q.solution ? `
              <div style="margin-bottom: 6px; white-space: pre-wrap;">${renderStudySolutionText(tidySolution(q), q.solutionImages)}</div>
            ` : (q.solutionSteps || q.steps || []).map(s => `
              <div style="margin-bottom: 6px;">
                ${s.title ? `<b>${escapeHtml(s.title)}:</b> ` : ''}${escapeHtml(s.text || '')}
                ${s.formula ? `<div style="text-align: center; margin: 4px 0;">$$${escapeHtml(s.formula)}$$</div>` : ''}
              </div>
            `).join('')}
            ${q.solution ? '' : renderStudyImageText('', q.solutionImages, 'Hình minh họa lời giải')}
            ${q.correctChoice ? `<div style="font-weight: bold; color: #2e7d32; margin-top: 4px;">➔ Đáp án: ${escapeHtml(q.correctChoice)}</div>` : ''}
          </div>
        </div>
      `;
    });

    bodyHtml += `</div>`;
  }

  const watermark = config.enableWatermark && config.watermarkText.trim()
    ? `<div class="exam-watermark" aria-hidden="true">${escapeHtml(config.watermarkText)}</div>` : '';
  const template = document.createElement('template');
  template.innerHTML = watermark;
  const content = template.content.ownerDocument.createElement('main');
  content.style.fontFamily = examFontFamily(config.mathFont);
  if (content.style.fontFamily.includes('Latin Modern')) content.className = 'exam-latin-modern';
  content.style.setProperty('--math-color', config.mathColor);
  content.innerHTML = bodyHtml;
  renderMathInElement(content, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
      { left: '\\[', right: '\\]', display: true },
    ],
    throwOnError: false,
  });
  keepPunctuationWithFormulas(content);
  template.content.append(content);
  return template.innerHTML;
}

export function examPrintDocument(body = '', title = 'Xem trước đề thi') {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(title)}</title>
  <style>
    ${katexStyles}
    ${latinModernStyles}
    /* Ô lề để trống: trình duyệt thôi tự in ngày giờ, tên trang và địa chỉ web quanh tờ đề. */
    @page { size: A4; margin: 18mm 15mm 18mm 15mm; @top-left { content: ''; } @top-right { content: ''; } @bottom-left { content: ''; } @bottom-right { content: ''; } }
    * { box-sizing: border-box; }
    body { margin: 0; color: #000; font: 12pt/1.21 serif; }
    b, strong { font-weight: 600; }
    .katex { font-size: 1em; color: var(--math-color); }
    .katex-display { margin: 6px 0; }
    /* Dòng khít nên phân số cần một khe hở với chữ của dòng trên. */
    .katex .base:has(.mfrac, .delimsizing) > .strut { margin-top: .16em; }
    .exam-punctuation { color: #000; }
    .exam-question { display: flow-root; margin-bottom: 14px; break-inside: avoid; }
    .exam-question-text { white-space: pre-line; text-align: justify; text-justify: inter-word; }
    /* Chừa chỗ cho dấu của chữ hoa (Ể, Ẳ) cao hơn dòng: không có thì dòng ở đầu trang bị cắt mất dấu, hoặc in lem dấu lên cuối trang trước. */
    .exam-part-heading, [data-question-id] { padding-top: .15em; }
    .exam-part-heading { break-inside: avoid; break-after: avoid; }
    .exam-question-figure { display: block; max-width: 100%; max-height: 85mm; object-fit: contain; margin: 8px auto; }
    .exam-solution-with-image { display: grid; grid-template-columns: minmax(0, 1fr) 38%; gap: 12px; align-items: start; }
    .exam-statements > div + div { margin-top: 4px; }
    .exam-marking { width: calc(100% - 1px); table-layout: fixed; border-collapse: collapse; font-size: 11pt; }
    .exam-marking th, .exam-marking td { border: 1px solid #555; padding: 4px 7px; vertical-align: top; white-space: pre-line; overflow-wrap: anywhere; }
    .exam-marking th { background: #f5f5f5; }
    .exam-marking tr { break-inside: avoid; }
    .exam-marking th:first-child { width: 9%; }
    .exam-marking th:last-child { width: 11%; }
    .exam-marking .exam-marking-part, .exam-marking .exam-marking-points { text-align: center; vertical-align: middle; }
    .exam-marking .exam-marking-part { font-weight: 600; }
    .exam-wrapped-choices > div + div { margin-top: 6px; }
    .exam-answer-boxes { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-weight: 600; }
    .exam-answer-boxes span { display: flex; }
    .exam-answer-boxes i { display: block; width: 8mm; height: 8mm; border: 1px solid #1a1a1a; }
    .exam-answer-boxes i + i { border-left: 0; }
    .exam-watermark {
      position: fixed; z-index: -1; inset: 45% 5% auto;
      transform: rotate(-30deg); text-align: center;
      font: bold 36pt serif; color: rgba(0,0,0,.13); overflow-wrap: anywhere;
    }
    @media screen {
      body { width: 210mm; min-height: 297mm; padding: 18mm 15mm; }
      .exam-watermark { position: absolute; top: 125mm; }
    }
  </style>
</head>
<body>${body}</body>
</html>`;
}

export function printExamDirectlyToPdf(questions: SelectedQuestionItem[], config: ExamStyleConfig) {
  printExamHtml(renderExamPrintBody(questions, config), config.examName + ' - Mã đề ' + config.examCode);
}

/** Một mã đề (câu đã trộn) để in liền nhiều mã trong một file. */
export interface ExamPrintVariant { code: string; questions: SelectedQuestionItem[] }

/** Thân trang in nhiều mã đề: mỗi mã sang trang mới; bảng đáp án riêng từng mã được thay bằng `sheet` ở cuối. */
export function renderExamVariantsBody(variants: readonly ExamPrintVariant[], config: ExamStyleConfig, sheet = '') {
  return variants.map((variant, index) => `<section class="exam-variant"${index ? ' style="page-break-before: always;"' : ''}>`
    + renderExamPrintBody(variant.questions, { ...config, examCode: variant.code, exportAnswerTable: false }) + '</section>').join('') + sheet;
}

export function printExamVariantsToPdf(variants: readonly ExamPrintVariant[], config: ExamStyleConfig, sheet = '') {
  printExamHtml(renderExamVariantsBody(variants, config, sheet), config.examName + ' - ' + variants.length + ' mã đề');
}

/** In riêng một mã đề (file PDF của mã đó, không kèm bảng đáp án); cùng cách dựng và in như đề gốc nên chữ, công thức giữ nét. */
export function printExamVariantToPdf(variant: ExamPrintVariant, config: ExamStyleConfig) {
  printExamHtml(renderExamPrintBody(variant.questions, { ...config, examCode: variant.code, exportAnswerTable: false }),
    config.examName + ' - Mã đề ' + variant.code);
}

/** In riêng bảng đáp án và bảng đối chiếu các mã đề (file giáo viên giữ, tách khỏi đề phát cho học sinh). */
export function printExamAnswerSheetToPdf(sheet: string, config: ExamStyleConfig) {
  printExamHtml(sheet, config.examName + ' - Bảng đáp án các mã đề');
}

function printExamHtml(body: string, title: string) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép mở cửa sổ để xuất PDF.');
    return;
  }

  const printDocument = printWindow.document;
  printDocument.open();
  printWindow.addEventListener('load', async () => {
    await printDocument.fonts.ready;
    printWindow.print();
  }, { once: true });
  printDocument.write(examPrintDocument(body, title));
  printDocument.close();
}
