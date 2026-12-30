import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Minus, Plus, X } from 'lucide-react';

export const button = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-100 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700';
export const primary = 'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-amber-800 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-900 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700';
export const field = 'w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-amber-700 focus-visible:outline-none focus:ring-1 focus:ring-amber-700';
export const card = 'rounded-xl border border-stone-200 bg-white';
export const vn = (value: number, digits = 2) => (Math.round(value * 10 ** digits) / 10 ** digits).toString().replace('.', ',');

/** Ô số có nút trừ, cộng. Chỉ nhận số mới khi rời ô hoặc nhấn Enter, nên xóa để gõ lại không làm mất gì. */
export function Stepper({ value, onChange, min = 0, max = 99, step = 1, digits, label, small = false, suffix = '' }: {
    value: number; onChange: (value: number) => void; min?: number; max?: number; step?: number; /** Cho gõ số lẻ tới mấy chữ số; khi đó nút trừ, cộng đưa về bội số của `step`. */ digits?: number; label: string; small?: boolean; suffix?: string;
}) {
    const [draft, setDraft] = useState<string>();
    const commit = () => {
        if (draft === undefined) return;
        const next = draft.trim() === '' ? min : Number(draft.replace(',', '.'));
        setDraft(undefined);
        if (Number.isFinite(next)) { const clean = Math.min(max, Math.max(min, digits !== undefined ? Math.round(next * 10 ** digits) / 10 ** digits : step >= 1 ? Math.round(next) : next)); if (clean !== value) onChange(clean); }
    };
    const nudge = (by: number) => { setDraft(undefined); const to = digits === undefined ? value + by : (by > 0 ? Math.floor(value / step + 1e-6) + 1 : Math.ceil(value / step - 1e-6) - 1) * step; const next = Math.min(max, Math.max(min, Math.round(to * 100) / 100)); if (next !== value) onChange(next); };
    const side = 'grid shrink-0 place-items-center text-stone-600 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700 ' + (small ? 'h-9 w-6' : 'size-10');
    return <span className={'inline-flex items-center overflow-hidden rounded-lg border border-stone-300 bg-white ' + (small ? 'w-full min-w-[84px]' : '')}>
        <button type="button" className={side} aria-label={'Bớt: ' + label} disabled={value <= min} onClick={() => nudge(-step)}><Minus aria-hidden="true" className="size-3.5" /></button>
        <input type="text" inputMode={step >= 1 && !digits ? 'numeric' : 'decimal'} aria-label={label} value={draft ?? vn(value)}
            className={'min-w-0 flex-1 border-l border-stone-200 bg-white ' + (suffix ? '' : 'border-r ') + ' text-center font-semibold tabular-nums text-stone-900 outline-none focus:bg-amber-50 focus-visible:outline-none ' + (small ? 'h-9 w-7 text-sm' : 'h-10 w-14 text-base')}
            onFocus={event => { event.currentTarget.select(); setDraft(vn(value)); }} onClick={event => event.currentTarget.select()}
            onChange={event => { if (/^\d*[.,]?\d*$/.test(event.target.value)) setDraft(event.target.value); }}
            onBlur={commit}
            onKeyDown={event => {
                if (event.key === 'Enter') event.currentTarget.blur();
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); nudge(event.key === 'ArrowUp' ? step : -step); }
            }} />
        {suffix && <span aria-hidden="true" className="-ml-1 pr-2 text-base font-semibold text-stone-600">{suffix}</span>}
        <button type="button" className={side + (suffix ? ' border-l border-stone-200' : '')} aria-label={'Thêm: ' + label} disabled={value >= max} onClick={() => nudge(step)}><Plus aria-hidden="true" className="size-3.5" /></button>
    </span>;
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string }) {
    return <label className="flex cursor-pointer items-start justify-between gap-3 py-1.5 text-sm">
        <span><span className="font-semibold text-stone-900">{label}</span>{hint && <span className="block text-xs text-stone-600">{hint}</span>}</span>
        <span className="relative mt-0.5 shrink-0">
            <input type="checkbox" className="peer sr-only" checked={checked} onChange={event => onChange(event.target.checked)} />
            <span className="block h-6 w-11 rounded-full bg-stone-300 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-amber-800 peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-700 peer-focus-visible:ring-offset-2 motion-reduce:transition-none" />
        </span>
    </label>;
}

export function Modal({ title, children, onClose, side = false, wide = false, large = false, bare = false, footer }: { title: string; children: ReactNode; onClose: () => void; side?: boolean; wide?: boolean; /** Hộp giữa màn hình, đủ rộng để xem clip. */ large?: boolean; /** Màn hình rộng thì bỏ thanh tiêu đề; nội dung phải tự có nút đóng. */ bare?: boolean; footer?: ReactNode }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const id = useId();
    useEffect(() => {
        const element = dialog.current!;
        const { overflow, paddingRight } = document.body.style;
        // Khóa cuộn làm mất thanh cuộn; bù đúng bề rộng của nó để trang phía sau không nhích ngang.
        const bar = window.innerWidth - document.documentElement.clientWidth;
        element.showModal();
        if (bare || large) element.focus();
        document.body.style.overflow = 'hidden';
        if (bar > 0) document.body.style.paddingRight = bar + 'px';
        return () => { element.close(); Object.assign(document.body.style, { overflow, paddingRight }); };
    }, []);
    return <dialog ref={dialog} tabIndex={bare || large ? -1 : undefined} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }}
        onClick={event => { if (event.target === event.currentTarget) onClose(); }}
        className={'fixed m-0 max-h-none max-w-none flex-col overflow-hidden border-0 bg-stone-50 p-0 text-stone-900 shadow-2xl backdrop:bg-black/30 open:flex focus:outline-none ' + (side
            ? 'inset-y-0 left-auto right-0 h-[100dvh] w-[min(100vw,760px)]'
            : wide ? 'inset-0 h-[100dvh] w-screen'
            : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl ' + (large ? 'w-[min(94vw,720px)]' : 'w-[min(92vw,460px)]'))}>
        <header className={'flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-3' + (bare ? ' min-[900px]:hidden' : '')}>
            <h2 id={id} className="text-base font-bold">{title}</h2>
            <button type="button" aria-label="Đóng" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-stone-100"><X aria-hidden="true" className="size-5" /></button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-stone-200 bg-white px-4 py-3">{footer}</footer>}
    </dialog>;
}
