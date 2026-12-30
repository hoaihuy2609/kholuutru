import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronDown, Copy, Download, FileText, FolderDown, KeyRound, Pencil, Shuffle, Table2 } from 'lucide-react';
import { DEFAULT_EXAM_STYLE, downloadTexFile, examPrintDocument, generateExamLatex, openInOverleaf, type ExamStyleConfig } from '../../src/services/examLatexService';
import { matrixExportHtml } from '../../src/utils/matrixExportPrint';
import { examCodes, MAX_EXAM_VARIANTS, SHUFFLE_PARTS, isFixedPart, shuffleExam } from '../../src/utils/examShuffle';
import { safeName, saveFile, zipFiles } from '../../src/utils/saveFile';
import { TYPES, type Exam } from '../../src/utils/onePageExam';
import { answerBody, EXAM_CSS, examBody, Paper, printJobs, specParts, variantsBody, withPartPoints, type PrintJob } from './Paper';
import { button, card, field, Modal, primary, Stepper, Toggle, vn } from './controls';

export interface Extra { assessmentTime: string; scope: string; partPoints: boolean; detailed: boolean; /** Nhiều mã đề: bản Word của đề tách mỗi mã một file; bỏ trống là có tách. */ splitWord?: boolean }
export interface Mix { count: number; questions: boolean; choices: boolean; statements: boolean; seed: number; keep: Record<string, string> }
type File = 'de' | 'dapan' | 'matran';

const PREVIEW_CSS = EXAM_CSS + ':host{display:block}.page{background:#fff;position:relative;margin:0 auto!important;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 1px #e7e5e4}[style*="page-break-before: always"],[style*="break-before: page"]{border-top:1px dashed #a8a29e;padding-top:18mm}';
/** Tên từng loại khi tải chung một file nén: tên thư mục nếu loại đó có nhiều file, tên file nếu chỉ có một. */
const ZIP_NAMES: Record<File, string> = { de: '1. Đề kiểm tra', dapan: '2. Đáp án và hướng dẫn chấm', matran: '3. Ma trận và bản đặc tả' };
/** Mỗi file một phần tùy chỉnh riêng, chỉ hiện phần của file đang xem. */
const EXTRAS: Record<File, string> = { de: 'Tùy chỉnh đề', dapan: 'Tùy chỉnh đáp án', matran: 'Tùy chỉnh ma trận, đặc tả' };
const column = 'min-[900px]:overflow-y-auto min-[900px]:overscroll-contain ', tall = 'min-[900px]:max-h-[calc(100dvh-93px)]', taller = 'min-[900px]:max-h-[calc(100dvh-32px)]';
const SPEC_CSS = ':host{display:block;overflow-x:auto}.page{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 1px #e7e5e4}';

function Group({ title, children }: { title: string; children: ReactNode }) {
    return <fieldset className="space-y-2.5 border-t border-stone-200 pt-3"><legend className="float-left mb-2 w-full text-sm font-bold text-stone-900">{title}</legend><div className="clear-both space-y-2.5">{children}</div></fieldset>;
}

export function DownloadDialog({ exam, scale, gaps, config, shown, setConfig, extra, setExtra, mix, setMix, onClose, bare = false, largeSpec = false }: {
    exam: Exam; scale: number; gaps: { missing: string; surplus: string }; config: ExamStyleConfig; shown: ExamStyleConfig; setConfig: (patch: Partial<ExamStyleConfig>) => void;
    extra: Extra; setExtra: (patch: Partial<Extra>) => void; mix: Mix; setMix: (patch: Partial<Mix>) => void; onClose: () => void; /** Bỏ thanh tiêu đề của hộp, thay bằng nút Quay lại ở cột trái. */ bare?: boolean;
    /** Ma trận và bản đặc tả chữ lớn, cả khi xem lẫn khi in. */ largeSpec?: boolean;
}) {
    const [view, setView] = useState<File>('de');
    const [blocked, setBlocked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [wordFailed, setWordFailed] = useState(false);
    const [code, setCode] = useState('');
    const [editing, setEditing] = useState(false);
    const [copied, setCopied] = useState<'' | 'ok' | 'loi'>('');
    const { items, doc } = exam;
    const scores = Object.fromEntries(TYPES.map(({ type }) => [type, doc.units.filter(unit => unit.type === type).reduce((sum, unit) => sum + unit.points, 0)]));
    const style = withPartPoints(shown, scores, extra.partPoints);
    const styleKey = JSON.stringify(style);
    const variants = useMemo(() => mix.count > 1 ? shuffleExam(items, { ...mix, firstCode: shown.examCode,
        keep: Object.fromEntries(Object.entries(mix.keep).map(([type, text]) => [type, text.split(/[^\d]+/).filter(Boolean).map(Number)])) }) : [], [items, mix, shown.examCode]);
    const current = variants.find(variant => variant.code === code) ?? variants[0];
    const previewDe = useMemo(() => current ? examBody(current.questions, { ...style, examCode: current.code }) : examBody(items, style), [current, items, styleKey]);
    const answers = useMemo(() => answerBody(items, style, variants, extra.detailed), [items, styleKey, variants, extra.detailed]);
    const spec = useMemo(() => specParts(matrixExportHtml(doc, false, { large: largeSpec })), [doc, largeSpec]);
    const name = shown.examName.trim() || 'Đề kiểm tra';
    const jobs: Record<File, () => PrintJob> = {
        de: () => ({ html: examPrintDocument(variants.length ? variantsBody(variants, style) : examBody(items, style), name + (variants.length ? ' - ' + variants.length + ' mã đề' : ' - Mã đề ' + shown.examCode)) }),
        dapan: () => ({ html: examPrintDocument(answers, name + ' - Đáp án') }),
        matran: () => ({ html: matrixExportHtml(doc, false, { large: largeSpec }).replace(/<title>[^<]*<\/title>/, '<title>' + (name + ' - Ma trận và đặc tả').replace(/[<&]/g, '') + '</title>'), paginate: true }),
    };
    const print = async (list: PrintJob[]) => {
        setBusy(true);
        try { if (!await printJobs(list)) setBlocked(true); } finally { setBusy(false); }
    };
    const split = variants.length > 0 && extra.splitWord !== false;
    /** Các file Word của một dòng, dựng từ đúng trang in của dòng đó để giáo viên sửa tiếp. */
    const wordPages = (key: File) => key === 'de' && split
        ? variants.map(({ code, questions }) => ({ key, label: 'Mã đề ' + code, html: examPrintDocument(examBody(questions, { ...style, examCode: code })) }))
        : [{ key, label: { de: variants.length ? variants.length + ' mã đề' : 'Mã đề ' + shown.examCode, dapan: 'Đáp án', matran: 'Ma trận và đặc tả' }[key], html: jobs[key]().html }];
    /** Một file thì tải thẳng; nhiều file thì nén thành một file .zip; tải cả ba dòng thì chỉ dòng có nhiều file mới có thư mục. */
    const word = async (keys: File[]) => {
        setBusy(true); setWordFailed(false);
        try {
            const [{ htmlToWord }, { WORD_PAGES }] = await Promise.all([import('../../src/utils/htmlToWord'), import('../../src/utils/wordDocument')]);
            const done: { path: string; title: string; blob: Blob }[] = [];
            for (const { key, label, html, alone } of keys.flatMap(key => wordPages(key).map((page, _, all) => ({ ...page, alone: all.length === 1 })))) {
                const title = name + ' - ' + label;
                const path = keys.length === 1 ? safeName(label) : alone ? safeName(ZIP_NAMES[key] + (key === 'de' ? ' - ' + label : '')) : ZIP_NAMES[key] + '/' + safeName(label);
                done.push({ title, path: path + '.docx', blob: await htmlToWord(html, title, key === 'matran' ? WORD_PAGES.ngang : WORD_PAGES.doc) });
            }
            if (done.length === 1) saveFile(done[0].blob, done[0].title, '.docx');
            else saveFile(await zipFiles(done), name + (keys.length > 1 ? '' : ' - ' + done.length + ' mã đề'), '.zip');
        } catch (error) { console.error(error); setWordFailed(true); } finally { setBusy(false); }
    };
    const files: { key: File; title: string; text: string; icon: typeof FileText }[] = [
        { key: 'de', title: variants.length ? 'Đề kiểm tra (' + variants.length + ' mã đề)' : 'Đề kiểm tra', text: 'Phát cho học sinh, không kèm đáp án', icon: FileText },
        { key: 'dapan', title: 'Đáp án và hướng dẫn chấm', text: variants.length ? 'Bảng đáp án từng mã, bảng đối chiếu, lời giải' : 'Bảng đáp án, lời giải từng câu', icon: KeyRound },
        { key: 'matran', title: 'Ma trận và bản đặc tả', text: 'Theo mẫu Công văn 7991', icon: Table2 },
    ];
    const text = (key: keyof ExamStyleConfig, label: string, placeholder = '', className = '') => <label className={'block text-sm font-semibold ' + className}>{label}
        <input type="text" className={field + ' mt-1 font-normal'} value={String(config[key] ?? '')} placeholder={placeholder} onChange={event => setConfig({ [key]: event.target.value } as Partial<ExamStyleConfig>)} /></label>;
    const partCount = (type: string) => items.filter(item => item.type === type).length;

    return <Modal wide bare={bare} title="Tải về" onClose={onClose}><div className="space-y-4">
        {/* Màn hình rộng: hai cột cuộn riêng (93px là thanh tiêu đề và lề của hộp). Xem file khác thì cột bên phải về đầu trang. */}
        <div className="grid items-start gap-4 min-[900px]:grid-cols-[360px_minmax(0,1fr)]">
            <div className={'space-y-4 ' + column + (bare ? taller : tall)}>
                {bare && <div className="sticky top-0 z-10 !-mb-1 hidden bg-[#f8f9fd] pb-2 min-[900px]:block"><button type="button" className="-ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-stone-700 hover:bg-stone-200/60" title="Đóng trang tải về (Esc)" onClick={onClose}><ArrowLeft aria-hidden="true" className="size-4" />Quay lại</button></div>}
                {(Math.abs(doc.totalScore - scale) > 1e-6 || gaps.missing || gaps.surplus) && <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950" role="status">
                    {Math.abs(doc.totalScore - scale) > 1e-6 && <strong>Đề đang có {vn(doc.totalScore)} điểm, chưa đúng thang {vn(scale)} điểm. </strong>}
                    {(gaps.missing || gaps.surplus) && <>So với bảng số câu, ma trận {[gaps.missing && 'còn thiếu ' + gaps.missing, gaps.surplus && 'đang dư ' + gaps.surplus].filter(Boolean).join('; ')}. </>}Vẫn tải được, muốn sửa thì đóng hộp này.</p>}
                <section className={card} aria-labelledby="b3-tai">
                    {/* Cùng khung với ba dòng dưới nên nút thẳng cột với các nút Word. */}
                    <div className="flex items-center gap-3 border-b border-stone-200 px-4 py-3">
                        <FolderDown aria-hidden="true" className="size-5 shrink-0 text-amber-800" />
                        <div className="grid min-w-0 flex-1 grid-cols-3 items-center gap-2 [&>button]:whitespace-nowrap [&>button]:px-1">
                            <div className="col-span-2 min-w-0"><h3 id="b3-tai" className="text-sm font-bold" aria-live="polite">{busy ? 'Đang tạo file…' : 'Tải cả 3 file'}</h3><p className="text-xs text-stone-600">Gộp trong một file .zip</p></div>
                            <button type="button" className={primary} disabled={busy || !items.length} title="Tải một file .zip có đủ đề, đáp án, ma trận" onClick={() => void word(['de', 'dapan', 'matran'])}><Download aria-hidden="true" className="size-4" />Word</button>
                        </div>
                    </div>
                    <ul>{files.map(({ key, title, text: note, icon: Icon }) => <li key={key} className={'flex gap-3 border-t border-stone-100 px-4 py-3 first:border-t-0 ' + (view === key ? 'bg-amber-50' : '')}>
                        <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-amber-800" />
                        {/* Ba dòng cùng một kiểu: tên ở trên, nút ở dưới; nút rộng bằng nhau nên thẳng cột từ trên xuống. */}
                        <div className="min-w-0 flex-1"><p className="text-sm font-semibold">{title}</p><p className="text-xs text-stone-600">{note}</p>
                            <div className="mt-2.5 grid grid-cols-3 gap-2 [&>button]:whitespace-nowrap [&>button]:px-1">
                                <button type="button" aria-pressed={view === key} className={button} onClick={() => setView(key)}>{view === key ? 'Đang xem' : 'Xem'}</button>
                                <button type="button" className={button} disabled={busy || !items.length} onClick={() => void print([jobs[key]()])}><Download aria-hidden="true" className="size-4" />PDF</button>
                                <button type="button" className={button} disabled={busy || !items.length} title="Tải file Word để sửa tiếp" onClick={() => void word([key])}><Download aria-hidden="true" className="size-4" />Word</button>
                            </div></div></li>)}</ul>
                    <p className="border-t border-stone-200 px-4 py-2.5 text-xs text-stone-600">Bấm PDF thì hộp thoại in hiện ra, ở mục máy in chọn “Lưu dưới dạng PDF”. Bấm Word thì file tải thẳng về máy, có nhiều file thì nén thành một file .zip.</p>
                    {wordFailed && <p role="alert" className="border-t border-stone-200 px-4 py-2.5 text-sm font-semibold text-amber-900">Chưa tạo được file Word. Thử bấm lại, hoặc tải bản PDF.</p>}
                </section>
                <section className={card + ' space-y-3 p-4'}><div className="flex items-start justify-between gap-3"><div className="min-w-0 text-sm"><h3 className="font-bold">Đầu đề</h3>
                    <p className="mt-1">{config.schoolName.trim() || <span className="text-amber-800">Chưa ghi tên trường, đề sẽ in dòng chấm</span>}</p><p>{shown.examName}, {config.duration} phút, mã {shown.examCode}</p></div>
                    <button type="button" className={button} onClick={() => setEditing(true)}><Pencil aria-hidden="true" className="size-4" />Sửa</button></div>
                    <div className="flex items-center justify-between gap-3 border-t border-stone-200 pt-3 text-sm"><span><strong>Số mã đề</strong><span className="block text-xs text-stone-600">{mix.count > 1 ? 'Tự trộn thành mã ' + examCodes(shown.examCode, mix.count).join(', ') : 'Tăng lên thì web tự trộn đề'}</span></span>
                        <Stepper label="Số mã đề" value={mix.count} min={1} max={MAX_EXAM_VARIANTS} onChange={value => setMix({ count: value })} /></div>
                    {mix.count > 1 && <Toggle checked={extra.splitWord !== false} onChange={value => setExtra({ splitWord: value })} label="Mỗi mã một file Word" hint={extra.splitWord !== false ? mix.count + ' file nằm trong một file .zip' : 'Các mã nằm chung một file Word'} />}
                </section>

                <details className={card + ' group'}>
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 text-sm font-bold [&::-webkit-details-marker]:hidden">{EXTRAS[view]} <span className="ml-2 mr-auto font-normal text-stone-600">không bắt buộc</span><ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" /></summary>
                    <div className="space-y-4 px-4 pb-4">
                        {view === 'de' && <>
                            <Group title="Màu và phông chữ">
                                <label className="flex items-center justify-between gap-3 text-sm">Màu tiêu đề<input type="color" className="h-9 w-14 cursor-pointer rounded border border-stone-300 bg-white p-0.5" value={config.isCustomColor ? config.customColor : config.themeColor} onChange={event => setConfig({ isCustomColor: true, customColor: event.target.value })} /></label>
                                <label className="flex items-center justify-between gap-3 text-sm">Màu công thức<input type="color" className="h-9 w-14 cursor-pointer rounded border border-stone-300 bg-white p-0.5" value={config.mathColor} onChange={event => setConfig({ mathColor: event.target.value })} /></label>
                                <label className="block text-sm">Phông chữ<select className={field + ' mt-1'} value={config.mathFont} onChange={event => setConfig({ mathFont: event.target.value })}><option value="Latin Modern">Latin Modern (Chuẩn Overleaf)</option><option>Times New Roman</option><option value="Computer Modern">Computer Modern (Cổ điển)</option></select></label>
                            </Group>
                            <Group title="Khung đề">
                                <Toggle checked={config.enableBox} onChange={value => setConfig({ enableBox: value })} label="In đầu đề (sở, trường, tên bài)" />
                                <Toggle checked={config.enableSectionTitles} onChange={value => setConfig({ enableSectionTitles: value })} label="In tiêu đề từng phần" hint="Tắt thì câu được đánh số liền từ đầu đến cuối" />
                                {config.enableSectionTitles && <Toggle checked={extra.partPoints} onChange={value => setExtra({ partPoints: value })} label="Ghi điểm cạnh tiêu đề phần" />}
                                <Toggle checked={config.shortAnswerBoxes} onChange={value => setConfig({ shortAnswerBoxes: value })} label="Kẻ ô ghi đáp số (Trả lời ngắn)" />
                                <Toggle checked={config.enableWatermark} onChange={value => setConfig({ enableWatermark: value })} label="In hình mờ" />
                                {config.enableWatermark && text('watermarkText', 'Chữ của hình mờ')}
                                {text('questionPrefix', 'Chữ đứng trước số câu', 'Câu')}
                            </Group>
                            {config.enableSectionTitles && <Group title="Chữ của tiêu đề phần">
                                {text('choice4Title', 'Phần I')}{text('choice4Note', 'Hướng dẫn phần I')}{text('trueFalseTitle', 'Phần II')}{text('trueFalseNote', 'Hướng dẫn phần II')}
                                {text('shortAnswerTitle', 'Phần III')}{text('shortAnswerNote', 'Hướng dẫn phần III')}{text('writtenTitle', 'Phần IV')}{text('writtenNote', 'Hướng dẫn phần IV')}
                            </Group>}
                            <Group title="Cách trộn đề">
                                <Toggle checked={mix.questions} onChange={value => setMix({ questions: value })} label="Đổi thứ tự câu trong từng phần" hint="Phần IV giữ nguyên ở mọi mã đề" />
                                <Toggle checked={mix.choices} onChange={value => setMix({ choices: value })} label="Đổi chỗ phương án A, B, C, D" />
                                <Toggle checked={mix.statements} onChange={value => setMix({ statements: value })} label="Đổi chỗ ý a, b, c, d (Đúng/Sai)" hint="Chỉ bật khi các ý không dùng kết quả của nhau" />
                                {mix.questions && SHUFFLE_PARTS.filter(({ type }) => !isFixedPart(type) && partCount(type) > 1).map(({ type, part }) => <label key={type} className="flex items-center gap-2 text-sm">Phần {part}, giữ yên câu
                                    <input type="text" inputMode="numeric" className={field + ' min-w-0 flex-1'} value={mix.keep[type] ?? ''} placeholder={'ví dụ: 1, ' + partCount(type)} onChange={event => setMix({ keep: { ...mix.keep, [type]: event.target.value } })} /></label>)}
                                <button type="button" className={button} onClick={() => setMix({ seed: Math.floor(Math.random() * 1e9) })}><Shuffle aria-hidden="true" className="size-4" />Trộn lại</button>
                            </Group>
                            <Group title="Khác">
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" className={button} onClick={() => { const tex = generateExamLatex(current?.questions ?? items, { ...style, ...(current ? { examCode: current.code } : {}), exportAnswerTable: true, exportDetailedSolution: true });
                                        navigator.clipboard?.writeText(tex).then(() => setCopied('ok'), () => setCopied('loi')) ?? setCopied('loi'); setTimeout(() => setCopied(''), 2500); }}>{copied === 'ok' ? <Check aria-hidden="true" className="size-4" /> : <Copy aria-hidden="true" className="size-4" />}<span aria-live="polite">{copied === 'ok' ? 'Đã copy' : copied === 'loi' ? 'Không copy được' : 'Copy mã nguồn'}</span></button>
                                    <button type="button" className={button} onClick={() => downloadTexFile(generateExamLatex(items, { ...style, exportAnswerTable: true, exportDetailedSolution: true }), 'De_Thi_Ma_' + shown.examCode + '.tex')}><Download aria-hidden="true" className="size-4" />Tải mã nguồn .tex</button>
                                    <button type="button" className={button} onClick={() => openInOverleaf(generateExamLatex(items, { ...style, exportAnswerTable: true, exportDetailedSolution: true }))}>Mở bằng Overleaf</button>
                                    <button type="button" className={button} onClick={() => { const { headerTitle, schoolName, examName, subject, duration, examCode } = config; setConfig({ ...DEFAULT_EXAM_STYLE, mathFont: 'Latin Modern', headerTitle, schoolName, examName, subject, duration, examCode }); }}>Khôi phục mặc định</button></div>
                            </Group>
                        </>}
                        {/* Đáp án lấy màu, chữ và thứ tự câu của đề nên các ô đó chỉ nằm ở phần của đề. */}
                        {view === 'dapan' && <div className="space-y-3 border-t border-stone-200 pt-3">
                            <Toggle checked={extra.detailed} onChange={value => setExtra({ detailed: value })} label="Đáp án kèm lời giải từng câu" hint="Tắt thì chỉ còn bảng đáp án" />
                            <p className="text-sm text-stone-700">Phông chữ, màu, tiêu đề phần và cách trộn lấy theo đề. <button type="button" className="font-semibold text-amber-900 underline underline-offset-2" onClick={() => setView('de')}>Chỉnh ở phần đề</button></p></div>}
                        {view === 'matran' && <Group title="Thêm vào ma trận và bản đặc tả">
                            <label className="block text-sm font-semibold">Thời điểm kiểm tra<input className={field + ' mt-1 font-normal'} value={extra.assessmentTime} placeholder="Ví dụ: Giữa học kì II, năm học 2026–2027" onChange={event => setExtra({ assessmentTime: event.target.value })} /></label>
                            <label className="block text-sm font-semibold">Phạm vi kiến thức<textarea rows={2} className={field + ' mt-1 font-normal'} value={extra.scope} placeholder="Để trống thì lấy tên chương" onChange={event => setExtra({ scope: event.target.value })} /></label>
                        </Group>}
                    </div>
                </details>
            </div>

            <div key={view} className={'min-w-0 space-y-4 ' + column + (bare ? taller : tall)}>
                {view === 'de' && variants.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Xem mã đề</span>
                    {variants.map(variant => <button key={variant.code} type="button" aria-pressed={variant === current} onClick={() => setCode(variant.code)}
                        className={'min-h-9 rounded-lg border px-3 font-semibold ' + (variant === current ? 'border-amber-700 bg-amber-50 text-amber-950' : 'border-stone-300 bg-white hover:bg-stone-100')}>{variant.code}</button>)}
                    {current && <button type="button" className={button} disabled={busy} onClick={() => void print([{ html: examPrintDocument(examBody(current.questions, { ...style, examCode: current.code }), name + ' - Mã đề ' + current.code) }])}><Download aria-hidden="true" className="size-4" />Chỉ tải mã {current.code}</button>}</div>}
                {view === 'matran' ? <Paper key="matran" css={spec.css + SPEC_CSS} html={spec.body} natural={1130} label="Xem trước ma trận và bản đặc tả" />
                    : <Paper key="de" css={PREVIEW_CSS} html={view === 'de' ? previewDe : answers} natural={800} label={view === 'de' ? 'Xem trước đề' : 'Xem trước đáp án'} />}
            </div>
        </div>
        {editing && <HeaderForm config={config} setConfig={setConfig} onClose={() => setEditing(false)} />}
        {blocked && <Modal title="Chưa mở được trang in" onClose={() => setBlocked(false)} footer={<button type="button" className={primary} onClick={() => setBlocked(false)}>Đã hiểu</button>}>
            <div className="space-y-2 text-sm"><p>Trình duyệt đang chặn cửa sổ in. Cho phép cửa sổ bật lên (pop-up) của trang này rồi bấm tải lại.</p></div></Modal>}
        <span className="sr-only">{vn(doc.totalScore)} điểm</span>
    </div></Modal>;
}

/** Các dòng in trên đầu đề; mở từ nút ngay trên tờ đề. */
export function HeaderForm({ config, setConfig, onClose }: { config: ExamStyleConfig; setConfig: (patch: Partial<ExamStyleConfig>) => void; onClose: () => void }) {
    const text = (key: keyof ExamStyleConfig, label: string, placeholder = '') => <label className="block text-sm font-semibold">{label}
        <input type="text" className={field + ' mt-1 !text-base font-normal'} value={String(config[key] ?? '')} placeholder={placeholder} onChange={event => setConfig({ [key]: event.target.value } as Partial<ExamStyleConfig>)} /></label>;
    return <Modal title="Đầu đề" onClose={onClose} footer={<button type="button" className={primary} onClick={onClose}>Xong</button>}>
        <form className="space-y-3" onSubmit={event => { event.preventDefault(); onClose(); }}>
            {text('headerTitle', 'Sở hoặc đơn vị cấp trên', 'Ví dụ: SỞ GD&ĐT AN GIANG')}{text('schoolName', 'Tên trường', 'Ví dụ: TRƯỜNG THPT ...')}{text('examName', 'Tên bài kiểm tra', 'Ví dụ: KIỂM TRA GIỮA HỌC KÌ II')}
            <div className="grid grid-cols-2 gap-3">{text('subject', 'Môn')}{text('examCode', 'Mã đề', '101')}</div>
            <div className="flex items-center justify-between gap-3 text-sm font-semibold">Thời gian (phút)<Stepper label="Thời gian làm bài (phút)" value={config.duration} step={5} min={5} max={180} onChange={value => setConfig({ duration: value })} /></div>
            <button type="submit" hidden /></form></Modal>;
}
