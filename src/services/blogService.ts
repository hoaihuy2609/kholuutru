import { supabase } from '../lib/supabase';
import { dbGet, dbSetBatch, dbUpdate, dbUpdateBatch } from '../lib/db';
import { fetchViaCloudflareProxy, TELEGRAM_CHAT_ID, CLOUDFLARE_PROXY_URL, ADMIN_AUTH_HEADER } from '../lib/telegram';
import { packBlogSnapshot, unpackBlogSnapshot } from './blogSnapshot';
import { useBlogStore } from '../stores/useContentStore';
import { BlogPost, StudyLesson, StudyLibrary, StudyQuestionGroup, StudyQuestionType, StudySection } from '../../types';
import { isLaterChapter } from '../data/examChapters';
import { getStudyChapter, isStudyQuestionGroup, isStudyQuestionType, nextStudyQuestionNumber, supportsStudyGroups } from '../utils/studyLibrary';
import { matchingStudyImportLessons } from '../utils/studyJsonImport';
import { rememberBlogImages, replaceBlogImageTokens, type BlogImageUpload, type BlogSaveInput } from '../utils/blogImageUploads';
import { uploadQuestionImageToTelegram } from './tikzService';

const BLOG_LOCAL_KEY = 'physivault_blogs_local';
const BLOG_READER_KEY = 'physivault_blogs_reader';
const BLOG_READER_FILE_ID = 'physivault_blogs_reader_file_id';
/** File kho thứ hai đang có trên máy: các chương mở sau, kèm mã file để biết còn mới không. */
const BLOG_LATER_KEY = 'physivault_blogs_later';
const BLOG_PENDING_SYNC = 'pv_blog_pending_sync';
const OUTCOME_PENDING_SYNC = 'pv_outcome_pending_sync';
type LocalBlog = BlogPost & {
    pendingImages?: { files: BlogImageUpload[]; previous?: BlogPost };
    uploadedImages?: Record<string, string>;
};
type BlogRecord = LocalBlog | StudyLesson;
/** Nằm trong file kho chính, chỉ tới file kho thứ hai. Không bao giờ có trong kho đang sửa trên máy quản lý. */
interface LaterFile { kind: 'later_file'; file_id: string; is_published: false }
type PublishedRecord = BlogRecord | LaterFile;
interface LaterCache { fileId: string; records: BlogRecord[] }
/** Người xem cần các chương mở sau tới mức nào: không tải, phải có đủ, hay có thì tốt. */
export type LaterChapters = 'skip' | 'need' | 'try';

const isStudyLesson = (record: PublishedRecord): record is StudyLesson =>
    'kind' in record && record.kind === 'study_lesson';
const isLaterFile = (record: PublishedRecord): record is LaterFile => 'kind' in record && record.kind === 'later_file';
const isBlogPost = (record: PublishedRecord): record is LocalBlog => !('kind' in record);

function plainBlog({ pendingImages, uploadedImages, ...blog }: LocalBlog): BlogPost {
    return blog;
}

function publishableRecords(records: BlogRecord[]): (BlogPost | StudyLesson)[] {
    return records.flatMap<BlogPost | StudyLesson>(record => {
        if (isStudyLesson(record)) return [record];
        const blog = record.pendingImages ? record.pendingImages.previous : plainBlog(record);
        return blog ? [blog] : [];
    });
}

function applyLocalImages(blog: BlogPost, existing?: LocalBlog, additional: BlogImageUpload[] = []): LocalBlog {
    const uploaded = existing?.uploadedImages ?? {};
    const content = replaceBlogImageTokens(blog.content, uploaded);
    const files = [...(existing?.pendingImages?.files ?? []), ...additional]
        .filter(({ token }) => content.includes(JSON.stringify(token)));
    const previous = existing?.pendingImages ? existing.pendingImages.previous : existing && plainBlog(existing);
    return { ...blog, content, uploadedImages: existing?.uploadedImages,
        pendingImages: files.length ? { files, previous } : undefined };
}

function cacheLocalBlogImages(blogs: LocalBlog[]) {
    for (const blog of blogs) {
        if (blog.pendingImages || blog.uploadedImages) {
            rememberBlogImages(blog.pendingImages?.files ?? [], blog.uploadedImages);
        }
    }
}

// ── Cloudflare Worker URL (dùng chung Worker với vault-index) ──
const VAULT_WORKER_URL = import.meta.env.VITE_VAULT_WORKER_URL || '';
const PURGE_SECRET = import.meta.env.VITE_VAULT_PURGE_SECRET || 'physivault-purge-2025';

// In-memory inflight lock — tránh nhiều tab cùng bắn vào Worker
let _blogInflight: Promise<string | null> | null = null;

async function getBlogIndexFileId(): Promise<string | null> {
    if (_blogInflight) return _blogInflight;
    _blogInflight = (async (): Promise<string | null> => {
        // Kiểm tra bản mới nhất để điện thoại thấy thay đổi khi mở lại kho.
        try {
            const { data, error } = await supabase.from('blog_index')
                .select('telegram_file_id').order('updated_at', { ascending: false }).limit(1).maybeSingle();
            if (!error) return data?.telegram_file_id || null;
        } catch { /* fallback Cloudflare Worker */ }
        if (VAULT_WORKER_URL) {
            try {
                const res = await fetch(`${VAULT_WORKER_URL}/blog-index`);
                if (res.ok) {
                    const data = await res.json();
                    const fid = Array.isArray(data) ? data[0]?.telegram_file_id : data?.telegram_file_id;
                    if (fid) return fid as string;
                }
            } catch { /* fallback local cache */ }
        }
        return null;
    })();
    _blogInflight.finally(() => { _blogInflight = null; });
    return _blogInflight;
}

async function purgeBlogCache(): Promise<void> {
    if (!VAULT_WORKER_URL) return;
    try {
        await fetch(`${VAULT_WORKER_URL}/purge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-purge-secret': PURGE_SECRET },
            body: JSON.stringify({ target: 'blog-index' }),
        });
    } catch { /* purge lỗi không ảnh hưởng luồng chính */ }
}

const withoutLater = (records: PublishedRecord[]) => records.filter((record): record is BlogRecord => !isLaterFile(record));

/** Ghép các chương mở sau đang có sẵn trên máy; máy chưa có, hoặc có bản cũ, thì trả về undefined. */
async function joinLaterOnDevice(records: PublishedRecord[]): Promise<BlogRecord[] | undefined> {
    const fileId = records.find(isLaterFile)?.file_id;
    if (!fileId) return withoutLater(records);
    const kept: LaterCache | undefined = await dbGet(BLOG_LATER_KEY);
    return kept?.fileId === fileId ? [...withoutLater(records), ...kept.records] : undefined;
}

/**
 * Ghép các chương mở sau, tải nếu máy chưa có. Mức `need` mà không tải được thì báo lỗi chứ không trả về kho thiếu:
 * kho thiếu sẽ làm đề đang soạn mất câu, hoặc làm lần phát hành sau mất cả chương.
 */
async function joinLater(records: PublishedRecord[], later: LaterChapters): Promise<BlogRecord[]> {
    if (later === 'skip') return withoutLater(records);
    try {
        const ready = await joinLaterOnDevice(records);
        if (ready) return ready;
        const fileId = records.find(isLaterFile)!.file_id;
        const added = withoutLater(await fetchBlogRecords(fileId));
        await dbSetBatch([[BLOG_LATER_KEY, { fileId, records: added } satisfies LaterCache]]);
        return [...withoutLater(records), ...added];
    } catch (error) {
        if (later === 'need') throw error;
        console.warn('[Blog] Chưa tải được các chương mở sau:', error);
        return withoutLater(records);
    }
}

const getBlogRecords = async (isAdmin: boolean, later: LaterChapters): Promise<BlogRecord[]> => {
    const cacheKey = isAdmin ? BLOG_LOCAL_KEY : BLOG_READER_KEY;
    const getCached = async (): Promise<PublishedRecord[]> => {
        const cached: PublishedRecord[] | undefined = await dbGet(cacheKey);
        if (cached || isAdmin) return cached ?? [];
        const oldCache: BlogRecord[] = await dbGet(BLOG_LOCAL_KEY) ?? [];
        return publishableRecords(oldCache).filter(record => isBlogPost(record) && record.is_published);
    };
    if (!isAdmin) {
        let records: PublishedRecord[];
        try {
            const local: PublishedRecord[] | undefined = await dbGet(cacheKey);
            records = await fetchNewerReaderRecords(local !== undefined) ?? local ?? await getCached();
        } catch (error) {
            console.warn('[Blog] Fetch thất bại, dùng cache local:', error);
            records = await getCached();
        }
        return joinLater(records, later);
    }
    try {
        const local: BlogRecord[] | undefined = await dbGet(cacheKey);
        if (local !== undefined) return local;

        const fileId = await getBlogIndexFileId();
        if (!fileId) return [];
        const records = await joinLater(await fetchBlogRecords(fileId), 'need');
        // A local edit from another tab can land while the remote index loads.
        let current = records;
        await dbUpdate<BlogRecord[]>(cacheKey, local => {
            current = local ?? records;
            return current;
        });
        return current;
    } catch (error) {
        console.warn('[Blog] Fetch thất bại, dùng cache local:', error);
        return withoutLater(await getCached());
    }
};

async function fetchBlogRecords(fileId: string): Promise<PublishedRecord[]> {
    const buffer = await fetchViaCloudflareProxy(fileId);
    const records = await unpackBlogSnapshot(new Uint8Array(buffer));
    if (!Array.isArray(records)) throw new Error('Dữ liệu kho câu hỏi không hợp lệ');
    return records;
}

/** Hỏi máy chủ rồi tải kho mới cho người xem. Kho trên máy đang là bản mới nhất, hoặc không hỏi được mã, thì trả về undefined. */
async function fetchNewerReaderRecords(hasLocal: boolean): Promise<PublishedRecord[] | undefined> {
    const fileId = await getBlogIndexFileId();
    if (!fileId || (hasLocal && fileId === await dbGet(BLOG_READER_FILE_ID))) return undefined;
    const records = await fetchBlogRecords(fileId);
    await dbSetBatch([[BLOG_READER_KEY, records], [BLOG_READER_FILE_ID, fileId]]);
    return records;
}

function toLibrary(records: BlogRecord[], isAdmin: boolean): StudyLibrary {
    return {
        blogs: records.filter(isBlogPost).filter(blog => isAdmin || blog.is_published).map(plainBlog),
        lessons: records.filter(isStudyLesson),
    };
}

/**
 * Có `onChecked` thì người xem nhận ngay kho đang có trên máy, máy chủ được hỏi ở nền. `onChecked` chạy đúng một lần
 * khi hỏi xong, kèm kho mới nếu có; mạng lỗi thì vẫn dùng kho trên máy. `later` là mức cần các chương mở sau; trang quản lý luôn có đủ.
 */
export const getStudyLibrary = async (isAdmin: boolean, onChecked?: (newer?: StudyLibrary) => void, later: LaterChapters = 'try'): Promise<StudyLibrary> => {
    if (!isAdmin && onChecked) {
        const saved: PublishedRecord[] | undefined = await dbGet(BLOG_READER_KEY).catch(() => undefined);
        const local = saved && (later === 'skip' ? withoutLater(saved) : await joinLaterOnDevice(saved).catch(() => undefined));
        const library = local && toLibrary(local, false);
        if (library?.blogs.length) {
            void fetchNewerReaderRecords(true).then(records => records && joinLater(records, later)).then(records => onChecked(records && toLibrary(records, false)), error => {
                console.warn('[Blog] Chưa kiểm được kho mới, dùng kho trên máy:', error);
                onChecked();
            });
            return library;
        }
    }
    const records = await getBlogRecords(isAdmin, later);
    if (isAdmin) cacheLocalBlogImages(records.filter(isBlogPost));
    onChecked?.();
    return toLibrary(records, isAdmin);
};

export const getBlogs = async (isAdmin: boolean): Promise<BlogPost[]> =>
    (await getStudyLibrary(isAdmin)).blogs;

export const saveBlog = async ({ imageUploads, ...blog }: BlogSaveInput): Promise<BlogPost | null> => {
    try {
        let saved: LocalBlog | null = null;
        await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (records = []) => {
            const section = blog.studySection;
            if (section?.lessonId && !records.some(record => isStudyLesson(record)
                && record.id === section.lessonId && record.studySection.chapterId === section.chapterId
                && record.studySection.questionType === section.questionType)) return records;

            const now = new Date().toISOString();
            if (blog.id) {
                return records.map(record => {
                    if (!isBlogPost(record) || record.id !== blog.id) return record;
                    saved = applyLocalImages({ ...plainBlog(record), ...blog, updated_at: now }, record, imageUploads);
                    return saved;
                });
            }
            saved = applyLocalImages({
                id: crypto.randomUUID ? crypto.randomUUID() : 'blog_' + Date.now(),
                title: blog.title || '', summary: blog.summary || '', content: blog.content || '',
                cover_image: blog.cover_image || '', category: blog.category || '',
                tags: blog.tags || [], is_published: blog.is_published || false,
                grade: blog.grade ?? 0, level: blog.level ?? 0,
                ...(section ? { studySection: section } : {}),
                created_at: now, updated_at: now,
            }, undefined, imageUploads);
            return [saved, ...records];
        });
        return finishLocalSave(saved ? [saved] : [])[0] ?? null;
    } catch (error) {
        console.error('[Blog] Lỗi saveBlog:', error);
        return null;
    }
};

export async function saveStudyQuestionImport(
    sourceId: string,
    groups: { type: StudyQuestionType; lessonId?: string; questions: { type: StudyQuestionType; question_text: string }[];
        imageUploads?: BlogImageUpload[] }[],
    { category, level, published }: { category: string; level: number; published: boolean },
): Promise<BlogPost[]> {
    const saved: LocalBlog[] = [];
    await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (records = []) => {
        const lessons = records.filter(isStudyLesson);
        const source = lessons.find(lesson => lesson.id === sourceId);
        if (!source) throw new Error('Bài đang mở đã bị xóa. Hãy chọn lại bài để nhập.');
        const blogs = records.filter(isBlogPost);
        const newLessons: StudyLesson[] = [];
        const now = new Date().toISOString();
        for (const { type, lessonId, questions, imageUploads } of groups) {
            if (!questions.length || questions.some(question => question.type !== type)) {
                throw new Error('Có câu hỏi không khớp với loại của bài đích.');
            }
            const candidates = matchingStudyImportLessons(lessons, source, type);
            let lesson = lessonId ? candidates.find(item => item.id === lessonId) : candidates[0];
            if ((lessonId && !lesson) || (!lessonId && candidates.length > 1)) {
                throw new Error('Danh sách bài đích đã thay đổi. Mở lại trình soạn để chọn bài đích.');
            }
            if (!lesson) {
                lesson = { ...source, id: crypto.randomUUID(), questionGroup: undefined,
                    studySection: { ...source.studySection, questionType: type } };
                newLessons.push(lesson);
            }
            const studySection = { ...lesson.studySection, lessonId: lesson.id };
            const firstNumber = nextStudyQuestionNumber(blogs, studySection);
            const numbered = questions.map((question, index) => ({
                ...question, question_no: 'Câu ' + (firstNumber + index),
            }));
            saved.push(applyLocalImages({
                id: crypto.randomUUID(), title: lesson.title, summary: numbered[0].question_text.slice(0, 150),
                content: JSON.stringify({ type: 'physics_solution', data: {
                    exam_name: lesson.title, ...numbered[0], questions: numbered,
                } }),
                cover_image: '', category, tags: [], is_published: published,
                grade: lesson.grade, level, studySection, created_at: now, updated_at: now,
            }, undefined, imageUploads));
        }
        return [...saved, ...records, ...newLessons];
    });
    return finishLocalSave(saved);
}

export const saveStudyLesson = async (section: StudySection, title: string, id?: string, group?: StudyQuestionGroup): Promise<StudyLesson | null> => {
    const chapter = getStudyChapter(section.chapterId);
    const name = title.trim();
    if (!chapter || !name || !isStudyQuestionType(section.questionType)) return null;
    try {
        let saved: StudyLesson | null = null;
        await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (records = []) => {
            if (id) {
                return records.map(record => {
                    if (!isStudyLesson(record) || record.id !== id || record.studySection.chapterId !== chapter.id
                        || record.studySection.questionType !== section.questionType) return record;
                    saved = { ...record, title: name };
                    return saved;
                });
            }
            saved = {
                kind: 'study_lesson', id: crypto.randomUUID(), title: name, grade: chapter.grade,
                studySection: { chapterId: chapter.id, questionType: section.questionType }, is_published: false,
                ...(supportsStudyGroups(section.questionType) && isStudyQuestionGroup(group) ? { questionGroup: group } : {}),
            };
            return [...records, saved];
        });
        return saved;
    } catch (error) {
        console.error('[Blog] Lỗi lưu tên bài:', error);
        return null;
    }
};

export const deleteEmptyStudyLesson = async (id: string): Promise<'deleted' | 'not_empty' | 'failed'> => {
    try {
        let result: 'deleted' | 'not_empty' | 'failed' = 'failed';
        await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (records = []) => {
            if (records.some(record => isBlogPost(record) && record.studySection?.lessonId === id)) {
                result = 'not_empty';
                return records;
            }
            if (!records.some(record => isStudyLesson(record) && record.id === id)) return records;
            result = 'deleted';
            return records.filter(record => !isStudyLesson(record) || record.id !== id);
        });
        return result;
    } catch (error) {
        console.error('[Blog] Lỗi xóa tên bài:', error);
        return 'failed';
    }
};

export const deleteBlog = async (id: string): Promise<boolean> => {
    try {
        await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (records = []) =>
            records.filter(record => isStudyLesson(record) || record.id !== id));
        return true;
    } catch (error) {
        console.error('[Blog] Lỗi deleteBlog:', error);
        return false;
    }
};

async function uploadBlogFile(records: PublishedRecord[], caption: string): Promise<string> {
    const { blob, name } = await packBlogSnapshot(records);
    const formData = new FormData();
    formData.append('chat_id', TELEGRAM_CHAT_ID);
    formData.append('document', blob, name);
    formData.append('caption', caption);
    const response = await fetch(`${CLOUDFLARE_PROXY_URL}/proxy/sendDocument`, {
        method: 'POST', headers: { 'Authorization': ADMIN_AUTH_HEADER }, body: formData
    });
    if (!response.ok) throw new Error(`Upload thất bại: ${response.statusText}`);
    return (await response.json()).result.document.file_id;
}

/** Các chương mở sau ra một file riêng; không đổi so với lần trước thì dùng lại file cũ, khỏi gửi lại. */
async function publishLater(records: BlogRecord[]): Promise<LaterCache> {
    const kept: LaterCache | undefined = await dbGet(BLOG_LATER_KEY);
    if (kept && JSON.stringify(kept.records) === JSON.stringify(records)) return kept;
    return { fileId: await uploadBlogFile(records, `[BLOG-V1] Các chương mở sau | ${new Date().toLocaleString('vi-VN')}`), records };
}

const uploadBlogRecords = async (onProgress?: (pct: number) => void): Promise<{ success: boolean; fileId?: string; blogCount: number }> => {
    try {
        if (onProgress) onProgress(5);
        const records = publishableRecords(await dbGet(BLOG_LOCAL_KEY) ?? []);
        const blogCount = records.filter(isBlogPost).length;
        const inLater = records.filter(record => isLaterChapter(record.studySection?.chapterId));
        const later = inLater.length ? await publishLater(inLater) : undefined;
        if (onProgress) onProgress(20);
        const main: PublishedRecord[] = later
            ? [...records.filter(record => !inLater.includes(record)), { kind: 'later_file', file_id: later.fileId, is_published: false }] : records;
        const newFileId = await uploadBlogFile(main, `[BLOG-V1] ${blogCount} bài viết | ${new Date().toLocaleString('vi-VN')}`);
        if (onProgress) onProgress(80);

        const { error: upsertErr } = await supabase.rpc('admin_upsert_blog_index', {
            p_telegram_file_id: newFileId,
            p_blog_count: blogCount,
        });
        if (upsertErr) throw upsertErr;
        if (onProgress) onProgress(95);
        // Keep this browser's reader preview in step with a successful publication.
        try {
            await dbSetBatch([[BLOG_READER_KEY, main], [BLOG_READER_FILE_ID, newFileId], ...(later ? [[BLOG_LATER_KEY, later] as [string, unknown]] : [])]);
        } catch { /* The remote index has already been saved. */ }

        // Purge Cloudflare Worker cache ngay sau khi đăng bài mới
        purgeBlogCache().catch(() => {});


        if (onProgress) onProgress(100);
        return { success: true, fileId: newFileId, blogCount };
    } catch (e: any) {
        console.error('[Blog Sync] Lỗi:', e);
        return { success: false, blogCount: 0 };
    }
};

type SyncResult = Awaited<ReturnType<typeof uploadBlogRecords>>;
type SyncRequest = { resolve: (result: SyncResult) => void; onProgress?: (pct: number) => void };
const BLOG_SYNC_DELAY = 1500;
let waiting: SyncRequest[] = [];
let syncTimer: ReturnType<typeof setTimeout> | undefined;
let syncing = false;

function scheduleSync() {
    if (syncing || syncTimer !== undefined) return;
    syncTimer = setTimeout(() => {
        syncTimer = undefined;
        void flushSync();
    }, BLOG_SYNC_DELAY);
}

async function flushSync() {
    const requests = waiting;
    waiting = [];
    syncing = true;
    const upload = async () => {
        const pending = localStorage.getItem(BLOG_PENDING_SYNC);
        if (!pending) return { success: true, blogCount: 0 };
        const outcomePending = await dbGet(OUTCOME_PENDING_SYNC);
        const result = await uploadBlogRecords(pct => {
            for (const request of requests) request.onProgress?.(pct);
        });
        if (result.success && localStorage.getItem(BLOG_PENDING_SYNC) === pending) {
            localStorage.removeItem(BLOG_PENDING_SYNC);
        }
        if (result.success && outcomePending) {
            await dbUpdate<string | null>(OUTCOME_PENDING_SYNC, current => current === outcomePending ? null : current ?? null);
        }
        return result;
    };
    let result: SyncResult;
    try {
        result = navigator.locks ? await navigator.locks.request(BLOG_PENDING_SYNC, upload) : await upload();
    } catch (error) {
        console.error('[Blog Sync] Lỗi hàng đợi:', error);
        result = { success: false, blogCount: 0 };
    }
    syncing = false;
    for (const request of requests) request.resolve(result);
    if (waiting.length) scheduleSync();
    else if (result.success && localStorage.getItem(BLOG_PENDING_SYNC)) resumeBlogSync();
    else useBlogStore.setState({ syncStatus: result.success ? 'synced' : 'failed' });
}

function markBlogPending() {
    localStorage.setItem(BLOG_PENDING_SYNC, crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
}

export function syncBlogs(onProgress?: (pct: number) => void): Promise<SyncResult> {
    markBlogPending();
    useBlogStore.setState({ syncStatus: 'syncing' });
    return new Promise(resolve => {
        waiting.push({ resolve, onProgress });
        scheduleSync();
    });
}

export function resumeBlogSync() {
    if (localStorage.getItem(BLOG_PENDING_SYNC) && !syncing && !waiting.length) void syncBlogs();
    // A committed outcome batch survives a tab closing before the sync queue is scheduled.
    void dbGet(OUTCOME_PENDING_SYNC).then(pending => {
        if (pending && !syncing && !waiting.length) void syncBlogs();
    }).catch(error => console.warn('[Blog] Không đọc được trạng thái đồng bộ YCCĐ:', error));
}

function finishLocalSave(saved: LocalBlog[]): BlogPost[] {
    cacheLocalBlogImages(saved);
    if (saved.some(blog => blog.pendingImages)) {
        useBlogStore.setState({ imageSyncStatus: 'uploading' });
        void resumeBlogImageUploads();
    }
    return saved.map(plainBlog);
}

let imageUploadRun: Promise<void> | undefined;
let recheckImageQueue = false;

async function drainImageUploads() {
    const failedTokens = new Set<string>();
    for (;;) {
        const records: BlogRecord[] = await dbGet(BLOG_LOCAL_KEY) ?? [];
        const pending = records.filter(isBlogPost).filter(blog => blog.pendingImages);
        cacheLocalBlogImages(pending);
        if (!pending.length) {
            useBlogStore.setState({ imageSyncStatus: 'idle' });
            return;
        }
        const blog = pending.find(item => item.pendingImages?.files.some(file => !failedTokens.has(file.token)));
        const upload = blog?.pendingImages?.files.find(file => !failedTokens.has(file.token));
        if (!blog || !upload || navigator.onLine === false) {
            useBlogStore.setState({ imageSyncStatus: 'failed' });
            return;
        }
        useBlogStore.setState({ imageSyncStatus: 'uploading' });
        try {
            const id = await uploadQuestionImageToTelegram(upload.file);
            if (!id) throw new Error('Telegram chưa nhận được ảnh.');
            let completed = false;
            const resolved = { [upload.token]: id };
            await dbUpdate<BlogRecord[]>(BLOG_LOCAL_KEY, (current = []) => current.map(record => {
                if (!isBlogPost(record) || record.id !== blog.id
                    || !record.pendingImages?.files.some(file => file.token === upload.token)) return record;
                const files = record.pendingImages.files.filter(file => file.token !== upload.token);
                completed = files.length === 0;
                if (completed) markBlogPending();
                return { ...record, content: replaceBlogImageTokens(record.content, resolved),
                    pendingImages: completed ? undefined : { ...record.pendingImages, files },
                    uploadedImages: { ...record.uploadedImages, ...resolved } };
            }));
            rememberBlogImages([], resolved);
            if (completed) resumeBlogSync();
        } catch (error) {
            failedTokens.add(upload.token);
            console.warn('[Blog] Lỗi tải ảnh:', upload.file.name, error);
        }
    }
}

export function resumeBlogImageUploads(): Promise<void> {
    if (imageUploadRun) {
        recheckImageQueue = true;
        return imageUploadRun;
    }
    const run = async () => {
        do {
            recheckImageQueue = false;
            const work = () => drainImageUploads();
            if (navigator.locks) await navigator.locks.request('pv-blog-image-uploads', work);
            else await work();
        } while (recheckImageQueue);
    };
    imageUploadRun = run().catch(error => {
        console.error('[Blog] Lỗi hàng đợi ảnh:', error);
        useBlogStore.setState({ imageSyncStatus: 'failed' });
    }).finally(() => { imageUploadRun = undefined; });
    return imageUploadRun;
}

export const fetchBlogsForEditing = async (): Promise<{ blogs: BlogPost[]; loaded: boolean }> => {
    try {
        const local: BlogRecord[] = await dbGet(BLOG_LOCAL_KEY) ?? [];
        if (localStorage.getItem(BLOG_PENDING_SYNC) || await dbGet(OUTCOME_PENDING_SYNC)
            || local.some(record => isBlogPost(record) && record.pendingImages)) {
            const blogs = local.filter(isBlogPost);
            cacheLocalBlogImages(blogs);
            return { blogs: blogs.map(plainBlog), loaded: false };
        }
        const fileId = await getBlogIndexFileId();
        if (!fileId) {
            const blogs = local.filter(isBlogPost);
            cacheLocalBlogImages(blogs);
            return { blogs: blogs.map(plainBlog), loaded: false };
        }
        // Kho sửa trên máy phải có đủ mọi chương, vì lần phát hành sau lấy nguyên từ đây.
        const records = await joinLater(await fetchBlogRecords(fileId), 'need');
        let loaded = true;
        let blogs: LocalBlog[] = [];
        await dbUpdateBatch([BLOG_LOCAL_KEY, OUTCOME_PENDING_SYNC], values => {
            const current: BlogRecord[] = values[BLOG_LOCAL_KEY] ?? [];
            loaded = !localStorage.getItem(BLOG_PENDING_SYNC)
                && !values[OUTCOME_PENDING_SYNC]
                && !current.some(record => isBlogPost(record) && record.pendingImages);
            const next = loaded ? records : current;
            blogs = next.filter(isBlogPost);
            return { [BLOG_LOCAL_KEY]: next };
        });
        cacheLocalBlogImages(blogs);
        return { blogs: blogs.map(plainBlog), loaded };
    } catch (e) {
        console.warn('[Blog] fetchBlogsForEditing thất bại, dùng local:', e);
        const local: BlogRecord[] = await dbGet(BLOG_LOCAL_KEY) ?? [];
        const blogs = local.filter(isBlogPost);
        cacheLocalBlogImages(blogs);
        return { blogs: blogs.map(plainBlog), loaded: false };
    }
};
