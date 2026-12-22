// src/services/examLatexService.ts
// Engine sinh mã LaTeX chuẩn TeX/Overleaf & xử lý xuất bản đề thi
import renderMathInElement from 'katex/contrib/auto-render';
import katexStyles from 'katex/dist/katex.min.css?inline';
import latinModernStyles from '../fonts/latin-modern/latin-modern.css?inline';
import { normalizeQuestionImageWidth } from '../utils/questionImage';
import type { QuestionTableData } from '../utils/questionTable';
import { answerTableParts, examAnswerTableHtml } from '../utils/examShuffle';
import { markingRows, partLabel, partTable, pointText, writtenPoints } from '../utils/writtenQuestion';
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
const SHORT_ANSWER_BOXES_LATEX = '\\par\\vspace{1.5mm}\\noindent\\textbf{Đáp án:}\\ \\begin{tabular}{|' + 'p{5mm}|'.repeat(SHORT_ANSWER_BOX_COUNT)
  + '}\\hline\\rule{0pt}{6mm}' + '&'.repeat(SHORT_ANSWER_BOX_COUNT - 1) + '\\\\\\hline\\end{tabular}\n';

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

/** Chữ thường được thoát ký tự đặc biệt của LaTeX, công thức trong $…$ giữ nguyên. */
const latexText = (cell: string) => cell
    .split(/(\$(?:\\.|[^$\\])+\$|\\\([\s\S]*?\\\))/g)
    .map((part, index) => index % 2 ? part : part.replace(/[\\{}%&#_$^~\r\n]/g, char => {
      switch (char) {
        case '\\': return '\\textbackslash{}';
        case '^': return '\\textasciicircum{}';
        case '~': return '\\textasciitilde{}';
        case '\r': return '';
        case '\n': return ' ';
        default: return '\\' + char;
      }
    })).join('');

function renderQuestionTableLatex(table?: QuestionTableData): string {
  if (!table) return '';
  const header = table.headers.map(cell => '\\textbf{' + latexText(cell) + '}').join(' & ');
  const rows = [header, ...table.rows.map(row => row.map(latexText).join(' & '))];
  const columnCount = table.headers.length;
  const columns = columnCount === 2 ? '|p{0.24\\linewidth}|p{0.66\\linewidth}|'
    : '|p{\\dimexpr\\linewidth/' + columnCount + '-2\\tabcolsep-2\\arrayrulewidth\\relax}|'
      + ('p{\\dimexpr\\linewidth/' + columnCount + '-2\\tabcolsep-\\arrayrulewidth\\relax}|').repeat(columnCount - 1);
  return '\n\\par\\smallskip\\noindent\\begin{tabular}{' + columns + '}\n\\hline\n'
    + rows.join(' \\\\\n\\hline\n') + ' \\\\\n\\hline\n\\end{tabular}\\par\\smallskip\n';
}

/** Bảng hướng dẫn chấm một câu tự luận: Ý, Nội dung, Điểm. */
function renderMarkingLatex(question: SelectedQuestionItem): string {
  const rows = markingRows(question.statements).map(row =>
    (row.first && row.label ? '\\textbf{' + row.label + ')}' : '') + ' & ' + latexText(row.text) + ' & ' + pointText(row.points) + ' \\\\\n\\hline\n');
  return '\\par\\smallskip\\noindent\\begin{longtable}{|c|p{0.78\\linewidth}|c|}\n\\hline\n\\textbf{Ý} & \\textbf{Nội dung} & \\textbf{Điểm} \\\\\n\\hline\n'
    + rows.join('') + ' & \\textbf{Tổng} & \\textbf{' + pointText(writtenPoints(question)) + '} \\\\\n\\hline\n\\end{longtable}\n';
}

/** Sinh mã nguồn LaTeX hoàn chỉnh từ danh sách câu hỏi và cấu hình giao diện. */
export function generateExamLatex(questions: SelectedQuestionItem[], config: ExamStyleConfig): string {
  const primaryColorHex = (config.isCustomColor ? config.customColor : config.themeColor).replace('#', '');

  // Lọc câu theo từng phần
  const tracNghiemList = questions.filter(q => q.type === 'trac_nghiem');
  const dungSaiList = questions.filter(q => q.type === 'dung_sai');
  const tuLuanList = questions.filter(q => q.type === 'tu_luan');
  const writtenList = questions.filter(q => q.type === 'written');

  const shortAnswerTitle = config.shortAnswerTitle || config.essayTitle || DEFAULT_EXAM_STYLE.shortAnswerTitle;
  const shortAnswerNote = config.shortAnswerNote || config.essayNote || DEFAULT_EXAM_STYLE.shortAnswerNote;
  const writtenTitle = config.writtenTitle || DEFAULT_EXAM_STYLE.writtenTitle;
  const writtenNote = config.writtenNote || DEFAULT_EXAM_STYLE.writtenNote;
  let nextQuestionNumber = 1;

  // 1. Header template
  let out = `\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T5]{fontenc}
\\usepackage{amsmath,amssymb}
\\usepackage[a4paper,left=18mm,right=18mm,top=22mm,bottom=22mm]{geometry}
\\usepackage{xcolor}
\\usepackage{lastpage}
\\usepackage{enumitem}
\\usepackage{tikz}
\\usepackage{graphicx}
\\usepackage{longtable}

% Màu chủ đạo
\\definecolor{primaryColor}{HTML}{${primaryColorHex}}

\\pagestyle{empty}

\\begin{document}
`;

  // 2. Khung tiêu đề đề thi (Box & Content)
  if (config.enableBox) {
    out += `
% ── KHUNG TIÊU ĐỀ ĐỀ THI ──
\\begin{center}
\\noindent\\begin{tabular*}{\\textwidth}{@{\\extracolsep{\\fill}} p{0.48\\textwidth} p{0.48\\textwidth}}
\\centering \\textbf{${config.headerTitle.toUpperCase()}} & \\centering \\textbf{${config.examName.toUpperCase()}} \\\\
\\centering \\textbf{${config.schoolName}} & \\centering \\textbf{MÔN: ${config.subject.toUpperCase()}} \\\\
\\centering \\textit{(Đề thi có \\pageref{LastPage} trang)} & \\centering \\textit{Thời gian làm bài: ${config.duration} phút} \\\\
\\centering \\textbf{Mã đề thi: ${config.examCode}} & \\centering \\textit{(không kể thời gian phát đề)}
\\end{tabular*}
\\vspace{2mm}
\\noindent\\rule{\\textwidth}{1pt}
\\end{center}
\\vspace{3mm}
`;
  }

  // 3. PHẦN I: Trắc nghiệm 4 phương án
  if (tracNghiemList.length > 0) {
    if (config.enableSectionTitles) {
      out += `
\\vspace{2mm}
\\noindent\\textbf{\\color{primaryColor} ${config.choice4Title}}\\\\
\\textit{${formatExamSectionNote(config.choice4Note, tracNghiemList.length)}}
\\vspace{3mm}
`;
    }

    tracNghiemList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;
      const prefix = config.questionPrefix || 'Câu';
      out += `\n\\noindent \\textbf{${prefix} ${qNum}:} ${q.qText || ''}\n`;
      if (q.qFormula) {
        out += `\\[ ${q.qFormula} \\]\n`;
      }

      out += renderQuestionTableLatex(q.questionTable);
      const choices = q.choices || ['', '', '', ''];
      const cA = choices[0] || '';
      const cB = choices[1] || '';
      const cC = choices[2] || '';
      const cD = choices[3] || '';

      const layout = calculateChoiceLayout(choices);

      if (layout === 4) {
        // 1 dòng 4 cột
        out += `\\vspace{1mm}\n\\noindent\\makebox[0.24\\textwidth][l]{\\textbf{A.} ${cA}}\\makebox[0.24\\textwidth][l]{\\textbf{B.} ${cB}}\\makebox[0.24\\textwidth][l]{\\textbf{C.} ${cC}}\\makebox[0.24\\textwidth][l]{\\textbf{D.} ${cD}}\n\\vspace{2mm}\n`;
      } else if (layout === 2) {
        // 2 dòng, mỗi dòng 2 cột
        out += `\\vspace{1mm}\n\\noindent\\makebox[0.48\\textwidth][l]{\\textbf{A.} ${cA}}\\makebox[0.48\\textwidth][l]{\\textbf{B.} ${cB}}\\\\[1.5mm]\n\\noindent\\makebox[0.48\\textwidth][l]{\\textbf{C.} ${cC}}\\makebox[0.48\\textwidth][l]{\\textbf{D.} ${cD}}\n\\vspace{2mm}\n`;
      } else {
        // 4 dòng, mỗi đáp án 1 dòng
        out += `\\begin{enumerate}[label=\\textbf{\\Alph*.}, leftmargin=20pt, itemsep=1.5mm]\n  \\item ${cA}\n  \\item ${cB}\n  \\item ${cC}\n  \\item ${cD}\n\\end{enumerate}\n\\vspace{2mm}\n`;
      }
    });
  }

  // 4. PHẦN II: Trắc nghiệm Đúng / Sai
  if (dungSaiList.length > 0) {
    if (config.enableSectionTitles) {
      out += `
\\vspace{4mm}
\\noindent\\textbf{\\color{primaryColor} ${config.trueFalseTitle}}\\\\
\\textit{${formatExamSectionNote(config.trueFalseNote, dungSaiList.length)}}
\\vspace{3mm}
`;
    }

    dungSaiList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;
      const prefix = config.questionPrefix || 'Câu';
      out += `\n\\noindent \\textbf{${prefix} ${qNum}:} ${q.qText || ''}\n`;
      if (q.qFormula) {
        out += `\\[ ${q.qFormula} \\]\n`;
      }

      out += renderQuestionTableLatex(q.questionTable);
      if (q.statements && q.statements.length > 0) {
        out += `\\begin{enumerate}[label=\\textbf{\\alph*)}, leftmargin=20pt, itemsep=1.5mm]\n`;
        q.statements.forEach((st) => {
          out += `  \\item ${st.claim || ''}\n`;
        });
        out += `\\end{enumerate}\n\\vspace{2mm}\n`;
      }
    });
  }

  // 5. PHẦN III: Trả lời ngắn
  if (tuLuanList.length > 0) {
    if (config.enableSectionTitles) {
      out += `
\\vspace{4mm}
\\noindent\\textbf{\\color{primaryColor} ${shortAnswerTitle}}\\\\
\\textit{${formatExamSectionNote(shortAnswerNote, tuLuanList.length)}}
\\vspace{3mm}
`;
    }

    tuLuanList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;
      const prefix = config.questionPrefix || 'Câu';
      out += `\n\\noindent \\textbf{${prefix} ${qNum}:} ${q.qText || ''}\n`;
      if (q.qFormula) {
        out += `\\[ ${q.qFormula} \\]\n`;
      }
      out += renderQuestionTableLatex(q.questionTable);
      if (config.shortAnswerBoxes) out += SHORT_ANSWER_BOXES_LATEX;
      out += `\\vspace{3mm}\n`;
    });
  }

  // 5b. PHẦN IV: Tự luận
  if (writtenList.length > 0) {
    if (config.enableSectionTitles) {
      out += `
\\vspace{4mm}
\\noindent\\textbf{\\color{primaryColor} ${writtenTitle}}\\\\
\\textit{${formatExamSectionNote(writtenNote, writtenList.length)}}
\\vspace{3mm}
`;
    }

    writtenList.forEach((q, index) => {
      const qNum = config.enableSectionTitles ? index + 1 : nextQuestionNumber++;
      out += `\n\\noindent \\textbf{${config.questionPrefix || 'Câu'} ${qNum} (${pointText(writtenPoints(q))} điểm):} ${latexText(q.qText || '')}\n`;
      if (q.qFormula) out += `\\[ ${q.qFormula} \\]\n`;
      out += renderQuestionTableLatex(q.questionTable);
      (q.statements ?? []).forEach((part, at) => {
        const label = partLabel(q.statements, at);
        out += `\\par\\smallskip\\noindent ${label ? `\\textbf{${label})} ` : ''}${latexText(part.claim || '')}\n` + renderQuestionTableLatex(partTable(part));
      });
      out += `\\vspace{3mm}\n`;
    });
  }

  // 6. BẢNG ĐÁP ÁN (NẾU BẬT)
  if (config.exportAnswerTable && (tracNghiemList.length > 0 || dungSaiList.length > 0 || tuLuanList.length > 0)) {
    out += `
\\newpage
\\begin{center}
\\textbf{\\color{primaryColor}\\large BẢNG ĐÁP ÁN THAM KHẢO (MÃ ĐỀ: ${config.examCode})}
\\end{center}
\\vspace{2mm}
`;

    answerTableParts(questions, !config.enableSectionTitles).forEach(({ type, part, label, first, answers }) => {
      const columns = type === 'trac_nghiem' ? 10 : 5;
      out += `\\noindent\\textbf{PHẦN ${part}. ${label.toUpperCase()}}\\\\[2mm]\n`;
      out += `\\noindent\\begin{tabular}{|${'c|'.repeat(columns)}}\n\\hline\n`;
      for (let from = 0; from < answers.length; from += columns) {
        const row = Array.from({ length: columns }, (_, index) => from + index);
        // Số câu, rồi đáp án; ô thừa ở hàng cuối để trống
        out += row.map(at => at < answers.length ? `\\textbf{${first + at}}` : '').join(' & ') + ' \\\\\n\\hline\n';
        out += row.map(at => at < answers.length ? `\\textbf{${latexText((answers[at] || '-').replace(/−/g, '-'))}}` : '').join(' & ') + ' \\\\\n\\hline\n';
      }
      out += `\\end{tabular}\n\\vspace{4mm}\n\n`;
    });
  }

  // 7. LỜI GIẢI CHI TIẾT (NẾU BẬT)
  if (config.exportDetailedSolution) {
    out += `
\\vspace{5mm}
\\begin{center}
\\noindent\\rule{\\textwidth}{1pt}\\\\[2mm]
\\textbf{\\color{primaryColor}\\Large HƯỚNG DẪN GIẢI CHI TIẾT}
\\end{center}
\\vspace{3mm}
`;

    const entries = getSolutionEntries([
      { title: config.choice4Title || DEFAULT_EXAM_STYLE.choice4Title, questions: tracNghiemList },
      { title: config.trueFalseTitle || DEFAULT_EXAM_STYLE.trueFalseTitle, questions: dungSaiList },
      { title: shortAnswerTitle, questions: tuLuanList },
      { title: writtenTitle, questions: writtenList },
    ], config.enableSectionTitles);
    entries.forEach(({ question: q, number: qNum, sectionTitle }) => {
      if (sectionTitle) out += `\n\\noindent\\textbf{\\color{primaryColor} ${sectionTitle}}\\par\n`;
      const prefix = config.questionPrefix || 'Câu';
      if (q.type === 'written') {
        out += `\n\\noindent \\textbf{${prefix} ${qNum} (${pointText(writtenPoints(q))} điểm). Hướng dẫn chấm}\n` + renderMarkingLatex(q);
        if (q.solution) out += `\\noindent ${latexText(q.solution)}\\\\[2mm]\n`;
        return;
      }
      out += `\n\\noindent \\textbf{${prefix} ${qNum}:} ${q.qText || ''}\n`;
      out += renderQuestionTableLatex(q.questionTable);
      out += `\n\\begin{center}\\textbf{\\color{blue} Lời giải:}\\end{center}\n`;

      if (q.solution) {
        out += `\\noindent ${q.solution}\\\\[2mm]
`;
        if (q.type === 'trac_nghiem' && q.correctChoice) {
          out += `\\noindent $\\Rightarrow$ \\textbf{Chọn đáp án ${q.correctChoice}.}\\\\[2mm]
`;
        }
      } else if (q.type === 'trac_nghiem' && q.solutionSteps && q.solutionSteps.length > 0) {
        out += `\\begin{itemize}[leftmargin=15pt, itemsep=1mm]\n`;
        q.solutionSteps.forEach((s) => {
          if (s.title || s.text || s.formula) {
            out += `  \\item ${s.title ? `\\textbf{${s.title}:} ` : ''}${s.text || ''}`;
            if (s.formula) out += `\n  \\[ ${s.formula} \\]`;
            out += `\n`;
          }
        });
        out += `\\end{itemize}\n`;
        if (q.correctChoice) {
          out += `\\noindent $\\Rightarrow$ \\textbf{Chọn đáp án ${q.correctChoice}.}\\\\[2mm]\n`;
        }
      } else if (q.type === 'dung_sai' && q.statements) {
        out += `\\begin{itemize}[leftmargin=15pt, itemsep=1.5mm]\n`;
        q.statements.forEach((st) => {
          const vStr = st.verdict === true ? '\\textbf{\\color{green!60!black}ĐÚNG}' : st.verdict === false ? '\\textbf{\\color{red!70!black}SAI}' : '';
          out += `  \\item Ý \\textbf{${st.label})}: ${st.claim || ''} $\\rightarrow$ ${vStr}\n`;
        });
        out += `\\end{itemize}\\\\[2mm]\n`;
      } else if (q.type === 'tu_luan' && q.steps && q.steps.length > 0) {
        out += `\\begin{itemize}[leftmargin=15pt, itemsep=1mm]\n`;
        q.steps.forEach((s) => {
          if (s.title || s.text || s.formula) {
            out += `  \\item ${s.title ? `\\textbf{${s.title}:} ` : ''}${s.text || ''}`;
            if (s.formula) out += `\n  \\[ ${s.formula} \\]`;
            out += `\n`;
          }
        });
        out += `\\end{itemize}\\\\[2mm]\n`;
      }
    });
  }

  out += `\n\\end{document}\n`;
  return out;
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
    const { primary, extra } = studyQuestionIllustrations<StudyImage>(q.qText || '', {
      svg: q.imageSvg, url: q.imageUrl, file_id: q.imageTelegramFileId, width: q.imageWidth, layout: q.imageLayout ?? 'auto',
    }, q.questionImages);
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
    <div style="display: flex; justify-content: space-between; border-bottom: 2px solid #222; padding-bottom: 12px; margin-bottom: 24px;">
      <div style="text-align: center; width: 45%;">
        <div style="font-weight: bold; font-size: 11pt; text-transform: uppercase;">${escapeHtml(config.headerTitle)}</div>
        <div style="font-size: 10.5pt; font-weight: bold;">${escapeHtml(config.schoolName)}</div>
        <div style="margin-top: 4px; font-size: 9.5pt;">Mã đề thi: <b>${escapeHtml(config.examCode)}</b></div>
      </div>
      <div style="text-align: center; width: 50%;">
        <div style="font-weight: bold; font-size: 13pt; text-transform: uppercase; color: ${primaryColor};">${escapeHtml(config.examName)}</div>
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
        <div style="text-align: center; font-weight: bold; font-size: 14pt; color: ${primaryColor}; border-bottom: 2px solid ${primaryColor}; padding-bottom: 6px; margin-bottom: 18px;">
          HƯỚNG DẪN GIẢI CHI TIẾT
        </div>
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
        if (q === writtenList[0]) bodyHtml += '<p class="exam-part-heading" style="font-size: 10pt; font-style: italic; margin: 0 0 8px;">Học sinh làm theo cách khác mà đúng vẫn được đủ điểm của ý đó.</p>';
        bodyHtml += `
        <div data-question-id="${escapeHtml(q.id)}" style="margin-bottom: 18px; page-break-inside: avoid;">
          <div style="margin-bottom: 6px; font-weight: bold;">${escapeHtml(config.questionPrefix || 'Câu')} ${qNum} (${pointText(writtenPoints(q))} điểm). Hướng dẫn chấm</div>
          ${renderMarkingHtml(q)}
        </div>`;
        return;
      }
      bodyHtml += `
        <div data-question-id="${escapeHtml(q.id)}" style="margin-bottom: 18px; page-break-inside: avoid;">
          <div class="exam-question-text" style="margin-bottom: 6px;"><b>${escapeHtml(config.questionPrefix || 'Câu')} ${qNum}:</b> ${renderStudyImageText(q.qText || '', q.questionImages, 'Hình minh họa đề bài')}</div>
          ${renderQuestionTableHtml(q.questionTable)}
          <div style="text-align: center; color: #0000ff; font-weight: bold; margin: 6px 0 8px 0;">Lời giải:</div>
          <div style="padding-left: 12px; font-size: 11pt; text-align: justify; text-justify: inter-word;">
            ${q.solution ? `
              <div style="margin-bottom: 6px; white-space: pre-wrap; line-height: 1.45;">${renderStudySolutionText(q.solution, q.solutionImages)}</div>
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
    @page { size: A4; margin: 18mm 15mm 18mm 15mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #1a1a1a; font: 12pt/1.4 serif; }
    b, strong { font-weight: 600; }
    .katex { font-size: 1em; color: var(--math-color); }
    .katex-display { margin: 6px 0; }
    .exam-question { display: flow-root; margin-bottom: 16px; break-inside: avoid; }
    .exam-question-text { white-space: pre-line; text-align: justify; text-justify: inter-word; line-height: 1.45; color: #1a1a1a; }
    /* Chừa chỗ cho dấu của chữ hoa (Ầ, Ắ): không có thì tiêu đề ở đầu trang in lem dấu lên cuối trang trước. */
    .exam-part-heading { padding-top: 2px; break-inside: avoid; break-after: avoid; }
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
