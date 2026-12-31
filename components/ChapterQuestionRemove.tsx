import { useEffect, useState } from 'react';
import { getRemoveHistory, removeChapterLessons, reviewChapterLessons, undoRemoveChapterLessons } from '../src/services/outcomeExchangeService';
import type { LessonRow, RemoveBatch } from '../src/utils/questionRemoval';
import { STUDY_QUESTION_TYPES } from '../src/utils/studyLibrary';

const button = 'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold hover:bg-stone-50 disabled:opacity-50';
const typeLabel = (type: string) => STUDY_QUESTION_TYPES.find(item => item.value === type)?.label ?? type;

/** Xóa một lần nhiều bài của chương cùng câu bên trong; mỗi đợt hoàn tác được. */
export default function ChapterQuestionRemove({ chapterId, busy, run, onApplied }: {
  chapterId: string; busy: boolean; run: (task: () => Promise<void>) => Promise<void>;
  onApplied: (count: number, undone?: boolean) => Promise<void>;
}) {
  const [rows, setRows] = useState<LessonRow[]>();
  const [history, setHistory] = useState<RemoveBatch[]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [confirmed, setConfirmed] = useState(false);
  const [undoId, setUndoId] = useState('');
  const load = async (latest: boolean) => {
    setHistory(await getRemoveHistory(chapterId));
    setRows(await reviewChapterLessons(chapterId, latest));
  };
  useEffect(() => { void run(() => load(true)); }, [chapterId]);
  const ready = rows?.filter(row => !row.pendingImages) ?? [];
  const total = ready.reduce((sum, row) => sum + (chosen.has(row.key) ? row.count : 0), 0);
  const choose = (keys: Iterable<string>) => { setChosen(new Set(keys)); setConfirmed(false); };

  return <section className="space-y-4">
    <div className="space-y-3 rounded-xl border bg-white p-4">
      <h3 className="font-bold">Xóa câu theo bài</h3>
      <p className="text-sm text-stone-600">Tích bài muốn xóa. Xóa cả tên bài lẫn câu bên trong. Lỡ tay thì hoàn tác được ở dưới, trên đúng trình duyệt này.</p>
      {!rows ? <p className="text-sm text-stone-600">Đang đọc kho…</p>
        : !rows.length ? <p className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">Chương này chưa có bài nào.</p>
        : <>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-stone-600">
              <th className="py-1 pr-3"><label className="flex items-center gap-2"><input type="checkbox" disabled={busy} checked={ready.length > 0 && ready.every(row => chosen.has(row.key))}
                onChange={event => choose(event.target.checked ? ready.map(row => row.key) : [])} />Chọn hết</label></th>
              <th className="py-1 pr-3">Dạng</th><th className="py-1 text-right">Số câu</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.key} className="border-t">
              <td className="py-1.5 pr-3"><label className="flex items-center gap-2"><input type="checkbox" disabled={busy || row.pendingImages} checked={chosen.has(row.key)}
                onChange={event => choose(event.target.checked ? [...chosen, row.key] : [...chosen].filter(key => key !== row.key))} />
                <span>{row.title}{row.pendingImages && <span className="ml-2 text-xs text-amber-800">(ảnh đang tải lên, để lần sau)</span>}</span></label></td>
              <td className="py-1.5 pr-3">{typeLabel(row.type)}</td><td className="py-1.5 text-right tabular-nums">{row.count}</td></tr>)}</tbody>
          </table></div>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} disabled={busy || !chosen.size}
            onChange={event => setConfirmed(event.target.checked)} />Tôi muốn xóa {chosen.size} bài, {total} câu đã tích ở trên.</label>
          <button type="button" className={button + ' !border-red-800 !bg-red-800 !text-white'} disabled={busy || !confirmed || !chosen.size}
            onClick={() => void run(async () => {
              await removeChapterLessons(chapterId, [...chosen], total);
              choose([]);
              await onApplied(total);
              await load(false);
            })}>Xóa {total} câu</button>
        </>}
    </div>
    {!!history.length && <details className="rounded-xl border bg-white p-4" open={history.some(batch => !batch.undone_at)}>
      <summary className="cursor-pointer font-semibold">Các đợt đã xóa</summary>
      {history.map(batch => <div key={batch.id} className="mt-3 space-y-2 border-t pt-3 text-sm">
        <p>{batch.count} câu · {new Date(batch.created_at).toLocaleString('vi-VN')}{batch.undone_at ? ' · Đã hoàn tác' : ''}</p>
        {!batch.undone_at && <button type="button" className={button} disabled={busy} onClick={() => setUndoId(batch.id)}>Hoàn tác đợt này</button>}
        {undoId === batch.id && <div className="space-y-2 rounded-lg bg-amber-50 p-3">
          <p>Đưa {batch.count} câu của đợt này trở lại kho.</p>
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            await undoRemoveChapterLessons(chapterId, batch.id);
            setUndoId('');
            await onApplied(batch.count, true);
            await load(false);
          })}>Xác nhận hoàn tác</button>
        </div>}
      </div>)}
    </details>}
  </section>;
}
