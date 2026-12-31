import React, { useEffect, useLayoutEffect, useMemo, useCallback, Suspense, useState, useRef } from 'react';
import { Routes, Route, useNavigate, useParams, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { GradeLevel, Lesson, Exam, BlogPost, StudyLesson, StudyLibrary, StudyQuestionGroup, StudySection } from './types';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import Toast from './components/Toast';
import ErrorBoundary from './components/ErrorBoundary';
import { useCloudStorage } from './src/hooks/useCloudStorage';
import { getActivatedPhone } from './src/utils/phone';
import { FileText, ChevronRight, FolderOpen, RefreshCw, Atom, Bell, Menu, Plus, X } from 'lucide-react';
import KickedScreen from './components/auth/KickedScreen';
import { useUIStore } from './src/stores/useUIStore';
import { useDataStore } from './src/stores/useDataStore';
import { useExamStore, useBlogStore } from './src/stores/useContentStore';
import { useShallow } from 'zustand/react/shallow';
import { syncPendingOnStartup } from './src/services/examService';
import { opensAllChapters } from './src/data/examChapters';
import { getStudyLibrary, resumeBlogImageUploads, resumeBlogSync, syncBlogs } from './src/services/blogService';
import { syncServerTime } from './src/lib/serverTime';
import { isStudyQuestionGroup, studySectionParams, supportsStudyGroups } from './src/utils/studyLibrary';

const ChapterView = React.lazy(() => import('./components/ChapterView'));
const LessonView = React.lazy(() => import('./components/LessonView'));
const SettingsModal = React.lazy(() => import('./components/SettingsModal'));
const Chatbot = React.lazy(() => import('./components/Chatbot'));
const AdminDashboard = React.lazy(() => import('./components/AdminDashboard'));
const ExamListPage = React.lazy(() => import('./components/ExamListPage'));
const ExamView = React.lazy(() => import('./components/ExamView'));
const ExamResult = React.lazy(() => import('./components/ExamResult'));
const ContactBook = React.lazy(() => import('./components/ContactBook'));
const StudyPlanner = React.lazy(() => import('./components/StudyPlanner'));
const NotificationPage = React.lazy(() => import('./components/NotificationPage'));
const SimulationLab = React.lazy(() => import('./components/SimulationLab'));
const BlogList = React.lazy(() => import('./components/BlogList'));
const BlogDetail = React.lazy(() => import('./components/BlogDetail'));
const AdminBlogEditor = React.lazy(() => import('./components/AdminBlogEditor'));
const GlobalSearch = React.lazy(() => import('./components/GlobalSearch'));
const SolutionEditor = React.lazy(() => import('./components/SolutionEditor'));
const CommunityPage = React.lazy(() => import('./components/CommunityPage'));
const TheoryKing = React.lazy(() => import('./components/TheoryKing'));
const LivePage = React.lazy(() => import('./components/LivePage'));

const LazyFallback = () => (
  <div className="flex items-center justify-center h-[40vh]">
    <RefreshCw className="w-8 h-8 animate-spin" style={{ color: '#6B7CDB' }} />
  </div>
);

// ──────────────────────────────────────────────────────────────────
// AppDataSync: bridges useCloudStorage data → Zustand stores
// ──────────────────────────────────────────────────────────────────
function AppDataSync({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const setCurriculum = useDataStore(state => state.setCurriculum);
  const setLessons = useDataStore(state => state.setLessons);
  const setStoredFiles = useDataStore(state => state.setStoredFiles);
  const setLoading = useDataStore(state => state.setLoading);
  const setIsActivated = useDataStore(state => state.setIsActivated);
  const setStudentGradeValue = useDataStore(state => state.setStudentGradeValue);
  const isAdmin = useUIStore(state => state.isAdmin);
  useEffect(() => {
    if (!isAdmin) return;
    const resume = () => {
      resumeBlogSync();
      void resumeBlogImageUploads();
    };
    resume();
    window.addEventListener('online', resume);
    return () => window.removeEventListener('online', resume);
  }, [isAdmin]);
  const setKicked = useUIStore(state => state.setKicked);
  const setNotificationUnreadCount = useUIStore(state => state.setNotificationUnreadCount);
  const { getFetchedNotificationIds, getNotifications, verifyAccess } = cloud;

  useEffect(() => { setCurriculum(cloud.curriculum); }, [cloud.curriculum, setCurriculum]);
  useEffect(() => { setLessons(cloud.lessons); }, [cloud.lessons, setLessons]);
  useEffect(() => { setStoredFiles(cloud.storedFiles); }, [cloud.storedFiles, setStoredFiles]);
  useEffect(() => { setLoading(cloud.loading); }, [cloud.loading, setLoading]);
  
  // ── Migration Runner — bump MIGRATION_VER and add a new if-block below for future migrations
  useEffect(() => {
    const MIGRATION_VER = 3;
    // Backward compat: học sinh cũ đã có key cũ 'pv_v3_migrated_safe'
    if (localStorage.getItem('pv_v3_migrated_safe') && !localStorage.getItem('pv_migration_ver')) {
      localStorage.setItem('pv_migration_ver', '3');
      localStorage.removeItem('pv_v3_migrated_safe');
    }
    const lastRan = parseInt(localStorage.getItem('pv_migration_ver') || '0', 10);
    if (lastRan >= MIGRATION_VER) return;

    // v3: Xóa legacy IndexedDB và metadata từ bản cũ
    if (lastRan < 3) {
      indexedDB.deleteDatabase('PhysiVaultDB');
      indexedDB.deleteDatabase('pv_pdf_cache');
      localStorage.removeItem('pv_exam_versions');
      localStorage.removeItem('pv_exam_chunks_map');
      localStorage.removeItem('pv_last_fetched_exam_index');
      localStorage.setItem('pv_last_sync_time', '0');
      console.log('[Migration v3] Cleared legacy databases.');
    }
    // Để thêm migration mới: tăng MIGRATION_VER lên 4 và thêm: if (lastRan < 4) { ... }

    localStorage.setItem('pv_migration_ver', String(MIGRATION_VER));
  }, []);

  useEffect(() => {
    setIsActivated(cloud.isActivated);
    if (cloud.isActivated) {
      const g = parseInt(localStorage.getItem('physivault_grade') || '0', 10);
      setStudentGradeValue(g === 10 || g === 11 || g === 12 ? g : null);
      
      // ✅ Vớt bài thi chưa sync khi vừa vào App
      syncPendingOnStartup();
    }
  }, [cloud.isActivated, setIsActivated, setStudentGradeValue]);

  // ✅ PERF: verifyAccess cooldown 10 phút — giảm 50% Supabase queries
  const lastVerifyRef = useRef(0);
  useEffect(() => {
    const VERIFY_COOLDOWN = 10 * 60 * 1000;
    const check = async () => {
      if (!cloud.isActivated || document.hidden) return;
      if (Date.now() - lastVerifyRef.current < VERIFY_COOLDOWN) return;
      lastVerifyRef.current = Date.now();
      const status = await verifyAccess();
      if (status === 'kicked') setKicked(true);
    };
    check();
    const iv = setInterval(check, VERIFY_COOLDOWN);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', check); };
  }, [cloud.isActivated, verifyAccess, setKicked]);

  // ✅ PERF: notification polling cooldown 15 phút — giảm 87% notification queries
  const lastUnreadRef = useRef(0);
  useEffect(() => {
    if (!cloud.isActivated) return;
    const UNREAD_COOLDOWN = 15 * 60 * 1000;
    const loadUnread = async () => {
      if (document.hidden) return;
      if (Date.now() - lastUnreadRef.current < UNREAD_COOLDOWN) return;
      lastUnreadRef.current = Date.now();
      try {
        if (isAdmin) {
          const [n10, n11, n12, fetched] = await Promise.all([getNotifications(10), getNotifications(11), getNotifications(12), getFetchedNotificationIds()]);
          setNotificationUnreadCount([...n10, ...n11, ...n12].filter(n => n.fetch_enabled && !fetched.has(n.id)).length);
        } else {
          let grade = parseInt(localStorage.getItem('physivault_grade') || '0', 10);
          // ✅ BUG 3C FIX: fallback lấy grade từ Supabase nếu localStorage bị xóa
          if (grade < 10 || grade > 12) {
            const phone = localStorage.getItem('pv_activated_sdt');
            if (!phone) return;
            try {
              const { supabase: sb } = await import('./src/lib/supabase');
              const { data } = await sb.from('students').select('grade').eq('phone', phone).maybeSingle();
              if (data?.grade) {
                grade = data.grade;
                localStorage.setItem('physivault_grade', String(grade)); // re-cache
              } else return;
            } catch { return; }
          }
          const [notifs, fetched] = await Promise.all([getNotifications(grade), getFetchedNotificationIds()]);
          setNotificationUnreadCount(notifs.filter(n => n.fetch_enabled && !fetched.has(n.id)).length);
        }
      } catch { /* silent */ }
    };
    loadUnread();
    const iv = setInterval(loadUnread, UNREAD_COOLDOWN);
    document.addEventListener('visibilitychange', loadUnread);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', loadUnread); };
  }, [cloud.isActivated, isAdmin, getNotifications, getFetchedNotificationIds, setNotificationUnreadCount]);

  return null;
}

// ──────────────────────────────────────────────────────────────────
// Route pages
// ──────────────────────────────────────────────────────────────────
function GradeOverviewPage({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const { level } = useParams<{ level: string }>();
  const navigate = useNavigate();
  const lessons = useDataStore(state => state.lessons);
  const storedFiles = useDataStore(state => state.storedFiles);
  const grade = Number(level) as GradeLevel;
  const curriculum = useDataStore(state => state.curriculum);
  const isAdmin = useUIStore(state => state.isAdmin);
  const previewMode = useUIStore(state => state.previewMode);
  const showToast = useUIStore(state => state.showToast);
  const effectiveIsAdmin = isAdmin && !previewMode;

  const [isAddingChapter, setIsAddingChapter] = useState(false);
  const [newChapterName, setNewChapterName] = useState('');
  const [newChapterDescription, setNewChapterDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const gradeData = useMemo(() => curriculum.find(g => g.level === grade), [curriculum, grade]);
  if (!gradeData) return <Navigate to="/" replace />;

  const handleCreateChapter = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newChapterName.trim()) {
      showToast('Vui lòng nhập tên chương!', 'warning');
      return;
    }
    setIsSaving(true);
    try {
      await cloud.addChapter(grade, newChapterName.trim(), newChapterDescription.trim());
      showToast(`Đã thêm chương: ${newChapterName.trim()}`, 'success');
      setNewChapterName('');
      setNewChapterDescription('');
      setIsAddingChapter(false);
    } catch {
      showToast('Không thể tạo chương mới.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-1.5 text-sm" style={{ color: '#787774' }}>
        <span onClick={() => navigate('/')} className="cursor-pointer hover:text-[#6B7CDB] transition-colors">Tổng quan</span>
        <ChevronRight className="w-3.5 h-3.5" style={{ color: '#CFCFCB' }} />
        <span className="font-medium" style={{ color: '#1A1A1A' }}>{gradeData.title}</span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold mb-1" style={{ color: '#1A1A1A' }}>{gradeData.title}</h1>
          <p className="text-sm" style={{ color: '#787774' }}>Quản lý và theo dõi tiến độ học tập</p>
        </div>

        {effectiveIsAdmin && !isAddingChapter && (
          <button
            onClick={() => setIsAddingChapter(true)}
            className="flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg transition-all active:scale-[0.98] self-start sm:self-auto shrink-0 shadow-sm"
            style={{ background: '#EEF0FB', color: '#6B7CDB', border: '1px solid #6B7CDB30' }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#E0E4F9'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#EEF0FB'; }}
          >
            <Plus className="w-4 h-4" />
            <span>Thêm chương mới</span>
          </button>
        )}
      </div>

      {/* Add Chapter Form (Admin only) */}
      {effectiveIsAdmin && isAddingChapter && (
        <div className="p-4 rounded-xl animate-fade-in" style={{ background: '#FFFFFF', border: '1px solid #E9E9E7', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
          <div className="flex items-center justify-between mb-3 pb-2" style={{ borderBottom: '1px solid #F1F0EC' }}>
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: '#6B7CDB' }}>Thêm chương mới cho {gradeData.title}</span>
            <button onClick={() => setIsAddingChapter(false)} className="p-1 rounded-md text-gray-400 hover:text-gray-600 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleCreateChapter} className="grid grid-cols-1 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)_auto_auto] gap-2.5 items-center">
            <input
              type="text"
              value={newChapterName}
              onChange={e => setNewChapterName(e.target.value)}
              placeholder="Tên chương (VD: Chương 5: Điện động lực học vĩ mô)"
              className="text-sm rounded-lg px-3 py-2 outline-none transition-colors"
              style={{ background: '#FBFBFA', border: '1px solid #E9E9E7', color: '#1A1A1A' }}
              onFocus={e => (e.currentTarget as HTMLElement).style.borderColor = '#6B7CDB'}
              onBlur={e => (e.currentTarget as HTMLElement).style.borderColor = '#E9E9E7'}
              autoFocus
            />
            <input
              type="text"
              value={newChapterDescription}
              onChange={e => setNewChapterDescription(e.target.value)}
              placeholder="Mô tả ngắn kiến thức cốt lõi (tùy chọn)"
              className="text-sm rounded-lg px-3 py-2 outline-none transition-colors"
              style={{ background: '#FBFBFA', border: '1px solid #E9E9E7', color: '#1A1A1A' }}
              onFocus={e => (e.currentTarget as HTMLElement).style.borderColor = '#6B7CDB'}
              onBlur={e => (e.currentTarget as HTMLElement).style.borderColor = '#E9E9E7'}
            />
            <button
              type="submit"
              disabled={isSaving || !newChapterName.trim()}
              className="text-sm font-semibold text-white rounded-lg px-4 py-2 transition-all active:scale-[0.98] disabled:opacity-50"
              style={{ background: '#6B7CDB' }}
            >
              {isSaving ? 'Đang tạo...' : 'Tạo chương'}
            </button>
            <button
              type="button"
              onClick={() => setIsAddingChapter(false)}
              className="text-sm font-medium rounded-lg px-3 py-2 transition-colors"
              style={{ background: '#F1F0EC', color: '#57564F', border: '1px solid #E9E9E7' }}
            >
              Hủy
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {gradeData.chapters.map((chapter) => {
          const cl = lessons.filter(l => l.chapterId === chapter.id);
          const fc = cl.reduce((s, l) => s + (storedFiles[l.id]?.length || 0), 0);
          return (
            <div key={chapter.id} onClick={() => navigate(`/grade/${grade}/chapter/${chapter.id}`)} className="rounded-xl p-5 cursor-pointer group pv-chapter-card">
              <div className="flex items-start justify-between mb-3">
                <div className="p-2.5 rounded-lg" style={{ background: '#EEF0FB' }}><FolderOpen className="w-5 h-5" style={{ color: '#6B7CDB' }} /></div>
                <div className="text-right"><div className="text-[10px] uppercase tracking-wider" style={{ color: '#AEACA8' }}>Bài học</div><div className="text-lg font-semibold" style={{ color: '#1A1A1A' }}>{cl.length}</div></div>
              </div>
              <h3 className="font-semibold text-sm mb-1 line-clamp-1" style={{ color: '#1A1A1A' }}>{chapter.name}</h3>
              <p className="text-xs leading-relaxed mb-4 line-clamp-2" style={{ color: '#787774', minHeight: '2.5rem' }}>{chapter.description}</p>
              <div className="flex items-center justify-between pt-3 text-xs" style={{ borderTop: '1px solid #F1F0EC' }}>
                <div className="flex items-center gap-1" style={{ color: '#AEACA8' }}><FileText className="w-3.5 h-3.5" /><span>{fc} tài liệu</span></div>
                <ChevronRight className="w-4 h-4" style={{ color: '#CFCFCB' }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChapterPage({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const { level, chapterId } = useParams<{ level: string; chapterId: string }>();
  const navigate = useNavigate();
  const lessons = useDataStore(state => state.lessons);
  const storedFiles = useDataStore(state => state.storedFiles);
  const curriculum = useDataStore(state => state.curriculum);
  const isAdmin = useUIStore(state => state.isAdmin);
  const previewMode = useUIStore(state => state.previewMode);
  const showToast = useUIStore(state => state.showToast);
  const effectiveIsAdmin = isAdmin && !previewMode;
  const grade = Number(level) as GradeLevel;
  const gradeData = useMemo(() => curriculum.find(g => g.level === grade), [curriculum, grade]);
  const chapter = gradeData?.chapters.find(c => c.id === chapterId);
  const chapterLessons = useMemo(() => lessons.filter(l => l.chapterId === chapterId), [lessons, chapterId]);
  const chapterFiles = storedFiles[chapterId!] || [];
  if (!chapter || !chapterId) return <Navigate to={`/grade/${level}`} replace />;
  const handleCreateLesson = async (name: string) => { try { await cloud.addLesson(name, chapterId); showToast(`Đã tạo bài học: ${name}`, 'success'); } catch { showToast('Lỗi khi tạo bài học', 'error'); } };
  const handleDeleteLesson = async (lessonId: string) => { const l = lessons.find(x => x.id === lessonId); if (!l) return; if (window.confirm(`Xóa bài học "${l.name}" và tất cả tài liệu?`)) { try { await cloud.deleteLesson(lessonId); showToast(`Đã xóa: ${l.name}`, 'success'); } catch { showToast('Lỗi xóa bài học', 'error'); } } };
  const handleChapterUpload = async (files: File[], category: string) => { try { showToast('Đang tải lên...', 'warning'); await cloud.uploadFiles(files, chapterId, category); showToast(`Đã tải lên ${files.length} tài liệu`, 'success'); } catch { showToast('Lỗi tải lên', 'error'); } };
  const handleDeleteChapterFile = async (fileId: string) => { const f = chapterFiles.find(x => x.id === fileId); if (window.confirm(`Xóa tài liệu "${f?.name || 'này'}"?`)) { try { await cloud.deleteFile(fileId, chapterId); showToast('Đã xóa', 'success'); } catch { showToast('Lỗi xóa file', 'error'); } } };
  return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <ChapterView chapter={chapter} lessons={chapterLessons} chapterFiles={chapterFiles} isAdmin={effectiveIsAdmin} autoCreate={false} onBack={() => navigate(`/grade/${level}`)} onCreateLesson={handleCreateLesson} onSelectLesson={(lesson: Lesson) => navigate(`/grade/${level}/chapter/${chapterId}/lesson/${lesson.id}`)} onDeleteLesson={handleDeleteLesson} onUploadChapterFile={handleChapterUpload} onDeleteChapterFile={handleDeleteChapterFile} />
    </Suspense></ErrorBoundary>
  );
}

function LessonPage({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const { level, chapterId, lessonId } = useParams<{ level: string; chapterId: string; lessonId: string }>();
  const navigate = useNavigate();
  const lessons = useDataStore(state => state.lessons);
  const storedFiles = useDataStore(state => state.storedFiles);
  const isAdmin = useUIStore(state => state.isAdmin);
  const previewMode = useUIStore(state => state.previewMode);
  const showToast = useUIStore(state => state.showToast);
  const effectiveIsAdmin = isAdmin && !previewMode;
  const lesson = lessons.find(l => l.id === lessonId);
  const lessonFiles = storedFiles[lessonId!] || [];
  if (!lesson) return <Navigate to={`/grade/${level}/chapter/${chapterId}`} replace />;
  const handleUpload = async (files: File[], category?: string) => { try { showToast('Đang tải lên...', 'warning'); await cloud.uploadFiles(files, lesson.id, category); showToast(`Đã tải lên ${files.length} tài liệu`, 'success'); } catch { showToast('Lỗi tải lên', 'error'); } };
  const handleDelete = async (fileId: string) => { const f = lessonFiles.find(x => x.id === fileId); if (window.confirm(`Xóa tài liệu "${f?.name || 'này'}"?`)) { try { await cloud.deleteFile(fileId, lesson.id); showToast('Đã xóa', 'success'); } catch { showToast('Lỗi xóa file', 'error'); } } };
  return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <LessonView lesson={lesson} files={lessonFiles} isAdmin={effectiveIsAdmin} onBack={() => navigate(`/grade/${level}/chapter/${chapterId}`)} onUpload={handleUpload} onDelete={handleDelete} />
    </Suspense></ErrorBoundary>
  );
}

function ExamRoutes({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const navigate = useNavigate();
  const isAdmin = useUIStore(state => state.isAdmin);
  const previewMode = useUIStore(state => state.previewMode);
  const { activeExam, examSubmission, setActiveExam, setExamSubmission, clearExam } = useExamStore(useShallow(state => ({
    activeExam: state.activeExam,
    examSubmission: state.examSubmission,
    setActiveExam: state.setActiveExam,
    setExamSubmission: state.setExamSubmission,
    clearExam: state.clearExam,
  })));
  if (activeExam && examSubmission) {
    return (
      <ErrorBoundary><Suspense fallback={<LazyFallback />}>
        <ExamResult exam={activeExam} submission={examSubmission} onRetry={() => setExamSubmission(null)} onBack={() => { clearExam(); navigate('/exams'); }} onSubmitVote={(part, qNum) => cloud.submitQuestionVote(activeExam.id, part, qNum)} onShowToast={useUIStore.getState().showToast} />
      </Suspense></ErrorBoundary>
    );
  }
  if (activeExam) {
    return (
      <ErrorBoundary><Suspense fallback={<LazyFallback />}>
        <ExamView exam={activeExam} isPreviewMode={!!previewMode} onShowToast={useUIStore.getState().showToast} onBack={() => { clearExam(); navigate('/exams'); }} onSubmit={async (sub) => { 
          setExamSubmission(sub); 
          const { calcScore } = await import('./components/ExamView'); 
          const score = calcScore(sub, activeExam.answers); 
          const totalQ = (activeExam.answers.mc?.length ?? 0) + (activeExam.answers.tf?.length ?? 0) + (activeExam.answers.sa?.length ?? 0); 
          cloud.saveExamResult(activeExam, score.total, totalQ, score.correctCount, { mc: score.mc, tf: score.tf, sa: score.sa }, score.tfBreakdown, sub.timeTaken); 
        }} />
      </Suspense></ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary><Suspense fallback={<LazyFallback />}>
      <ExamListPage isAdmin={isAdmin} previewMode={previewMode} onLoadExams={cloud.loadExams} onLoadHistory={(isAdmin && !previewMode) ? cloud.getExamHistory : () => { const phone = getActivatedPhone(); if (!phone) return Promise.resolve([]); return cloud.getExamHistory(phone); }} onSelectExam={(exam: Exam) => { setActiveExam(exam); setExamSubmission(null); }} />
    </Suspense></ErrorBoundary>
  );
}

function relatedStudyBlogs(activeBlog: BlogPost, blogs: BlogPost[]) {
  const section = activeBlog.studySection;
  return blogs.filter(blog => {
    if (blog.id === activeBlog.id || !blog.is_published) return false;
    if (section) {
      return blog.studySection?.chapterId === section.chapterId && blog.studySection.questionType === section.questionType
        && blog.studySection.lessonId === section.lessonId;
    }
    return blog.category === activeBlog.category || (blog.tags || []).some(tag => (activeBlog.tags || []).includes(tag));
  }).slice(0, 4);
}

/** Link thường chỉ tải chương đầu; ?full=2 tải đủ các chương. */
const getExamLibrary: typeof getStudyLibrary = (isAdmin, onChecked) =>
  getStudyLibrary(isAdmin, onChecked, opensAllChapters(window.location.search) ? 'need' : 'skip');

function StudyOnlyApp() {
  const [library, setLibrary] = useState<StudyLibrary>({ blogs: [], lessons: [] });
  const [activeBlog, setActiveBlog] = useState<BlogPost | null>(null);
  const [nextQuestion, setNextQuestion] = useState<(() => void) | undefined>();
  const listScrollTop = useRef<number | undefined>(undefined);

  const openBlog = (blog: BlogPost, onNext?: () => void) => {
    if (!blog.is_published) return;
    listScrollTop.current ??= window.scrollY;
    setNextQuestion(() => onNext);
    setActiveBlog(blog);
  };

  useLayoutEffect(() => {
    if (activeBlog) window.scrollTo({ top: 0, behavior: 'instant' });
    else if (listScrollTop.current !== undefined) {
      window.scrollTo({ top: listScrollTop.current, behavior: 'instant' });
      listScrollTop.current = undefined;
    }
  }, [activeBlog]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-[1920px] px-4 py-4 md:px-8 md:py-8 lg:px-12">
      <ErrorBoundary><Suspense fallback={<LazyFallback />}>
        {activeBlog && <BlogDetail blog={activeBlog} onBack={() => {
          setNextQuestion(undefined);
          setActiveBlog(null);
        }} onNextQuestion={nextQuestion} relatedBlogs={relatedStudyBlogs(activeBlog, library.blogs)} onReadRelated={openBlog} />}
        <div hidden={!!activeBlog}>
          <BlogList studyOnly openMatrix isAdmin={false} studyLessons={library.lessons} onReadBlog={openBlog}
            onLibraryLoaded={setLibrary} getStudyLibrary={getExamLibrary} />
        </div>
      </Suspense></ErrorBoundary>
    </main>
  );
}

function BlogRoutes({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const questionGroup = searchParams.get('group');
  const [createSection, setCreateSection] = useState<StudySection>();
  const [editQuestionIndex, setEditQuestionIndex] = useState(0);
  const [studyLessons, setStudyLessons] = useState<StudyLesson[]>([]);
  const [nextQuestion, setNextQuestion] = useState<(() => void) | undefined>();
  const listScrollTop = useRef<number | undefined>(undefined);
  const isAdmin = useUIStore(state => state.isAdmin);
  const previewMode = useUIStore(state => state.previewMode);
  const effectiveIsAdmin = isAdmin && !previewMode;
  // Lấy grade học sinh từ localStorage để filter bài theo khối
  const studentGrade = useMemo(() => {
    const g = parseInt(localStorage.getItem('physivault_grade') || '0', 10);
    return (g === 10 || g === 11 || g === 12) ? g : null;
  }, []);
  const { activeBlog, activeAdminBlog, isCreatingBlog, allBlogs, setActiveBlog, setActiveAdminBlog, setIsCreatingBlog, setAllBlogs } = useBlogStore(useShallow(state => ({
    activeBlog: state.activeBlog,
    activeAdminBlog: state.activeAdminBlog,
    isCreatingBlog: state.isCreatingBlog,
    allBlogs: state.allBlogs,
    setActiveBlog: state.setActiveBlog,
    setActiveAdminBlog: state.setActiveAdminBlog,
    setIsCreatingBlog: state.setIsCreatingBlog,
    setAllBlogs: state.setAllBlogs,
  })));
  const saveLesson = async (section: StudySection, title: string, id?: string, group?: StudyQuestionGroup) => {
    const saved = await cloud.saveStudyLesson(section, title, id, group);
    if (saved) {
      setStudyLessons(previous => [...previous.filter(lesson => lesson.id !== saved.id), saved]);
      void cloud.syncBlogs();
    }
    return saved;
  };

  const deleteEmptyLesson = async (id: string) => {
    const result = await cloud.deleteEmptyStudyLesson(id);
    if (result === 'deleted') {
      setStudyLessons(previous => previous.filter(lesson => lesson.id !== id));
      void cloud.syncBlogs();
    }
    return result;
  };

  const handleLibraryLoaded = useCallback(({ blogs, lessons }: { blogs: BlogPost[]; lessons: StudyLesson[] }) => {
    setAllBlogs(blogs);
    setStudyLessons(lessons);
  }, [setAllBlogs]);

  const openBlog = (blog: BlogPost, onNext?: () => void) => {
    listScrollTop.current ??= window.scrollY;
    setNextQuestion(() => onNext);
    setActiveBlog(blog);
  };

  useLayoutEffect(() => {
    if (activeBlog) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (listScrollTop.current !== undefined) {
      window.scrollTo({ top: listScrollTop.current, behavior: 'instant' });
      listScrollTop.current = undefined;
    }
  }, [activeBlog]);

  if ((activeAdminBlog || isCreatingBlog) && effectiveIsAdmin) {
    const back = () => {
      setActiveAdminBlog(null);
      setEditQuestionIndex(0);
      setIsCreatingBlog(false);
      setCreateSection(undefined);
    };
    const saved = (blog: BlogPost) => {
      if (blog.studySection) {
        const params = new URLSearchParams(studySectionParams(blog.studySection));
        if (supportsStudyGroups(blog.studySection.questionType)) {
          const sameType = searchParams.get('type') === blog.studySection.questionType;
          params.set('group', sameType && isStudyQuestionGroup(questionGroup) ? questionGroup : 'all');
        }
        setSearchParams(params, { replace: true });
      }
      back();
    };
    return (
      <ErrorBoundary><Suspense fallback={<LazyFallback />}>
        <AdminBlogEditor blog={activeAdminBlog} initialSection={createSection} initialQuestionIndex={editQuestionIndex}
          initialQuestionGroup={createSection && supportsStudyGroups(createSection.questionType) && isStudyQuestionGroup(questionGroup) ? questionGroup : undefined}
          studyLessons={studyLessons} existingBlogs={allBlogs} saveBlog={cloud.saveBlog} deleteBlog={cloud.deleteBlog}
          saveStudyQuestionImport={cloud.saveStudyQuestionImport}
          syncBlogs={cloud.syncBlogs} onBack={back} onSaved={saved} />
      </Suspense></ErrorBoundary>
    );
  }
  let detail: React.ReactNode;
  if (activeBlog) {
    const related = relatedStudyBlogs(activeBlog, allBlogs);
    detail = (
      <ErrorBoundary><Suspense fallback={<LazyFallback />}>
        <BlogDetail blog={activeBlog} onBack={() => {
          setNextQuestion(undefined);
          setActiveBlog(null);
        }} onNextQuestion={nextQuestion} relatedBlogs={related} onReadRelated={openBlog} />
      </Suspense></ErrorBoundary>
    );
  }
  return (
    <>
      {detail}
      <div hidden={!!activeBlog}>
        <ErrorBoundary><Suspense fallback={<LazyFallback />}>
          <BlogList isAdmin={effectiveIsAdmin} studentGrade={effectiveIsAdmin ? null : studentGrade} onReadBlog={openBlog}
            onEditBlog={effectiveIsAdmin ? (blog, questionIndex = 0) => {
              setEditQuestionIndex(questionIndex);
              setActiveAdminBlog(blog);
            } : undefined} onCreateBlog={effectiveIsAdmin ? section => {
              setCreateSection(section);
              setIsCreatingBlog(true);
            } : undefined}
            studyLessons={studyLessons} onSaveLesson={effectiveIsAdmin ? saveLesson : undefined}
            onDeleteEmptyLesson={effectiveIsAdmin ? deleteEmptyLesson : undefined}
            onLibraryLoaded={handleLibraryLoaded}
            renderMatrixEditor={effectiveIsAdmin ? (draft, blogs, back, saved) => (
              <ErrorBoundary><Suspense fallback={<LazyFallback />}>
                <AdminBlogEditor blog={null} matrixDraft={draft} studyLessons={studyLessons} existingBlogs={blogs}
                  saveBlog={cloud.saveBlog} deleteBlog={cloud.deleteBlog} syncBlogs={cloud.syncBlogs} onBack={back} onSaved={blog => {
                    setAllBlogs([blog, ...useBlogStore.getState().allBlogs.filter(entry => entry.id !== blog.id)]);
                    saved(blog);
                  }} />
              </Suspense></ErrorBoundary>
            ) : undefined}
            getStudyLibrary={cloud.getStudyLibrary} />
        </Suspense></ErrorBoundary>
      </div>
    </>
  );
}


// ──────────────────────────────────────────────────────────────────
// AppShell: layout (sidebar + mobile nav + modals)
// ──────────────────────────────────────────────────────────────────
function BlogSyncStatus() {
  const status = useBlogStore(state => state.syncStatus);
  const images = useBlogStore(state => state.imageSyncStatus);
  if (status === 'idle' && images === 'idle') return null;
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 shadow-sm">
      <span>{images === 'uploading' ? 'Kho câu hỏi · Đã lưu trên máy, đang tải ảnh'
        : images === 'failed' ? 'Kho câu hỏi · Ảnh chưa tải lên'
        : status === 'syncing' ? 'Kho câu hỏi · Đã lưu trên máy, đang đồng bộ'
        : status === 'synced' ? 'Kho câu hỏi · Đã đồng bộ'
        : 'Kho câu hỏi · Đồng bộ chưa thành công'}</span>
      {(images === 'failed' || (images === 'idle' && status === 'failed')) && (
        <button type="button" onClick={() => {
          if (images === 'failed') void resumeBlogImageUploads();
          else void syncBlogs();
        }} className="font-semibold text-amber-900 underline">Thử lại</button>
      )}
    </div>
  );
}

function AppShell({ cloud }: { cloud: ReturnType<typeof useCloudStorage> }) {
  const navigate = useNavigate();
  const { pathname: path } = useLocation(); // ✅ reactive với React Router
  const [isSearchOpen, setSearchOpen] = useState(false);

  // ── Ctrl+K / Cmd+K global shortcut for search ──
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        setSearchOpen(prev => !prev);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
  const {
    isSettingsOpen, setSettingsOpen, isMobileMenuOpen, setMobileMenuOpen,
    showAdminDashboard, setShowAdminDashboard,
    toasts, removeToast, isAdmin, previewMode, setPreviewMode,
    isKicked, notificationUnreadCount, toggleAdmin, isSimulationFullscreen, isForumTopicActive,
  } = useUIStore(useShallow(state => ({
    isSettingsOpen: state.isSettingsOpen,
    setSettingsOpen: state.setSettingsOpen,
    isMobileMenuOpen: state.isMobileMenuOpen,
    setMobileMenuOpen: state.setMobileMenuOpen,
    toasts: state.toasts,
    removeToast: state.removeToast,
    isAdmin: state.isAdmin,
    previewMode: state.previewMode,
    setPreviewMode: state.setPreviewMode,
    isKicked: state.isKicked,
    notificationUnreadCount: state.notificationUnreadCount,
    toggleAdmin: state.toggleAdmin,
    isSimulationFullscreen: state.isSimulationFullscreen,
    isForumTopicActive: state.isForumTopicActive,
  })));
  const { curriculum, lessons, storedFiles, loading, isActivated, studentGradeValue } = useDataStore(useShallow(state => ({
    curriculum: state.curriculum,
    lessons: state.lessons,
    storedFiles: state.storedFiles,
    loading: state.loading,
    isActivated: state.isActivated,
    studentGradeValue: state.studentGradeValue,
  })));
  const { isCreatingBlog, activeAdminBlog } = useBlogStore(useShallow(state => ({
    isCreatingBlog: state.isCreatingBlog,
    activeAdminBlog: state.activeAdminBlog,
  })));
  const effectiveIsAdmin = isAdmin && !previewMode;


  const fileCounts = useMemo(() => {
    const counts = { [GradeLevel.Grade10]: 0, [GradeLevel.Grade11]: 0, [GradeLevel.Grade12]: 0 };
    curriculum.forEach(grade => {
      let c = 0;
      grade.chapters.forEach(ch => { lessons.filter(l => l.chapterId === ch.id).forEach(l => { c += storedFiles[l.id]?.length || 0; }); });
      counts[grade.level] = c;
    });
    return counts;
  }, [curriculum, storedFiles, lessons]);

  const handlePreviewMode = useCallback((mode: GradeLevel | null) => {
    setPreviewMode(mode);
    navigate(mode ? `/grade/${mode}` : '/');
  }, [setPreviewMode, navigate]);

  const urlGradeMatch = path.match(/\/grade\/(\d+)/);
  const currentGradeFromUrl = urlGradeMatch ? (Number(urlGradeMatch[1]) as GradeLevel) : null;
  const isOnHome = path === '/';
  const isOnGrade = path.startsWith('/grade/');
  const isOnExams = path.startsWith('/exams');
  const isOnNotification = path === '/notifications';
  const isOnSimLab = path === '/lab';
  const isOnCommunity = path.startsWith('/community');
  const isOnGame = path.startsWith('/game');
  const isOnLive = path === '/live';

  // Game sub-state (only TheoryKing remains)
  const resetGames = useCallback(() => {}, []);

  const hideSidebar = isSimulationFullscreen || isForumTopicActive || path === '/admin/editor' || path === '/admin' || path === '/live' || path.startsWith('/blog') || (effectiveIsAdmin && (isCreatingBlog || !!activeAdminBlog));

  if (isKicked && !isAdmin) return <KickedScreen />;

  const sidebarCommonProps = {
    currentGrade: currentGradeFromUrl,
    onSelectGrade: (g: GradeLevel | null) => navigate(g ? `/grade/${g}` : '/'),
    onOpenSettings: () => setSettingsOpen(true),
    onOpenExamList: (isActivated || isAdmin) ? () => navigate('/exams') : undefined,
    onOpenContactBook: (isActivated || isAdmin) ? () => navigate('/contact-book') : undefined,
    onOpenStudyPlanner: (isActivated || isAdmin) ? () => navigate('/planner') : undefined,
    onOpenNotification: (isActivated || isAdmin) ? () => navigate('/notifications') : undefined,
    onOpenSimLab: (isActivated || isAdmin) ? () => navigate('/lab') : undefined,
    onOpenBlog: (isActivated || isAdmin) ? () => navigate('/blog') : undefined,
    onOpenCommunity: (isActivated || isAdmin) ? () => navigate('/community') : undefined,
    onOpenGame: (isActivated || isAdmin) ? () => { navigate('/game'); resetGames(); } : undefined,
    onOpenLive: (isActivated || isAdmin) ? () => navigate('/live') : undefined,
    showExamList: isOnExams,
    showContactBook: path === '/contact-book',
    showStudyPlanner: path === '/planner',
    showNotification: isOnNotification,
    notificationUnreadCount,
    showSimLab: isOnSimLab,
    showBlog: path.startsWith('/blog'),
    showCommunity: isOnCommunity,
    showGame: isOnGame,
    showLive: isOnLive,
    isAdmin,
    previewMode,
    onSetPreviewMode: handlePreviewMode,
    studentGrade: studentGradeValue,
    onOpenSearch: (isActivated || isAdmin) ? () => setSearchOpen(true) : undefined,
    onOpenSolutionEditor: effectiveIsAdmin ? () => navigate('/admin/editor') : undefined,
  };

  return (
    <div className="min-h-screen font-sans" style={{ background: isForumTopicActive ? '#FFFFFF' : '#F7F6F3', color: '#1A1A1A' }}>
      {isMobileMenuOpen && <div className="fixed inset-0 z-40 md:hidden" style={{ background: 'rgba(26,26,26,0.4)' }} onClick={() => setMobileMenuOpen(false)} />}

      {/* Mobile Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-50 w-64 shadow-xl transform transition-transform duration-300 ease-out md:hidden ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'}`} style={{ background: '#F1F0EC', borderRight: '1px solid #E9E9E7' }}>
        <Sidebar {...sidebarCommonProps} onSelectGrade={(g) => { navigate(g ? `/grade/${g}` : '/'); setMobileMenuOpen(false); }} onOpenSettings={() => { setSettingsOpen(true); setMobileMenuOpen(false); }} onOpenExamList={(isActivated || isAdmin) ? () => { navigate('/exams'); setMobileMenuOpen(false); } : undefined} onOpenContactBook={(isActivated || isAdmin) ? () => { navigate('/contact-book'); setMobileMenuOpen(false); } : undefined} onOpenStudyPlanner={(isActivated || isAdmin) ? () => { navigate('/planner'); setMobileMenuOpen(false); } : undefined} onOpenNotification={(isActivated || isAdmin) ? () => { navigate('/notifications'); setMobileMenuOpen(false); } : undefined} onOpenSimLab={(isActivated || isAdmin) ? () => { navigate('/lab'); setMobileMenuOpen(false); } : undefined} onOpenBlog={(isActivated || isAdmin) ? () => { navigate('/blog'); setMobileMenuOpen(false); } : undefined} onOpenCommunity={(isActivated || isAdmin) ? () => { navigate('/community'); setMobileMenuOpen(false); } : undefined} onOpenGame={(isActivated || isAdmin) ? () => { navigate('/game'); setMobileMenuOpen(false); resetGames(); } : undefined} onOpenLive={(isActivated || isAdmin) ? () => { navigate('/live'); setMobileMenuOpen(false); } : undefined} showLive={isOnLive} className="w-full" />
      </div>

      {/* Desktop Sidebar */}
      {!hideSidebar && <Sidebar {...sidebarCommonProps} className="hidden md:flex" />}

      {/* Settings Modal */}
      <ErrorBoundary>
        <Suspense fallback={null}>
          <SettingsModal isOpen={isSettingsOpen} onClose={() => setSettingsOpen(false)} onShowToast={useUIStore.getState().showToast} isAdmin={isAdmin} isActivated={isActivated} lessons={lessons} storedFiles={storedFiles} onActivateSystem={cloud.activateSystem} onFetchLessons={cloud.fetchLessonsFromCloud} onToggleAdmin={toggleAdmin} onOpenDashboard={() => { navigate('/admin'); setSettingsOpen(false); }} onLoadExams={cloud.loadExams} />
        </Suspense>
      </ErrorBoundary>

      {/* Main Content */}
      <div className={`flex-1 flex flex-col min-h-screen transition-all duration-300 relative ${hideSidebar ? '' : 'md:ml-64'}`}>
        {/* Mobile Header: Hamburger | Logo | Bell */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4" style={{ background: '#F1F0EC', borderBottom: '1px solid #E9E9E7', height: '52px' }}>
          {/* Hamburger */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="flex items-center justify-center w-9 h-9 rounded-lg transition-colors"
            style={{ color: '#57564F' }}
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Logo giữa */}
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-md flex items-center justify-center" style={{ background: '#6B7CDB' }}>
              <Atom className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="font-semibold text-sm" style={{ color: '#1A1A1A' }}>PhysiVault</span>
          </div>

          {/* Bell với badge thông báo */}
          <button
            onClick={() => navigate('/notifications')}
            className="relative flex items-center justify-center w-9 h-9 rounded-lg transition-colors"
            style={{ color: isOnNotification ? '#E03E3E' : '#57564F' }}
            aria-label="Thông báo"
          >
            <Bell className="w-5 h-5" />
            {notificationUnreadCount > 0 && (
              <span
                className="absolute top-1 right-1 min-w-[14px] h-[14px] rounded-full flex items-center justify-center text-[8px] font-black"
                style={{ background: '#E03E3E', color: '#fff', lineHeight: 1 }}
              >
                {notificationUnreadCount > 9 ? '9+' : notificationUnreadCount}
              </span>
            )}
          </button>
        </header>

        <main className={`flex-1 p-4 md:p-8 lg:p-10 pb-10 mx-auto w-full ${hideSidebar ? 'max-w-[1920px] px-4 md:px-8 lg:px-12' : 'max-w-7xl'}`}>
          <Routes>
            <Route path="/" element={
              loading
                ? <div className="flex items-center justify-center h-[50vh]"><RefreshCw className="w-10 h-10 animate-spin" style={{ color: '#6B7CDB' }} /><span className="ml-3 text-lg font-medium" style={{ color: '#6B7CDB' }}>từ từ nó đang load...</span></div>
                : <Dashboard onSelectGrade={(g) => navigate(g ? `/grade/${g}` : '/')} fileCounts={fileCounts} isAdmin={effectiveIsAdmin} onLoadLeaderboard={cloud.getLeaderboard} previewMode={previewMode} studentGrade={studentGradeValue} getBlogs={cloud.getBlogs} curriculum={curriculum} />
            } />
            <Route path="/admin" element={
              effectiveIsAdmin ? (
                <ErrorBoundary>
                  <Suspense fallback={<LazyFallback />}>
                    <AdminDashboard onBack={() => navigate('/')} onShowToast={useUIStore.getState().showToast} onUploadExamPdf={cloud.uploadExamPdf} onSaveExam={cloud.saveExam} onDeleteExam={cloud.deleteExam} onLoadExams={cloud.loadExams} curriculum={curriculum} lessons={lessons} storedFiles={storedFiles} onDeleteChapter={async (grade, chapter) => cloud.deleteChapter(grade, chapter.id)} onAddLesson={cloud.addLesson} onDeleteLesson={cloud.deleteLesson} onUploadFiles={cloud.uploadFiles} onDeleteFile={cloud.deleteFile} onSyncToGitHub={cloud.syncToCloud} syncProgress={cloud.syncProgress} />
                  </Suspense>
                </ErrorBoundary>
              ) : <Navigate to="/" replace />
            } />
            <Route path="/grade/:level" element={<GradeOverviewPage cloud={cloud} />} />
            <Route path="/grade/:level/chapter/:chapterId" element={<ChapterPage cloud={cloud} />} />
            <Route path="/grade/:level/chapter/:chapterId/lesson/:lessonId" element={<LessonPage cloud={cloud} />} />
            <Route path="/exams" element={<ExamRoutes cloud={cloud} />} />
            <Route path="/contact-book" element={<ErrorBoundary><Suspense fallback={<LazyFallback />}><ContactBook isAdmin={effectiveIsAdmin} onLoadHistory={cloud.getExamHistory} /></Suspense></ErrorBoundary>} />
            <Route path="/planner" element={<ErrorBoundary><Suspense fallback={<LazyFallback />}><StudyPlanner isAdmin={effectiveIsAdmin} studentGrade={studentGradeValue} onLoadPlans={cloud.getStudyPlans} onSavePlan={cloud.saveStudyPlan} onUpdatePlan={cloud.updateStudyPlan} onDeletePlan={cloud.deleteStudyPlan} onLoadSchedules={cloud.getSchedules} onLoadAllSchedules={cloud.getAllSchedules} onSaveSchedule={cloud.saveSchedule} onUpdateSchedule={cloud.updateSchedule} onDeleteSchedule={cloud.deleteSchedule} /></Suspense></ErrorBoundary>} />
            <Route path="/notifications" element={<ErrorBoundary><Suspense fallback={<LazyFallback />}><NotificationPage onGetNotifications={cloud.getNotifications} onGetFetchedIds={cloud.getFetchedNotificationIds} onMarkFetched={cloud.markNotificationFetched} onFetchLessons={cloud.fetchLessonsFromCloud} onShowToast={useUIStore.getState().showToast} isAdmin={effectiveIsAdmin} onDeleteNotification={cloud.deleteNotification} onCreateNotification={cloud.createCustomNotification} /></Suspense></ErrorBoundary>} />
            <Route path="/lab" element={<ErrorBoundary><Suspense fallback={<LazyFallback />}><SimulationLab onBack={() => navigate('/')} /></Suspense></ErrorBoundary>} />
            <Route path="/blog/*" element={<BlogRoutes cloud={cloud} />} />
            <Route path="/community" element={<ErrorBoundary><Suspense fallback={<LazyFallback />}><CommunityPage isAdmin={effectiveIsAdmin} /></Suspense></ErrorBoundary>} />
            <Route path="/game" element={
              <ErrorBoundary><Suspense fallback={<LazyFallback />}>
                <TheoryKing onBack={() => navigate('/')} workerUrl={import.meta.env.VITE_COMMENT_WORKER_URL} studentGrade={studentGradeValue} />
              </Suspense></ErrorBoundary>
            } />
            <Route path="/live" element={
              <ErrorBoundary><Suspense fallback={<LazyFallback />}>
                <LivePage studentPhone={getActivatedPhone()} studentGrade={studentGradeValue} isAdmin={effectiveIsAdmin} onBack={() => navigate('/')} />
              </Suspense></ErrorBoundary>
            } />
            <Route path="/admin/editor" element={effectiveIsAdmin ? <ErrorBoundary><Suspense fallback={<LazyFallback />}><SolutionEditor /></Suspense></ErrorBoundary> : <Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      {/* Toasts */}
      <div className="fixed bottom-0 right-0 p-4 space-y-2 z-50">
        {effectiveIsAdmin && <BlogSyncStatus />}
        {toasts.map(t => <Toast key={t.id} message={t.message} type={t.type} onClose={() => removeToast(t.id)} />)}
      </div>



      {isOnHome && !isActivated && !isAdmin && (
        <ErrorBoundary><Suspense fallback={null}><Chatbot /></Suspense></ErrorBoundary>
      )}

      {/* Global Search (Ctrl+K) */}
      <ErrorBoundary>
        <Suspense fallback={null}>
          <GlobalSearch isOpen={isSearchOpen} onClose={() => setSearchOpen(false)} onLoadExams={cloud.loadExams} onGetBlogs={cloud.getBlogs} isAdmin={effectiveIsAdmin} />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────
// Root
// ──────────────────────────────────────────────────────────────────
function FullApp() {
  const cloud = useCloudStorage();
  
  useEffect(() => {
    syncServerTime();
  }, []);

  return (
    <>
      <AppDataSync cloud={cloud} />
      <AppShell cloud={cloud} />
    </>
  );
}

const FULL_WEBSITE_SESSION_KEY = 'physivault_full_website';

function App() {
  const { pathname, search } = useLocation();
  const requestedMode = new URLSearchParams(search).get('full');
  const [rememberFullWebsite, setRememberFullWebsite] = useState(() => {
    try { return window.sessionStorage.getItem(FULL_WEBSITE_SESSION_KEY) === '1'; }
    catch { return false; }
  });
  const fullWebsite = requestedMode === '1' || (requestedMode !== '0' && requestedMode !== '2' && rememberFullWebsite);

  useEffect(() => {
    if (requestedMode !== '1' && requestedMode !== '0') return;
    setRememberFullWebsite(requestedMode === '1');
    try {
      if (requestedMode === '1') window.sessionStorage.setItem(FULL_WEBSITE_SESSION_KEY, '1');
      else window.sessionStorage.removeItem(FULL_WEBSITE_SESSION_KEY);
    } catch { /* The in-memory preference still works in this tab. */ }
  }, [requestedMode]);

  if (fullWebsite) return <FullApp />;
  if (pathname !== '/') return <Navigate to={{ pathname: '/', search: pathname === '/blog' ? search : '' }} replace />;
  return <StudyOnlyApp />;
}

export default App;
