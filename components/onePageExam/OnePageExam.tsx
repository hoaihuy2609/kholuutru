import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Atom, Download, FileText, LayoutGrid, Undo2 } from 'lucide-react';
import 'katex/dist/katex.min.css';
import '../../src/fonts/latin-modern/latin-modern.css';
import { DEFAULT_EXAM_STYLE, type ExamStyleConfig } from '../../src/services/examLatexService';
import { examImageKey, examImageWidth, type ExamImageWidths } from '../../src/utils/examImageSizes';
import { MAX_QUESTION_IMAGE_WIDTH, MIN_QUESTION_IMAGE_WIDTH } from '../../src/utils/questionImage';
import { balancePlan, carryMarks, cellName, cellOf, colOf, deriveExam, LESSONS, loadBank, makeExam, mostEssay, partScore, pickOne, priceOf, pointOf, readEssays, selOf, sortIds, twinExam, typeOf, TYPES, COLS, type Plan, type Bank, type BankEntry, type Points, type QType, type Ratio, type Sel, type Wanted } from '../../src/utils/onePageExam';
import { followPrice, type Mark, type Marks } from '../../src/utils/essayMarks';
import { FRAME, MatrixPane } from './MatrixPane';
import { ExamPane, type Flash, type View } from './ExamPane';
import { DownloadDialog, HeaderForm, type Extra, type Mix } from './DownloadDialog';
import { BankDrawer, type Picking } from './BankDrawer';
import { button, primary } from './controls';

/** Bản một trang lưu riêng, không đụng tới những gì bản cũ đã lưu trên máy. */
const KEY = 'pv_soan_de_1_trang_v1', PAST_KEY = KEY + '_buoc';
const ALL = LESSONS.map(lesson => lesson.id);
type Pane = 'matran' | 'de';

interface Saved {
    lessons: number[]; wanted: Wanted; auto: boolean; points: Points; scale: number; ratioOn: boolean; ratio: Ratio; chosen: string[]; outcomes: Record<string, string>; marks: Marks;
    widths: ExamImageWidths; config: ExamStyleConfig; extra: Extra; mix: Mix;
}
/** Mở ra có sẵn số câu và điểm theo khung mẫu; ma trận để trống cho giáo viên tự chia. */
const fresh = (): Saved => ({ lessons: ALL, wanted: FRAME.wanted, auto: true, points: FRAME.points, scale: 10, ratioOn: true, ratio: FRAME.ratio,
    chosen: [], outcomes: {}, marks: {}, widths: {},
    config: { ...DEFAULT_EXAM_STYLE, mathFont: 'Latin Modern', headerTitle: '', schoolName: '', examName: 'KIỂM TRA ĐỊNH KÌ', subject: 'Vật lí 10', duration: FRAME.duration },
    extra: { assessmentTime: '', scope: '', partPoints: true, detailed: true }, mix: { count: 1, questions: true, choices: true, statements: false, seed: 20261222, keep: {} } });
function load(bank: Bank): { saved: Saved; lost: number } | undefined {
    try {
        const value = JSON.parse(localStorage.getItem(KEY) ?? 'null');
        if (!value || !Array.isArray(value.chosen)) return undefined;
        const chosen = value.chosen.filter((id: string) => bank.byId.has(id)), start = fresh();
        return { lost: value.chosen.length - chosen.length, saved: { ...start, ...value, chosen, marks: value.marks && typeof value.marks === 'object' ? value.marks : {}, config: { ...start.config, ...value.config }, extra: { ...start.extra, ...value.extra }, mix: { ...start.mix, ...value.mix } } };
    } catch { return undefined; }
}
type Past = Pick<Saved, 'chosen' | 'wanted' | 'points' | 'outcomes' | 'marks' | 'lessons' | 'scale'>;
/** Một bước đã làm: trạng thái trước đó và câu mô tả, hiện khi rê chuột vào nút Hoàn tác và đọc cho trình đọc màn hình. */
type Step = Past & { text: string };

/** Các bước hoàn tác cũng được nhớ, tải lại trang vẫn lùi được. */
function loadPast(bank: Bank): Step[] {
    try {
        const value = JSON.parse(localStorage.getItem(PAST_KEY) ?? '[]');
        return Array.isArray(value) ? value.filter(step => typeof step?.text === 'string' && Array.isArray(step.chosen) && step.chosen.every((id: string) => bank.byId.has(id)) && step.wanted && step.points).map(step => ({ ...step, marks: step.marks ?? {} })) : [];
    } catch { return []; }
}
function store(state: Saved, past: Step[]) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(PAST_KEY, JSON.stringify(past)); } catch { /* Trình duyệt chặn bộ nhớ thì vẫn soạn được, chỉ không nhớ sau khi tải lại. */ }
}

/** Soạn đề trên một trang: bảng số câu và điểm, ma trận ở bên trái, đề hoặc bản đặc tả ở bên phải. */
export default function OnePageExam({ candidates, onExit }: { candidates: readonly BankEntry[]; onExit: () => void }) {
    const bank = useMemo(() => loadBank(candidates), [candidates]);
    // Không có kho thì không mở phần soạn: bản nháp đang lưu sẽ bị coi là toàn câu đã mất.
    if (!bank.list.length) return <div className="mx-auto max-w-md space-y-3 py-16 text-center text-stone-900">
        <p className="text-lg font-bold">Chưa tải được kho câu hỏi</p><p className="text-sm text-stone-700">Kiểm tra mạng rồi tải lại trang. Đề đang soạn dở vẫn còn trên máy này.</p>
        <div className="flex justify-center gap-2"><button type="button" className={primary} onClick={() => window.location.reload()}>Tải lại trang</button><button type="button" className={button} onClick={onExit}>Về bản cũ</button></div></div>;
    return <Builder bank={bank} onExit={onExit} />;
}

function useMedia(query: string) {
    const [matches, setMatches] = useState(() => matchMedia(query).matches);
    useEffect(() => {
        const media = matchMedia(query), change = () => setMatches(media.matches);
        media.addEventListener('change', change);
        return () => media.removeEventListener('change', change);
    }, [query]);
    return matches;
}

function Builder({ bank, onExit }: { bank: Bank; onExit: () => void }) {
    const [{ saved, lost }] = useState(() => load(bank) ?? { saved: undefined, lost: 0 });
    const [state, setState] = useState<Saved>(() => saved ?? fresh());
    const [past, setPast] = useState<Step[]>(() => saved ? loadPast(bank) : []);
    const [flash, setFlash] = useState<Flash>({ ids: [], at: 0 });
    const [picking, setPicking] = useState<Picking>();
    const [image, setImage] = useState<{ id: string; src: string; label: string }>();
    const [showAnswers, setShowAnswers] = useState(false);
    const [view, setView] = useState<View>('de');
    const [pane, setPane] = useState<Pane>(() => state.chosen.length ? 'de' : 'matran');
    const [open, setOpen] = useState<'' | 'tai' | 'dau'>('');
    const wide = useMedia('(min-width: 900px)'), roomy = useMedia('(min-width: 1280px)');
    /** Chỗ trên thanh đầu trang dành cho hàng nút của đề. Màn hình hẹp không đủ chỗ thì hàng nút nằm ngay trên đề. */
    const [bar, setBar] = useState<HTMLElement | null>(null);
    const [toast, setToast] = useState(saved?.chosen.length || lost ? { text: 'Đã mở lại đề đang làm dở.' + (lost ? ' Có ' + lost + ' câu không còn trong kho nên đã bỏ ra.' : ''), at: 1 } : undefined);
    const seen = useRef(new Set<string>());
    const clock = useRef(1);
    const patch = (value: Partial<Saved>) => setState(previous => ({ ...previous, ...value }));
    const { lessons, wanted, auto, points, scale, ratioOn, ratio, chosen, outcomes, marks, widths, config, extra, mix } = state;

    // Chỉ lưu khi có sửa; đóng trang hoặc về bản cũ thì lưu ngay phần chưa kịp lưu.
    const stored = useRef({ state, past }), latest = useRef({ state, past });
    latest.current = { state, past };
    const flush = useRef(() => {
        const now = latest.current;
        if (now.state === stored.current.state && now.past === stored.current.past) return;
        stored.current = now;
        store(now.state, now.past);
    }).current;
    useEffect(() => { const timer = setTimeout(flush, 300); return () => clearTimeout(timer); }, [state, past]);
    useEffect(() => { window.addEventListener('pagehide', flush); return () => { window.removeEventListener('pagehide', flush); flush(); }; }, []);
    useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(undefined), 6500); return () => clearTimeout(timer); }, [toast]);

    const shown = useMemo<ExamStyleConfig>(() => ({ ...config, headerTitle: config.headerTitle.trim() || 'SỞ GD&ĐT ……………………', schoolName: config.schoolName.trim() || 'TRƯỜNG ……………………',
        examName: config.examName.trim() || 'KIỂM TRA ĐỊNH KÌ', examCode: config.examCode.trim() || '101' }), [config]);
    const title = shown.examName + (config.subject.trim() ? ' - ' + config.subject.trim().toLocaleUpperCase('vi') : '');
    const exam = useMemo(() => deriveExam(bank, chosen, points, { title, school: config.schoolName, duration: config.duration, examCode: config.examCode,
        assessmentTime: extra.assessmentTime, scope: extra.scope, targetScore: scale }, outcomes, widths, marks),
        [chosen, points, title, config.schoolName, config.duration, config.examCode, extra.assessmentTime, extra.scope, scale, outcomes, widths, marks]);
    // Lúc mới mở, chọn sẵn ô của câu đầu tiên để thấy ngay ô và câu sáng cùng nhau.
    const [sel, setSel] = useState<Sel | undefined>(() => exam.items[0] && selOf(bank.byId.get(exam.items[0].id)!));

    const say = (text: string) => setToast({ text, at: ++clock.current });
    const light = (ids: string[], act?: string, scroll = false) => setFlash({ ids, at: ++clock.current, act, scroll });
    /** Mọi thay đổi có thể hoàn tác. Đổi câu trong đề thì điểm riêng của câu tự luận đi theo câu thay nó. */
    const change = (value: Partial<Past>, text: string) => {
        setPast(previous => [...previous.slice(-39), { chosen, wanted, points, outcomes, marks, lessons, scale, text }]); setToast(undefined);
        if (!value.chosen) { patch(value); return; }
        const kept = carryMarks(marks, chosen, value.chosen, exam.essays), now: Plan = { wanted, points, own: readEssays(bank, value.chosen, points, kept).own };
        // Câu mang điểm riêng rời khỏi đề thì tổng điểm Tự luận đổi: đang tự cân thì bù lại luôn.
        const next = auto && now.own !== exam.own ? balancePlan(now, 'written', scale, mixed) : now;
        patch({ ...value, marks: kept, wanted: next.wanted, points: next.points });
    };
    const last = past[past.length - 1];
    const undo = () => { if (!last) return; const { text: _, ...before } = last; setPast(past.slice(0, -1)); patch(before); setToast(undefined); setImage(undefined); };
    const nameOf = (id: string) => 'câu ' + exam.numbers.get(id) + ' phần ' + typeOf(bank.byId.get(id)!.item.type).part;
    const withLessons = (ids: readonly string[]) => ALL.filter(id => lessons.includes(id) || ids.some(item => bank.byId.get(item)!.lesson === id));

    const mixed = COLS.filter(col => col.type === 'trac_nghiem').reduce((sum, col) => sum + chosen.filter(id => bank.byId.get(id)!.col === col.key).length * pointOf(col, points), 0);
    const inType = (ids: readonly string[], type: QType) => ids.filter(id => bank.byId.get(id)!.item.type === type).length;
    const plan: Plan = { wanted, points, own: exam.own };
    const priced = (next: Plan, type: QType) => priceOf(type, next.points) !== priceOf(type, points);
    /** Câu kể những phần web tự bù và chỗ ma trận đang dư sau khi đổi bảng 1. */
    function moves(next: Plan, edited?: QType) {
        const moved = TYPES.filter(({ type }) => type === edited ? type !== 'written' && auto && priced(next, type) : (priced(next, type) || next.wanted[type] !== wanted[type] || partScore(next, type, mixed) !== partScore(plan, type, mixed)));
        const over = TYPES.filter(({ type }) => inType(chosen, type) > next.wanted[type]).map(({ type, name }) => (inType(chosen, type) - next.wanted[type]) + ' câu ' + name);
        return ((moved.length ? moved.map(({ type, name }) => name + (type === edited ? ' thành ' : ' tự đổi thành ') + String(partScore(next, type, mixed)).replace('.', ',') + ' điểm, ' + next.wanted[type] + ' câu' + (priced(next, type) ? ', mỗi câu ' + String(priceOf(type, next.points)).replace('.', ',') + ' điểm' : '')).join('; ') + '.' : '') + (over.length ? ' Ma trận đang dư ' + over.join(', ') + '.' : '')).trim();
    }
    /** Đổi bảng số câu và điểm. Ma trận giữ nguyên, chỉ báo chỗ web tự bù và chỗ ma trận đang dư. */
    function setPlan(next: Plan, edited?: QType) {
        // Đặt lại điểm chung của Tự luận thì các câu thôi mang điểm riêng.
        const uniform = next.own === undefined && (plan.own !== undefined || priced(next, 'written'));
        change({ wanted: next.wanted, points: next.points, ...(uniform ? { marks: followPrice(marks) } : {}) }, (edited !== 'written' && moves(next, edited)) || (edited ? typeOf(edited).name + ' thành ' + String(partScore(next, edited, mixed)).replace('.', ',') + ' điểm, ' + next.wanted[edited] + ' câu. ' + (edited === 'written' ? moves(next, edited) : '') : 'Đã sửa bảng số câu và điểm.').trim());
    }
    /** Sửa điểm hoặc bỏ bớt ý của một câu tự luận trong đề. Đang tự cân thì Trắc nghiệm, Trả lời ngắn bù lại như khi sửa ở bảng 1. */
    function setMark(id: string, mark: Mark, text: string, warn = '') {
        const nextMarks: Marks = { ...marks, [id]: mark };
        const read = readEssays(bank, chosen, points, nextMarks), totals = [...read.essays.values()];
        let next: Plan = { wanted, points, own: read.own };
        // Mọi câu cùng một điểm mới thì đó là điểm chung ở bảng 1.
        if (next.own !== undefined && totals.length === wanted.written && totals[0].total > 0 && totals.every(essay => essay.total === totals[0].total)) next = { wanted, points: { ...points, 'written:0': totals[0].total } };
        if (auto) next = balancePlan(next, 'written', scale, mixed);
        const rest = moves(next, 'written');
        change({ marks: nextMarks, wanted: next.wanted, points: next.points }, text + (rest ? ' ' + rest : ''));
        const note = [warn, next.wanted === wanted ? '' : rest].filter(Boolean).join(' ');
        if (note) say(note);
    }
    /** Chỉ chạy khi giáo viên bấm nhờ web chia giúp. */
    function make() {
        chosen.forEach(id => seen.current.add(id));
        const use = points, target = ratioOn ? ratio : undefined;
        const { ids, short } = makeExam(bank, lessons, wanted, target, use, seen.current, new Set(chosen));
        const sorted = sortIds(bank, ids);
        setSel(undefined); setView('de');
        const notes = short.map(item => 'Kho của các bài này: ' + item + '.');
        if (target) {
            const next = deriveExam(bank, sorted, use, { targetScore: scale }, {}, {}).doc;
            const share = [1, 2, 3].map(level => Math.round(next.levelScores[level] / (next.totalScore || 1) * 1000) / 10);
            if (share.some((value, index) => Math.abs(value - target[index]) > 2.6)) notes.push('Mức độ gần nhất chọn được là ' + share.join(' / ').replace(/\./g, ',') + ' %.');
        }
        change({ chosen: sorted }, 'Đã chia giúp ' + ids.length + ' câu vào ma trận.');
        if (notes.length) say(notes.join(' '));
    }
    function twin() {
        chosen.forEach(id => seen.current.add(id));
        const { chosen: next, kept } = twinExam(bank, chosen, points, seen.current);
        setSel(current => current && { lesson: current.lesson, col: current.col });
        light(next.filter(id => !chosen.includes(id)), 'new');
        change({ chosen: next }, kept ? 'Đã thay ' + (next.length - kept) + ' câu, còn ' + kept + ' câu kho không có câu khác. Ma trận giữ nguyên.' : 'Đã thay cả ' + next.length + ' câu. Ma trận giữ nguyên.');
    }
    function remove(id: string) {
        const old = bank.byId.get(id)!;
        setSel(selOf(old));
        change({ chosen: chosen.filter(item => item !== id) }, 'Đã bỏ ' + nameOf(id) + ', ma trận tự trừ 1 câu ở ô ' + cellName(old.lesson, old.col) + '.');
    }
    function use(id: string) {
        if (!picking) return;
        const fresh = bank.byId.get(id)!;
        if (picking.mode === 'add') { const next = [...chosen, id]; change({ chosen: next, lessons: withLessons(next) }, 'Đã thêm 1 câu vào ô ' + cellName(fresh.lesson, fresh.col) + '.'); setSel(selOf(fresh, true)); light([id], 'new', true); return; }
        const next = chosen.map(item => item === picking.id ? id : item);
        const moved = cellOf(fresh) !== cellOf(bank.byId.get(picking.id)!);
        setPicking(undefined); setSel(selOf(fresh, true)); light([id], 'pick', moved);
        change({ chosen: next, lessons: withLessons(next) }, moved ? 'Đã đổi câu. Câu mới thuộc ô ' + cellName(fresh.lesson, fresh.col) + ', ma trận đã sửa theo.' : 'Đã đổi câu, ma trận giữ nguyên.');
    }
    function setCell(lesson: number, col: string, count: number) {
        const inside = chosen.filter(id => cellOf(bank.byId.get(id)!) === lesson + '|' + col);
        setSel({ lesson, col });
        const text = (after: number) => (after > inside.length ? 'Đã thêm ' + (after - inside.length) + ' câu vào ô ' : 'Đã bớt ' + (inside.length - after) + ' câu ở ô ') + cellName(lesson, col) + '.';
        if (count < inside.length) { const drop = new Set(inside.slice(count)); change({ chosen: chosen.filter(id => !drop.has(id)) }, text(count)); return; }
        const next = [...chosen], added: string[] = [];
        for (let index = inside.length; index < count; index++) {
            const candidate = pickOne(bank, lesson, col, next, points, seen.current);
            if (!candidate) break;
            next.push(candidate.item.id); added.push(candidate.item.id);
        }
        if (added.length) { change({ chosen: next, lessons: withLessons(next) }, text(inside.length + added.length)); light(added, 'new', wide); setView('de'); }
        if (inside.length + added.length < count) say('Kho chỉ có ' + (inside.length + added.length) + ' câu ở ô ' + cellName(lesson, col) + '.');
    }
    function setLesson(lesson: number, on: boolean) {
        const rest = ALL.filter(id => id === lesson ? on : lessons.includes(id));
        if (!rest.length) { say('Đề phải có ít nhất một bài.'); return; }
        // Web không tự lấy câu bài khác lấp vào: giáo viên tự chia lại.
        const next = on ? chosen : chosen.filter(id => bank.byId.get(id)!.lesson !== lesson), gone = chosen.length - next.length;
        if (!on && sel?.lesson === lesson) setSel(undefined);
        change({ lessons: rest, chosen: next }, on ? 'Đã thêm Bài ' + lesson + '. Gõ số câu vào các ô của bài.' : 'Đã bỏ Bài ' + lesson + (gone ? ' cùng ' + gone + ' câu của bài. Chia lại ' + gone + ' câu này cho bài khác nhé.' : '.'));
    }
    /** Chọn từ đề: đánh dấu câu và ô của nó. */
    const selectQuestion = (id: string) => setSel(selOf(bank.byId.get(id)!, true));
    const goQuestion = (id: string) => { selectQuestion(id); setView('de'); setPane('de'); light([id], undefined, true); };
    function selectCell(next?: Sel) {
        setSel(next);
        if (!next || !wide) return;
        const first = exam.items.find(item => { const candidate = bank.byId.get(item.id)!; return candidate.lesson === next.lesson && candidate.col === next.col; });
        if (first && view === 'de') light([first.id], undefined, true);
    }

    const imageItem = image && exam.items.find(item => item.id === image.id);
    const imageWidth = image && imageItem ? examImageWidth(imageItem, image.src, widths) ?? MAX_QUESTION_IMAGE_WIDTH : 100;
    const setConfig = (value: Partial<ExamStyleConfig>) => setState(previous => ({ ...previous, config: { ...previous.config, ...value } }));
    const paneTab = (key: Pane, label: string, Icon: typeof FileText) => <button type="button" role="tab" aria-selected={pane === key} onClick={() => { setPane(key); if (key === 'matran') window.scrollTo({ top: 0 }); }}
        className={'inline-flex min-h-11 flex-1 items-center justify-center gap-2 border-b-[3px] text-sm font-bold ' + (pane === key ? 'border-amber-800 text-amber-900' : 'border-transparent text-stone-600')}><Icon aria-hidden="true" className="size-4" />{label}</button>;

    // Bỏ lề của trang bao ngoài, cả lề dưới: dư vài chục px ở đáy là trang trôi xuống và cột trái bị đẩy khuất dưới thanh trên cùng.
    return <div className="-mx-4 -my-4 text-stone-900 md:-mx-8 md:-my-8 lg:-mx-12">
        <header className="sticky top-0 z-30 border-b border-stone-200 bg-[#F1F0EC] shadow-[0_0_0_100vmax_#F1F0EC] [clip-path:inset(0_-100vmax)]">
            <div className="flex items-center gap-2 px-4 py-2">
                {/* Rộng bằng cột ma trận, để hàng nút của đề bắt đầu thẳng mép trái tờ đề. */}
                <div className={'flex items-center gap-2 ' + (roomy ? 'basis-[calc(max(440px,30%)+8px)]' : 'mr-auto')}>
                    <h1 className="hidden min-w-0 items-center gap-2 font-semibold sm:flex"><span className="grid size-7 shrink-0 place-items-center rounded-md bg-[#6B7CDB] text-white"><Atom aria-hidden="true" className="size-4" /></span><span>PhysiVault</span><span className="sr-only">: soạn đề kiểm tra Vật lí 10</span>
                        <span className="hidden whitespace-nowrap rounded bg-stone-200 px-1.5 py-0.5 text-xs font-semibold text-stone-700 md:inline">Bản dùng thử</span></h1>
                    <button type="button" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-sm font-semibold text-stone-700 underline-offset-4 hover:underline max-sm:-ml-2 sm:ml-2" title="Đề đang soạn ở đây vẫn được giữ" onClick={onExit}><ArrowLeft aria-hidden="true" className="size-4" />Về bản cũ</button>
                </div>
                {roomy && <div ref={setBar} className="mr-auto flex items-center gap-1.5" />}
                <button type="button" className={button + ' !min-h-11 whitespace-nowrap disabled:opacity-40'} disabled={!last} title={last && 'Bỏ bước vừa làm: ' + last.text} onClick={undo}><Undo2 aria-hidden="true" className="size-4" />Hoàn tác</button>
                <button type="button" className={primary + ' whitespace-nowrap sm:!px-6 sm:!text-base'} disabled={!exam.items.length} onClick={() => setOpen('tai')}><Download aria-hidden="true" className="size-5" />Tải về</button>
            </div>
            <div role="tablist" aria-label="Ma trận hoặc đề" className="flex border-t border-stone-200 bg-white min-[900px]:hidden">{paneTab('matran', 'Ma trận', LayoutGrid)}{paneTab('de', 'Đề', FileText)}</div>
        </header>
        <div className="grid items-start gap-4 px-4 py-4 min-[900px]:grid-cols-[max(440px,30%)_minmax(0,1fr)]">
            <div className={'min-[900px]:max-h-[calc(100dvh-93px)] min-w-0 min-[900px]:sticky min-[900px]:top-[73px] min-[900px]:block min-[900px]:overflow-y-auto min-[900px]:overscroll-contain ' + (pane === 'matran' ? '' : 'hidden')}>
                <MatrixPane bank={bank} exam={exam} chosen={chosen} lessons={lessons} onLesson={setLesson} sel={sel} onSelect={selectCell} wanted={wanted} auto={auto} setAuto={value => { patch({ auto: value }); if (value) { const next = balancePlan(plan, undefined, scale, mixed); if (next.wanted !== wanted) setPlan(next); } }} onPlan={setPlan} onCell={setCell} onQuestion={goQuestion}
                    onAdd={cell => setPicking({ mode: 'add', type: colOf(cell.col).type, lesson: cell.lesson, col: cell.col })} points={points} setPoints={value => change({ points: value }, 'Đã sửa điểm mỗi câu trắc nghiệm.')} scale={scale} setScale={value => { const next = auto ? balancePlan(plan, undefined, value, mixed) : plan; change({ wanted: next.wanted, points: next.points, scale: value }, 'Đã đổi thang điểm thành ' + String(value).replace('.', ',') + '.'); }} outcomes={outcomes}
                    ratioOn={ratioOn} setRatioOn={value => patch({ ratioOn: value })} ratio={ratio} setRatio={value => patch({ ratio: value })} duration={config.duration} setDuration={value => setConfig({ duration: value })}
                    onMake={make} onFrame={() => { patch({ ratio: FRAME.ratio, ratioOn: true }); setConfig({ duration: FRAME.duration }); change({ wanted: FRAME.wanted, points: FRAME.points, scale: 10, marks: {} }, 'Bảng 1 đã về khung mẫu, ma trận giữ nguyên.'); }} onEmpty={() => { change({ chosen: [] }, 'Đã xóa hết câu trong ma trận.'); setSel(undefined); }} />
            </div>
            <div className={'min-w-0 min-[900px]:block ' + (pane === 'de' ? '' : 'hidden')}>
                <ExamPane bar={bar} bank={bank} exam={exam} config={shown} partPoints={extra.partPoints} view={view} setView={value => { setView(value); setImage(undefined); }} sel={sel} onSelect={selectQuestion} flash={flash}
                    showAnswers={showAnswers} setShowAnswers={setShowAnswers} outcomes={outcomes} onPick={id => setPicking({ mode: 'swap', id })} onRemove={remove} onAdd={(type: QType) => setPicking({ mode: 'add', type })}
                    onImage={(id, src, label) => setImage({ id, src, label })} onHeader={() => setOpen('dau')} onTwin={twin} marks={marks} onMark={setMark} onSay={say} most={mostEssay(scale)} visible={wide || pane === 'de'}
                    onOutcome={(keys, text) => change({ outcomes: { ...outcomes, ...Object.fromEntries(keys.map(key => [exam.stable(key), text])) } }, 'Đã sửa một yêu cầu cần đạt.')} onJump={goQuestion} hasEdits={exam.editedKeys.size > 0} onClearEdits={() => change({ outcomes: {} }, 'Đã trả các yêu cầu cần đạt về như cũ.')} />
            </div>
        </div>
        {picking && <BankDrawer key={JSON.stringify(picking)} bank={bank} picking={picking} chosen={chosen} onUse={use} onClose={() => setPicking(undefined)}
            title={picking.mode === 'swap' ? 'Chọn câu thay cho ' + nameOf(picking.id) : 'Thêm câu ' + typeOf(picking.type).name} />}
        {open === 'tai' && <DownloadDialog exam={exam} scale={scale} missing={TYPES.reduce((sum, { type }) => sum + Math.max(0, wanted[type] - inType(chosen, type)), 0)} extraCount={TYPES.reduce((sum, { type }) => sum + Math.max(0, inType(chosen, type) - wanted[type]), 0)} config={config} shown={shown} setConfig={setConfig} extra={extra} setExtra={value => setState(previous => ({ ...previous, extra: { ...previous.extra, ...value } }))}
            mix={mix} setMix={value => setState(previous => ({ ...previous, mix: { ...previous.mix, ...value } }))} onClose={() => setOpen('')} />}
        {open === 'dau' && <HeaderForm config={config} setConfig={setConfig} onClose={() => setOpen('')} />}
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-4" aria-live="polite">
            {image && imageItem && view === 'de' && <div role="group" aria-label={'Cỡ hình ' + image.label} className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm shadow-lg">
                <span className="font-semibold">Cỡ hình {image.label.toLowerCase()}</span>
                <input type="range" className="w-44 accent-amber-800" min={MIN_QUESTION_IMAGE_WIDTH} max={MAX_QUESTION_IMAGE_WIDTH} step={5} value={imageWidth} aria-label="Cỡ hình (%)" onChange={event => patch({ widths: { ...widths, [examImageKey(image.id, image.src)]: Number(event.target.value) } })} />
                <output className="w-11 font-semibold tabular-nums">{imageWidth}%</output>
                <button type="button" className={button} onClick={() => { const next = { ...widths }; delete next[examImageKey(image.id, image.src)]; patch({ widths: next }); }}>Cỡ gốc</button>
                <button type="button" className={primary} onClick={() => setImage(undefined)}>Xong</button></div>}
            {toast && !picking && !open && <div className="pointer-events-auto max-w-xl rounded-xl bg-stone-900 px-4 py-3 text-sm text-white shadow-lg">{toast.text}</div>}
            {last && <span className="sr-only">{last.text}</span>}
        </div>
    </div>;
}
