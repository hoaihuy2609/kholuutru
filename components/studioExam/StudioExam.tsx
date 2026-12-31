import { useEffect, useMemo, useRef, useState } from 'react';
import { CirclePlay, Download, FileText, LayoutGrid } from 'lucide-react';
import 'katex/dist/katex.min.css';
import '../../src/fonts/latin-modern/latin-modern.css';
import { DEFAULT_EXAM_STYLE, type ExamStyleConfig } from '../../src/services/examLatexService';
import { examImageKey, examImageWidth, type ExamImageWidths } from '../../src/utils/examImageSizes';
import { balancePlan, canBalance, carryMarks, cellName, cellOf, CHAPTERS, colOf, deriveExam, LESSONS, loadBank, makeExam, mostEssay, partScore, pickOne, planTotal, priceOf, pointOf, readEssays, selOf, sortIds, twinExam, typeOf, TYPES, COLS, countGaps, levelShare, type Plan, type Bank, type BankEntry, type Exam, type Points, type QType, type Ratio, type Sel, type Wanted } from '../../src/utils/onePageExam';
import { followPrice, type Mark, type Marks } from '../../src/utils/essayMarks';
import { FRAME, MatrixPane } from './MatrixPane';
import { ExamPane, type Flash, type View } from './ExamPane';
import { DownloadDialog, HeaderForm, type Extra, type Mix } from '../onePageExam/DownloadDialog';
import { BankDrawer, type Picking } from './BankDrawer';
import { Guide, GUIDE_VIDEO, guideUnseen } from './Guide';
import { ImageSizeBar } from './ImageSizeBar';
import { primary } from '../onePageExam/controls';

/** Đề đang soạn, lưu trên máy của giáo viên. Đổi khóa này là mất đề đang soạn dở. Bản nhiều chương lưu riêng: mở lại ở link thường thì câu chương sau không bị bỏ ra. */
const KEY = 'pv_soan_de_1_trang_v1' + (CHAPTERS.length > 1 ? '_nhieu_chuong' : ''), PAST_KEY = KEY + '_buoc';
const ALL = LESSONS.map(lesson => lesson.id);
type Pane = 'matran' | 'de';

interface Saved {
    lessons: number[]; wanted: Wanted; auto: boolean; /** Bảng số câu và điểm đang nhập dở, chưa đủ thang điểm: web để yên cho giáo viên gõ, đủ rồi mới tự cân. */ filling: boolean; points: Points; scale: number; ratioOn: boolean; ratio: Ratio; chosen: string[]; outcomes: Record<string, string>; marks: Marks;
    widths: ExamImageWidths; config: ExamStyleConfig; extra: Extra; mix: Mix;
}
/** Mở ra có sẵn số câu và điểm theo khung mẫu; ma trận để trống cho giáo viên tự chia. */
const fresh = (): Saved => ({ lessons: ALL, wanted: FRAME.wanted, auto: true, filling: false, points: FRAME.points, scale: 10, ratioOn: true, ratio: FRAME.ratio,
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
type Past = Pick<Saved, 'chosen' | 'wanted' | 'points' | 'outcomes' | 'marks' | 'lessons' | 'scale' | 'filling'>;
/** Một bước đã làm: trạng thái trước đó và câu mô tả. */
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
export default function StudioExam({ candidates, checking }: { candidates: readonly BankEntry[]; /** Đang hỏi máy chủ xem kho có bản mới không. */ checking: boolean }) {
    const newest = useMemo(() => loadBank(candidates), [candidates]);
    const [{ bank, edition }, setShown] = useState({ bank: newest, edition: 0 });
    // Trang mở bằng kho trên máy, kho mới về sau. Giáo viên đã bấm, gõ hay cuộn thì giữ kho đang dùng tới lần mở sau, không đổi ngang lúc đang soạn.
    const touched = useRef(false);
    useEffect(() => {
        const touch = () => { touched.current = true; }, events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
        events.forEach(name => window.addEventListener(name, touch, { capture: true, passive: true }));
        return () => events.forEach(name => window.removeEventListener(name, touch, { capture: true }));
    }, []);
    useEffect(() => { setShown(current => current.bank === newest || (touched.current && current.bank.list.length) ? current : { bank: newest, edition: current.edition + 1 }); }, [newest]);
    if (!bank.list.length && checking) return <p className="p-6 text-sm text-stone-600" role="status">Đang tải kho câu hỏi…</p>;
    // Không có kho thì không mở phần soạn: bản nháp đang lưu sẽ bị coi là toàn câu đã mất.
    if (!bank.list.length) return <div className="mx-auto max-w-md space-y-3 py-16 text-center text-stone-900">
        <p className="text-lg font-bold">Chưa tải được kho câu hỏi</p><p className="text-sm text-stone-700">Kiểm tra mạng rồi tải lại trang. Đề đang soạn dở vẫn còn trên máy này.</p>
        <button type="button" className={primary} onClick={() => window.location.reload()}>Tải lại trang</button></div>;
    return <Builder key={edition} bank={bank} />;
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

function Builder({ bank }: { bank: Bank }) {
    const [{ saved, lost }] = useState(() => load(bank) ?? { saved: undefined, lost: 0 });
    const [state, setState] = useState<Saved>(() => saved ?? fresh());
    const [past, setPast] = useState<Step[]>(() => saved ? loadPast(bank) : []);
    const [flash, setFlash] = useState<Flash>({ ids: [], at: 0 });
    const [picking, setPicking] = useState<Picking>();
    const [image, setImage] = useState<{ id: string; src: string; label: string; original: number }>();
    const [showAnswers, setShowAnswers] = useState(false);
    const [view, setView] = useState<View>('de');
    const [pane, setPane] = useState<Pane>(() => state.chosen.length ? 'de' : 'matran');
    const [open, setOpen] = useState<'' | 'tai' | 'dau'>('');
    /** Lần đầu mở web thì mời xem clip hướng dẫn; đang soạn dở thì không chen ngang. */
    const [guide, setGuide] = useState<'' | 'dau' | 'lai'>(() => !saved && guideUnseen() ? 'dau' : '');
    /** Bản đặc tả luôn có đề nằm cạnh, thay chỗ của ma trận. Riêng điện thoại hẹp nên chỉ mở đề khi bấm vào. */
    const [side, setSide] = useState(false);
    const wide = useMedia('(min-width: 900px)');
    /** Chỗ trên thanh đầu trang dành cho hàng nút của đề. Màn hình hẹp không đủ chỗ thì hàng nút nằm ngay trên đề. */
    const [bar, setBar] = useState<HTMLElement | null>(null);
    const [toast, setToast] = useState(lost ? { text: 'Đã mở lại đề đang làm dở.' + (lost ? ' Có ' + lost + ' câu không còn trong kho nên đã bỏ ra.' : ''), at: 1 } : undefined);
    const seen = useRef(new Set<string>());
    const clock = useRef(1);
    const patch = (value: Partial<Saved>) => setState(previous => ({ ...previous, ...value }));
    const { lessons, wanted, auto, filling, points, scale, ratioOn, ratio, chosen, outcomes, marks, widths, config, extra, mix } = state;

    // Chỉ lưu khi có sửa; đóng trang thì lưu ngay phần chưa kịp lưu.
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
    useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(undefined), 3500); return () => clearTimeout(timer); }, [toast]);

    const shown = useMemo<ExamStyleConfig>(() => ({ ...config, headerTitle: config.headerTitle.trim() || 'SỞ GD&ĐT ……………………', schoolName: config.schoolName.trim() || 'TRƯỜNG ……………………',
        examName: config.examName.trim() || 'KIỂM TRA ĐỊNH KÌ', examCode: config.examCode.trim() || '101' }), [config]);
    const title = shown.examName + (config.subject.trim() ? ' - ' + config.subject.trim().toLocaleUpperCase('vi') : '');
    const exam = useMemo(() => deriveExam(bank, chosen, points, { title, school: config.schoolName, duration: config.duration, examCode: config.examCode,
        assessmentTime: extra.assessmentTime, scope: extra.scope, targetScore: scale }, outcomes, widths, marks),
        [chosen, points, title, config.schoolName, config.duration, config.examCode, extra.assessmentTime, extra.scope, scale, outcomes, widths, marks]);
    // Lúc mới mở, chọn sẵn ô của câu đầu tiên để thấy ngay ô và câu sáng cùng nhau.
    const [sel, setSel] = useState<Sel | undefined>(() => exam.items[0] && selOf(bank.byId.get(exam.items[0].id)!));

    const beside = view === 'dacta' && exam.items.length > 0 && (wide || (side && pane === 'de'));
    const desk = useRef<HTMLDivElement>(null), aside = useRef<HTMLElement>(null);
    /** Câu đang đọc trong tờ đề, để đổi qua lại giữa hai trang thì đề vẫn nằm ở câu đó. Còn ở đầu đề thì không có. */
    const reading = (frame: HTMLElement | null) => {
        const questions = [...frame?.querySelector('[role="document"]')?.shadowRoot?.querySelectorAll<HTMLElement>('.exam-question') ?? []];
        const at = questions.findIndex(question => question.getBoundingClientRect().bottom > 66);
        return at > 0 ? [questions[at].dataset.questionId!] : [];
    };
    const say = (text: string) => setToast({ text, at: ++clock.current });
    const light = (ids: string[], act?: string, scroll = false) => setFlash({ ids, at: ++clock.current, act, scroll });
    /** Mọi thay đổi có thể hoàn tác. Đổi câu trong đề thì điểm riêng của câu tự luận đi theo câu thay nó. */
    const change = (value: Partial<Past>, text: string) => {
        setPast(previous => [...previous.slice(-39), { chosen, wanted, points, outcomes, marks, lessons, scale, filling, text }]); setToast(undefined);
        if (!value.chosen) { patch(value); return; }
        const kept = carryMarks(marks, chosen, value.chosen, exam.essays), now: Plan = { wanted, points, own: readEssays(bank, value.chosen, points, kept).own };
        // Câu mang điểm riêng rời khỏi đề thì tổng điểm Tự luận đổi: đang tự cân thì bù lại luôn.
        const next = live && now.own !== exam.own ? balancePlan(now, 'written', scale, mixed) : now;
        patch({ ...value, marks: kept, wanted: next.wanted, points: next.points });
    };
    const last = past[past.length - 1];
    const undo = () => { if (!last) return; const { text: _, ...before } = last; setPast(past.slice(0, -1)); patch({ filling: false, ...before }); say('Đã lùi lại một bước.'); setImage(undefined); };
    // Không có nút trên thanh, chỉ nhận Ctrl+Z. Đang gõ trong ô nào thì để trình duyệt tự lùi chữ trong ô đó.
    const undoing = useRef(undo);
    undoing.current = undo;
    useEffect(() => {
        const key = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z') return;
            const target = event.composedPath()[0];
            if (target instanceof HTMLElement && (target.isContentEditable || target.matches('input:not([type=checkbox]), textarea, select'))) return;
            if (document.querySelector('dialog[open]')) return;
            event.preventDefault();
            undoing.current();
        };
        addEventListener('keydown', key);
        return () => removeEventListener('keydown', key);
    }, []);
    const nameOf = (id: string) => 'câu ' + exam.numbers.get(id) + ' phần ' + typeOf(bank.byId.get(id)!.item.type).part;
    const withLessons = (ids: readonly string[]) => ALL.filter(id => lessons.includes(id) || ids.some(item => bank.byId.get(item)!.lesson === id));

    const mixed = COLS.filter(col => col.type === 'trac_nghiem').reduce((sum, col) => sum + chosen.filter(id => bank.byId.get(id)!.col === col.key).length * pointOf(col, points), 0);
    const inType = (ids: readonly string[], type: QType) => ids.filter(id => bank.byId.get(id)!.item.type === type).length;
    const plan: Plan = { wanted, points, own: exam.own }, full = planTotal(plan, mixed) === scale;
    /** Tự cân chỉ giữ cho bảng đã đủ điểm khỏi lệch. */
    const live = auto && (!filling || full);
    useEffect(() => { if (filling && full) patch({ filling: false }); }, [filling, full]);
    /** Thiếu điểm mà không còn dạng nào để bù thì coi như giáo viên đang nhập dở. */
    const unfinished = (next: Plan, edited?: QType) => filling || planTotal(next, mixed) !== scale && !canBalance(next, edited);
    const priced = (next: Plan, type: QType) => priceOf(type, next.points) !== priceOf(type, points);
    /** Câu kể những phần web tự bù và chỗ ma trận đang dư sau khi đổi bảng 1. */
    function moves(next: Plan, edited?: QType) {
        const moved = TYPES.filter(({ type }) => type === edited ? type !== 'written' && live && priced(next, type) : (priced(next, type) || next.wanted[type] !== wanted[type] || partScore(next, type, mixed) !== partScore(plan, type, mixed)));
        const over = TYPES.filter(({ type }) => inType(chosen, type) > next.wanted[type]).map(({ type, name }) => (inType(chosen, type) - next.wanted[type]) + ' câu ' + name);
        return ((moved.length ? moved.map(({ type, name }) => name + (type === edited ? ' thành ' : ' tự đổi thành ') + String(partScore(next, type, mixed)).replace('.', ',') + ' điểm, ' + next.wanted[type] + ' câu' + (priced(next, type) ? ', mỗi câu ' + String(priceOf(type, next.points)).replace('.', ',') + ' điểm' : '')).join('; ') + '.' : '') + (over.length ? ' Ma trận đang dư ' + over.join(', ') + '.' : '')).trim();
    }
    /** Đổi bảng số câu và điểm. Ma trận giữ nguyên, chỉ báo chỗ web tự bù và chỗ ma trận đang dư. */
    function setPlan(next: Plan, edited?: QType) {
        // Đặt lại điểm chung của Tự luận thì các câu thôi mang điểm riêng.
        const uniform = next.own === undefined && (plan.own !== undefined || priced(next, 'written'));
        change({ wanted: next.wanted, points: next.points, filling: unfinished(next, edited), ...(uniform ? { marks: followPrice(marks) } : {}) }, (edited !== 'written' && moves(next, edited)) || (edited ? typeOf(edited).name + ' thành ' + String(partScore(next, edited, mixed)).replace('.', ',') + ' điểm, ' + next.wanted[edited] + ' câu. ' + (edited === 'written' ? moves(next, edited) : '') : 'Đã sửa bảng số câu và điểm.').trim());
    }
    /** Sửa điểm hoặc bỏ bớt ý của một câu tự luận trong đề. Đang tự cân thì Trắc nghiệm, Trả lời ngắn bù lại như khi sửa ở bảng 1. */
    function setMark(id: string, mark: Mark, text: string, warn = '') {
        const nextMarks: Marks = { ...marks, [id]: mark };
        const read = readEssays(bank, chosen, points, nextMarks), totals = [...read.essays.values()];
        let next: Plan = { wanted, points, own: read.own };
        // Mọi câu cùng một điểm mới thì đó là điểm chung ở bảng 1.
        if (next.own !== undefined && totals.length === wanted.written && totals[0].total > 0 && totals.every(essay => essay.total === totals[0].total)) next = { wanted, points: { ...points, 'written:0': totals[0].total } };
        if (live) next = balancePlan(next, 'written', scale, mixed);
        const rest = moves(next, 'written');
        change({ marks: nextMarks, wanted: next.wanted, points: next.points, filling: unfinished(next, 'written') }, text + (rest ? ' ' + rest : ''));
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
            const share = levelShare([1, 2, 3].map(level => next.levelScores[level])) ?? target;
            if (share.some((value, index) => Math.abs(value - target[index]) > 0.15)) notes.push('Số câu và điểm này không ra đúng tỉ lệ đó, gần nhất là ' + share.join(' – ').replace(/\./g, ',') + ' %.');
        }
        change({ chosen: sorted }, 'Đã chia giúp ' + ids.length + ' câu vào ma trận.');
        if (notes.length) say(notes.join(' '));
    }
    function twin() {
        chosen.forEach(id => seen.current.add(id));
        const { chosen: next, kept } = twinExam(bank, chosen, points, seen.current, marks);
        setSel(current => current && { lesson: current.lesson, col: current.col });
        light(next.filter(id => !chosen.includes(id)), 'new');
        change({ chosen: next }, kept ? 'Đã thay ' + (next.length - kept) + ' câu, còn ' + kept + ' câu kho không có câu khác. Ma trận giữ nguyên.' : 'Đã thay cả ' + next.length + ' câu. Ma trận giữ nguyên.');
        const share = (doc: Exam['doc']) => levelShare([1, 2, 3].map(level => doc.levelScores[level]))?.join(' – ').replace(/\./g, ',');
        const now = share(deriveExam(bank, next, points, { targetScore: scale }, {}, {}, carryMarks(marks, chosen, next, exam.essays)).doc);
        if (now !== share(exam.doc)) say('Kho không còn đủ câu cùng mức độ để thay, nên tỉ lệ mức độ thành ' + now + ' %.');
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
        if (added.length) { setSel({lesson,col,id:added[0]}); change({ chosen: next, lessons: withLessons(next) }, text(inside.length + added.length)); light(added, 'new', wide); setView('de'); }
        if (inside.length + added.length < count) say('Kho chỉ có ' + (inside.length + added.length) + ' câu ở ô ' + cellName(lesson, col) + '.');
    }
    /** Đưa vào hoặc bỏ ra một bài, hoặc mọi bài của một chương. */
    function setLesson(picked: readonly number[], on: boolean, name = 'Bài ' + picked[0]) {
        const rest = ALL.filter(id => picked.includes(id) ? on : lessons.includes(id));
        if (!rest.length) { say('Đề phải có ít nhất một bài.'); return; }
        // Web không tự lấy câu bài khác lấp vào: giáo viên tự chia lại.
        const next = on ? chosen : chosen.filter(id => !picked.includes(bank.byId.get(id)!.lesson)), gone = chosen.length - next.length;
        if (!on && sel && picked.includes(sel.lesson)) setSel(undefined);
        change({ lessons: rest, chosen: next }, on ? 'Đã thêm ' + name + '. Gõ số câu vào các ô của bài.' : 'Đã bỏ ' + name + (gone ? ' cùng ' + gone + ' câu của bài. Chia lại ' + gone + ' câu này cho bài khác nhé.' : '.'));
    }
    /** Chọn từ đề: đánh dấu câu và ô của nó. */
    const selectQuestion = (id: string) => setSel(selOf(bank.byId.get(id)!, true));
    const goQuestion = (id: string) => { selectQuestion(id); setView('de'); setPane('de'); light([id], undefined, true); };
    /** Bấm mã câu trong bản đặc tả: đặc tả nằm bên trái, đề bên phải tới đúng câu đó. */
    const openBeside = (id?: string) => { setSide(true); if (!id) return; selectQuestion(id); light([id], undefined, true); };
    const openView = (next: View) => { if (wide && next !== view) light(reading(view === 'de' ? desk.current : aside.current), undefined, true); setView(next); setImage(undefined); setSide(false); };
    function selectCell(next?: Sel) {
        setSel(next);
        if (!next || !wide) return;
        const first = exam.items.find(item => { const candidate = bank.byId.get(item.id)!; return candidate.lesson === next.lesson && candidate.col === next.col; });
        if (first && view === 'de') light([first.id], undefined, true);
    }

    const imageItem = image && exam.items.find(item => item.id === image.id);
    /** Cỡ gốc là cỡ lưu trong kho; kho không lưu thì là cỡ tự nhiên đo được trên đề. */
    const originalSize = image && imageItem ? examImageWidth(bank.byId.get(image.id)!.item, image.src, {}) ?? image.original : 100;
    const setConfig = (value: Partial<ExamStyleConfig>) => setState(previous => ({ ...previous, config: { ...previous.config, ...value } }));
    const paneTab = (key: Pane, label: string, Icon: typeof FileText) => <button type="button" role="tab" aria-selected={pane === key} onClick={() => { setPane(key); if (key === 'matran') window.scrollTo({ top: 0 }); }}
        className={'inline-flex min-h-11 flex-1 items-center justify-center gap-2 border-b-[3px] text-sm font-bold ' + (pane === key ? 'border-amber-800 text-amber-900' : 'border-transparent text-stone-600')}><Icon aria-hidden="true" className="size-4" />{label}</button>;

    const activeSel = useMemo(() => {
        if(!sel) return;
        const list=exam.items.filter(i=>cellOf(bank.byId.get(i.id)!)===sel.lesson+'|'+sel.col);
        return {...sel,id:list.find(i=>i.id===sel.id)?.id ?? list[0]?.id};
    },[sel,exam]);
    /** Phần dùng chung của trang đề và tờ đề nằm cạnh bản đặc tả. */
    const sheet = {
        bank, exam, config: shown, flash, showAnswers, setShowAnswers, outcomes, marks, sel: activeSel, partPoints: extra.partPoints, most: mostEssay(scale),
        selectedImage: imageItem ? image : undefined, hasEdits: exam.editedKeys.size > 0,
        setView: openView,
        onSelect: selectQuestion, onRemove: remove, onTwin: twin, onMark: setMark, onSay: say, onHeader: () => setOpen('dau'),
        onPick: (id: string) => setPicking({ mode: 'swap', id }),
        onImage: (id: string, src: string, label: string, original: number) => setImage({ id, src, label, original }),
        onOutcome: (keys: string[], text: string) => change({ outcomes: { ...outcomes, ...Object.fromEntries(keys.map(key => [exam.stable(key), text])) } }, 'Đã sửa một yêu cầu cần đạt.'),
        onClearEdits: () => change({ outcomes: {} }, 'Đã trả các yêu cầu cần đạt về như cũ.'),
        onJump: openBeside, onBeside: (value: boolean) => { if (value) openBeside(activeSel?.id); else if (wide) openView('de'); else { setSide(false); setImage(undefined); } },
    };
    return <div className="studio">
      <style>{STUDIO_CSS}</style>
      <header className="top">
        <div className="nav">
          <h1 className="sr-only">Soạn đề kiểm tra</h1>
          {/* Màn hình rộng: thẻ và nút của trang đang mở. Điện thoại: hai thẻ Ma trận, Đề. */}
          {wide ? <div ref={setBar} className="mode" />
            : <div role="tablist" className="phoneTabs" aria-label="Ma trận hoặc đề">{paneTab('matran','Ma trận',LayoutGrid)}{paneTab('de','Đề',FileText)}</div>}
          <div className="files">
            {GUIDE_VIDEO && <button className="guide" title="Xem clip hướng dẫn" onClick={()=>setGuide('lai')}><CirclePlay size={16}/><span>Hướng dẫn</span></button>}
            <button className="download" disabled={!exam.items.length} onClick={()=>setOpen('tai')}><Download size={17}/>Tải về</button>
          </div>
        </div>
      </header>
      <div className={'work' + (beside ? ' withExam' : '')}>
        <div hidden={beside} className={'side '+ (pane==='matran'?'':'hideSmall')}>
                <MatrixPane bank={bank} exam={exam} chosen={chosen} lessons={lessons} onLesson={setLesson} sel={activeSel} onSelect={selectCell} wanted={wanted} auto={auto} live={live} setAuto={value => patch({ auto: value, filling: !full })} onPlan={setPlan} onCell={setCell} onQuestion={goQuestion}
                    onAdd={cell => setPicking({ mode: 'add', type: colOf(cell.col).type, lesson: cell.lesson, col: cell.col })} points={points} scale={scale}
                    ratioOn={ratioOn} setRatioOn={value => patch({ ratioOn: value })} ratio={ratio} setRatio={value => patch({ ratio: value })}
                    onMake={make} onFrame={() => { patch({ ratio: FRAME.ratio, ratioOn: true }); setConfig({ duration: FRAME.duration }); change({ wanted: FRAME.wanted, points: FRAME.points, scale: 10, marks: {} }, 'Bảng điểm đã về khung mẫu, ma trận giữ nguyên.'); }} onEmpty={() => { change({ chosen: [] }, 'Đã xóa hết câu trong ma trận.'); setSel(undefined); }}
                    onZero={() => change({ wanted: { trac_nghiem: 0, dung_sai: 0, tu_luan: 0, written: 0 }, marks: followPrice(marks), filling: true }, 'Đã đưa số câu về 0.')} />
            </div>
            <div ref={desk} className={'desk '+ (pane==='de'?'':'hideSmall')}>
                <ExamPane {...sheet} bar={bar} view={view} visible={wide || pane === 'de'} beside={beside} />
            </div>
        {beside && <aside ref={aside} className="side beside" aria-label="Đề kiểm tra, nằm cạnh bản đặc tả"><ExamPane {...sheet} bar={null} view="de" visible compact closeLabel={wide ? undefined : 'Đóng đề'} /></aside>}
        </div>
        {picking && <BankDrawer key={JSON.stringify(picking)} bank={bank} picking={picking} chosen={chosen} outcomes={outcomes} onUse={use} onClose={() => setPicking(undefined)}
            title={picking.mode === 'swap' ? 'Chọn câu thay cho ' + nameOf(picking.id) : 'Thêm câu ' + typeOf(picking.type).name} />}
        {open === 'tai' && <DownloadDialog bare largeSpec exam={exam} scale={scale} gaps={countGaps(wanted, Object.fromEntries(TYPES.map(({ type }) => [type, inType(chosen, type)])) as Wanted)} config={config} shown={shown} setConfig={setConfig} extra={extra} setExtra={value => setState(previous => ({ ...previous, extra: { ...previous.extra, ...value } }))}
            mix={mix} setMix={value => setState(previous => ({ ...previous, mix: { ...previous.mix, ...value } }))} onClose={() => setOpen('')} />}
        {guide && <Guide first={guide === 'dau'} onClose={() => setGuide('')} />}
        {open === 'dau' && <HeaderForm config={config} setConfig={setConfig} onClose={() => setOpen('')} />}
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2 px-4" aria-live="polite">
            {image && imageItem && (view === 'de' || beside) && <ImageSizeBar label={image.label} value={widths[examImageKey(image.id, image.src)] ?? originalSize} original={originalSize}
                changed={examImageKey(image.id, image.src) in widths} onChange={value => patch({ widths: { ...widths, [examImageKey(image.id, image.src)]: value } })}
                onReset={() => { const next = { ...widths }; delete next[examImageKey(image.id, image.src)]; patch({ widths: next }); }} onClose={() => setImage(undefined)} />}
            {toast && !picking && !open && <div className="pointer-events-auto max-w-xl rounded-xl bg-stone-900 px-4 py-3 text-sm text-white shadow-lg">{toast.text}</div>}
            {last && <span className="sr-only">{last.text}</span>}
        </div>
    </div>;
}

// Kiểu hiển thị riêng của Studio, chỉ áp dụng trên màn hình.
const STUDIO_CSS = `
    html:has(.studio) { scrollbar-gutter: auto; }
    main .studio { margin: -1rem; }
    @media (min-width: 768px) {
        main .studio { margin: -2rem; }
    }
    @media (min-width: 1024px) {
        main .studio { margin-inline: -3rem; }
    }
    .studio {
        --ink: #192337;
        --sub: #59647b;
        --faint: #737e95;
        --line: #e3e6ef;
        --quiet: #f7f8fc;
        --canvas: #eef1f7;
        --purple: #5146d8;
        --dark: #4037bf;
        --sv: #efefff;
        --top: 48px;
        --rail: clamp(462px,34vw,560px);
        --pad: 24px;
        --gap: clamp(22px,3vw,54px);
        --small: 12px;
        --mint: #08785d;
        --sea: #e5f7f0;
    }
    .studio {
        min-height: 100dvh;
        background: var(--canvas) !important;
        color: var(--ink);
        font-family: Inter,sans-serif;
        font-size: 14px;
        letter-spacing: -.16px;
    }
    :where(.studio) button:disabled { cursor: default; opacity: .48; }
    :where(.studio) button,
    :where(.studio) summary,
    :where(.studio) input {
        transition: background-color .14s,color .14s,box-shadow .14s,border-color .14s;
    }
    :where(.studio) button:focus-visible,
    :where(.studio) summary:focus-visible {
        outline: 2px solid var(--purple) !important;
        outline-offset: 2px;
    }
    :where(.studio) .top { position: sticky; top: 0; background: #fff; border-bottom: 1px solid var(--line); z-index: 30; }
    :where(.studio) .nav,
    :where(.studio) .files,
    :where(.studio) .nav button,
    :where(.studio) .switcher,
    :where(.studio) .context,
    :where(.studio) .context button,
    :where(.studio) .secTitle,
    :where(.studio) .secTitle h2 button,
    :where(.studio) .points th span,
    :where(.studio) .sum,
    :where(.studio) .status,
    :where(.studio) .status span,
    :where(.studio) .focusHead,
    :where(.studio) .jump,
    :where(.studio) .jump button,
    :where(.studio) .distribution ul,
    :where(.studio) .distribution li,
    :where(.studio) .tune,
    :where(.studio) .clearCell,
    :where(.studio) .wipe {
        display: flex;
        align-items: center;
    }
    :where(.studio) .nav { height: calc(var(--top) - 1px); padding: 0 16px; gap: 10px; justify-content: space-between; }
    :where(.studio) .nav button,
    :where(.studio) .context button {
        color: var(--sub);
        font-size: 13px;
        font-weight: 550;
        gap: 8px;
        padding: 0 12px;
        height: 36px;
        justify-content: center;
        border-radius: 8px;
        white-space: nowrap;
    }
    :where(.studio) .mode { flex: 1; min-width: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    :where(.studio) .tools { display: flex; align-items: center; gap: 2px; }
    :where(.studio) .tools button { padding: 0 10px; gap: 7px; }
    :where(.studio) .tools button:hover, :where(.studio) .tools button[aria-pressed=true] { background: var(--sv); color: var(--purple); }
    :where(.studio) .switcher { gap: 4px; }
    :where(.studio) .switcher button[role] {
        position: relative;
        background: transparent;
        border-radius: 0;
        height: calc(var(--top) - 1px);
        font-size: 13.5px;
        gap: 7px;
        padding: 0 11px;
        color: #576279;
    }
    :where(.studio) .switcher button[aria-selected=true],
    :where(.studio) .switcher button:hover {
        color: var(--purple);
        background: transparent;
    }
    :where(.studio) .switcher button[aria-selected=true] { font-weight: 660; }
    :where(.studio) .switcher button[aria-selected=true]:after {
        content: '';
        position: absolute;
        bottom: -1px;
        left: 2px;
        right: 2px;
        background: var(--purple);
        height: 3px;
        border-radius: 4px 4px 0 0;
    }
    :where(.studio) .switcher svg { width: 16px; height: 16px; }
    :where(.studio) .files { gap: 8px; flex-shrink: 0; }
    :where(.studio) .nav .guide { padding: 0 10px; gap: 7px; height: 33px; border-radius: 8px; }
    :where(.studio) .nav .guide:hover { background: var(--sv); color: var(--purple); }
    :where(.studio) .nav .download {
        background: var(--purple);
        color: #fff;
        font-size: 13px;
        height: 32px;
        padding: 0 14px;
        font-weight: 600;
        box-shadow: 0 2px 4px #3d39b622,inset 0 1px 2px #8782f9;
    }
    :where(.studio) .nav .download:hover { background: var(--dark); }
    :where(.studio) .phoneTabs { display: flex; flex: 1; align-self: stretch; }
    :where(.studio) .nav .phoneTabs button { height: 100%; padding: 0 6px; font-size: 14px; font-weight: 650; gap: 7px; border-radius: 0; }
    :where(.studio) .work { display: grid; grid-template-columns: var(--rail) minmax(0,1fr); align-items: start; }
    :where(.studio) .side {
        height: calc(100dvh - var(--top));
        position: sticky;
        top: var(--top);
        overflow-y: auto;
        overscroll-behavior: contain;
        background: white;
        border-right: 1px solid #dce1eb;
        scrollbar-width: thin;
        scrollbar-color: #d1d6e2 transparent;
    }
    .studio .side[hidden] { display: none; }
    /* Chia đôi: bản đặc tả bên trái, đề bên phải, mỗi bên cuộn riêng. */
    @media (min-width: 900px) {
        .studio .withExam { grid-template-columns: minmax(0,55fr) minmax(0,45fr); }
        .studio .withExam .desk { --spec-top: 0px; padding-inline: 16px; height: calc(100dvh - var(--top)); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #c3c9d8 transparent; }
        .studio .side.beside { border-right: 0; border-left: 1px solid #cdd3e2; }
    }
    .studio .side.beside { padding: 0 14px 28px; background: var(--canvas); overflow-anchor: auto; }
    .studio .besideBar { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between; height: 52px; margin: 0 -14px; padding: 0 14px 0 24px; background: var(--canvas); }
    .studio .besideBar h2 { font-size: 16px; font-weight: 680; letter-spacing: -.4px; }
    .studio .besideBar button { display: flex; align-items: center; gap: 6px; height: 34px; padding: 0 12px; border: 1px solid #d5dae6; border-radius: 8px; background: white; font-size: 13px; font-weight: 550; color: #44516a; }
    .studio .besideBar button:hover { color: var(--purple); border-color: #b9b6f0; }
    @media (max-width: 899px) {
        /* Điện thoại không đủ rộng để chia trái phải nên chia trên dưới. */
        .studio .side.beside { position: fixed; inset: auto 0 0; top: auto; height: 56dvh; z-index: 25; overflow-y: auto; border: 0; border-top: 1px solid #cdd3e2; border-radius: 14px 14px 0 0; box-shadow: 0 -8px 28px #1a244a2b; }
        .studio .withExam .desk { padding-bottom: 60dvh; }
    }
    :where(.studio) .board { font-variant-numeric: tabular-nums; }
    :where(.studio) .structure, :where(.studio) .matrix { padding: 16px var(--pad) 15px; }
    :where(.studio) .structure { border-bottom: 1px solid var(--line); }
    :where(.studio) .secTitle { justify-content: space-between; gap: 10px; margin-bottom: 10px; min-height: 29px; }
    :where(.studio) .secTitle h2 button { gap: 8px; font-weight: 680; font-size: 17px; letter-spacing: -.52px; }
    :where(.studio) .secTitle h2 svg { color: #7b879e; }
    :where(.studio) .secTitle h2 button[aria-expanded=false] svg { transform: rotate(-90deg); }
    :where(.studio) .structure .secTitle label { padding: 0; align-items: center; gap: 9px; }
    :where(.studio) .structure .secTitle label>span:first-child span { font-size: 12px; font-weight: 520; color: var(--sub); }
    :where(.studio) .structure .peer+span { width: 34px; height: 20px; }
    :where(.studio) .structure .peer+span:after { height: 16px; width: 16px; }
    :where(.studio) .structure .peer:checked+span:after { transform: translateX(14px); }
    .studio .peer:checked+span { background: var(--purple); }
    :where(.studio) .side table { width: 100%; table-layout: fixed; }
    :where(.studio) .points { font-size: 13px; text-align: center; }
    :where(.studio) .points thead th { height: 25px; font-size: 12px; font-weight: 530; color: #657087; }
    :where(.studio) .points th:first-child { text-align: left; }
    :where(.studio) .points tbody th { font-weight: 550; height: 39px; }
    :where(.studio) .points th span { gap: 10px; }
    :where(.studio) .points th svg { color: #6c7690; }
    :where(.studio) .points input {
        width: calc(100% - 16px);
        height: 31px;
        border: 1px solid #e0e4ed !important;
        border-radius: 7px;
        font-size: 14px !important;
        font-weight: 560 !important;
        color: #29334b;
        background: #fff;
        box-shadow: 0 1px 2px #25325204;
    }
    :where(.studio) .points tr td:last-child input {
        background: #f6f7fb;
        border-color: #f6f7fb !important;
        color: #222d49;
        font-weight: 630 !important;
    }
    :where(.studio) .points td input:hover { border-color: #b3b9cf !important; }
    :where(.studio) .points td input:focus {
        box-shadow: 0 0 0 3px #6152f31a !important;
        border-color: var(--purple) !important;
        background: #fff;
    }
    :where(.studio) .points input::placeholder { font-size: 10px; }
    :where(.studio) .sum {
        display: grid;
        grid-template-columns: 37% 18% 22% 23%;
        margin-top: 7px;
        padding-top: 10px;
        border-top: 1px solid var(--line);
        font-size: 13px;
        font-weight: 620;
    }
    :where(.studio) .sum strong { font-size: 14px; text-align: center; font-weight: 680; white-space: nowrap; }
    :where(.studio) .sum strong:last-child { color: var(--purple); }
    :where(.studio) .sum.mismatch strong:last-child { color: #b65311; }
    :where(.studio) .structure [role=status] { font-size: 13px; line-height: 1.6; border-radius: 7px; margin-top: 10px; }
    :where(.studio) .matrix { padding-top: 15px; }
    :where(.studio) .status { margin-left: auto; gap: 5px; }
    :where(.studio) .status span { gap: 5px; font-weight: 600; border-radius: 20px; padding: 5px 9px; font-size: 12px; }
    :where(.studio) .enough { color: var(--mint); background: var(--sea); }
    :where(.studio) .short { background: #fff2d8; color: #965110; }
    :where(.studio) .over { background: #ffedeb; color: #ad3231; }
    :where(.studio) .tune,
    :where(.studio) .clearCell {
        justify-content: center;
        color: var(--sub);
        width: 29px;
        height: 29px;
        border-radius: 7px;
    }
    :where(.studio) .tune {
        width: auto;
        gap: 6px;
        padding: 0 9px;
        border: 1px solid var(--line);
        font-size: 12px;
        font-weight: 550;
        white-space: nowrap;
    }
    :where(.studio) .tune:hover, :where(.studio) .clearCell:hover { background: #f3f4fa; color: var(--purple); }
    :where(.studio) .matrix table {
        border: 1px solid var(--line);
        border-radius: 10px;
        overflow: hidden;
        border-collapse: separate;
        border-spacing: 0;
        table-layout: fixed;
    }
    :where(.studio) .matrix table col:first-child { width: 33%; }
    :where(.studio) .matrix :is(th,td) { border-color: var(--line); color: var(--ink); background: white; }
    :where(.studio) .matrix :is(th,td):last-child { border-right: none; }
    :where(.studio) .matrix thead th {
        background: #f6f8fc;
        color: #47536c;
        font-weight: 590;
        font-size: 12px;
        line-height: 1.25;
        padding: 5px 2px;
    }
    :where(.studio) .matrix thead tr:nth-child(2) th { color: #6a768d; font-size: 11px; font-weight: 540; padding: 4px 1px; }
    :where(.studio) .matrix thead [rowspan], :where(.studio) .matrix tfoot th { padding-left: 11px; }
    :where(.studio) .matrix [data-lesson] label { padding: 5px 7px 5px 10px; gap: 8px; min-height: 45px; align-items: center; }
    :where(.studio) .matrix [data-lesson] label:hover, :where(.studio) .matrix .chapterRow label:hover { background: var(--sv); }
    :where(.studio) .matrix .chapterRow th { background: #f8f9fc; }
    :where(.studio) .matrix .chapterRow label { padding: 5px 7px 5px 10px; gap: 8px; min-height: 34px; font-size: 13px; line-height: 17px; font-weight: 640; }
    :where(.studio) .matrix [data-lesson] label span.block { font-size: 13px; line-height: 17px; font-weight: 640; }
    :where(.studio) .matrix [data-lesson] label .hidden.text-xs {
        font-size: 11.5px;
        color: #65718a;
        line-height: 16px;
        letter-spacing: -.12px;
    }
    :where(.studio) .matrix input[type=checkbox] { accent-color: var(--purple); width: 15px; height: 15px; cursor: pointer; }
    :where(.studio) .matrix tr[data-active=true] :is(td,th), :where(.studio) .matrix td[data-current=true] { background: #f6f6ff; }
    :where(.studio) .matrix tr[data-active=true] th,
    :where(.studio) .matrix thead th[data-current=true] {
        color: var(--dark);
        background: #edecff;
    }
    :where(.studio) .matrix td input,
    :where(.studio) .matrix td button {
        height: 35px;
        width: calc(100% - 9px);
        margin: auto;
        border-radius: 7px;
        font-weight: 610;
        font-size: 15px;
        background: transparent;
        color: #26334c;
    }
    :where(.studio) .matrix td input[value="0"] { font-weight: 430; color: #98a1b2; }
    :where(.studio) .matrix td input:hover, :where(.studio) .matrix td button:hover { background: #e7e6fc; color: var(--dark); }
    :where(.studio) .matrix td input.z-10,
    :where(.studio) .matrix td input.z-10:focus {
        background: var(--purple);
        box-shadow: 0 2px 4px #4f46d528;
        color: white;
        font-weight: 700;
        caret-color: white;
    }
    :where(.studio) .matrix td input::selection { background: #756af6; color: white; }
    :where(.studio) .matrix tfoot :is(td,th) { border-bottom: 0; background: #f8f9fc; height: 32px; font-size: 12px; font-weight: 600; }
    :where(.studio) .matrix tfoot td { color: var(--mint); font-weight: 660; font-size: 13px; }
    :where(.studio) .matrix tfoot td.bg-amber-50 { background: #fff4dc; color: #995305; }
    :where(.studio) .matrix tfoot td.bg-red-50 { background: #ffeded; color: #b43135; }
    :where(.studio) .distribution { padding: 16px 1px 14px; --c1: #5951da; --c2: #908be8; --c3: #c7c5f6; }
    :where(.studio) .track { height: 7px; border-radius: 10px; overflow: hidden; display: flex; gap: 2px; }
    :where(.studio) .track div:first-child, :where(.studio) .distribution li:first-child span { background: var(--c1); }
    :where(.studio) .track div:nth-child(2), :where(.studio) .distribution li:nth-child(2) span { background: var(--c2); }
    :where(.studio) .track div:nth-child(3), :where(.studio) .distribution li:nth-child(3) span { background: var(--c3); }
    :where(.studio) .distribution ul { justify-content: space-between; margin-top: 8px; font-size: 12px; color: var(--sub); }
    :where(.studio) .distribution li { gap: 6px; }
    :where(.studio) .distribution li span { width: 8px; height: 8px; border-radius: 3px; }
    :where(.studio) .distribution li b { color: var(--ink); font-weight: 640; }
    :where(.studio) .focusBox {
        box-sizing: border-box;
        margin-bottom: 10px;
        padding: 8px 10px;
        border-radius: 12px;
        background: #f5f5ff;
        border: 1px solid #dfdffc;
    }
    :where(.studio) .focusHead { gap: 7px; font-size: 13px; color: #36356b; }
    :where(.studio) .focusHead strong { font-weight: 630; line-height: 1.45; }
    :where(.studio) .focusHead .clearCell { margin-left: auto; }
    :where(.studio) .jump button:hover { background: #e9e8ff; }
    :where(.studio) .jump { gap: 6px; font-size: 12px; color: var(--sub); }
    :where(.studio) .jump button {
        font-weight: 560;
        padding: 6px 10px;
        border: 1px solid #dedff6;
        border-radius: 6px;
        background: white;
        color: #42428d;
    }
    :where(.studio) .jump button[aria-pressed=true] { background: var(--purple); color: white; border-color: var(--purple); }
    :where(.studio) .jump>.addPick { background: transparent; gap: 4px; border: none; color: var(--dark); }
    :where(.studio) .jump>.addPick:hover { text-decoration: underline; }
    :where(.studio) .clearCell:disabled { visibility: hidden; }
    :where(.studio) .wipe { justify-content: center; flex-shrink: 0; width: 29px; height: 29px; border: 1px solid var(--line); border-radius: 7px; color: var(--sub); }
    :where(.studio) .wipe:enabled:hover { background: #ffedeb; border-color: #f3c6c1; color: #ad3231; }
    :where(.studio) .wipe:disabled { opacity: .4; }
    :where(.studio) .structure .autoExplain { margin-left: auto; }
    :where(.studio) .desk { --spec-top: var(--top); min-width: 0; padding: 0 var(--gap) 40px; }
    :where(.studio) .paperArea { max-width: 1210px; margin: auto; }
    :where(.studio) .context {
        position: sticky;
        top: var(--top);
        z-index: 10;
        gap: 6px;
        background: var(--canvas);
        height: 59px;
        justify-content: flex-end;
    }
    :where(.studio) .context button {
        color: #44516a;
        height: 34px;
        gap: 7px;
        font-size: 13px;
        background: transparent;
        border-radius: 7px;
    }
    :where(.studio) .context button:first-child { margin-right: auto; margin-left: -10px; }
    :where(.studio) .context button:last-child { margin-right: -10px; }
    :where(.studio) .context button:hover, :where(.studio) .context button[aria-pressed=true] { background: white; color: var(--purple); }
    :where(.studio) .context button svg { stroke-width: 1.8; }
    :where(.studio) .context+div:has(>button) { margin-top: 15px; }
    :where(.studio) .paperArea>:is([role=document],.emptyExam)+div { margin-top: 18px; }
    :where(.studio) .paperArea>p { margin-bottom: 15px; }
    .studio dialog { letter-spacing: -.12px; background: #f8f9fd; }
    .studio dialog header { padding: 15px 20px; }
    .studio dialog.right-0 header { padding: 4px 12px 4px 20px; }
    .studio dialog.right-0 header button { width: 32px; height: 32px; }
    .studio dialog button.bg-amber-800, .studio dialog .bg-amber-900 { background: var(--purple); }
    .studio dialog .text-amber-900, .studio dialog .text-amber-800 { color: var(--dark); }
    .studio dialog .bg-amber-50 { background: var(--sv); }
    .studio dialog input { accent-color: var(--purple); }
    .studio dialog .border-amber-800 { border-color: var(--purple); }
    /* Ngăn chọn câu mở bên phải: phần bên trái để trong suốt, vẫn nhìn rõ ma trận và đề. Hộp ở giữa màn hình thì tối nhẹ. */
    .studio dialog::backdrop { background: #121e4433; }
    .studio dialog.right-0::backdrop { background: transparent; }
    .studio dialog.right-0 { border-left: 1px solid var(--line); box-shadow: -12px 0 36px #1a244a2e; }
    .studio dialog .bg-amber-300 { background: #5951da; }
    .studio dialog .bg-amber-500 { background: #908be8; }
    .studio dialog span.bg-amber-800 { background: #c7c5f6; }
    @media (max-height: 820px) and (min-width: 900px) {
        :where(.studio) .structure, :where(.studio) .matrix { padding-block: 12px; }
        :where(.studio) .points tbody th { height: 36px; }
        :where(.studio) .matrix [data-lesson] label { min-height: 41px; }
        :where(.studio) .distribution { padding-block: 10px; }
        :where(.studio) .secTitle { margin-bottom: 6px; }
        :where(.studio) .sum { padding-top: 7px; margin-top: 5px; }
    }
    /* Đề và đặc tả nằm sát thanh đầu trang, chỉ chừa một khe nhỏ. */
    @media (min-width: 900px) {
        :where(.studio) .paperArea { padding-top: 12px; }
        :where(.studio) .paperArea>p { margin-bottom: 8px; font-size: 12.5px; }
        .studio .side.beside { padding-top: 12px; }
        .studio dialog>div:has(>.space-y-4) { padding: 16px; }
    }
    /* Laptop nhỏ: các nút của đề chỉ còn hình, rê chuột vào thì hiện tên. */
    @media (min-width: 900px) and (max-width: 1219px) {
        .studio .tools button span { display: none; }
        .studio .tools button { padding: 0 9px; }
        .studio .nav .guide span { display: none; }
    }
    @media (max-width: 1220px) {
        :where(.studio) .nav { padding-inline: 18px; }
        :where(.studio) .desk { padding-inline: 18px; }
        :where(.studio) .files { gap: 8px; }
        :where(.studio) .switcher { gap: 4px; }
        :where(.studio) .context button { padding-inline: 7px; font-size: 12px; }
        :where(.studio) .context button:first-child { margin-left: 0; }
        :where(.studio) .context button:last-child { margin-right: 0; }
        .studio { --pad: 17px; }
    }
    @media (min-width: 900px) and (max-width: 1099px) {
        .studio { --rail: 427px; --pad: 14px; }
        :where(.studio) .matrix thead th { font-size: 11px; }
        :where(.studio) .nav button { font-size: 12px; padding: 0 7px; }
    }
    @media (max-width: 899px) {
        .studio { --top: 56px; }
        :where(.studio) .hideSmall { display: none; }
        :where(.studio) .nav .phoneTabs button[aria-selected=true] { border-color: var(--purple); color: var(--purple); }
        :where(.studio) .nav .download { height: 33px; padding: 0 12px; }
        :where(.studio) .work { display: block; }
        :where(.studio) .side { height: auto; position: static; overflow: visible; }
        :where(.studio) .desk { padding: 8px 12px 20px; }
        :where(.studio) .switcher { justify-content: center; }
        :where(.studio) .switcher button[role] { height: 38px; font-size: 13px; }
        :where(.studio) .context { height: auto; flex-wrap: wrap; gap: 0; justify-content: center; padding-block: 5px; }
        :where(.studio) .context button:first-child { margin: 0; }
        :where(.studio) .context button { font-size: 12px; gap: 4px; }
        :where(.studio) .matrix thead th { font-size: 11px; }
    }
    @media (max-width: 560px) {
        :where(.studio) .nav { padding: 0 9px; }
        :where(.studio) .nav button { font-size: 11px; gap: 5px; padding: 0 4px; }
        :where(.studio) .nav .download { font-size: 12px; }
        :where(.studio) .context button { font-size: 11px; height: 30px; }
        :where(.studio) .matrix table col:first-child { width: 27%; }
        :where(.studio) .matrix [data-lesson] label, :where(.studio) .matrix .chapterRow label { padding: 5px; gap: 5px; }
        :where(.studio) .matrix [data-lesson] label span.block { font-size: 12px; }
        :where(.studio) .matrix td input, :where(.studio) .matrix td button { width: 92%; font-size: 14px; }
        :where(.studio) .matrix thead th { font-size: 10px; overflow-wrap: anywhere; }
        :where(.studio) .status span { font-size: 11px; padding: 4px; }
        :where(.studio) .secTitle { gap: 4px; }
        :where(.studio) .secTitle h2 button { font-size: 15px; }
        :where(.studio) .points input { width: 91%; font-size: 13px !important; }
        :where(.studio) .points th span { gap: 4px; font-size: 12px; }
        :where(.studio) .points thead th,
        :where(.studio) .distribution ul,
        :where(.studio) .structure .secTitle label>span:first-child span {
            font-size: 11px;
        }
        :where(.studio) .distribution li { gap: 3px; }
        :where(.studio) .focusHead { font-size: 12px; }
        :where(.studio) .sum strong { font-size: 12px; }
        .studio { --pad: 12px; }
    }
    @media (min-width: 900px) {
        :where(.studio) .structure { padding-block: 14px 12px; }
        :where(.studio) .structure .secTitle { margin-bottom: 7px; }
        :where(.studio) .points tbody th { height: 38px; }
        :where(.studio) .sum { padding-top: 8px; margin-top: 6px; }
        :where(.studio) .matrix { padding-block: 13px 11px; display: flex; flex-direction: column; }
        :where(.studio) .matrix table { flex-shrink: 0; }
        :where(.studio) .matrix [data-lesson] label { min-height: 43px; padding-block: 4px; }
        :where(.studio) .matrix thead tr:first-child th:nth-child(3) { padding-inline: 6px; }
        :where(.studio) .focusBox {
            min-height: 48px;
            display: flex;
            gap: 8px;
            padding: 7px 8px 7px 10px;
            align-items: center;
            border-radius: 9px;
        }
        :where(.studio) .focusHead strong { display: none; }
        :where(.studio) .focusHead { order: 2; flex-shrink: 0; margin-left: auto; }
        :where(.studio) .distribution { padding: 13px 0 3px; }
        :where(.studio) .matrix tbody th span.hidden { font-size: 11.4px !important; }
    }
    /* Câu trong ngăn chọn: khung và dải dưới câu giống hệt câu ngoài đề, kể cả phông chữ. */
    .studio .bankCard { overflow: hidden; border: 1px solid #d6d3d1; border-radius: 10px; background: white; font: 15px/1.4 "Latin Modern Roman","Times New Roman",serif; color: #292524; }
    .studio .bankCard:hover { border-color: #a1a4d8; }
    .studio .bankCard.current { border-color: var(--purple); box-shadow: 0 0 0 .6px var(--purple); }
    .studio .bankCard .body { padding: 14px 16px; }
    .studio .bankCard .mark { display: flex; width: fit-content; align-items: center; gap: 4px; margin-bottom: 10px; padding: 2px 8px; border-radius: 4px; font-size: 13px; font-weight: 700; color: #064e3b; background: #ecfdf5; }
    .studio .bankCard .mark.current { color: var(--dark); background: var(--sv); }
    .studio .bankCard .strip { display: grid; gap: 6px 12px; grid-template: 'name' 'goals' 'acts' / minmax(0,1fr); align-items: center; padding: 10px 16px; background: #f0efec; }
    .studio .bankCard .name { grid-area: name; font-weight: 700; color: #1c1917; }
    .studio .bankCard .goals { grid-area: goals; }
    .studio .bankCard .goals p { margin-bottom: 2px; }
    .studio .bankCard .goals b { font-weight: 700; color: #1c1917; }
    .studio .bankCard .answer { font-weight: 700; color: #065f46; }
    .studio .bankCard .acts { grid-area: acts; display: flex; flex-wrap: wrap; gap: 6px; }
    .studio .bankCard .acts button { min-height: 36px; padding: 0 12px; border: 1px solid #d6d3d1; border-radius: 7px; background: white; font-weight: 700; line-height: 1.2; white-space: nowrap; }
    .studio .bankCard .acts button:hover { background: #f5f5f4; }
    .studio .bankCard .acts .use { border-color: var(--purple); color: white; background: var(--purple); }
    .studio .bankCard .acts .use:hover { background: var(--dark); }
    @media (min-width: 640px) { .studio .bankCard .strip { grid-template: 'name acts' 'goals goals' / minmax(0,1fr) auto; } }
    @media (max-width: 639px) { .studio .bankCard .acts button { min-height: 44px; } }
    .studio dialog select, .studio dialog input:not([type=checkbox]), .studio dialog button.border-stone-300 { border-color: #d8dde8; }
    .studio dialog input:focus, .studio dialog select:focus { --tw-ring-color: var(--purple); border-color: var(--purple); }
    .studio dialog h2, .studio dialog h3 { color: var(--ink); }
    .studio dialog .text-stone-600 { color: var(--sub); }
    :where(.studio) .matrix [data-lesson] label .hidden.text-xs { text-wrap: balance; }
    :where(.studio) .matrix thead tr:first-child th:nth-child(3) { padding-inline: 0; }
    :where(.studio) .jump { min-width: 0; }
    :where(.studio) .links {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        min-width: 0;
    }
    /* Ô nhiều câu thì chữ "Câu" ghi một lần ở đầu, nút chỉ còn số; vẫn không đủ chỗ thì xuống dòng. */
    .studio .links[data-many=true] { gap: 5px; }
    .studio .links[data-many=true]::before { content: 'Câu'; }
    .studio .links[data-many=true] button { min-width: 29px; padding-inline: 3px; justify-content: center; }
    .studio .links[data-many=true] button span { display: none; }
    @media (max-width: 1499px) {
        .studio .links:has(button:nth-child(3)) { gap: 5px; }
        .studio .links:has(button:nth-child(3))::before { content: 'Câu'; }
        .studio .links:has(button:nth-child(3)) button { min-width: 29px; padding-inline: 3px; justify-content: center; }
        .studio .links:has(button:nth-child(3)) button span { display: none; }
    }
    :where(.studio) .jump button { white-space: nowrap; }
    :where(.studio) .jump button.addPick { white-space: nowrap; flex-shrink: 0; }
    @media (min-width: 900px) {
        :where(.studio) .jump { line-height: 1.32; }
        :where(.studio) .links button { height: 32px; }
        :where(.studio) .jump:has(.links button:nth-child(3)) .links button { padding-inline: 6px; }
        :where(.studio) .jump:has(.links button:nth-child(4)) .links button { padding-inline: 6px; }
        :where(.studio) .jump:has(.links button:nth-child(4)) .addPick { font-size: 0; gap: 0; padding: 7px; border: 1px solid #d2d3fa; }
        :where(.studio) .jump:has(.links button:nth-child(4)) .addPick:hover { background: white; }
    }
    @media (max-width: 899px) {
        :where(.studio) .mode { display: none; }
    }
    :where(.studio) .context { box-shadow: 0 -2px var(--canvas),0 1px var(--canvas); }
    :where(.studio) .studioImageBar { border-color: var(--line); }
    :where(.studio) .studioImageBar :is(output,button[aria-label]) { color: var(--purple); }
    :where(.studio) .studioImageBar .imageFill, :where(.studio) .studioImageBar .imageDone { background-color: var(--purple); }
    :where(.studio) .studioImageBar .imageDone:hover { background-color: var(--dark); }
    :where(.studio) .studioImageBar input[type=range] { accent-color: var(--purple); --tw-ring-color: var(--purple); }
    :where(.studio) .studioImageBar input[type=range]::-webkit-slider-thumb { background: var(--purple); --tw-ring-color: var(--purple); }
    :where(.studio) .studioImageBar input[type=range]::-moz-range-thumb { background: var(--purple); --tw-ring-color: var(--purple); }
    :where(.studio) .studioImageBar button[aria-label]:enabled:hover { background: var(--sv); }
    :where(.studio) .matrix .secTitle { flex-wrap: wrap; }
    :where(.studio) .matrix .secTitle h2 { flex-shrink: 0; }
    /* Dòng báo thiếu, dư nằm riêng một hàng vì có ghi tên từng dạng câu. */
    :where(.studio) .matrix .status { order: 1; width: 100%; margin-left: 0; flex-wrap: wrap; }
    :where(.studio) .matrix .status svg { flex-shrink: 0; }
    :where(.studio) .matrix .tune { margin-left: auto; }
    @media (max-width: 899px) {
        :where(.studio) .wipe { width: 40px; }
        .studio .nav .guide { padding: 0; width: 44px; justify-content: center; }
        .studio .nav .guide span { display: none; }
        :where(.studio) button,
        :where(.studio) input:not([type=checkbox],[type=radio]),
        :where(.studio) select,
        :where(.studio) summary,
        :where(.studio) label:has(input[type=checkbox]),
        :where(.studio) label:has(input[type=radio]) {
            min-height: 44px !important;
        }
        :where(.studio) .matrix .secTitle { gap: 4px 8px; }
        :where(.studio) .focusBox { display: grid; grid-template-rows: 46px minmax(44px,auto); gap: 6px; grid-template-columns: minmax(0,1fr); }
        :where(.studio) .focusHead { gap: 4px; }
        :where(.studio) .focusHead strong { line-height: 1.25; min-width: 0; text-wrap: balance; }
        :where(.studio) .clearCell {
            width: 44px;
            justify-content: center;
            display: flex;
            align-items: center;
        }
        :where(.studio) .clearCell { flex-shrink: 0; }
        .studio dialog.right-0 header button { width: 44px; }
        :where(.studio) .studioImageBar input[type=range] { top: -10px; }
    }
    @media (max-width: 560px) {
        :where(.studio) .matrix .secTitle { justify-content: flex-start; }
        :where(.studio) .matrix .secTitle .tune { margin-left: auto; gap: 4px; padding: 0 6px; font-size: 11px; }
        :where(.studio) .matrix .focusBox { padding-inline: 7px; }
        :where(.studio) .jump .addPick { margin-left: auto; }
        :where(.studio) .jump:has(.links button:nth-child(4)) .links { gap: 4px; }
        :where(.studio) .jump:has(.links button:nth-child(4)) button { padding-inline: 5px; }
    }
    @media (max-width: 365px) {
        :where(.studio) .focusHead strong { font-size: 11px; }
        :where(.studio) .jump button { padding-inline: 6px; }
        :where(.studio) .jump:has(.links button:nth-child(4)) button { padding-inline: 3px; }
        :where(.studio) .secTitle h2 button { gap: 3px; }
        :where(.studio) .structure .secTitle label { gap: 4px; }
    }
`;
