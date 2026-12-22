import { describe, expect, it } from 'vitest';
import { COMPETENCIES, competencyLabel, uniqueCompetencies } from '../data/competencies';
import { readQuestionTags, readUnitTags, savedQuestionTags } from '../utils/questionTags';

describe('question tags', () => {
    it('lists the 17 competency codes of the 2019 document in order', () => {
        expect(COMPETENCIES.map(item => item.code)).toEqual(['1.1', '1.2', '1.3', '1.4', '1.5', '1.6', '1.7',
            '2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '3.1', '3.2', '3.3', '3.4']);
        expect(COMPETENCIES.every(item => item.code.startsWith(item.group + '.'))).toBe(true);
        expect(uniqueCompetencies(['3.1', undefined, '1.1', '3.1']).map(competencyLabel)).toEqual(['[1.1]', '[3.1]']);
    });

    it('keeps valid tags when a question is edited and drops unknown ones', () => {
        const stored = { type: 'tu_luan', question_text: 'Đề', spec_line: 'g10-ch3-23-V1', competency: '3.1',
            programme_row: 'g10-ch3-yc10a', programme_match: 'direct', source_note: 'Câu do AI hỗ trợ biên soạn' };
        const tags = readQuestionTags(stored);
        const { type: _type, question_text: _text, ...expected } = stored;
        expect(savedQuestionTags(tags, 'tu_luan')).toEqual(expected);
        expect(savedQuestionTags(tags, 'dung_sai')).toEqual({ programme_row: 'g10-ch3-yc10a', programme_match: 'direct', source_note: stored.source_note });
        expect(readUnitTags({ label: 'a', spec_line: 'g10-ch3-99-B1', competency: '9.9' })).toEqual({});
        expect(readQuestionTags(undefined)).toEqual({});
        expect(savedQuestionTags(undefined, 'trac_nghiem')).toEqual({});
    });
});
