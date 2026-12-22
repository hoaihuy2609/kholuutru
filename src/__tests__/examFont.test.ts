import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM_STYLE, examFontFamily } from '../services/examLatexService';

const folder = path.resolve(__dirname, '../fonts/latin-modern');

describe('exam font', () => {
    it('prints exams in the real Latin Modern by default, not in the formula font', () => {
        expect(examFontFamily(DEFAULT_EXAM_STYLE.mathFont)).toBe("'Latin Modern Roman', 'Times New Roman', serif");
        expect(examFontFamily('Times New Roman')).toBe("'Times New Roman', serif");
    });

    it('ships every font file it names, with the licence', () => {
        const css = readFileSync(path.join(folder, 'latin-modern.css'), 'utf8');
        const files = new Set([...css.matchAll(/url\('\.\/([^']+)'\)/g)].map(match => match[1]));
        for (const file of files) expect(readFileSync(path.join(folder, file)).subarray(0, 4).toString()).toBe('wOF2');
        expect(readdirSync(folder).filter(file => file.endsWith('.woff2')).sort()).toEqual([...files].sort());
        expect(existsSync(path.join(folder, 'GUST-FONT-LICENSE.txt'))).toBe(true);
    });

    it('sets formulas in Latin Modern too, only for exams printed in that font', () => {
        const css = readFileSync(path.join(folder, 'latin-modern.css'), 'utf8');
        const rules = css.replace(/\/\*[\s\S]*?\*\/|@font-face \{[^}]*\}/g, '').split('}').map(rule => rule.trim()).filter(Boolean);
        expect(rules.length).toBeGreaterThan(5);
        for (const rule of rules) for (const selector of rule.split('{')[0].split(',')) expect(selector).toContain('.exam-latin-modern');
        for (const family of css.matchAll(/^[^@\n]*font-family: '([^']+)'/gm)) expect(css).toContain(`@font-face { font-family: '${family[1]}'`);
    });
});
