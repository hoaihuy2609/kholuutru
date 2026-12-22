import type { FigureSlot } from '../utils/questionFigures';
import { questionFigures } from '../utils/questionFigures';
import { readOutcomeQuestions } from '../utils/outcomeExchange';
import { studyImageSrc } from '../utils/studyImages';
import { prepareChapterExport } from './outcomeExchangeService';

type ExportedFigure = { slot: FigureSlot; key?: string; layout?: string; width?: number; tikz?: string; svg?: string; image?: string; error?: string };
const MAX_SIDE = 1000;

/** Tải một ảnh trong kho, thu về cỡ vừa đủ xem rõ và đổi thành data URL để kèm vào file. */
async function readImage(src: string): Promise<string> {
  // Ảnh đã xem trên web nằm trong bộ nhớ đệm mà không kèm quyền đọc cho trang này, nên phải tải lại từ máy chủ.
  const response = await fetch(src, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error('Không tải được ảnh.');
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Không đọc được ảnh.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    bitmap.close();
  }
}

/** File cả chương có kèm ảnh để vẽ lại hình; nhập bản vẽ lại ở "Sửa nội dung hàng loạt" trên cùng trình duyệt. */
export async function exportChapterFigures(chapterId: string, onProgress: (done: number, total: number) => void = () => {}, read = readImage) {
  const { blogs, prepared } = await prepareChapterExport(chapterId);
  const stored = new Map(blogs.map(blog => [blog.id, blog]));
  const contexts = new Map(prepared.file.questions.map(question => [question.question_id, question]));
  const cache = new Map<string, Promise<string>>();
  const jobs: { figure: ExportedFigure; src: string }[] = [];
  const questions = prepared.manifest.sources.map(source => {
    const question = readOutcomeQuestions(stored.get(source.blogId)!).questions[source.index];
    const figures = questionFigures(question).map(({ slot, image }) => {
      const { key, layout, width, tikz, svg } = image;
      const figure: ExportedFigure = { slot, key, layout, width, tikz: tikz || undefined, svg: svg || undefined };
      if (!svg) jobs.push({ figure, src: studyImageSrc(image) });
      return figure;
    });
    return { ...contexts.get(source.question_id), label: source.label, figures };
  });
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, async () => {
    while (next < jobs.length) {
      const { figure, src } = jobs[next++];
      try {
        if (!src) throw new Error('Kho chưa có ảnh này.');
        if (!cache.has(src)) cache.set(src, read(src));
        figure.image = await cache.get(src);
      } catch (error) {
        figure.error = error instanceof Error ? error.message : 'Không tải được ảnh.';
      }
      onProgress(++done, jobs.length);
    }
  }));
  const figures = questions.flatMap(question => question.figures);
  return {
    withFigures: questions.filter(question => question.figures.length).length,
    total: figures.length, failed: figures.filter(figure => figure.error).length,
    file: { schema: 'physivault.figures.review.v1', export_id: prepared.manifest.export_id, chapter_id: chapterId,
      created_at: prepared.manifest.created_at, skipped_posts: prepared.skipped, questions },
  };
}
