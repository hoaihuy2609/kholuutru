import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM_STYLE, generateExamLatex, type SelectedQuestionItem } from '../services/examLatexService';

const question = (patch: Partial<SelectedQuestionItem>): SelectedQuestionItem =>
    ({ id: 'a', questionNo: 'Câu 1', qText: 'Chọn đáp án đúng.', type: 'trac_nghiem', choices: ['1', '2', '3', '4'], correctChoice: 'A', ...patch });
const tex = (patch: Partial<SelectedQuestionItem>, config = {}) => generateExamLatex([question(patch)], { ...DEFAULT_EXAM_STYLE, ...config });
const figure = (body: string, own = '') => `\\documentclass[11pt,border=3pt]{standalone}
\\usepackage{iftex,amsmath,amssymb,tikz}
\\ifPDFTeX\\usepackage[utf8]{inputenc}\\IfFileExists{t5enc.def}{\\usepackage[T5]{fontenc}}{}\\fi
\\usetikzlibrary{arrows.meta,calc}
\\tikzset{luc/.style={red},
  vat/.style={blue}}
${own}\\begin{document}
\\begin{tikzpicture}${body}\\end{tikzpicture}
\\end{document}`;

describe('LaTeX source of an exam', () => {
    it('escapes what LaTeX would choke on in the header and the questions, and leaves formulas alone', () => {
        const out = tex({ qText: 'Giảm 50% & còn $\\frac{1}{2}$ m_1.', choices: ['50%', 'a & b', '$2\\%$', '4'], solution: 'Còn 50% nên chọn A.' },
            { headerTitle: 'SỞ GD&ĐT AN GIANG', schoolName: 'THPT A & B' });
        for (const text of ['SỞ GD\\&ĐT AN GIANG', 'THPT A \\& B', 'Giảm 50\\% \\& còn $\\frac{1}{2}$ m\\_1.', '\\textbf{A.} 50\\%', 'a \\& b', '$2\\%$', 'Còn 50\\% nên']) expect(out).toContain(text);
        const body = out.slice(out.indexOf('\\begin{document}')).split('\n').filter(line => !line.startsWith('%'));
        for (const line of body) expect(line).not.toMatch(/(^|[^\\])%/);
    });

    it('declares the minus sign and other symbols typed as text', () => {
        const out = tex({ qText: 'Công bằng −5 J, H₂O.' });
        for (const text of ['\\DeclareUnicodeCharacter{2212}{\\ensuremath{-}}', '\\DeclareUnicodeCharacter{2248}{\\ensuremath{\\approx}}', '\\DeclareUnicodeCharacter{2082}{\\ensuremath{{}_{2}}}', '\\DeclareUnicodeCharacter{200B}{}']) expect(out).toContain(text);
    });

    it('puts Vietnamese letters inside formulas in \\text', () => {
        expect(tex({ qText: 'Tính $W_đ$ và $\\mathrm{đh}$, $\\text{động}$.' })).toContain('Tính $W_{\\text{đ}}$ và $\\text{đh}$, $\\text{động}$.');
    });

    it('draws the figures from their TikZ source, sharing the declarations they have in common', () => {
        const out = generateExamLatex([question({ tikzCode: figure('\\draw (0,0)--(1,1);') }),
            question({ id: 'b', tikzCode: figure('\\draw (0,0)--(2,2);', '\\newcommand\\xe{x}\n'), imageLayout: 'bottom', imageWidth: 60 })], DEFAULT_EXAM_STYLE);
        expect(out.match(/\\documentclass/g)).toHaveLength(1);
        expect(out.match(/\\tikzset\{luc/g)).toHaveLength(1);
        expect(out).toContain('\\usetikzlibrary{arrows.meta,calc}');
        expect(out).toContain('\\begin{adjustbox}{max width=\\linewidth}\n\\begin{tikzpicture}\\draw (0,0)--(1,1);');
        expect(out).toContain('{\\cochuhinhmuoimot\n\\newcommand\\xe{x}\n\\begin{adjustbox}{width=0.6\\linewidth}');
        expect(out.indexOf('\\newcommand\\xe')).toBeGreaterThan(out.indexOf('\\begin{document}'));
    });

    it('marks the place of a picture that has no TikZ source', () => {
        expect(tex({ imageUrl: 'https://example.com/a.png' })).toContain('Chèn hình của câu này vào đây');
        expect(tex({})).not.toContain('Chèn hình');
    });

    it('starts the choices on their own line and counts the pages of the exam only', () => {
        const out = tex({});
        expect(out).toContain('Chọn đáp án đúng.\n\\par\\vspace{1mm}\n\\parbox[t]{0.25\\linewidth}{\\textbf{A.} 1}');
        expect(out.indexOf('\\label{HetDe}')).toBeLessThan(out.indexOf('BẢNG ĐÁP ÁN'));
        expect(out).toContain('\\pageref{HetDe} trang');
    });

    it('sets the text of a figure in the size it was drawn for, not in the size of the exam', () => {
        const out = generateExamLatex([question({ tikzCode: figure('\\node {a};') }), question({ id: 'b', tikzCode: '\\begin{tikzpicture}\\node {b};\\end{tikzpicture}' })], DEFAULT_EXAM_STYLE);
        expect(out).toContain('\\newcommand\\cochuhinhmuoimot{\\renewcommand\\normalsize{\\fontsize{10.95}{13.6}\\selectfont}');
        expect(out).toContain('\\newcommand\\cochuhinhmuoi{\\renewcommand\\normalsize{\\fontsize{10}{12}\\selectfont}');
        expect(out).toMatch(/\{\\cochuhinhmuoimot\n(?:(?!cochuhinh)[\s\S])*\\node \{a\}/);
        expect(out).toMatch(/\{\\cochuhinhmuoi\n(?:(?!cochuhinh)[\s\S])*\\node \{b\}/);
        expect(tex({})).not.toContain('cochuhinh');
    });

    it('carries the notes for the marker and keeps a marking table on one page', () => {
        const out = generateExamLatex([question({ type: 'dung_sai', statements: [{ label: 'a', claim: 'Đúng.', verdict: true }] }),
            question({ id: 'w', type: 'written', statements: [{ label: 'a', claim: 'Tính.', marking: [{ text: 'Kết quả 50%.', points: 0.5 }] }] })],
            { ...DEFAULT_EXAM_STYLE, exportAnswerTable: true, exportDetailedSolution: true });
        expect(out).toContain('Đ (đúng) / S (sai) ghi lần lượt cho các ý a, b, c, d.');
        expect(out.match(/Học sinh làm theo cách khác mà đúng vẫn được đủ điểm của ý đó\./g)).toHaveLength(1);
        expect(out).toContain('\\bangcham{Câu 1 (0,5 điểm). Hướng dẫn chấm}{\\hline');
        expect(out).toContain(' & Kết quả 50\\%. & 0,5 \\\\');
        expect(out).toContain('\\else\\box\\hopcau\\fi}');
    });
});
