import { normalizeQuestionImageWidth } from './questionImage';
import { validSvg, validTikz } from './questionCreation';
import type { StudyImage } from './studyImages';

/** Vị trí một hình trong câu: `main` (hình chính của đề), `question:n` / `solution:n` (hình thứ n, từ 0, trong đề / lời giải). */
export type FigureSlot = 'main' | `question:${number}` | `solution:${number}`;
export type FigureEdit = { slot: FigureSlot; svg: string; tikz?: string; width?: number };
type StoredQuestion = Record<string, unknown>;

const listField = { question: 'question_images', solution: 'solution_images' } as const;
const isObject = (value: unknown): value is StoredQuestion => !!value && typeof value === 'object' && !Array.isArray(value);
const readText = (question: StoredQuestion, ...keys: string[]) => keys.map(key => question[key])
  .find((value): value is string => typeof value === 'string' && !!value) ?? '';

/** Hình chính của câu; câu cũ có thể lưu tên trường kiểu camelCase. */
export function mainFigure(question: StoredQuestion): StudyImage {
  return { svg: readText(question, 'image_svg', 'imageSvg'), url: readText(question, 'image_url', 'imageUrl'),
    file_id: readText(question, 'image_telegram_file_id', 'imageTelegramFileId'), tikz: readText(question, 'tikz_code', 'tikzCode'),
    width: normalizeQuestionImageWidth(question.image_width ?? question.imageWidth) };
}

/** Mọi hình của một câu kèm vị trí, theo đúng thứ tự lưu trong kho. */
export function questionFigures(question: StoredQuestion): { slot: FigureSlot; image: StudyImage }[] {
  const main = mainFigure(question);
  const lists = (['question', 'solution'] as const).flatMap(part => {
    const images = question[listField[part]];
    return Array.isArray(images) ? images.flatMap((image, index) => isObject(image)
      ? [{ slot: `${part}:${index}` as FigureSlot, image: image as StudyImage }] : []) : [];
  });
  return [...(main.svg || main.url || main.file_id ? [{ slot: 'main' as FigureSlot, image: main }] : []), ...lists];
}

export function validFigureEdits(value: unknown): value is FigureEdit[] {
  if (!Array.isArray(value) || !value.length || value.length > 12) return false;
  const slots = new Set<unknown>();
  return value.every(figure => {
    if (!isObject(figure) || Object.keys(figure).some(key => !['slot', 'svg', 'tikz', 'width'].includes(key))
      || typeof figure.slot !== 'string' || !/^(main|(question|solution):\d{1,2})$/.test(figure.slot) || slots.has(figure.slot)
      || !validSvg(figure.svg) || !validTikz(figure.tikz)
      || (figure.width !== undefined && normalizeQuestionImageWidth(figure.width) !== figure.width)) return false;
    slots.add(figure.slot);
    return true;
  });
}

/** Các trường cần ghi để thay hình đang có. Chỗ đặt hình giữ nguyên; cỡ cũ tính theo ảnh cũ nên bỏ, trừ khi file cho cỡ mới. */
export function figurePatch(question: StoredQuestion, figures: readonly FigureEdit[]): StoredQuestion {
  const existing = new Set(questionFigures(question).map(figure => figure.slot));
  const patch: StoredQuestion = {};
  for (const { slot, svg, tikz = '', width } of figures) {
    if (!existing.has(slot)) throw new Error('Không thấy hình cần thay ở vị trí ' + slot + '.');
    if (slot === 'main') {
      Object.assign(patch, { image_svg: svg, tikz_code: tikz });
      for (const key of ['image_url', 'image_telegram_file_id', 'imageSvg', 'imageUrl', 'imageTelegramFileId', 'tikzCode']) {
        if (question[key]) patch[key] = '';
      }
      if (question.imageWidth != null) patch.imageWidth = null;
      if (width !== undefined || question.image_width != null) patch.image_width = width ?? null;
      continue;
    }
    const [part, index] = slot.split(':') as ['question' | 'solution', string];
    const field = listField[part];
    const images = [...(patch[field] ?? question[field]) as StoredQuestion[]];
    const { svg: _svg, tikz: _tikz, url: _url, file_id: _file, width: _width, ...placement } = images[Number(index)];
    images[Number(index)] = { ...placement, svg, ...(tikz && { tikz }), ...(width !== undefined && { width }) };
    patch[field] = images;
  }
  return patch;
}
