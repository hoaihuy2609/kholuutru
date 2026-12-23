import { Minus, Plus } from 'lucide-react';
import { MAX_QUESTION_IMAGE_WIDTH as MAX, MIN_QUESTION_IMAGE_WIDTH as MIN } from '../../src/utils/questionImage';
import { button, primary } from './controls';

/** Cỡ lúc chưa chỉnh của một hình trong đề, tính theo % của cỡ lớn nhất hình được phép chiếm (cùng cách tính với bản in). */
export function originalImageSize(image: HTMLImageElement) {
    if (!image.naturalWidth) return MAX;
    const chosen = image.style.width, widthOf = (width: string) => { image.style.width = width; return image.getBoundingClientRect().width; };
    const most = widthOf(image.style.cssFloat === 'right' ? 'min(38%, 260px)' : '100%'), original = widthOf('auto');
    image.style.width = chosen;
    return most ? Math.min(MAX, Math.max(1, Math.round(original / most * 100))) : MAX;
}

const STEP = 5, KNOB = 20;
/** Chỗ của một số % trên thanh kéo, tính cả nửa nút kéo ở hai đầu. */
const at = (percent: number) => `calc(${KNOB / 2}px + (100% - ${KNOB}px) * ${percent / 100})`;
const clamp = (value: number) => Math.min(MAX, Math.max(MIN, value));

/** Thanh chỉnh cỡ một hình. Thanh chạy từ 0 tới 100 nên 50% nằm đúng giữa; nhỏ nhất là 20% cho hình còn đọc được. */
export function ImageSizeBar({ label, value, original, changed, onChange, onReset, onClose }: {
    label: string; value: number; original: number; changed: boolean; onChange: (value: number) => void; onReset: () => void; onClose: () => void;
}) {
    const nudge = (by: 1 | -1) => { const next = clamp((by > 0 ? Math.floor(value / STEP) + 1 : Math.ceil(value / STEP) - 1) * STEP); if (next !== value) onChange(next); };
    const side = 'grid size-10 shrink-0 place-items-center rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-100 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700';
    return <div role="group" aria-label={'Cỡ hình ' + label} className="pointer-events-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm shadow-lg">
        <span className="font-semibold max-sm:mr-auto">Cỡ hình {label.toLowerCase()}</span>
        <output className="w-12 text-right text-lg font-bold tabular-nums sm:order-1">{value}%</output>
        <div className="flex items-center gap-2 max-sm:w-full">
            <button type="button" className={side} aria-label="Thu nhỏ hình" disabled={value <= MIN} onClick={() => nudge(-1)}><Minus aria-hidden="true" className="size-4" /></button>
            <div className="relative h-10 min-w-0 flex-1 sm:w-60 sm:flex-none">
                <div aria-hidden="true" className="absolute inset-x-0 top-[9px] h-1.5 rounded-full bg-stone-200"><div className="h-full rounded-full bg-amber-800" style={{ width: at(value) }} /></div>
                {[25, 50, 75, 100].map(mark => <span key={mark} aria-hidden="true" className="absolute top-[18px] flex -translate-x-1/2 flex-col items-center text-[11px] leading-none text-stone-600" style={{ left: at(mark) }}><span className="mb-0.5 h-1.5 w-px bg-stone-400" />{mark}</span>)}
                <input type="range" min={0} max={MAX} step="any" value={value} aria-label="Cỡ hình (%)" aria-valuetext={value + '%'}
                    className="absolute inset-x-0 top-0 h-6 w-full cursor-pointer appearance-none bg-transparent focus:outline-none [&::-moz-range-thumb]:size-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-solid [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-amber-800 [&::-moz-range-thumb]:shadow [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-solid [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-amber-800 [&::-webkit-slider-thumb]:shadow focus-visible:[&::-moz-range-thumb]:ring-2 focus-visible:[&::-moz-range-thumb]:ring-amber-700 focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-amber-700"
                    onChange={event => { const next = clamp(Math.round(Number(event.target.value) / STEP) * STEP); if (next !== value) onChange(next); }}
                    onKeyDown={event => {
                        const by = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
                        if (by) { event.preventDefault(); nudge(by); }
                    }} />
            </div>
            <button type="button" className={side} aria-label="Phóng to hình" disabled={value >= MAX} onClick={() => nudge(1)}><Plus aria-hidden="true" className="size-4" /></button>
        </div>
        <div className="flex gap-2 max-sm:w-full sm:order-2">
            <button type="button" className={button + ' whitespace-nowrap max-sm:flex-1'} disabled={!changed} onClick={onReset}>Cỡ gốc {original}%</button>
            <button type="button" className={primary + ' whitespace-nowrap max-sm:flex-1'} onClick={onClose}>Xong</button>
        </div>
    </div>;
}
