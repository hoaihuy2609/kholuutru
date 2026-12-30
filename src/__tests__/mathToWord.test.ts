import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { mathToWord } from '../utils/mathToWord';

const word = (tex: string) => mathToWord(katex.renderToString(tex).match(/<math.*<\/math>/s)![0], { size: 12 }).replace(/<w:rPr>.*?<\/w:rPr>/g, '');
const text = (xml: string) => [...xml.matchAll(/<m:t[^>]*>([^<]*)/g)].map(match => match[1]).join('');

describe('công thức sang Equation của Word', () => {
    it('phân số, chỉ số, căn, vectơ thành đúng loại của Word', () => {
        expect(word('\\dfrac{1}{2}mv^2')).toMatch(/<m:f><m:num>.*1.*<\/m:num><m:den>.*2.*<\/m:den><\/m:f>.*<m:sSup>/);
        expect(word('W_t')).toContain('<m:sSub>');
        expect(word('v_0^2')).toContain('<m:sSubSup>');
        expect(word('\\sqrt{2gh}')).toContain('<m:degHide m:val="1"/>');
        expect(word('\\vec F')).toContain('<m:chr m:val="\u20d7"/>');
        expect(word('\\mathcal{P}')).toContain('<m:scr m:val="script"/>');
        expect(word('\\left(\\dfrac{v}{2}\\right)^2')).toContain('<m:begChr m:val="("/><m:endChr m:val=")"/>');
        expect(word('\\cos\\alpha')).toMatch(/<m:func><m:fName>.*cos.*<\/m:fName><m:e>.*α.*<\/m:e><\/m:func>/);
    });
    it('không mất chữ, số thập phân nằm trong một mẩu', () => {
        expect(word('A=0{,}375\\ \\text{J}')).toContain('=0,375<');
        expect(text(word('W_{\\text{đ}}=\\dfrac{1}{2}mv^2<25\\%'))).toBe('Wđ=12mv2<25%'.replace('<', '&lt;'));
        expect(text(word('4200\\ \\text{J/(kg·K)}')).replace('\u00a0', ' ')).toBe('4200 J/(kg⋅K)');
    });
    it('số mũ sau chỉ số max, sau tên hàm không bị mất', () => {
        expect(text(word('mv_{\\max}^2=2'))).toBe('mvmax2=2');
        expect(word('v_{\\max}^2')).toMatch(/<m:sSubSup>.*max.*<m:sup>.*>2<.*<\/m:sup>/);
        expect(text(word('\\sin^2\\alpha'))).toBe('sin2α');
    });
    it('kí hiệu lạ vẫn giữ được phần chữ bên trong', () => {
        expect(text(word('\\boxed{x}+\\underbrace{ab}_{c}'))).toMatch(/x.*\+.*ab/);
    });
});
