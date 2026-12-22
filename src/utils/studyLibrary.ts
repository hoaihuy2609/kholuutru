import type { BlogPost, StudyQuestionGroup, StudyQuestionType, StudySection } from '../../types';

export const STUDY_GRADES = [10, 11, 12];

// Lớp 10 đánh số theo SGK Kết nối tri thức (Mở đầu là Chương I), nên số chương lệch với id: g10-ch3 là Chương IV.
export const STUDY_CHAPTERS = [
  { id: "g10-ch0", name: "CHƯƠNG I. MỞ ĐẦU. GIỚI THIỆU MÔN VẬT LÍ", grade: 10 },
  { id: "g10-ch1", name: "CHƯƠNG II. ĐỘNG HỌC", grade: 10 },
  { id: "g10-ch2", name: "CHƯƠNG III. ĐỘNG LỰC HỌC", grade: 10 },
  { id: "g10-ch3", name: "CHƯƠNG IV. NĂNG LƯỢNG, CÔNG, CÔNG SUẤT", grade: 10 },
  { id: "g10-ch4", name: "CHƯƠNG V. ĐỘNG LƯỢNG VÀ VA CHẠM", grade: 10 },
  { id: "g10-ch5", name: "CHƯƠNG VI. CHUYỂN ĐỘNG TRÒN", grade: 10 },
  { id: "g10-ch6", name: "CHƯƠNG VII. BIẾN DẠNG CỦA VẬT RẮN & ÁP SUẤT", grade: 10 },
  { id: "g11-ch1", name: "CHƯƠNG I. DAO ĐỘNG", grade: 11 },
  { id: "g11-ch2", name: "CHƯƠNG II. SÓNG", grade: 11 },
  { id: "g11-ch3", name: "CHƯƠNG III. ĐIỆN TRƯỜNG", grade: 11 },
  { id: "g11-ch4", name: "CHƯƠNG IV. DÒNG ĐIỆN KHÔNG ĐỔI & MẠCH ĐIỆN", grade: 11 },
  { id: "g12-ch1", name: "CHƯƠNG I. VẬT LÝ NHIỆT", grade: 12 },
  { id: "g12-ch2", name: "CHƯƠNG II. KHÍ LÝ TƯỞNG", grade: 12 },
  { id: "g12-ch3", name: "CHƯƠNG III. TỪ TRƯỜNG", grade: 12 },
  { id: "g12-ch4", name: "CHƯƠNG IV. VẬT LÝ HẠT NHÂN", grade: 12 },
];

export function getStudyChapter(id?: string | null) {
  return STUDY_CHAPTERS.find(chapter => chapter.id === id);
}

export const STUDY_QUESTION_TYPES: { value: StudyQuestionType; label: string }[] = [
  { value: 'trac_nghiem', label: 'Trắc nghiệm 4 đáp án' },
  { value: 'dung_sai', label: 'Đúng/Sai' },
  { value: 'tu_luan', label: 'Trả lời ngắn' },
  { value: 'written', label: 'Tự luận' },
];

export function isStudyQuestionType(value?: string | null): value is StudyQuestionType {
  return STUDY_QUESTION_TYPES.some(option => option.value === value);
}

export const STUDY_QUESTION_GROUPS = [
  { value: 'ly_thuyet', label: 'Lý thuyết' },
  { value: 'tinh_toan', label: 'Tính toán' },
] as const;

export function isStudyQuestionGroup(value: unknown): value is StudyQuestionGroup {
  return STUDY_QUESTION_GROUPS.some(group => group.value === value);
}

export function supportsStudyGroups(type?: StudyQuestionType) {
  return type === 'trac_nghiem';
}

export function studySectionParams(section: StudySection) {
  return {
    folder: section.chapterId,
    type: section.questionType,
    ...(section.lessonId ? { lesson: section.lessonId } : {}),
  };
}

export function parseStudyQuestionNumber(label: unknown) {
  const match = /^(?:Câu\s+)?(\d+)[.:]?$/i.exec(String(label ?? '').trim());
  const number = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(number) && number < Number.MAX_SAFE_INTEGER ? number : undefined;
}

export function nextStudyQuestionNumber(blogs: BlogPost[], section: StudySection) {
  let count = 0;
  let highest = 0;
  for (const blog of blogs) {
    const placement = blog.studySection;
    if (placement?.chapterId !== section.chapterId || placement.questionType !== section.questionType
      || placement.lessonId !== section.lessonId) continue;

    try {
      const { type, data } = JSON.parse(blog.content);
      if (type !== 'physics_solution' || !data) continue;
      const questions = Array.isArray(data.questions) && data.questions.length ? data.questions : [data];
      count += questions.length;
      for (const question of questions) {
        highest = Math.max(highest, parseStudyQuestionNumber(question?.question_no) ?? 0);
      }
    } catch { /* Other article formats do not reserve a question number. */ }
  }
  return Math.max(count, highest) + 1;
}
