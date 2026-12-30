import { useState } from 'react';
import { Play } from 'lucide-react';
import { button, Modal, primary } from '../onePageExam/controls';

/** Mã clip hướng dẫn trên YouTube (phần sau `v=`), để chế độ không công khai. Để trống thì web không hiện hướng dẫn. */
export const GUIDE_VIDEO: string = '54ZKg2WPFj4';
const LENGTH = '3:51', KEY = 'pv_huong_dan_v1';

/** Chỉ mời xem một lần trên mỗi máy. Trình duyệt chặn bộ nhớ thì thôi không mời, tránh lần nào mở cũng hiện. */
export function guideUnseen() {
    try { return !!GUIDE_VIDEO && !localStorage.getItem(KEY); } catch { return false; }
}
function markSeen() { try { localStorage.setItem(KEY, '1'); } catch { /* Không nhớ được thì lần sau mời lại. */ } }

/** Clip hướng dẫn. `first`: lần đầu mở web, có nút bỏ qua để vào soạn đề luôn. Clip chỉ tải từ YouTube khi bấm xem. */
export function Guide({ first, onClose }: { first: boolean; onClose: () => void }) {
    const [playing, setPlaying] = useState(false);
    const close = () => { markSeen(); onClose(); };
    return <Modal large title={first ? 'Lần đầu soạn đề trên web?' : 'Hướng dẫn'} onClose={close} footer={first
        ? <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row">
            <button type="button" className={playing ? primary : button} onClick={close}>{playing ? 'Vào soạn đề' : 'Vào soạn đề luôn'}</button>
            {!playing && <button type="button" className={primary} onClick={() => setPlaying(true)}>Xem hướng dẫn (4 phút)</button>}
        </div> : undefined}>
        <div className="relative aspect-video overflow-hidden rounded-lg bg-stone-900">
            {playing ? <iframe className="absolute inset-0 size-full border-0" src={'https://www.youtube-nocookie.com/embed/' + GUIDE_VIDEO + '?autoplay=1&rel=0'} title="Clip hướng dẫn soạn đề" referrerPolicy="strict-origin-when-cross-origin"
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />
                : <button type="button" className="group absolute inset-0 size-full" aria-label="Xem clip hướng dẫn" onClick={() => setPlaying(true)}>
                    <img src="/huong-dan.webp" alt="" className="size-full object-cover" />
                    <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-lg group-hover:scale-105"><Play aria-hidden="true" className="ml-1 size-7 fill-current text-stone-900" /></span>
                    <span className="absolute bottom-3 right-3 rounded bg-black/75 px-2 py-0.5 text-sm font-semibold text-white">{LENGTH}</span>
                </button>}
        </div>
    </Modal>;
}
