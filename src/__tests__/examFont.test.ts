import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM_STYLE, examFontFamily } from '../services/examLatexService';

const folder = path.resolve(__dirname, '../fonts/latin-modern');

describe('exam font', () => {
    it('prints exams in the real Latin Modern by default, not in the formula font', () => {
        expect(examFontFamily(DEFAULT_EXAM_STYLE.mathFont)).toBe("'Latin Modern Roman', 'Times New Roman', serif");
        expect(examFontFamily('Times New Roman')).toBe("'Times New Roman', serif");
    });

    it('ships the four styles as font files with their licence', () => {
        const css = readFileSync(path.join(folder, 'latin-modern.css'), 'utf8');
        const files = [...css.matchAll(/url\('\.\/([^']+)'\)/g)].map(match => match[1]);
        expect(files).toHaveLength(4);
        for (const file of files) expect(readFileSync(path.join(folder, file)).subarray(0, 4).toString()).toBe('wOF2');
        expect(css.match(/font-family: 'Latin Modern Roman'/g)).toHaveLength(4);
        expect(existsSync(path.join(folder, 'GUST-FONT-LICENSE.txt'))).toBe(true);
    });
});
