import { useEffect, useState } from 'react';
import { applyChapterCorrections, getCorrectionHistory, reviewChapterCorrections,
  reviewCorrectionUndo, undoChapterCorrections } from '../src/services/outcomeExchangeService';
import { exportChapterFigures } from '../src/services/figureExportService';
import type { QuestionCorrection, QuestionCorrectionFile } from '../src/utils/questionCorrections';
import { downloadJson } from '../src/utils/downloadJson';
import { mainFigure } from '../src/utils/questionFigures';
import { normalizeQuestionTable } from '../src/utils/questionTable';
import { studyImageSrc, type StudyImage } from '../src/utils/studyImages';
import { readMarking } from '../src/utils/writtenQuestion';

const limit = 10 * 1024 * 1024;
const button = 'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50';
const labels: Record<string, string> = { question_text: 'Đề bài', solution: 'Lời giải', correctChoice: 'Đáp án' };
type Review = { changes: QuestionCorrection[]; errors: string[]; input?: QuestionCorrectionFile; batchId?: string };
type Statement = { label: string; claim: string; verdict?: boolean | null; marking?: unknown };
const describeStatement = (statement: Statement) => {
  const marking = readMarking(statement.marking);
  return marking.length ? `${statement.claim}\nHướng dẫn chấm:\n${marking.map(step => step.text).join('\n')}`
    : `${statement.claim}\nĐáp án: ${statement.verdict ? 'Đúng' : 'Sai'}`;
};
const describeTable = (value: unknown) => {
  const table = normalizeQuestionTable(value);
  return table ? [table.headers, ...table.rows].map(row => row.join(' | ')).join('\n') : '';
};
const layoutNames: Record<string, string> = { auto: 'Tự động', right: 'Cột phải', bottom: 'Ở dưới' };

type Shown = { label: string; a: string; b: string; image?: boolean };

/** Hình trước và sau, dạng địa chỉ ảnh. Hình chính nằm ở nhiều trường nên ghép lại từ các trường đã đổi. */
function figureChanges(change: QuestionCorrection, undo: boolean): Shown[] {
  const sides = (['before', 'after'] as const).map(side => mainFigure(Object.fromEntries(change.fields.map(field => [field.key, field[side].value]))));
  const pairs = [{ label: 'Hình của đề', images: sides }, ...([['question_images', 'Hình trong đề'], ['solution_images', 'Hình lời giải']] as const)
    .flatMap(([key, label]) => {
      const field = change.fields.find(item => item.key === key);
      const before = (field?.before.value ?? []) as StudyImage[];
      const after = (field?.after.value ?? []) as StudyImage[];
      return after.map((image, index) => ({ label: `${label} ${index + 1}`, images: [before[index] ?? {}, image] }));
    })];
  return pairs.flatMap(({ label, images }) => {
    const [a, b] = images.map(studyImageSrc);
    return a === b ? [] : [{ label, a: undo ? b : a, b: undo ? a : b, image: true }];
  });
}

export function ChangeValue({ value, image }: { value: string; image?: boolean }) {
  return image && value ? <img src={value} alt="" loading="lazy" className="mt-2 max-h-72 max-w-full bg-white object-contain" />
    : <p className="whitespace-pre-wrap break-words">{value || 'Chưa có'}</p>;
}

export function displayChanges(change: QuestionCorrection, undo: boolean): Shown[] {
  const texts = change.fields.flatMap(({ key, before, after }) => {
    const a = undo ? after.value : before.value;
    const b = undo ? before.value : after.value;
    if (key === 'choices') return (a as string[]).flatMap((text, i) => {
      const next = (b as string[])[i];
      return text === next ? [] : [{ label: `Phương án ${'ABCD'[i]}`, a: text, b: next }];
    });
    if (key === 'statements') return (a as Statement[]).flatMap((item, i) => {
      const next = (b as Statement[])[i];
      const [was, now] = [item, next].map(describeStatement);
      return was === now ? [] : [{ label: `${readMarking(item.marking).length ? 'Ý' : 'Mệnh đề'} ${item.label.toUpperCase()}`, a: was, b: now }];
    });
    if (key === 'question_table') return [{ label: 'Bảng', a: describeTable(a), b: describeTable(b) }];
    if (key === 'image_layout') return [{ label: 'Chỗ đặt hình', a: layoutNames[String(a ?? 'auto')], b: layoutNames[String(b ?? 'auto')] }];
    return labels[key] ? [{ label: labels[key], a: String(a ?? ''), b: String(b ?? '') }] : [];
  });
  return [...texts, ...figureChanges(change, undo)];
}

export default function ChapterQuestionCorrections({ chapterId, busy, run, onApplied }: {
  chapterId: string; busy: boolean;
  run: (task: () => Promise<void>) => Promise<void>;
  onApplied: (count: number, undone: boolean) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [review, setReview] = useState<Review>();
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getCorrectionHistory>>>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [exported, setExported] = useState('');
  useEffect(() => {
    let active = true;
    void run(async () => {
      const batches = await getCorrectionHistory(chapterId);
      if (active) setHistory(batches);
    });
    return () => { active = false; };
  }, [chapterId]);

  function resetReview() {
    setReview(undefined);
    setConfirmed(false);
  }

  const apply = () => run(async () => {
    if (!review || !confirmed || review.errors.length || !review.changes.length) return;
    if (review.batchId) await undoChapterCorrections(chapterId, review.batchId);
    else if (review.input) await applyChapterCorrections(chapterId, review.input);
    else return;
    resetReview();
    setText('');
    await onApplied(review.changes.length, !!review.batchId);
    setHistory(await getCorrectionHistory(chapterId));
  });

  return <div className="space-y-4">
    <section className="space-y-3 rounded-xl border bg-white p-4">
      <h3 className="font-bold">Xuất đề kèm ảnh</h3>
      <p className="text-sm text-stone-600">Một file gồm mọi câu của chương và ảnh của từng câu, dùng để vẽ lại hình. Hãy nhập bản vẽ lại trên chính trình duyệt này.</p>
      <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
        setExported('Đang đọc kho câu hỏi…');
        try {
          const { file, withFigures, total, failed } = await exportChapterFigures(chapterId, (done, all) => setExported(`Đang tải ảnh ${done}/${all}…`));
          downloadJson(`de-kem-anh-${chapterId}-${file.export_id.slice(0, 8)}.json`, file);
          setExported(`Đã tải file về máy: ${file.questions.length} câu, ${withFigures} câu có hình, ${total} hình.`
            + (failed ? ` ${failed} hình không tải được, kiểm tra mạng rồi xuất lại.` : ''));
        } catch (error) { setExported(''); throw error; }
      })}>Xuất đề kèm ảnh</button>
      {exported && <p role="status" className="text-sm font-semibold">{exported}</p>}
    </section>

    <section className="space-y-3 rounded-xl border bg-white p-4">
      <h3 className="font-bold">Nhập bản sửa nội dung câu</h3>
      <p className="text-sm text-stone-600">Chọn file sửa của lượt xuất trên trình duyệt này để xem đề, phương án, đáp án, lời giải và hình trước và sau.</p>
      <input type="file" accept=".json,application/json" aria-label="Chọn file sửa nội dung" disabled={busy}
        className="block w-full text-sm" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          resetReview();
          setText('');
          void run(async () => {
            if (file.size > limit) throw new Error('File sửa nội dung tối đa 10 MB.');
            setText(await file.text());
          });
        }} />
      <textarea rows={5} aria-label="JSON sửa nội dung" placeholder="Hoặc dán JSON tại đây…" value={text}
        disabled={busy} className="w-full rounded-lg border border-stone-300 p-3 font-mono text-xs"
        onChange={event => { setText(event.target.value); resetReview(); }} />
      <button type="button" className={button} disabled={busy || !text.trim()} onClick={() => void run(async () => {
        resetReview();
        if (text.length > limit) throw new Error('File sửa nội dung tối đa 10 MB.');
        setReview(await reviewChapterCorrections(chapterId, text));
      })}>Kiểm tra và xem trước</button>
    </section>

    {!!history.length && <details className="rounded-xl border bg-white p-4">
      <summary className="cursor-pointer font-semibold">Lịch sử sửa nội dung trên trình duyệt này</summary>
      {history.map(batch => <div key={batch.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm first:mt-3">
        <p>{batch.changes.length} câu · {new Date(batch.created_at).toLocaleString('vi-VN')}{batch.undone_at ? ' · Đã hoàn tác' : ''}</p>
        {!batch.undone_at && <button type="button" disabled={busy} className={button} onClick={() => void run(async () => {
          resetReview();
          setReview({ batchId: batch.id, changes: await reviewCorrectionUndo(chapterId, batch.id), errors: [] });
        })}>Xem trước hoàn tác</button>}
      </div>)}
    </details>}

    {review && <section className="space-y-3">
      <h3 className="font-bold">{review.batchId ? 'Xem trước hoàn tác' : 'Xem trước bản sửa'} · {review.changes.length} câu</h3>
      {!!review.errors.length && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
        <strong>Chưa thể áp dụng. Không câu nào được lưu khi còn lỗi.</strong>
        <ul className="mt-2 list-disc pl-4">{review.errors.map((message, index) => <li key={index}>{message}</li>)}</ul>
      </div>}
      {review.changes.map((change, index) => <details key={change.source.question_id} open={index === 0 || undefined}
        className="rounded-xl border bg-white p-4 text-sm">
        <summary className="cursor-pointer font-semibold">{change.source.lesson} · {change.source.label}</summary>
        {displayChanges(change, !!review.batchId).map(({ label, a, b, image }) => <div key={label} className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="min-w-0 rounded-lg bg-stone-50 p-3">
            <p className="font-semibold">{label} · Hiện tại</p><ChangeValue value={a} image={image} />
          </div>
          <div className="min-w-0 rounded-lg bg-emerald-50 p-3">
            <p className="font-semibold text-emerald-900">{label} · Sau khi {review.batchId ? 'hoàn tác' : 'sửa'}</p>
            <ChangeValue value={b} image={image} />
          </div>
        </div>)}
      </details>)}
      {!!review.changes.length && !review.errors.length && <div className="sticky bottom-0 space-y-3 rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)} className="mt-0.5" />
          Tôi đã rà thay đổi của {review.changes.length} câu.
        </label>
        <button type="button" className={button + ' !border-amber-800 !bg-amber-800 !text-white'} disabled={busy || !confirmed}
          onClick={() => void apply()}>{review.batchId ? 'Xác nhận hoàn tác' : 'Áp dụng bản sửa'}</button>
      </div>}
    </section>}
  </div>;
}
