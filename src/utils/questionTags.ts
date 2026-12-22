import { readCompetency } from '../data/competencies';
import { lessonLine } from '../data/lessonLines';
import { programmeRow, readProgrammeMatch, type ProgrammeMatch } from '../data/programmeRows';
import { hasParts } from './cognitiveLevels';

/** Nhãn gắn qua JSON (dòng YCCĐ, năng lực, nguồn) mà trình soạn câu không hiện ô sửa, nên phải giữ lại khi lưu câu. */
export interface UnitTags { spec_line?: string; competency?: string }
export interface QuestionTags extends UnitTags { programme_row?: string; programme_match?: ProgrammeMatch; source_note?: string }

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object';

/** Dòng YCCĐ và mã năng lực của một câu, hoặc của một ý (Đúng/Sai, Tự luận). */
export function readUnitTags(value: unknown): UnitTags {
    if (!object(value)) return {};
    const line = lessonLine(value.spec_line)?.id;
    const code = readCompetency(value.competency);
    return { ...(line ? { spec_line: line } : {}), ...(code ? { competency: code } : {}) };
}

export function readQuestionTags(value: unknown): QuestionTags {
    if (!object(value)) return {};
    const row = programmeRow(value.programme_row)?.id;
    const match = readProgrammeMatch(value.programme_match);
    return { ...readUnitTags(value), ...(row && match ? { programme_row: row, programme_match: match } : {}),
        ...(typeof value.source_note === 'string' && value.source_note.trim() ? { source_note: value.source_note } : {}) };
}

/** Nhãn ghi lại khi lưu câu: câu Đúng/Sai, Tự luận để dòng YCCĐ và năng lực ở từng ý, không để ở cả câu. */
export function savedQuestionTags(tags: QuestionTags | undefined, type: string): QuestionTags {
    if (!tags || !hasParts(type)) return { ...tags };
    const { spec_line: _line, competency: _code, ...rest } = tags;
    return rest;
}
