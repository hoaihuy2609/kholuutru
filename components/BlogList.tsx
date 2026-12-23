import React, { useState, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BlogPost, StudyLesson, StudyLibrary, StudyQuestionGroup, StudyQuestionType, StudySection } from '../types';
import { BookOpen, Plus, Search, SlidersHorizontal, Image, FileText, Check, Pencil, Sparkles, ChevronLeft, ChevronRight, ChevronDown, Folder, X, RotateCcw } from 'lucide-react';
import ExamStyleModal from './ExamStyleModal';
import TreeTableOfContents, { normalizeSearchText } from './TreeTableOfContents';
import ChapterStudyList, { type ChapterStudyGroup } from './ChapterStudyList';
import { getStudyChapter, isStudyQuestionGroup, isStudyQuestionType, parseStudyQuestionNumber, STUDY_GRADES, STUDY_QUESTION_GROUPS, studySectionParams, supportsStudyGroups } from '../src/utils/studyLibrary';
import { SelectedQuestionItem } from '../src/services/examLatexService';
import { readStudyImages, studyImageParts, studyImageSrc, studyQuestionIllustrations, type StudyImage } from '../src/utils/studyImages';
import { normalizeQuestionTable, type QuestionTableData } from '../src/utils/questionTable';
import QuestionTable from './QuestionTable';
import { normalizeQuestionImageWidth } from '../src/utils/questionImage';
import { questionEnergyMatrixTopic, questionOutcomes, type MatrixQuestionDraft } from '../src/utils/examMatrix';
import { programmeRow, readProgrammeMatch } from '../src/data/programmeRows';
import { readCompetency } from '../src/data/competencies';
import { lessonLine, lessonOfProgrammeRow } from '../src/data/lessonLines';
import type { MatrixCandidate } from './ExamMatrixBuilder';
import { COGNITIVE_LEVELS, hasParts, questionLevel, questionLevels, readCognitiveLevel } from '../src/utils/cognitiveLevels';
import katex from 'katex';
import 'katex/dist/katex.min.css';

const specLineOf = (chapterId: string | undefined, value: unknown) => {
    const line = lessonLine(value);
    return line && line.chapterId === chapterId ? line.id : undefined;
};

const ExamMatrixBuilder = React.lazy(() => import('./ExamMatrixBuilder'));
const OnePageExam = React.lazy(() => import('./onePageExam/OnePageExam'));
const StudioExam = React.lazy(() => import('./studioExam/StudioExam'));
const ChapterOutcomeExchange = React.lazy(() => import('./ChapterOutcomeExchange'));

// ─────────────────────────────────────────────────────────────
// Mini renderers — tái sử dụng logic của SolutionRenderer để
// hiển thị đề bài trực tiếp trên card (đồng nhất 100% với
// giao diện chi tiết khi click vào)
// ─────────────────────────────────────────────────────────────

function KatexInlineCard({ tex }: { tex: string }) {
    const ref = useRef<HTMLSpanElement>(null);
    useEffect(() => {
        if (!ref.current || !tex?.trim()) return;
        try { katex.render(tex, ref.current, { throwOnError: false, displayMode: false }); }
        catch (_) {}
    }, [tex]);
    return <span ref={ref} />;
}

function KatexBlockCard({ tex }: { tex: string }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!ref.current || !tex?.trim()) return;
        try { katex.render(tex, ref.current, { throwOnError: false, displayMode: true }); }
        catch (_) {}
    }, [tex]);
    return <div ref={ref} style={{ textAlign: 'center', padding: '4px 0', overflowX: 'auto' }} />;
}

function renderMathCard(text: string): React.ReactNode[] {
    return text.split(/(\$[^$]+\$|\\\([^)]*\\\))/g).map((part, i) => {
        if (part.startsWith('$') && part.endsWith('$') && part.length > 1)
            return <KatexInlineCard key={i} tex={part.slice(1, -1)} />;
        if (part.startsWith('\\(') && part.endsWith('\\)') && part.length > 3)
            return <KatexInlineCard key={i} tex={part.slice(2, -2)} />;
        return <span key={i}>{part}</span>;
    });
}

function TextWithMathCard({ text }: { text: string }) {
    if (!text) return null;
    return (
        <>
            {text.split(/(\[center\][\s\S]*?\[\/center\]|\[justify\][\s\S]*?\[\/justify\])/g).map((block, i) => {
                if (block.startsWith('[center]') && block.endsWith('[/center]'))
                    return <div key={i} style={{ textAlign: 'center' }}>{renderMathCard(block.slice(8, -9))}</div>;
                if (block.startsWith('[justify]') && block.endsWith('[/justify]'))
                    return <div key={i} style={{ textAlign: 'justify' }}>{renderMathCard(block.slice(9, -10))}</div>;
                return <React.Fragment key={i}>{renderMathCard(block)}</React.Fragment>;
            })}
        </>
    );
}

type QuestionType = StudyQuestionType;

interface StoredQuestion extends Partial<Pick<SelectedQuestionItem,
    'type' | 'choices' | 'correctChoice' | 'statements' | 'solution' | 'steps' | 'solutionSteps'
    | 'tikzCode' | 'imageSvg' | 'imageUrl' | 'imageTelegramFileId' | 'imageLayout' | 'imageWidth'>> {
    question_no?: string;
    cognitive_level?: number;
    question_groups?: StudyQuestionGroup[];
    learning_outcomes?: string[];
    matrix_topic?: unknown;
    programme_row?: unknown;
    programme_match?: unknown;
    spec_line?: unknown;
    competency?: unknown;
    source_note?: unknown;
    question_text?: string;
    question_images?: StudyImage[];
    solution_images?: StudyImage[];
    question_table?: QuestionTableData;
    question_latex?: string;
    tikz_code?: string;
    image_svg?: string;
    image_url?: string;
    image_telegram_file_id?: string;
    image_layout?: SelectedQuestionItem['imageLayout'];
    image_width?: number;
}

interface CardQuestionData {
    levels: number[];
    questionNo: string;
    questionText: string;
    questionImages?: StudyImage[];
    questionTable?: QuestionTableData;
    questionLatex: string;
    type: QuestionType;
    imageSvg?: string;
    imageUrl?: string;
    imageTelegramFileId?: string;
    imageLayout?: SelectedQuestionItem['imageLayout'];
    imageWidth?: number;
}

function parsePhysicsSolution(content: string): { type: 'physics_solution'; data: StoredQuestion & { questions?: StoredQuestion[] } } | null {
    try {
        const parsed = JSON.parse(content);
        return parsed?.type === 'physics_solution' && parsed.data && typeof parsed.data === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

function getStoredQuestions(solution: ReturnType<typeof parsePhysicsSolution>): StoredQuestion[] {
    if (!solution) return [];
    const { data } = solution;
    return Array.isArray(data.questions) && data.questions.length ? data.questions : [data];
}

function toCardQuestion(question?: StoredQuestion): CardQuestionData | null {
    if (!question) return null;
    return {
        levels: questionLevels(question),
        questionNo: question.question_no || '',
        questionText: question.question_text || '',
        questionImages: readStudyImages(question.question_images),
        questionTable: normalizeQuestionTable(question.question_table),
        questionLatex: question.question_latex || '',
        type: isStudyQuestionType(question.type) ? question.type : 'tu_luan',
        imageSvg: question.image_svg || question.imageSvg || '',
        imageUrl: question.image_url || question.imageUrl || '',
        imageTelegramFileId: question.image_telegram_file_id || question.imageTelegramFileId || '',
        imageLayout: question.image_layout || question.imageLayout || 'auto',
        imageWidth: normalizeQuestionImageWidth(question.image_width ?? question.imageWidth),
    };
}

function getBlogCards(blog: BlogPost) {
    const solution = parsePhysicsSolution(blog.content);
    const questions = getStoredQuestions(solution);
    return (questions.length ? questions : [undefined]).flatMap((question, index) =>
        questions.length && !question ? [] : [{
            blog,
            question,
            index,
            solution,
            questionCount: questions.length,
            data: question ? { ...toCardQuestion(question)!, levels: questionLevels(question, blog.level) } : null,
            number: parseStudyQuestionNumber(question?.question_no) ?? Number.MAX_SAFE_INTEGER,
        }]
    );
}

type BlogCard = ReturnType<typeof getBlogCards>[number];

function questionKey(blogId: string, index: number) {
    return JSON.stringify([blogId, index]);
}

function toSelectedQuestion(blog: BlogPost, question: StoredQuestion | undefined, index: number, fallbackNumber: number): SelectedQuestionItem {
    const card = toCardQuestion(question);
    return {
        id: questionKey(blog.id, index),
        questionNo: card?.questionNo || 'Câu ' + fallbackNumber,
        qText: card ? card.questionText : blog.summary || blog.title,
        qFormula: card?.questionLatex,
        questionTable: card?.questionTable,
        type: card?.type ?? 'tu_luan',
        choices: question?.choices,
        correctChoice: question?.correctChoice,
        statements: question?.statements,
        solution: question?.solution,
        questionImages: card?.questionImages,
        solutionImages: readStudyImages(question?.solution_images),
        solutionSteps: question?.solutionSteps,
        steps: question?.steps,
        level: questionLevel(question, blog.level),
        tikzCode: question?.tikz_code || question?.tikzCode,
        imageSvg: card?.imageSvg,
        imageUrl: card?.imageUrl,
        imageTelegramFileId: card?.imageTelegramFileId,
        imageLayout: card?.imageLayout,
        imageWidth: card?.imageWidth,
    };
}

interface QuestionCardProps {
    blog: BlogPost;
    question: CardQuestionData | null;
    isAdmin: boolean;
    large?: boolean;
    onEdit?: () => void;
    onClick: () => void;
    isSelected?: boolean;
    onToggleSelect: () => void;
}

const cardTypes: Record<QuestionType, string> = {
    dung_sai: 'Đúng / Sai',
    trac_nghiem: 'Trắc nghiệm',
    tu_luan: 'Trả lời ngắn',
    written: 'Tự luận',
};

const cardControl = 'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-700';

function QuestionCard({ blog, question, isAdmin, large = false, onEdit, onClick, isSelected = false, onToggleSelect }: QuestionCardProps) {
    const [expanded, setExpanded] = useState(false);
    const [isClipped, setIsClipped] = useState(false);
    const contentId = useId();
    const viewportRef = useRef<HTMLDivElement>(null);
    const contentRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const viewport = viewportRef.current;
        const content = contentRef.current;
        if (!viewport || !content || expanded) return;

        const measure = () => setIsClipped(content.scrollHeight > viewport.clientHeight + 1);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(viewport);
        observer.observe(content);
        return () => observer.disconnect();
    }, [expanded]);

    const text = question?.questionText || '';
    const { primary, extra: extraImages } = studyQuestionIllustrations<StudyImage>(text, {
        url: question?.imageUrl, file_id: question?.imageTelegramFileId, svg: question?.imageSvg,
        width: question?.imageWidth, layout: question?.imageLayout,
    }, question?.questionImages);
    const imageSrc = studyImageSrc(primary);
    const hasImage = !!imageSrc;
    const formula = question?.questionLatex || '';
    const table = question?.questionTable && <QuestionTable table={question.questionTable}
        renderCell={cell => <TextWithMathCard text={cell} />} />;
    const hasExtraImages = extraImages.some(studyImageSrc);
    const hasQuestion = !!(text || formula || table || hasImage || hasExtraImages);
    const parts = hasImage ? text.split(/\[image\]/i) : [text];
    const inlineImage = parts.length > 1;
    const sideImage = hasImage && !inlineImage && !!(text || formula || table) && primary.layout !== 'bottom';
    const imageWidth = primary.width === undefined ? undefined : { width: primary.width + '%' };
    const metadata = [
        blog.grade ? 'Lớp ' + blog.grade : 'Chung',
        isAdmin && !blog.is_published ? 'Nháp' : '',
    ].filter(Boolean).join(' · ');
    const image = hasImage && (
        <figure className={'mx-auto flex w-full min-w-0 max-w-sm items-center justify-center self-start '
            + (sideImage ? '[@container_(min-width:26rem)]:w-[38%] [@container_(min-width:26rem)]:shrink-0' : '')}>
            {question?.imageSvg && primary.svg === question.imageSvg ? (
                <div className={'max-w-full [&>svg]:block [&>svg]:h-auto [&>svg]:max-w-full '
                    + (expanded ? '[&>svg]:max-h-48' : '[&>svg]:max-h-32 sm:[&>svg]:max-h-40')
                    + (imageWidth ? ' [&>svg]:w-full' : '')}
                    style={imageWidth}
                    dangerouslySetInnerHTML={{ __html: question.imageSvg }} />
            ) : (
                <img src={imageSrc} alt="Hình vẽ minh họa"
                    style={imageWidth}
                    className={'max-w-full object-contain ' + (expanded ? 'max-h-48' : 'max-h-32 sm:max-h-40')} />
            )}
        </figure>
    );
    const renderText = (value: string) => value.trim() ? (
        <div className="overflow-x-auto whitespace-pre-wrap text-justify [overflow-wrap:anywhere]"><TextWithMathCard text={value} /></div>
    ) : null;
    const renderTextWithImages = (value: string) => studyImageParts(value, extraImages).map((part, index) =>
        typeof part === 'string' ? <React.Fragment key={index}>{renderText(part)}</React.Fragment>
            : <img key={index} src={studyImageSrc(part)} alt="Hình minh họa đề bài" loading="lazy"
                style={{ width: part.width === undefined ? undefined : part.width + '%' }}
                className={'mx-auto max-w-full object-contain ' + (expanded ? 'max-h-48' : 'max-h-32')} />);
    const height = expanded ? 'min-h-[168px] lg:min-h-[176px] ' : 'h-[168px] lg:h-[176px] ';
    const readLabel = question ? 'Xem lời giải' : 'Đọc bài';

    return (
        <article
            onClick={event => {
                if (event.target instanceof Element && event.target.closest('button, a')) return;
                const selection = window.getSelection();
                if (selection && !selection.isCollapsed && event.currentTarget.contains(selection.anchorNode)) return;
                onClick();
            }}
            className={'flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border bg-white shadow-sm transition-colors hover:border-amber-300 '
                + height
                + (isSelected ? 'border-amber-400 ring-1 ring-inset ring-amber-200' : 'border-stone-200')}>
            <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-stone-100 bg-stone-50 px-3 sm:px-3.5">
                <div className="flex min-w-0 items-center gap-2">
                    {question?.questionNo && (
                        <span className="max-w-[55%] truncate rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs font-bold text-amber-950" title={question.questionNo}>
                            {question.questionNo}
                        </span>
                    )}
                    <span className="truncate text-xs font-semibold text-stone-700">{question ? cardTypes[question.type] : 'Bài viết'}</span>
                    {question?.levels.some(Boolean) && (
                        <span title={question.levels.map((value, index) =>
                            (question.levels.length > 1 ? 'abcd'[index] + ') ' : '') + COGNITIVE_LEVELS[value]).join(' · ')}
                            className="max-w-[45%] truncate rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-medium text-stone-700">
                            {new Set(question.levels).size > 1 ? 'Nhiều mức' : COGNITIVE_LEVELS[question.levels[0]]}
                        </span>
                    )}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button type="button" aria-pressed={isSelected} onClick={onToggleSelect}
                        title={isSelected ? 'Bỏ chọn khỏi đề thi' : 'Thêm vào đề thi'}
                        className={cardControl + (isSelected ? ' bg-amber-100 text-amber-950 hover:bg-amber-200' : ' text-amber-900 hover:bg-amber-100')}>
                        {isSelected ? <Check aria-hidden="true" className="size-3.5" /> : <Plus aria-hidden="true" className="size-3.5" />}
                        {isSelected ? 'Đã chọn' : 'Thêm'}
                    </button>
                    {isAdmin && onEdit && (
                        <button type="button" onClick={onEdit} title="Chỉnh sửa bài viết"
                            className={cardControl + ' text-stone-700 hover:bg-stone-200'}>
                            <Pencil aria-hidden="true" className="size-3.5" /> Sửa
                        </button>
                    )}
                </div>
            </header>

            <div className="flex min-h-0 min-w-0 flex-1 flex-col px-3.5 py-2.5 [container-type:inline-size] sm:px-4">
                <div id={contentId} ref={viewportRef}
                    className="relative min-h-0 flex-1 overflow-hidden">
                    <div ref={contentRef} className={'latex-prose min-w-0 text-base leading-relaxed text-stone-800 '
                        + (large ? 'lg:text-lg' : '')}>
                        {!hasQuestion ? (
                            <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{blog.summary || blog.title}</p>
                        ) : inlineImage ? (
                            <div className="space-y-3">
                                {renderText(parts[0])}
                                {image}
                                {renderTextWithImages(parts.slice(1).join('[image]'))}
                                {formula && <KatexBlockCard tex={formula} />}
                                {table}
                            </div>
                        ) : (
                            <div className={'flex flex-col gap-3 ' + (sideImage ? '[@container_(min-width:26rem)]:flex-row' : '')}>
                                {(text || formula || table || hasExtraImages) && (
                                    <div className="min-w-0 flex-1 space-y-2">
                                        {renderTextWithImages(text)}
                                        {formula && <KatexBlockCard tex={formula} />}
                                        {table}
                                    </div>
                                )}
                                {image}
                            </div>
                        )}
                    </div>
                    {!expanded && isClipped && (
                        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white to-white/0" />
                    )}
                </div>
            </div>

            <footer className="flex h-11 shrink-0 items-center justify-between gap-1 border-t border-stone-100 px-3.5 sm:px-4">
                <span className="min-w-0 flex-1 truncate text-xs text-stone-600" title={metadata}>{metadata}</span>
                <div className="flex shrink-0 items-center gap-0.5">
                    {(isClipped || expanded) && (
                        <button type="button" aria-expanded={expanded} aria-controls={contentId}
                            onClick={() => setExpanded(previous => !previous)} className={cardControl + ' text-amber-900 hover:bg-amber-50'}>
                            {expanded ? 'Thu gọn' : 'Xem thêm'}
                            <ChevronDown aria-hidden="true" className={'size-3.5 ' + (expanded ? 'rotate-180' : '')} />
                        </button>
                    )}
                    <button type="button" onClick={onClick}
                        aria-label={question?.questionNo ? readLabel + ' ' + question.questionNo : readLabel}
                        className={cardControl + ' text-amber-900 hover:bg-amber-50'}>
                        {readLabel} <ChevronRight aria-hidden="true" className="size-3.5" />
                    </button>
                </div>
            </footer>
        </article>
    );
}

// ─────────────────────────────────────────────────────────────
// MAIN COMPONENT
// ─────────────────────────────────────────────────────────────

interface BlogListProps {
    isAdmin: boolean;
    studyOnly?: boolean;
    /** Mở thẳng phần soạn đề theo ma trận khi vào trang. */
    openMatrix?: boolean;
    studentGrade?: number | null;
    onReadBlog: (blog: BlogPost, onNext?: () => void) => void;
    onEditBlog?: (blog: BlogPost, questionIndex?: number) => void;
    onCreateBlog?: (section?: StudySection) => void;
    studyLessons: StudyLesson[];
    onSaveLesson?: (section: StudySection, title: string, id?: string, group?: StudyQuestionGroup) => Promise<StudyLesson | null>;
    onDeleteEmptyLesson?: (id: string) => Promise<'deleted' | 'not_empty' | 'failed'>;
    onLibraryLoaded: (library: StudyLibrary) => void;
    getStudyLibrary: (isAdmin: boolean) => Promise<StudyLibrary>;
    renderMatrixEditor?: (draft: MatrixQuestionDraft, blogs: BlogPost[], onBack: () => void, onSaved: (blog: BlogPost) => void) => React.ReactNode;
}

const estimateReadTime = (content: string): number =>
    Math.max(1, Math.ceil(content.trim().split(/\s+/).length / 200));

const questionTypeOptions = [
    { value: 'all', label: 'Tất cả' },
    { value: 'trac_nghiem', label: 'Trắc nghiệm 4 đáp án' },
    { value: 'dung_sai', label: 'Đúng / Sai' },
    { value: 'tu_luan', label: 'Trả lời ngắn' },
    { value: 'written', label: 'Tự luận' },
] as const;

const levelOptions = [
    { value: 0, label: 'Tất cả' },
    { value: 1, label: 'Nhận biết' },
    { value: 2, label: 'Thông hiểu' },
    { value: 3, label: 'Vận dụng' },
] as const;

function indexQuestion(card: BlogCard) {
    const { blog, data: question, questionCount } = card;
    return {
        card,
        type: question?.type ?? 'tu_luan',
        levels: question?.levels ?? [readCognitiveLevel(blog.level)],
        hasImage: !!(question?.imageSvg || question?.imageUrl || question?.imageTelegramFileId
            || question?.questionImages?.some(studyImageSrc)),
        searchFields: [
            blog.title, questionCount > 1 ? undefined : blog.summary, blog.category, ...(blog.tags || []),
            question?.questionText, question?.questionLatex,
        ].filter((value): value is string => typeof value === 'string' && value.length > 0)
            .map(normalizeSearchText),
    };
}

function filterQuestions(
    questions: ReturnType<typeof indexQuestion>[],
    search: string,
    questionType: QuestionType | 'all',
    difficulty: number,
    imagesOnly: boolean,
) {
    const filteredCards: BlogCard[] = [];
    const typeCounts = { all: 0, trac_nghiem: 0, dung_sai: 0, tu_luan: 0, written: 0 };
    const levelCounts = [0, 0, 0, 0];
    let withImage = 0;
    const query = normalizeSearchText(search);

    for (const { card, type, levels, hasImage, searchFields } of questions) {
        if (query && !searchFields.some(field => field.includes(query))) continue;
        const matchesType = questionType === 'all' || questionType === type;
        const matchesLevel = difficulty === 0 || levels.includes(difficulty);
        const matchesImage = !imagesOnly || hasImage;

        // Each badge counts results after replacing just its own filter.
        if (matchesLevel && matchesImage) {
            typeCounts.all++;
            typeCounts[type]++;
        }
        if (matchesType && matchesImage) {
            levelCounts[0]++;
            for (const level of new Set(levels)) if (level >= 1 && level <= 3) levelCounts[level]++;
        }
        if (matchesType && matchesLevel && hasImage) withImage++;
        if (matchesType && matchesLevel && matchesImage) filteredCards.push(card);
    }

    return { filteredCards, typeCounts, levelCounts, withImage };
}

const filterFocus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700';

function FilterChip({ children, selected, count, onClick }: {
    children: React.ReactNode;
    selected: boolean;
    count?: number;
    onClick: () => void;
}) {
    return (
        <button type="button" aria-pressed={selected} onClick={onClick}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs font-semibold leading-tight transition-colors sm:min-h-7 ${filterFocus} ${
                selected
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50'
            }`}>
            <span className="flex min-w-0 flex-1 items-center gap-1.5">{children}</span>
            {count !== undefined && (
                <span className={`shrink-0 rounded px-1 text-[11px] tabular-nums ${selected ? 'bg-amber-100 text-amber-900' : 'bg-stone-100 text-stone-600'}`}>
                    {count}
                </span>
            )}
        </button>
    );
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div role="group" aria-label={label} className="flex min-w-0 items-start gap-1.5">
            <span aria-hidden="true" className="w-12 shrink-0 pt-2 text-xs font-semibold text-stone-600 sm:w-16 sm:pt-1.5">{label}</span>
            <div className="flex min-w-0 flex-wrap gap-1.5">{children}</div>
        </div>
    );
}

const BlogList: React.FC<BlogListProps> = ({
    isAdmin, studyOnly = false, openMatrix = false, studentGrade, onReadBlog, onEditBlog, onCreateBlog, studyLessons,
    onSaveLesson, onDeleteEmptyLesson, onLibraryLoaded, getStudyLibrary, renderMatrixEditor,
}) => {
    const [blogs, setBlogs] = useState<BlogPost[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const questionSearch = useRef<HTMLInputElement>(null);
    const filterHeading = useRef<HTMLHeadingElement>(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const [showMobileTree, setShowMobileTree] = useState(false);
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
    const mobileTreeOpener = useRef<HTMLButtonElement>(null);
    const mobileTreeClose = useRef<HTMLButtonElement>(null);

    // ── BỘ LỌC CHUYÊN SÂU (Question Format, Difficulty Level, Image/Diagram) ──
    const [questionTypeFilter, setQuestionTypeFilter] = useState<QuestionType | 'all'>('all');
    const [levelFilter, setLevelFilter] = useState<number>(0); // 0 = Tất cả, 1-4 = Mức độ 1 đến 4
    const [hasImageFilter, setHasImageFilter] = useState<boolean>(false); // Chỉ câu có hình vẽ / đồ thị

    const [selectedCardIndexes, setSelectedCardIndexes] = useState(() => new Map<string, Set<number>>());
    const [isExamModalOpen, setIsExamModalOpen] = useState(false);
    const [showMatrix, setShowMatrix] = useState(openMatrix);
    const [matrixDraft, setMatrixDraft] = useState<MatrixQuestionDraft>();
    const [recentMatrixQuestion, setRecentMatrixQuestion] = useState<{ slotId: string; candidateId: string }>();
    const matrixScrollTop = useRef<number | undefined>(undefined);
    // Hai bản soạn đề một trang, đang cho dùng thử song song để so sánh: ?ban=moi và ?ban=moi2 (ver 2). Hai bản dùng chung một đề đang soạn.
    // Bản cũ mở rồi thì chỉ ẩn đi để không mất phần đang làm.
    const version = openMatrix ? searchParams.get('ban') : null;
    const onePage = version === 'moi' || version === 'moi2';
    const [oldMatrixOpened, setOldMatrixOpened] = useState(!onePage);
    useEffect(() => { if (!onePage) setOldMatrixOpened(true); }, [onePage]);
    const switchMatrix = (to?: 'moi' | 'moi2') => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);
            if (to) next.set('ban', to); else next.delete('ban');
            return next;
        });
        window.scrollTo({ top: 0, behavior: 'instant' });
    };
    const [matrixQuestions, setMatrixQuestions] = useState<SelectedQuestionItem[]>();
    const navigate = useNavigate();

    const handleToggleSelect = (blogId: string, index: number) => {
        setSelectedCardIndexes(previous => {
            const next = new Map(previous);
            const indexes = new Set(next.get(blogId));
            if (indexes.has(index)) indexes.delete(index);
            else indexes.add(index);
            if (indexes.size) next.set(blogId, indexes);
            else next.delete(blogId);
            return next;
        });
    };

    const selectedQuestions = useMemo(() => {
        const selected: SelectedQuestionItem[] = [];
        for (const blog of blogs) {
            const indexes = selectedCardIndexes.get(blog.id);
            if (!indexes) continue;
            const questions = getStoredQuestions(parsePhysicsSolution(blog.content));
            (questions.length ? questions : [undefined]).forEach((question, index) => {
                if (!indexes.has(index)) return;
                selected.push(toSelectedQuestion(blog, question, index, selected.length + 1));
            });
        }
        return selected;
    }, [blogs, selectedCardIndexes]);

    const renderQuestionCards = (cards: BlogCard[], inLesson = false) => {
        const sortedCards = [...cards].sort((first, second) => first.number - second.number);
        const readCard = (position: number) => {
            const { blog, question, solution, questionCount } = sortedCards[position];
            if (!solution || !question) {
                onReadBlog(blog);
                return;
            }

            let next = position + 1;
            while (next < sortedCards.length && !sortedCards[next].question) next++;
            const content = questionCount > 1
                ? JSON.stringify({ ...solution, data: { ...solution.data, questions: [question] } })
                : blog.content;
            onReadBlog({ ...blog, content }, next < sortedCards.length ? () => readCard(next) : undefined);
        };

        return (
            <div className={'grid grid-cols-1 items-start gap-3.5 ' + (inLesson ? 'lg:grid-cols-2 lg:gap-5' : 'md:grid-cols-2')}>
                {sortedCards.map(({ blog, index, data }, position) => (
                    <QuestionCard
                        key={questionKey(blog.id, index)}
                        blog={blog}
                        question={data}
                        isAdmin={isAdmin}
                        large={inLesson}
                        onEdit={onEditBlog && (() => onEditBlog(blog, index))}
                        onClick={() => readCard(position)}
                        isSelected={selectedCardIndexes.get(blog.id)?.has(index)}
                        onToggleSelect={() => handleToggleSelect(blog.id, index)}
                    />
                ))}
            </div>
        );
    };

    useEffect(() => {
        let cancelled = false;
        const fetchBlogs = async () => {
            setLoading(true);
            try {
                const data = await getStudyLibrary(isAdmin);
                if (cancelled) return;
                setBlogs(data.blogs);
                onLibraryLoaded(data);
            } catch (error) {
                console.error('[Blog] Không tải được thư viện:', error);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void fetchBlogs();
        return () => { cancelled = true; };
    }, [getStudyLibrary, isAdmin, onLibraryLoaded]);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedSearch(searchQuery), 200);
        return () => clearTimeout(t);
    }, [searchQuery]);

    const visibleBlogs = useMemo(() => blogs.filter(blog => {
        if (isAdmin) return true;
        return blog.is_published && blog.category !== 'exam_paper' && (!studentGrade || !blog.grade || blog.grade === studentGrade);
    }), [blogs, isAdmin, studentGrade]);
    const visibleCards = useMemo(() => visibleBlogs.flatMap(getBlogCards), [visibleBlogs]);
    const canUseMatrix = isAdmin || studyOnly;
    const matrixCandidates = useMemo<MatrixCandidate[]>(() => {
        if (!showMatrix || !canUseMatrix) return [];
        const lessonTitles = new Map(studyLessons.map(lesson => [lesson.id, lesson.title]));
        return visibleCards.flatMap(({ blog, question, index, solution }) => {
            if (!question || !solution || !isStudyQuestionType(question.type)) return [];
            const outcomes = questionOutcomes(question.learning_outcomes);
            const chapter = getStudyChapter(blog.studySection?.chapterId);
            const title = lessonTitles.get(blog.studySection?.lessonId ?? '');
            const energyTopic = questionEnergyMatrixTopic(chapter?.id, title ?? blog.title, question.matrix_topic);
            if (!outcomes.length && chapter?.grade !== 10) return [];
            return [{
                item: toSelectedQuestion(blog, question, index, index + 1),
                grade: blog.grade || chapter?.grade,
                chapterId: chapter?.id,
                topic: [chapter?.name, title].filter(Boolean).join(' · ') || blog.title,
                lessonTitle: title ?? blog.title,
                energyTopic,
                groups: Array.isArray(question.question_groups) ? question.question_groups.filter(isStudyQuestionGroup) : undefined,
                outcomes,
                programmeRow: programmeRow(question.programme_row)?.chapterId === chapter?.id ? String(question.programme_row) : undefined,
                programmeMatch: readProgrammeMatch(question.programme_match),
                lesson: lessonOfProgrammeRow(chapter?.id, question.programme_row),
                specLines: hasParts(question.type)
                    ? (Array.isArray(question.statements) ? question.statements.map(statement => specLineOf(chapter?.id, (statement as { spec_line?: unknown }).spec_line)) : undefined)
                    : [specLineOf(chapter?.id, question.spec_line)],
                competencies: hasParts(question.type)
                    ? (Array.isArray(question.statements) ? question.statements.map(statement => readCompetency((statement as { competency?: unknown }).competency)) : undefined)
                    : [readCompetency(question.competency)],
                sourceNote: typeof question.source_note === 'string' ? question.source_note : undefined,
                preview: () => JSON.stringify({ ...solution, data: { questions: [question] } }),
            }];
        });
    }, [showMatrix, canUseMatrix, visibleCards, studyLessons]);

    useLayoutEffect(() => {
        if (matrixDraft) window.scrollTo({ top: 0, behavior: 'instant' });
        else if (matrixScrollTop.current !== undefined) {
            window.scrollTo({ top: matrixScrollTop.current, behavior: 'instant' });
            matrixScrollTop.current = undefined;
        }
    }, [matrixDraft]);

    const grades = !isAdmin && studentGrade ? [studentGrade] : STUDY_GRADES;
    const folder = searchParams.get('folder');
    const chapter = getStudyChapter(folder);
    const activeChapter = chapter && grades.includes(chapter.grade) ? chapter : undefined;
    const gradeFilter = activeChapter?.grade ?? grades.find(grade => folder === 'grade-' + grade) ?? 0;
    const selectedFolderId = activeChapter?.id ?? (gradeFilter ? 'grade-' + gradeFilter : undefined);
    const type = searchParams.get('type');
    const selectedType = activeChapter && isStudyQuestionType(type) ? type : undefined;
    const selectedLessonId = selectedType ? searchParams.get('lesson') ?? undefined : undefined;
    const group = searchParams.get('group');
    const selectedGroup = supportsStudyGroups(selectedType) && (isStudyQuestionGroup(group) || group === 'unclassified')
        ? group
        : undefined;
    const chapterLessons = studyLessons.filter(lesson => lesson.studySection.chapterId === activeChapter?.id);

    const chapterCounts = useMemo(() => {
        const chapterCounts = new Map<string, number>();
        const lessonsById = new Map(studyLessons.map(lesson => [lesson.id, lesson.studySection]));
        for (const lesson of studyLessons) {
            const { chapterId } = lesson.studySection;
            chapterCounts.set(chapterId, (chapterCounts.get(chapterId) ?? 0) + 1);
        }
        for (const blog of visibleBlogs) {
            const section = blog.studySection;
            if (section && blog.category !== 'exam_paper' && isStudyQuestionType(section.questionType)) {
                const parent = section.lessonId ? lessonsById.get(section.lessonId) : undefined;
                if (parent?.chapterId !== section.chapterId || parent.questionType !== section.questionType) {
                    chapterCounts.set(section.chapterId, (chapterCounts.get(section.chapterId) ?? 0) + 1);
                }
            }
        }
        return chapterCounts;
    }, [studyLessons, visibleBlogs]);
    const gradeCounts = useMemo(() => {
        const counts = new Map<number, number>();
        for (const { blog } of visibleCards) {
            counts.set(blog.grade, (counts.get(blog.grade) ?? 0) + 1);
        }
        return counts;
    }, [visibleCards]);
    const chapterBlogs = useMemo(() => activeChapter ? visibleBlogs.filter(blog =>
        blog.category !== 'exam_paper' && blog.studySection?.chapterId === activeChapter.id
        && isStudyQuestionType(blog.studySection.questionType)
    ) : [], [activeChapter, visibleBlogs]);
    const matchesByGroup = useMemo(() => {
        const matches: Record<ChapterStudyGroup, Map<string, Set<number>>> = {
            ly_thuyet: new Map(), tinh_toan: new Map(), unclassified: new Map(),
        };
        if (!supportsStudyGroups(selectedType)) return matches;
        for (const blog of chapterBlogs) {
            if (blog.studySection?.questionType !== selectedType) continue;
            const questions = getStoredQuestions(parsePhysicsSolution(blog.content));
            if (!questions.length) matches.unclassified.set(blog.id, new Set());
            questions.forEach((question, index) => {
                if (!question) return;
                const groups: ChapterStudyGroup[] = (question.type ?? selectedType) === selectedType
                    && Array.isArray(question.question_groups)
                    ? STUDY_QUESTION_GROUPS.filter(({ value }) => question.question_groups?.includes(value)).map(({ value }) => value)
                    : [];
                if (!groups.length) groups.push('unclassified');
                for (const key of groups) {
                    const indexes = matches[key].get(blog.id) ?? new Set<number>();
                    indexes.add(index);
                    matches[key].set(blog.id, indexes);
                }
            });
        }
        return matches;
    }, [chapterBlogs, selectedType]);
    const groupMatches = selectedGroup ? matchesByGroup[selectedGroup] : undefined;

    const readChapterPost = (blog: BlogPost, group?: ChapterStudyGroup) => {
        const indexes = group ? matchesByGroup[group].get(blog.id) : undefined;
        if (!indexes) return onReadBlog(blog);
        const solution = parsePhysicsSolution(blog.content);
        if (!solution) return onReadBlog(blog);
        const questions = getStoredQuestions(solution).filter((_, index) => indexes.has(index));
        const content = JSON.stringify({ ...solution, data: { ...solution.data, questions } });
        onReadBlog({ ...blog, content });
    };

    const questionIndex = useMemo(() => {
        if (activeChapter) return [];
        const cards = gradeFilter ? visibleCards.filter(({ blog }) => blog.grade === gradeFilter) : visibleCards;
        return cards.map(indexQuestion);
    }, [activeChapter, visibleCards, gradeFilter]);

    useEffect(() => {
        if (showMobileTree) mobileTreeClose.current?.focus();
    }, [showMobileTree]);

    const closeMobileTree = () => {
        if (!showMobileTree) return;
        setShowMobileTree(false);
        mobileTreeOpener.current?.focus();
    };

    const selectFolder = (id?: string) => {
        setSearchParams(id ? { folder: id } : {});
    };

    const selectGrade = (grade: number) => {
        selectFolder(grade ? 'grade-' + grade : undefined);
    };

    const { filteredCards, typeCounts, levelCounts, withImage } = useMemo(
        () => filterQuestions(questionIndex, debouncedSearch, questionTypeFilter, levelFilter, hasImageFilter),
        [questionIndex, debouncedSearch, questionTypeFilter, levelFilter, hasImageFilter]
    );
    const isAnyFilterActive = questionTypeFilter !== 'all' || levelFilter !== 0 || hasImageFilter || !!searchQuery.trim();
    const advancedCount = Number(questionTypeFilter !== 'all') + Number(levelFilter !== 0);
    const gradeTabs = [0, ...[...grades].reverse()];

    const clearQuestionSearch = () => {
        setSearchQuery('');
        setDebouncedSearch('');
    };

    const handleResetAllFilters = () => {
        setQuestionTypeFilter('all');
        setLevelFilter(0);
        setHasImageFilter(false);
        clearQuestionSearch();
        filterHeading.current?.focus();
    };

    const chapterStudyList = activeChapter && (
        <>
        {isAdmin && <React.Suspense fallback={null}>
            <ChapterOutcomeExchange key={activeChapter.id} chapter={activeChapter} onChanged={library => {
                setBlogs(library.blogs);
                onLibraryLoaded(library);
            }} />
        </React.Suspense>}
        <ChapterStudyList key={activeChapter.id + ':' + (selectedType ?? '') + ':' + (selectedGroup ?? '')}
            chapter={activeChapter} selectedType={selectedType} selectedLessonId={selectedLessonId}
            selectedGroup={selectedGroup} matchesByGroup={matchesByGroup}
            blogs={chapterBlogs} lessons={chapterLessons} loading={loading}
            onSelectType={questionType => setSearchParams(
                questionType === selectedType && supportsStudyGroups(questionType)
                    ? { folder: activeChapter.id }
                    : studySectionParams({ chapterId: activeChapter.id, questionType })
            )}
            onSelectLesson={(lessonId, group) => {
                if (selectedType) setSearchParams({
                    ...studySectionParams({ chapterId: activeChapter.id, questionType: selectedType, lessonId }),
                    ...(lessonId && group ? { group } : {}),
                });
            }}
            onRead={readChapterPost} onCreate={isAdmin ? onCreateBlog : undefined} onEdit={isAdmin ? onEditBlog : undefined}
            countQuestions={(post, group) => group
                ? matchesByGroup[group].get(post.id)?.size ?? 0
                : getStoredQuestions(parsePhysicsSolution(post.content)).filter(Boolean).length}
            renderLessonPosts={posts => renderQuestionCards(
                posts.flatMap(getBlogCards).filter(({ blog, index, solution }) =>
                    !groupMatches || (solution ? groupMatches.get(blog.id)?.has(index) : groupMatches.has(blog.id))),
                true,
            )}
            onSaveLesson={onSaveLesson} onDeleteEmptyLesson={onDeleteEmptyLesson} />
        </>
    );
    const isLessonOpen = chapterLessons.some(lesson =>
        lesson.id === selectedLessonId && lesson.studySection.questionType === selectedType
    );

    if (canUseMatrix && showMatrix) return <>
        {onePage && (loading ? <p className="p-6 text-sm text-stone-600" role="status">Đang tải kho câu hỏi…</p>
            : <React.Suspense fallback={<p className="p-6 text-sm text-stone-600">Đang mở bản mới…</p>}>
                {version === 'moi2' ? <StudioExam candidates={matrixCandidates} onExit={() => switchMatrix()} onOther={() => switchMatrix('moi')} />
                    : <OnePageExam candidates={matrixCandidates} onExit={() => switchMatrix()} onOther={() => switchMatrix('moi2')} />}
            </React.Suspense>)}
        {(oldMatrixOpened || !onePage) && <div hidden={!!matrixDraft || onePage}>
            {openMatrix && !loading && <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-end gap-x-3 gap-y-2 px-4 pt-2 text-sm text-stone-700 md:-mb-4 md:px-8">
                <span>Có bản mới: số câu, ma trận và đề nằm chung một trang.</span>
                {([['moi', 'Dùng thử bản mới'], ['moi2', 'Dùng thử bản mới ver 2']] as const).map(([key, label]) => <button key={key} type="button" onClick={() => switchMatrix(key)}
                    className={'inline-flex min-h-10 items-center gap-2 rounded-lg border border-amber-700 bg-amber-50 px-3.5 py-2 font-semibold text-amber-950 hover:bg-amber-100 ' + filterFocus}><Sparkles className="size-4" aria-hidden="true" />{label}</button>)}
            </div>}
            {loading ? <p className="p-6 text-sm text-stone-600" role="status">Đang tải kho câu hỏi…</p>
            : <React.Suspense fallback={<p className="p-6 text-sm text-stone-600">Đang mở ma trận…</p>}>
                <ExamMatrixBuilder candidates={matrixCandidates} recentQuestion={recentMatrixQuestion} planOnly={openMatrix}
                    onClose={() => {
                        setRecentMatrixQuestion(undefined);
                        setShowMatrix(false);
                    }} onCompose={setMatrixQuestions}
                    onCreateQuestion={renderMatrixEditor ? draft => {
                        matrixScrollTop.current = window.scrollY;
                        setMatrixDraft(draft);
                    } : undefined} />
            </React.Suspense>}
        </div>}
        {matrixDraft && renderMatrixEditor?.(matrixDraft, blogs, () => setMatrixDraft(undefined), saved => {
            setBlogs(current => [saved, ...current.filter(blog => blog.id !== saved.id)]);
            setRecentMatrixQuestion({ slotId: matrixDraft.slotId, candidateId: questionKey(saved.id, 0) });
            setMatrixDraft(current => current === matrixDraft ? undefined : current);
        })}
        <ExamStyleModal isOpen={!!matrixQuestions} onClose={() => setMatrixQuestions(undefined)} questions={matrixQuestions ?? []} fromMatrix />
    </>;

    return (
        <>
        {isLessonOpen ? (
            <div className={'mx-auto w-full max-w-[1720px] ' + (selectedQuestions.length ? 'pb-28' : 'pb-12')}
                style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
                {chapterStudyList}
            </div>
        ) : (
        <div className={'w-full max-w-[1720px] mx-auto p-4 md:p-6 lg:p-8 animate-fade-in relative '
            + (selectedQuestions.length ? 'pb-28 sm:pb-20' : 'pb-20')} style={{ fontFamily: "'Inter', -apple-system, sans-serif" }}>
            {/* Nút quay lại trang chủ (khi góc học tập mở full-screen) */}
            {!studyOnly && <div style={{ marginBottom: '16px' }}>
                <button
                    onClick={() => navigate('/')}
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: '6px',
                        background: '#fff', border: '1px solid #E9E9E7', padding: '7px 16px',
                        borderRadius: '10px', fontSize: '13px', fontWeight: 600, color: '#57564F',
                        cursor: 'pointer', transition: 'all 0.15s', boxShadow: '0 1px 2px rgba(0,0,0,0.04)'
                    }}
                    onMouseEnter={e => { e.currentTarget.style.color = '#1A1A1A'; e.currentTarget.style.borderColor = '#CFCFCB'; e.currentTarget.style.background = '#F7F6F3'; }}
                    onMouseLeave={e => { e.currentTarget.style.color = '#57564F'; e.currentTarget.style.borderColor = '#E9E9E7'; e.currentTarget.style.background = '#fff'; }}
                >
                    <ChevronLeft style={{ width: '16px', height: '16px' }} /> Quay lại trang chủ
                </button>
            </div>}

            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                        width: '40px', height: '40px', borderRadius: '10px',
                        background: isAdmin ? '#EEF0FB' : '#F3ECF8',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
                    }}>
                        {isAdmin
                            ? <FileText style={{ width: '20px', height: '20px', color: '#6B7CDB' }} />
                            : <BookOpen style={{ width: '20px', height: '20px', color: '#9065B0' }} />}
                    </div>
                    <div>
                        <h1 style={{ fontSize: '22px', fontWeight: 700, color: '#1A1A1A', lineHeight: 1.2 }}>
                            {isAdmin ? 'Quản lý Blog' : 'Góc Học Tập'}
                        </h1>
                        <p style={{ fontSize: '13px', color: '#787774', marginTop: '2px' }}>
                            {isAdmin ? 'Quản lý bài viết & kiến thức chuyên sâu' : 'Kiến thức, mẹo giải bài tập và tài liệu Vật Lý'}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                {canUseMatrix && <button type="button" disabled={loading} onClick={() => setShowMatrix(true)}
                    className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50">
                    <FileText className="size-4" aria-hidden="true" /> Soạn đề theo ma trận
                </button>}
                </div>
            </div>

            {/* ── BỐ CỤC 2 CỘT: Cột Trái (Mục lục cây thư mục) & Cột Phải (Kho học liệu & Bộ lọc) ── */}
            <div className="flex flex-col lg:flex-row gap-6 items-start mt-6">
                {/* ── CỘT TRÁI: MỤC LỤC CÂY THƯ MỤC 4 CẤP CHUẨN GDPT 2018 (Desktop) ── */}
                <aside className={(showMobileTree ? 'fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4 ' : 'hidden ')
                    + 'lg:sticky lg:inset-auto lg:top-6 lg:z-auto lg:block lg:w-[320px] lg:shrink-0 lg:p-0 xl:w-[350px]'}
                    aria-labelledby="physics-folder-panel-title"
                    onKeyDown={event => {
                        if (!showMobileTree || !mobileTreeClose.current?.getClientRects().length
                            || (event.target as HTMLElement).closest('dialog')) return;
                        if (event.key === 'Escape') closeMobileTree();
                        if (event.key !== 'Tab') return;
                        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
                            .filter(control => control.getClientRects().length > 0);
                        const first = controls[0];
                        const last = controls.at(-1);
                        if (event.shiftKey ? event.target === first : event.target === last) {
                            event.preventDefault();
                            (event.shiftKey ? last : first)?.focus();
                        }
                    }}>
                    {showMobileTree && (
                        <div aria-hidden="true" className="absolute inset-0 bg-black/40 lg:hidden" onClick={closeMobileTree} />
                    )}
                    <div id="physics-folder-panel" className="relative flex h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-sm sm:max-w-md sm:rounded-2xl lg:h-[min(740px,calc(100dvh-3rem))]">
                        <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5">
                            <h2 id="physics-folder-panel-title" className="flex items-center gap-2 text-sm font-bold text-stone-800">
                                <Folder aria-hidden="true" className="size-4 text-amber-700" />
                                Mục lục Vật lý
                            </h2>
                            <button ref={mobileTreeClose} type="button" aria-label="Đóng mục lục" onClick={closeMobileTree}
                                className="grid size-9 place-items-center rounded-md text-stone-600 hover:bg-stone-100 lg:hidden">
                                <X aria-hidden="true" className="size-5" />
                            </button>
                        </div>
                        <TreeTableOfContents
                            grades={grades}
                            chapterCounts={chapterCounts}
                            gradeCounts={gradeCounts}
                            totalCount={visibleCards.length}
                            selectedId={selectedFolderId}
                            onSelect={id => {
                                selectFolder(id);
                                closeMobileTree();
                            }}
                        />
                    </div>
                </aside>

                {/* ── CỘT PHẢI: BỘ LỌC + DANH SÁCH BÀI TẬP ── */}
                <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
                    {/* Nút mở Mục lục trên Mobile / Tablet */}
                    <div className="lg:hidden flex items-center justify-between bg-white p-3 rounded-xl border border-[#E9E9E7] shadow-2xs">
                        <button
                            ref={mobileTreeOpener}
                            type="button"
                            aria-expanded={showMobileTree}
                            aria-controls="physics-folder-panel"
                            onClick={() => setShowMobileTree(true)}
                            className="flex items-center gap-2 text-xs font-bold text-[#8C4A00] bg-[#FDF6ED] px-3.5 py-2 rounded-lg border border-[#F3DFC1]"
                        >
                            <Folder className="w-4 h-4 fill-[#F5A623] text-[#D9730D]" />
                            <span>Mục lục ({visibleCards.length} câu)</span>
                        </button>
                        {gradeFilter > 0 && (
                            <span className="text-xs font-semibold text-[#8C4A00] truncate max-w-[160px]">
                                {activeChapter?.name ?? 'VẬT LÝ ' + gradeFilter}
                            </span>
                        )}
                    </div>

                    {activeChapter ? chapterStudyList : (<>
                    <section aria-labelledby="question-filter-heading" className="space-y-2 rounded-xl border border-stone-200 bg-white p-2.5 shadow-sm sm:px-3">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                            <div className="flex shrink-0 items-center gap-1.5">
                                <SlidersHorizontal aria-hidden="true" className="hidden size-3.5 text-amber-800 sm:block" />
                                <h2 ref={filterHeading} tabIndex={-1} id="question-filter-heading" className="sr-only text-xs font-bold text-stone-900 sm:not-sr-only">Bộ lọc</h2>
                                <span role="status" className="rounded bg-stone-100 px-1.5 py-0.5 text-xs tabular-nums text-stone-700">
                                    {loading ? 'Đang tải…' : filteredCards.length.toLocaleString('vi-VN') + ' kết quả'}
                                </span>
                            </div>
                            <div className="relative order-first min-w-0 basis-full sm:order-none sm:flex-[1_1_12rem]">
                                <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-stone-500" />
                                <input ref={questionSearch} type="text" aria-label="Tìm câu hỏi"
                                    placeholder="Tìm câu hỏi, công thức…"
                                    value={searchQuery} onChange={event => setSearchQuery(event.target.value)}
                                    className="h-9 w-full rounded-md border border-stone-200 bg-stone-50 pl-8 pr-8 text-sm text-stone-900 outline-none placeholder:text-stone-500 focus:border-amber-600 focus:bg-white focus:ring-1 focus:ring-amber-600 sm:h-8" />
                                {searchQuery && (
                                    <button type="button" aria-label="Xóa từ khóa"
                                        onClick={() => { clearQuestionSearch(); questionSearch.current?.focus(); }}
                                        className={`absolute right-0.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-stone-500 hover:bg-stone-100 hover:text-stone-800 ${filterFocus}`}>
                                        <X aria-hidden="true" className="size-4" />
                                    </button>
                                )}
                            </div>
                            <FilterChip selected={hasImageFilter} count={loading ? undefined : withImage}
                                onClick={() => setHasImageFilter(previous => !previous)}>
                                <Image aria-hidden="true" className="size-3.5 shrink-0" />
                                <span>Có hình<span className="sr-only sm:not-sr-only">/đồ thị</span></span>
                            </FilterChip>
                            <button type="button" aria-expanded={showAdvancedFilters} aria-controls="question-advanced-filters"
                                onClick={() => setShowAdvancedFilters(previous => !previous)}
                                className={`inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 sm:hidden ${filterFocus}`}>
                                Lọc thêm{advancedCount > 0 && ' (' + advancedCount + ')'}
                                <ChevronDown aria-hidden="true" className={'size-3.5 ' + (showAdvancedFilters ? 'rotate-180' : '')} />
                            </button>
                            {isAnyFilterActive && (
                                <button type="button" onClick={handleResetAllFilters} aria-label="Xóa bộ lọc" title="Xóa bộ lọc"
                                    className={`inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50 sm:min-h-7 ${filterFocus}`}>
                                    <RotateCcw aria-hidden="true" className="size-3.5" /> <span className="hidden sm:inline">Xóa bộ lọc</span>
                                </button>
                            )}
                        </div>
                        <FilterGroup label="Khối">
                            {gradeTabs.map(grade => (
                                <FilterChip key={grade} selected={gradeFilter === grade} onClick={() => selectGrade(grade)}>
                                    {grade ? 'Lớp ' + grade : 'Tất cả'}
                                </FilterChip>
                            ))}
                        </FilterGroup>
                        <div id="question-advanced-filters" className={(showAdvancedFilters ? 'grid ' : 'hidden ') + 'gap-1.5 border-t border-stone-100 pt-2 sm:grid'}>
                            <FilterGroup label="Loại câu">
                                {questionTypeOptions.map(({ value, label }) => (
                                    <FilterChip key={value} selected={questionTypeFilter === value}
                                        count={loading ? undefined : typeCounts[value]} onClick={() => setQuestionTypeFilter(value)}>
                                        {label}
                                    </FilterChip>
                                ))}
                            </FilterGroup>
                            <FilterGroup label="Mức độ">
                                {levelOptions.map(({ value, label }) => (
                                    <FilterChip key={value} selected={levelFilter === value}
                                        count={loading ? undefined : levelCounts[value]} onClick={() => setLevelFilter(value)}>
                                        {label}
                                    </FilterChip>
                                ))}
                            </FilterGroup>
                        </div>
                    </section>

                    {/* Thanh Breadcrumb khi đang chọn một thư mục bất kỳ trong cây */}
                    {gradeFilter > 0 && (
                        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#FDF4E7] border border-[#F6E1C4] text-xs">
                            <div className="flex items-center gap-2 min-w-0 pr-2">
                                <Folder className="w-4 h-4 fill-[#F5A623] text-[#D9730D] shrink-0" />
                                <span className="text-[#8C4A00] font-bold truncate">
                                    VẬT LÝ {gradeFilter}
                                </span>
                                <span className="text-[11px] font-semibold text-[#8C4A00] bg-[#FAEDE0] px-2 py-0.5 rounded-full shrink-0">
                                    {filteredCards.length} câu
                                </span>
                            </div>
                            <button
                                onClick={() => selectGrade(0)}
                                className="text-xs font-bold text-[#8C4A00] hover:text-[#5C3000] underline shrink-0 cursor-pointer"
                            >
                                ✕ Xem tất cả
                            </button>
                        </div>
                    )}

                    {/* Content */}
                    {loading ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '80px 0', gap: '12px' }}>
                            <div className="animate-spin" style={{ width: '32px', height: '32px', borderRadius: '50%', border: '3px solid #EEF0FB', borderTopColor: '#6B7CDB' }} />
                            <p style={{ fontSize: '13px', color: '#AEACA8', fontWeight: 500 }}>Đang tải bài viết...</p>
                        </div>
                    ) : filteredCards.length === 0 ? (
                        <div style={{
                            textAlign: 'center', padding: '64px 24px', borderRadius: '12px',
                            border: '1px solid #E9E9E7', background: '#fff'
                        }}>
                            <div style={{
                                width: '48px', height: '48px', borderRadius: '12px', background: '#F1F0EC',
                                display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px'
                            }}>
                                <BookOpen style={{ width: '22px', height: '22px', color: '#CFCFCB' }} />
                            </div>
                            <h3 className="mb-1.5 text-base font-semibold text-stone-900">
                                {questionIndex.length > 0 ? 'Không có câu hỏi phù hợp' : 'Chưa có câu hỏi trong mục này'}
                            </h3>
                            {questionIndex.length > 0 && (
                                <button type="button" onClick={handleResetAllFilters}
                                    className={`mt-2 min-h-10 rounded-lg border border-amber-200 bg-amber-50 px-3 text-sm font-semibold text-amber-900 hover:bg-amber-100 ${filterFocus}`}>
                                    Xóa bộ lọc
                                </button>
                            )}
                        </div>
                    ) : (
                        renderQuestionCards(filteredCards)
                    )}
                    </>)}
                </div>
            </div>

        </div>
        )}

            {/* ── FLOATING BAR: Khi có câu hỏi được chọn ── */}
            {selectedQuestions.length > 0 && (
                <div className="fixed inset-x-3 bottom-3 z-40 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border border-stone-200 bg-white p-2 shadow-lg sm:inset-x-auto sm:bottom-5 sm:left-1/2 sm:flex sm:-translate-x-1/2 sm:gap-2">
                    <div role="status" className="flex items-center gap-2 px-2 text-sm font-semibold text-stone-800 sm:whitespace-nowrap">
                        <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-bold tabular-nums text-amber-950">
                            {selectedQuestions.length}
                        </span>
                        <span>câu hỏi đã chọn</span>
                    </div>

                    <button type="button" onClick={() => setSelectedCardIndexes(new Map())}
                        className="min-h-9 whitespace-nowrap rounded-md px-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-amber-700">
                        Bỏ chọn
                    </button>

                    <button type="button" onClick={() => setIsExamModalOpen(true)}
                        className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-amber-800 px-3 text-sm font-semibold text-white hover:bg-amber-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700">
                        <Sparkles aria-hidden="true" className="size-4" />
                        <span>Biên soạn đề (LaTeX)</span>
                    </button>
                </div>
            )}

            {/* ── MODAL TÙY BIẾN STYLE & LAYOUT ── */}
            <ExamStyleModal
                isOpen={isExamModalOpen}
                onClose={() => setIsExamModalOpen(false)}
                questions={selectedQuestions}
            />
        </>
    );
};

export default BlogList;
