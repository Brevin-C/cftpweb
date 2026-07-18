<script setup lang="ts">
import { AlertTriangle, ArrowLeft, BookOpen, ChevronDown, ChevronRight, CopyPlus, CornerDownRight, ExternalLink, Eye, FileJson, FileText, HelpCircle, Info, Inbox, ListChecks, Loader2, Plus, RefreshCw, Save, Trash2, UploadCloud, X } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import ReadonlyField from "@/components/ReadonlyField.vue"
import LmsPrerequisitesTab from "@/components/LmsPrerequisitesTab.vue"
import RowMenu from "@/components/RowMenu.vue"
import UlidChip from "@/components/UlidChip.vue"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import { apiClient } from "@/lib/apiClient"
import { formatDate, type JsonRecord } from "@/lib/display"
import { useAdminLanguage } from "@/lib/language"
import { badgeClass, pickFirst } from "@/lib/status"

type CourseForm = {
  category_tips: string
  title: string
  description: string
  thumbnail_object_key: string
  thumbnail_file_hash: string
  duration_min: string
  certification_enabled: boolean
  certification_def_id: string
  course_gpath: string
}

type ChapterForm = {
  title: string
  sort_order: string
}

type LessonForm = {
  chapter_id: string
  title: string
  sort_order: string
  lesson_type: string
  body: string
  asset_object_key: string
  asset_file_hash: string
}

type QuizScope = "course" | "chapter" | "lesson"
type ChapterDialogMode = "detail" | "edit" | "create"
type LessonDialogMode = "detail" | "edit" | "create"
type QuizDialogMode = "detail" | "edit" | "create"
type MaterialDialogMode = "detail" | "edit" | "create"
type CourseCreateContext = {
  selectedCourse: JsonRecord | null
  form: CourseForm
  view: "list" | "detail"
}

type QuizForm = {
  scope: QuizScope
  owner_id: string
  title: string
  description: string
  passing_score: string
  time_limit: string
  randomize_questions: boolean
  quiz_type: number
}

type QuestionForm = {
  question_text: string
  question_type: string
  points: string
  sort_order: string
  is_required: boolean
  explanation: string
  media_items_json: string
}

type OptionForm = {
  option_text: string
  is_correct: boolean
  sort_order: string
}

type SaveQuestionOptions = {
  closeDialog?: boolean
  resetEditor?: boolean
  silentSuccess?: boolean
}

type SaveOptionOptions = {
  silentSuccess?: boolean
}

type DetailDeleteKind = "supplementaryItem" | "supplementaryConfig" | "material" | "quiz" | "question" | "option"

type PendingDetailDelete = {
  kind: DetailDeleteKind
  title: string
  description: string
  id?: string
  version?: number
  index?: number
}

type MaterialForm = {
  title: string
  material_type: string
  description: string
  file_object_key: string
  file_hash: string
  file_size: string
  sort_order: string
}

type SupplementaryMaterialForm = {
  kind: string
  data_json: string
}

type SupplementaryMaterialItem = {
  key: string
  recordIndex: number
  chapter: string
  type: string
  title: string
  description: string
  url: string
  sourceKind: string
}

type SupplementaryItemForm = {
  chapter: string
  type: string
  title: string
  description: string
  url: string
  duration: string
}

type LessonListItem = {
  lesson: JsonRecord
  chapter: JsonRecord | null
}

type QuizListItem = {
  quiz: JsonRecord
  questionCount: number
  ownerType: number
  owner: JsonRecord | null
  chapter: JsonRecord | null
  lesson: JsonRecord | null
}

const pageSize = 20
const { t } = useAdminLanguage()
const copy = computed(() => t.value.lmsAdmin)

const courses = ref<JsonRecord[]>([])
const selectedCourse = ref<JsonRecord | null>(null)
const courseDetail = ref<JsonRecord | null>(null)
const completeCourse = ref<JsonRecord | null>(null)
const chapters = ref<JsonRecord[]>([])
const selectedChapter = ref<JsonRecord | null>(null)
const lessons = ref<JsonRecord[]>([])
const materials = ref<JsonRecord[]>([])
const selectedMaterial = ref<JsonRecord | null>(null)
const supplementaryMaterial = ref<JsonRecord | null>(null)
const quizzes = ref<JsonRecord[]>([])
const selectedQuiz = ref<JsonRecord | null>(null)
const questions = ref<JsonRecord[]>([])
const selectedQuestion = ref<JsonRecord | null>(null)
const options = ref<JsonRecord[]>([])

const loading = ref(false)
const detailLoading = ref(false)
const completeLoading = ref(false)
const chaptersLoading = ref(false)
const lessonsLoading = ref(false)
const materialsLoading = ref(false)
const supplementaryMaterialLoading = ref(false)
const quizzesLoading = ref(false)
const questionsLoading = ref(false)
const optionsLoading = ref(false)
const savingCourse = ref(false)
const savingChapter = ref(false)
const savingLesson = ref(false)
const savingMaterial = ref(false)
const savingSupplementaryMaterial = ref(false)
const savingQuiz = ref(false)
const savingQuestion = ref(false)
const savingOption = ref(false)
const publishing = ref(false)
const importing = ref(false)
const courseView = ref<"list" | "detail">("list")
const courseCreateOpen = ref(false)
const courseCreateContext = ref<CourseCreateContext | null>(null)
const courseDetailDialogOpen = ref(false)
const courseDetailTarget = ref<JsonRecord | null>(null)
const courseDetailDialogDetail = ref<JsonRecord | null>(null)
const courseDetailDialogComplete = ref<JsonRecord | null>(null)
const courseDeleteConfirmOpen = ref(false)
const pendingDeleteCourse = ref<JsonRecord | null>(null)
const deletingCourse = ref(false)
const chapterActiveTab = ref<"basic" | "prerequisites">("basic")
const lessonActiveTab = ref<"basic" | "prerequisites">("basic")
const quizActiveTab = ref<"basic" | "prerequisites">("basic")
const chapterDialogOpen = ref(false)
const chapterDialogMode = ref<ChapterDialogMode>("detail")
const chapterDeleteConfirmOpen = ref(false)
const pendingDeleteChapter = ref<JsonRecord | null>(null)
const deletingChapter = ref(false)
const lessonDialogOpen = ref(false)
const lessonDialogMode = ref<LessonDialogMode>("detail")
const lessonDeleteConfirmOpen = ref(false)
const pendingDeleteLesson = ref<JsonRecord | null>(null)
const deletingLesson = ref(false)
const detailDeleteConfirmOpen = ref(false)
const pendingDetailDelete = ref<PendingDetailDelete | null>(null)
const deletingDetail = ref(false)
const materialDialogOpen = ref(false)
const materialDialogMode = ref<MaterialDialogMode>("create")
const quizDialogOpen = ref(false)
const quizDialogMode = ref<QuizDialogMode>("detail")
const questionDialogOpen = ref(false)
const questionDialogMode = ref<"detail" | "edit" | "create">("detail")

const categoryFilter = ref("")
const publishedOnly = ref(false)
const nextPageToken = ref("")
const statusFilter = ref("")
const editorTab = ref<"outline" | "materials" | "quizzes" | "info">("outline")
const collapsedOutlineKeys = ref<Set<string>>(new Set())
const courseForm = ref<CourseForm>(emptyCourseForm())
const chapterForm = ref<ChapterForm>(emptyChapterForm())
const lessonForm = ref<LessonForm>(emptyLessonForm())
const materialForm = ref<MaterialForm>(emptyMaterialForm())
const supplementaryMaterialForm = ref<SupplementaryMaterialForm>(emptySupplementaryMaterialForm())
const supplementaryItemForm = ref<SupplementaryItemForm>(emptySupplementaryItemForm())
const supplementaryItemDialogOpen = ref(false)
const quizForm = ref<QuizForm>(emptyQuizForm())
const questionForm = ref<QuestionForm>(emptyQuestionForm())
const optionForm = ref<OptionForm>(emptyOptionForm())
const advancedMediaDialogOpen = ref(false)
const parsedMediaItems = ref<any[]>([])
const editingChapterId = ref("")
const editingLessonId = ref("")
const editingMaterialId = ref("")
const editingSupplementaryItemIndex = ref(-1)
const editingQuizId = ref("")
const editingQuestionId = ref("")
const editingOptionId = ref("")
const importOpen = ref(false)
const importScope = ref<"course" | "quiz">("course")
const importCategoryTips = ref("")
const importJson = ref("")

const selectedCourseId = computed(() => courseId(selectedCourse.value))
const isCreatingCourse = computed(() => courseCreateOpen.value && !selectedCourseId.value)
const selectedChapterId = computed(() => chapterId(selectedChapter.value))
const selectedMaterialId = computed(() => materialId(selectedMaterial.value))

const duplicateGpathWarning = computed(() => {
  const gpath = courseForm.value.course_gpath?.trim()
  if (!gpath) return false
  return courses.value.some(c => c.course_gpath === gpath && courseId(c) !== selectedCourseId.value)
})

const supplementaryMaterialItems = computed<SupplementaryMaterialItem[]>(() => parseSupplementaryMaterialItems(normalizeSupplementaryMaterials({
  ...(supplementaryMaterial.value || {}),
  kind: supplementaryMaterialForm.value.kind,
  data_json: supplementaryMaterialForm.value.data_json,
}), "Chapter"))
const selectedQuizId = computed(() => quizId(selectedQuiz.value))
const selectedQuestionId = computed(() => questionId(selectedQuestion.value))
const editingOptionRecord = computed(() => options.value.find((item) => optionId(item) === editingOptionId.value) || null)
const showQuestionOptionsSection = computed(() => questionDialogMode.value !== "create" || Boolean(selectedQuestionId.value))
const hasUnsavedCurrentOption = computed(() => {
  if (!showQuestionOptionsSection.value || quizDialogMode.value === "detail" || questionDialogMode.value === "detail") return false
  const optionText = optionForm.value.option_text.trim()
  if (!editingOptionId.value) return Boolean(optionText)

  const current = editingOptionRecord.value
  if (!current) return Boolean(optionText)
  return optionText !== String(current.option_text || "").trim()
    || Boolean(optionForm.value.is_correct) !== Boolean(current.is_correct)
    || Number(optionForm.value.sort_order || 0) !== Number(current.sort_order || 0)
})
const questionSaveButtonLabel = computed(() => hasUnsavedCurrentOption.value ? copy.value.saveQuestionAndCurrentOption : copy.value.saveQuestion)
const selectedCourseStatusBadge = computed(() => courseStatusBadgeValue(selectedCourse.value))
const canDeleteSelectedCourse = computed(() => !!selectedCourseId.value && courseStatusKey(selectedCourse.value) === "draft")
const canPublishSelectedCourse = computed(() => !!selectedCourseId.value && courseStatusKey(selectedCourse.value) === "draft")
const canEditCourseContent = computed(() => !!selectedCourseId.value && courseStatusKey(selectedCourse.value) === "draft")
const showCourseContentSections = computed(() => !!selectedCourseId.value)
const statusChips = computed(() => {
  const counts: Record<string, number> = { published: 0, draft: 0, deprecated: 0 }
  for (const course of courses.value) {
    const key = courseStatusKey(course)
    if (counts[key] !== undefined) counts[key] += 1
  }
  return (["published", "draft", "deprecated"] as const).map((key) => ({
    value: key,
    label: copy.value.courseStatuses[key],
    count: counts[key],
  }))
})
const filteredCourses = computed(() => statusFilter.value
  ? courses.value.filter((course) => courseStatusKey(course) === statusFilter.value)
  : courses.value)
const courseFormDirty = computed(() => {
  if (!selectedCourse.value || !selectedCourseId.value) return false
  const baseline = courseFormFrom(selectedCourse.value)
  const current = courseForm.value
  return (Object.keys(baseline) as (keyof CourseForm)[]).some((key) => String(current[key]) !== String(baseline[key]))
})
const selectedLesson = computed(() => lessons.value.find((item) => lessonId(item) === editingLessonId.value) || null)
const selectedMaterialRecord = computed(() => materials.value.find((item) => materialId(item) === selectedMaterialId.value) || selectedMaterial.value)
const courseDetailDialogCourseId = computed(() => courseId(courseDetailTarget.value))
const completeCourseRecord = computed(() => {
  const value = completeCourse.value?.complete_course
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : completeCourse.value
})
const courseDetailDialogCompleteRecord = computed(() => {
  const value = courseDetailDialogComplete.value?.complete_course
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : courseDetailDialogComplete.value
})
const completeChapterRecords = computed(() => {
  const chapterDetails = Array.isArray(completeCourseRecord.value?.chapters) ? completeCourseRecord.value.chapters : []
  return chapterDetails
    .filter(isJsonRecord)
    .map((record) => record.chapter && isJsonRecord(record.chapter) ? record.chapter : record)
})
const courseDetailDialogChapterRecords = computed(() => {
  const chapterDetails = Array.isArray(courseDetailDialogCompleteRecord.value?.chapters) ? courseDetailDialogCompleteRecord.value.chapters : []
  return chapterDetails
    .filter(isJsonRecord)
    .map((record) => record.chapter && isJsonRecord(record.chapter) ? record.chapter : record)
})
const allLessonItems = computed<LessonListItem[]>(() => {
  const items: LessonListItem[] = []
  const chapterDetails = Array.isArray(completeCourseRecord.value?.chapters) ? completeCourseRecord.value.chapters : []
  for (const detail of chapterDetails) {
    if (!detail || typeof detail !== "object" || Array.isArray(detail)) continue
    const record = detail as JsonRecord
    const chapter = record.chapter && typeof record.chapter === "object" && !Array.isArray(record.chapter) ? record.chapter as JsonRecord : record
    const lessonDetails = Array.isArray(record.lessons) ? record.lessons : []
    for (const lessonDetail of lessonDetails) {
      if (!lessonDetail || typeof lessonDetail !== "object" || Array.isArray(lessonDetail)) continue
      const lessonRecord = lessonDetail as JsonRecord
      const lesson = lessonRecord.lesson && typeof lessonRecord.lesson === "object" && !Array.isArray(lessonRecord.lesson) ? lessonRecord.lesson as JsonRecord : lessonRecord
      items.push({ lesson, chapter })
    }
  }
  const knownIds = new Set(items.map((item) => lessonId(item.lesson)).filter(Boolean))
  for (const lesson of lessons.value) {
    if (!knownIds.has(lessonId(lesson))) items.push({ lesson, chapter: selectedChapter.value })
  }
  return items
})
const selectedLessonRecord = computed(() => allLessonItems.value.find((item) => lessonId(item.lesson) === editingLessonId.value)?.lesson || selectedLesson.value)
const selectedLessonOwnerChapter = computed(() => allLessonItems.value.find((item) => lessonId(item.lesson) === editingLessonId.value)?.chapter || selectedChapter.value)
const allQuizItems = computed<QuizListItem[]>(() => {
  const items: QuizListItem[] = []
  const complete = completeCourseRecord.value || {}
  const courseQuizzes = Array.isArray(complete.quizzes) ? complete.quizzes : []
  for (const quizDetail of courseQuizzes) {
    const quiz = extractQuizRecord(quizDetail)
    const questions = quizDetail && typeof quizDetail === "object" && Array.isArray((quizDetail as JsonRecord).questions) ? (quizDetail as JsonRecord).questions as unknown[] : []
    if (quiz) items.push({ quiz, questionCount: questions.length, ownerType: 3, owner: selectedCourse.value, chapter: null, lesson: null })
  }
  const chapterDetails = Array.isArray(complete.chapters) ? complete.chapters : []
  for (const detail of chapterDetails) {
    if (!detail || typeof detail !== "object" || Array.isArray(detail)) continue
    const record = detail as JsonRecord
    const chapter = record.chapter && typeof record.chapter === "object" && !Array.isArray(record.chapter) ? record.chapter as JsonRecord : record
    const chapterQuizzes = Array.isArray(record.quizzes) ? record.quizzes : []
    for (const quizDetail of chapterQuizzes) {
      const quiz = extractQuizRecord(quizDetail)
      const questions = quizDetail && typeof quizDetail === "object" && Array.isArray((quizDetail as JsonRecord).questions) ? (quizDetail as JsonRecord).questions as unknown[] : []
      if (quiz) items.push({ quiz, questionCount: questions.length, ownerType: 2, owner: chapter, chapter, lesson: null })
    }
    const lessonDetails = Array.isArray(record.lessons) ? record.lessons : []
    for (const lessonDetail of lessonDetails) {
      if (!lessonDetail || typeof lessonDetail !== "object" || Array.isArray(lessonDetail)) continue
      const lessonRecord = lessonDetail as JsonRecord
      const lesson = lessonRecord.lesson && typeof lessonRecord.lesson === "object" && !Array.isArray(lessonRecord.lesson) ? lessonRecord.lesson as JsonRecord : lessonRecord
      const lessonQuizzes = Array.isArray(lessonRecord.quizzes) ? lessonRecord.quizzes : []
      for (const quizDetail of lessonQuizzes) {
        const quiz = extractQuizRecord(quizDetail)
        const questions = quizDetail && typeof quizDetail === "object" && Array.isArray((quizDetail as JsonRecord).questions) ? (quizDetail as JsonRecord).questions as unknown[] : []
        if (quiz) items.push({ quiz, questionCount: questions.length, ownerType: 1, owner: lesson, chapter, lesson })
      }
    }
  }
  const knownIds = new Set(items.map((item) => quizId(item.quiz)).filter(Boolean))
  for (const quiz of quizzes.value) {
    if (knownIds.has(quizId(quiz))) continue
    const target = quizTarget(quizForm.value.scope)
    const ownerType = Number(quiz.quizzable_type || target.type)
    items.push({
      quiz,
      questionCount: Number(quiz.question_count || 0),
      ownerType,
      owner: ownerType === 3 ? selectedCourse.value : ownerType === 2 ? selectedChapter.value : selectedLesson.value,
      chapter: ownerType === 2 ? selectedChapter.value : selectedLessonOwnerChapter.value,
      lesson: ownerType === 1 ? selectedLesson.value : null,
    })
  }
  return items
})
const selectedQuizItem = computed(() => allQuizItems.value.find((item) => quizId(item.quiz) === selectedQuizId.value) || null)
const quizChapterOptions = computed(() => chapters.value.length ? chapters.value : completeChapterRecords.value)
const quizLessonOptions = computed(() => allLessonItems.value)

type OutlineGroup = { key: string; chapter: JsonRecord | null; lessons: LessonListItem[] }
const outlineGroups = computed<OutlineGroup[]>(() => {
  const baseChapters = (chapters.value.length ? chapters.value : completeChapterRecords.value)
    .slice()
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
  const groups: OutlineGroup[] = baseChapters.map((chapter) => ({
    key: chapterId(chapter) || chapterTitle(chapter),
    chapter,
    lessons: [],
  }))
  const groupsById = new Map<string, OutlineGroup>()
  for (const group of groups) {
    const id = chapterId(group.chapter)
    if (id) groupsById.set(id, group)
  }
  const orphanLessons: LessonListItem[] = []
  for (const item of allLessonItems.value) {
    const group = groupsById.get(chapterId(item.chapter))
    if (group) group.lessons.push(item)
    else orphanLessons.push(item)
  }
  for (const group of groups) {
    group.lessons.sort((a, b) => Number(a.lesson.sort_order || 0) - Number(b.lesson.sort_order || 0))
  }
  if (orphanLessons.length) {
    orphanLessons.sort((a, b) => Number(a.lesson.sort_order || 0) - Number(b.lesson.sort_order || 0))
    groups.push({ key: "__unassigned__", chapter: null, lessons: orphanLessons })
  }
  return groups
})
const outlineChapterCount = computed(() => outlineGroups.value.filter((group) => group.chapter).length)
const materialsTabCount = computed(() => supplementaryMaterialItems.value.length + materials.value.length)

const courseRowMenuItems = computed(() => [
  { key: "detail", label: copy.value.viewDetails, icon: Eye },
  { key: "clone", label: copy.value.clone, icon: CopyPlus },
])
const chapterRowMenuItems = computed(() => {
  const items: { key: string; label: string; icon?: any; danger?: boolean }[] = [
    { key: "detail", label: copy.value.viewDetails, icon: Eye },
  ]
  if (canEditCourseContent.value) items.push({ key: "delete", label: copy.value.delete, icon: Trash2, danger: true })
  return items
})
const lessonRowMenuItems = chapterRowMenuItems
const quizRowMenuItems = chapterRowMenuItems
const materialRowMenuItems = chapterRowMenuItems

function toggleOutlineGroup(key: string) {
  const next = new Set(collapsedOutlineKeys.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  collapsedOutlineKeys.value = next
}

function selectStatusChip(value: string) {
  statusFilter.value = statusFilter.value === value ? "" : value
}

function openNewLessonInChapter(chapter: JsonRecord) {
  selectedChapter.value = chapter
  openNewLesson()
}

function onCourseRowMenu(course: JsonRecord, key: string) {
  if (key === "detail") void openCourseDetailDialog(course)
  if (key === "clone") void cloneCourse(course)
}

function onChapterRowMenu(chapter: JsonRecord, key: string) {
  if (key === "detail") openChapterDetail(chapter)
  if (key === "delete") deleteChapter(chapter)
}

function onLessonRowMenu(lesson: JsonRecord, key: string) {
  if (key === "detail") openLessonDetail(lesson)
  if (key === "delete") deleteLesson(lesson)
}

function onQuizRowMenu(quiz: JsonRecord, key: string) {
  if (key === "detail") openQuizDetail(quiz)
  if (key === "delete") deleteQuiz(quiz)
}

function onMaterialRowMenu(material: JsonRecord, key: string) {
  if (key === "detail") viewMaterial(material)
  if (key === "delete") deleteMaterial(material)
}

const questionRowMenuItems = computed(() => [
  { key: "detail", label: copy.value.viewDetails, icon: Eye },
  { key: "delete", label: copy.value.delete, icon: Trash2, danger: true },
])

function onQuestionRowMenu(question: JsonRecord, key: string) {
  if (key === "detail") viewQuestion(question)
  if (key === "delete") deleteQuestion(question)
}
const courseDetailDialogChapterCount = computed(() => courseDetailDialogComplete.value ? courseDetailDialogChapterRecords.value.length : positiveCount(courseDetailDialogDetail.value?.chapter_count))
const courseDetailDialogLessonCount = computed(() => {
  if (!courseDetailDialogComplete.value) return positiveCount(courseDetailDialogDetail.value?.lesson_count)
  return (Array.isArray(courseDetailDialogCompleteRecord.value?.chapters) ? courseDetailDialogCompleteRecord.value.chapters : [])
    .filter(isJsonRecord)
    .reduce((total, chapter) => total + (Array.isArray(chapter.lessons) ? chapter.lessons.length : 0), 0)
})
const courseDetailDialogQuizCount = computed(() => {
  if (!courseDetailDialogComplete.value) return positiveCount(courseDetailDialogDetail.value?.quiz_count)
  const complete = courseDetailDialogCompleteRecord.value || {}
  let total = Array.isArray(complete.quizzes) ? complete.quizzes.length : 0
  const chapters = Array.isArray(complete.chapters) ? complete.chapters.filter(isJsonRecord) : []
  for (const chapter of chapters) {
    total += Array.isArray(chapter.quizzes) ? chapter.quizzes.length : 0
    const lessons = Array.isArray(chapter.lessons) ? chapter.lessons.filter(isJsonRecord) : []
    for (const lesson of lessons) total += Array.isArray(lesson.quizzes) ? lesson.quizzes.length : 0
  }
  return total
})
const courseDetailDialogMaterialCount = computed(() => {
  if (!courseDetailDialogComplete.value) return positiveCount(courseDetailDialogDetail.value?.material_count)
  const complete = courseDetailDialogCompleteRecord.value || {}
  return Math.max(
    Array.isArray(complete.materials) ? complete.materials.length : 0,
    positiveCount(courseDetailDialogDetail.value?.material_count),
  )
})

function emptyCourseForm(): CourseForm {
  return {
    category_tips: "",
    title: "",
    description: "",
    thumbnail_object_key: "",
    thumbnail_file_hash: "",
    duration_min: "0",
    certification_enabled: false,
    certification_def_id: "",
    course_gpath: "",
  }
}

function emptyChapterForm(): ChapterForm {
  return { title: "", sort_order: "1" }
}

function emptyLessonForm(): LessonForm {
  return {
    chapter_id: "",
    title: "",
    sort_order: "1",
    lesson_type: "2",
    body: "",
    asset_object_key: "",
    asset_file_hash: "",
  }
}

function emptyMaterialForm(): MaterialForm {
  return {
    title: "",
    material_type: "1",
    description: "",
    file_object_key: "",
    file_hash: "",
    file_size: "0",
    sort_order: "1",
  }
}

function emptySupplementaryMaterialForm(): SupplementaryMaterialForm {
  return {
    kind: "supplementary_materials",
    data_json: "[]",
  }
}

function emptySupplementaryItemForm(): SupplementaryItemForm {
  return {
    chapter: "",
    type: "Article",
    title: "",
    description: "",
    url: "",
    duration: "",
  }
}

function emptyQuizForm(): QuizForm {
  return {
    scope: "course",
    owner_id: "",
    title: "",
    description: "",
    passing_score: "70",
    time_limit: "0",
    randomize_questions: false,
    quiz_type: 1,
  }
}

function emptyQuestionForm(): QuestionForm {
  return {
    question_text: "",
    question_type: "1",
    points: "10",
    sort_order: "1",
    is_required: true,
    explanation: "",
    media_items_json: "[]",
  }
}

function emptyOptionForm(): OptionForm {
  return {
    option_text: "",
    is_correct: false,
    sort_order: "1",
  }
}

function courseId(course: JsonRecord | null | undefined) {
  return String(pickFirst(course || {}, ["course_id", "course_ulid"]) || "")
}

function chapterId(chapter: JsonRecord | null | undefined) {
  return String(pickFirst(chapter || {}, ["chapter_id", "chapter_ulid"]) || "")
}

function lessonId(lesson: JsonRecord | null | undefined) {
  return String(pickFirst(lesson || {}, ["lesson_id", "lesson_ulid"]) || "")
}

function materialId(material: JsonRecord | null | undefined) {
  return String(pickFirst(material || {}, ["material_id", "material_ulid"]) || "")
}

function supplementaryMaterialId(material: JsonRecord | null | undefined) {
  return String(pickFirst(material || {}, ["material_id", "material_ulid", "materialId", "materialUlid"]) || "")
}

function quizId(quiz: JsonRecord | null | undefined) {
  return String(pickFirst(quiz || {}, ["quiz_id", "quiz_ulid"]) || "")
}

function questionId(question: JsonRecord | null | undefined) {
  return String(pickFirst(question || {}, ["question_id", "question_ulid"]) || "")
}

function optionId(option: JsonRecord | null | undefined) {
  return String(pickFirst(option || {}, ["option_id", "option_ulid"]) || "")
}

function versionOf(record: JsonRecord | null | undefined) {
  return Number(record?.version || 0)
}

function positiveCount(value: unknown) {
  const count = Number(value || 0)
  return Number.isFinite(count) && count > 0 ? count : 0
}

function courseTitle(course: JsonRecord | null | undefined) {
  return String(pickFirst(course || {}, ["title", "name", "course_title"]) || courseId(course) || copy.value.fallbacks.course)
}

function courseDescription(course: JsonRecord | null | undefined) {
  return String(pickFirst(course || {}, ["description", "desc", "summary", "course_description"]) || "")
}

function courseStatusValue(course: JsonRecord | null | undefined) {
  const status = String(pickFirst(course || {}, ["status", "raw_status"]) || "").trim()
  if (status) return status
  return course?.is_published ? "Published" : "Draft"
}

function courseStatusKey(course: JsonRecord | null | undefined) {
  const normalized = courseStatusValue(course).trim().toLowerCase()
  if (normalized === "active" || normalized === "published") return "published"
  if (normalized === "deprecated" || normalized === "deprecate") return "deprecated"
  if (normalized === "draft" || normalized === "inactive") return "draft"
  return normalized || "draft"
}

function courseStatusLabel(course: JsonRecord | null | undefined) {
  const key = courseStatusKey(course)
  return copy.value.courseStatuses[key as keyof typeof copy.value.courseStatuses] || courseStatusValue(course) || copy.value.unknown
}

function courseStatusBadgeValue(course: JsonRecord | null | undefined) {
  const key = courseStatusKey(course)
  if (key === "published") return "COMPLETED"
  if (key === "deprecated") return "DEPRECATED"
  return "PENDING"
}

function chapterTitle(chapter: JsonRecord | null | undefined) {
  return String(pickFirst(chapter || {}, ["title", "name"]) || chapterId(chapter) || copy.value.fallbacks.chapter)
}

function isChapterEmpty(chapter: JsonRecord | null | undefined) {
  if (!chapter || completeLoading.value || !completeCourseRecord.value) return false
  const cid = chapterId(chapter)
  const hasLesson = allLessonItems.value.some(item => chapterId(item.chapter) === cid)
  const hasQuiz = allQuizItems.value.some(item => chapterId(item.chapter) === cid)
  return !hasLesson && !hasQuiz
}

function isLessonEmpty(lesson: JsonRecord | null | undefined) {
  if (!lesson) return false
  const type = String(lesson.lesson_type || "")
  if (type === "2") return !lesson.body
  if (type === "7") return !lesson.external_url && !lesson.asset_object_key
  return !lesson.asset_object_key && !lesson.media_object_key && !lesson.media_file_hash
}

function isQuizEmpty(item: QuizListItem | null | undefined) {
  if (!item) return false
  return item.questionCount === 0
}

function isSupplementaryMaterialEmpty(item: SupplementaryMaterialItem | null | undefined) {
  if (!item) return false
  const type = String(item.type || "").trim().toLowerCase()
  if (type === "pdf" || type === "video") return !item.url
  return false
}

function chapterById(id: string) {
  return chapters.value.find((item) => chapterId(item) === id) || null
}

function chapterOptionById(id: string) {
  return quizChapterOptions.value.find((item) => chapterId(item) === id) || null
}

function lessonTitle(lesson: JsonRecord | null | undefined) {
  return String(pickFirst(lesson || {}, ["title", "name"]) || lessonId(lesson) || copy.value.fallbacks.lesson)
}

function lessonItemById(id: string) {
  return allLessonItems.value.find((item) => lessonId(item.lesson) === id) || null
}

function materialTitle(material: JsonRecord | null | undefined) {
  return String(pickFirst(material || {}, ["title", "name"]) || materialId(material) || copy.value.fallbacks.material)
}

function quizTitle(quiz: JsonRecord | null | undefined) {
  return String(pickFirst(quiz || {}, ["title", "name"]) || quizId(quiz) || copy.value.fallbacks.quiz)
}

function questionTitle(question: JsonRecord | null | undefined) {
  return String(pickFirst(question || {}, ["question_text", "title"]) || questionId(question) || copy.value.fallbacks.question)
}

function optionTitle(option: JsonRecord | null | undefined) {
  return String(pickFirst(option || {}, ["option_text", "title"]) || optionId(option) || copy.value.fallbacks.option)
}

function questionTypeLabel(value: unknown) {
  const type = Number(value || 0)
  if (type === 1) return copy.value.questionTypes.single
  if (type === 2) return copy.value.questionTypes.multiple
  if (type === 3) return copy.value.questionTypes.judgement
  return copy.value.unknown
}

function lessonTypeLabel(value: unknown) {
  const type = Number(value || 0)
  if (type === 1) return copy.value.lessonTypes.video
  if (type === 2) return copy.value.lessonTypes.text
  if (type === 3) return copy.value.lessonTypes.pdf
  if (type === 4) return copy.value.lessonTypes.image
  if (type === 5) return copy.value.lessonTypes.audio
  if (type === 6) return copy.value.lessonTypes.file
  if (type === 7) return copy.value.lessonTypes.link
  return copy.value.unspecified
}

function materialTypeLabel(value: unknown) {
  const type = Number(value || 0)
  if (type === 1) return copy.value.materialTypes.textbook
  if (type === 2) return copy.value.materialTypes.slides
  if (type === 3) return copy.value.materialTypes.reference
  if (type === 4) return copy.value.materialTypes.other
  return copy.value.unspecified
}

function supplementaryTypeLabel(type: string) {
  const normalized = type.trim().toLowerCase()
  if (normalized === "article") return copy.value.supplementaryTypes.article
  if (normalized === "video") return copy.value.supplementaryTypes.video
  if (normalized === "pdf") return copy.value.supplementaryTypes.pdf
  if (normalized === "link") return copy.value.supplementaryTypes.link
  return type || copy.value.supplementaryTypes.material
}

function supplementaryTypeClass(type: string) {
  const normalized = type.trim().toLowerCase()
  if (normalized === "video") return "border-emerald-200 bg-emerald-50 text-emerald-700"
  if (normalized === "article") return "border-sky-200 bg-sky-50 text-sky-700"
  if (normalized === "pdf") return "border-amber-200 bg-amber-50 text-amber-700"
  return "border-slate-200 bg-slate-50 text-slate-600"
}

function quizzableTypeLabel(value: unknown) {
  const type = Number(value || 0)
  if (type === 1) return copy.value.quizScopes.lesson
  if (type === 2) return copy.value.quizScopes.chapter
  if (type === 3) return copy.value.quizScopes.course
  return copy.value.quizScopes.unknown
}

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "-"
  if (typeof value === "boolean") return value ? copy.value.yes : copy.value.no
  if (typeof value === "object") return JSON.stringify(value, null, 2)
  return String(value)
}

function displayReadonlyValue(key: string, value: unknown) {
  if (key.endsWith("_at") || key.endsWith("_time")) return formatDate(value) || displayValue(value)
  return displayValue(value)
}

function courseReadonlyValue(record: JsonRecord, key: string, value: unknown) {
  if (key === "status" || key === "raw_status") return courseStatusLabel({ ...record, status: value, raw_status: value })
  return displayReadonlyValue(key, value)
}

function courseRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    value: courseReadonlyValue(record, key, value),
  }))
}

function courseReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.readonlyCourseFieldLabels
  return labels[key] || key
}

function chapterReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.chapterFieldLabels
  return labels[key] || courseReadonlyFieldLabel(key)
}

function chapterRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: chapterReadonlyFieldLabel(key),
    value: displayReadonlyValue(key, value),
  }))
}

function lessonReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.lessonFieldLabels
  return labels[key] || chapterReadonlyFieldLabel(key)
}

function lessonReadonlyValue(key: string, value: unknown) {
  if (key === "lesson_type") return lessonTypeLabel(value)
  return displayReadonlyValue(key, value)
}

function lessonRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: lessonReadonlyFieldLabel(key),
    value: lessonReadonlyValue(key, value),
  }))
}

function materialReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.materialFieldLabels
  return labels[key] || lessonReadonlyFieldLabel(key)
}

function materialReadonlyValue(key: string, value: unknown) {
  if (key === "material_type") return materialTypeLabel(value)
  return displayReadonlyValue(key, value)
}

function supplementaryReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.supplementaryFieldLabels
  return labels[key] || materialReadonlyFieldLabel(key)
}

function supplementaryKindValue(value: unknown) {
  const kind = String(value || "")
  if (kind === "supplementary_materials") return copy.value.supplementaryKindValues.supplementaryMaterials
  return displayValue(value)
}

function supplementaryReadonlyValue(key: string, value: unknown) {
  if (key === "kind") return supplementaryKindValue(value)
  return displayReadonlyValue(key, value)
}

function supplementaryRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: supplementaryReadonlyFieldLabel(key),
    value: supplementaryReadonlyValue(key, value),
  }))
}

function materialReadonlyMinHeight(key: string) {
  return key === "file_object_key" || key === "file_size" ? "84px" : "44px"
}

function materialRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: materialReadonlyFieldLabel(key),
    value: materialReadonlyValue(key, value),
  }))
}

function quizReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.quizFieldLabels
  return labels[key] || lessonReadonlyFieldLabel(key)
}

// 复用既有 i18n key（函数型），去掉尾部冒号后作为 apiErrorMessage 的前缀文案
function uploadFailedText() {
  return t.value.resourcePackFilesAdmin.toasts.fileUploadFailed("").replace(/[:：]\s*$/, "")
}

function quizTypeLabel(value: unknown) {
  if (value === 1) return (copy.value as any).quizTypeMustPass
  if (value === 2) return (copy.value as any).quizTypeSkippable
  return String(value || "-")
}

function quizReadonlyValue(key: string, value: unknown) {
  if (key === "quizzable_type") return quizzableTypeLabel(value)
  if (key === "quiz_type") return quizTypeLabel(value)
  return displayReadonlyValue(key, value)
}

function quizRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: quizReadonlyFieldLabel(key),
    value: quizReadonlyValue(key, value),
  }))
}

function questionReadonlyFieldLabel(key: string) {
  const labels: Record<string, string> = copy.value.questionFieldLabels
  return labels[key] || quizReadonlyFieldLabel(key)
}

function questionReadonlyValue(key: string, value: unknown) {
  if (key === "question_type") return questionTypeLabel(value)
  return displayReadonlyValue(key, value)
}

function questionRecordEntries(record: JsonRecord | null | undefined) {
  if (!record) return []
  return Object.entries(record).map(([key, value]) => ({
    key,
    label: questionReadonlyFieldLabel(key),
    value: questionReadonlyValue(key, value),
  }))
}

function normalizeSupplementaryMaterials(raw: unknown): JsonRecord[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.filter(isJsonRecord)
  if (isJsonRecord(raw)) return [raw]
  return []
}

function parseSupplementaryMaterialItems(materialsToParse: JsonRecord[], fallbackChapter = "Chapter"): SupplementaryMaterialItem[] {
  return materialsToParse.flatMap((material, materialIndex) => {
    const data = parseSupplementaryJson(material.data_json ?? material.dataJson)
    const records = supplementaryRecordsFromData(data)

    return records.map((record, recordIndex) => {
      const title = stringFromRecord(record, ["title", "name", "label", "heading"])
      const description = stringFromRecord(record, ["description", "desc", "summary", "detail", "content"])
      const type = stringFromRecord(record, ["type", "material_type", "resource_type", "kind"]) || "Material"
      const chapter = stringFromRecord(record, ["chapter", "chapter_title", "chapterTitle", "section"]) || fallbackChapter
      const url = stringFromRecord(record, ["resource_link", "resourceLink", "url", "link", "href", "external_url", "externalUrl"])
      const sourceId = supplementaryMaterialId(material) || "supplementary"
      const fallbackKey = `${sourceId}-${materialIndex}-${recordIndex}`

      return {
        key: stringFromRecord(record, ["id", "material_id", "material_ulid", "materialId", "materialUlid", "resource_id", "resource_ulid", "resourceId", "resourceUlid", "key"]) || fallbackKey,
        recordIndex,
        chapter,
        type,
        title: title || "Untitled material",
        description,
        url,
        sourceKind: String(material.kind || ""),
      }
    })
  })
}

function parseSupplementaryJson(dataJson: unknown): unknown {
  if (!dataJson) return null
  if (typeof dataJson !== "string") return dataJson

  const trimmed = dataJson.trim()
  if (!trimmed) return null

  try {
    const parsed = JSON.parse(trimmed)
    if (typeof parsed === "string" && parsed.trim()) return parseSupplementaryJson(parsed)
    return parsed
  } catch {
    return null
  }
}

function supplementaryRecordsFromData(data: unknown): JsonRecord[] {
  if (Array.isArray(data)) return data.filter(isJsonRecord)
  if (!isJsonRecord(data)) return []

  for (const key of ["items", "resources", "materials", "data", "data_json", "dataJson", "list"]) {
    const value = data[key]
    if (Array.isArray(value)) return value.filter(isJsonRecord)
    const parsed = parseSupplementaryJson(value)
    if (Array.isArray(parsed)) return parsed.filter(isJsonRecord)
  }

  return [data]
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value))
}

function stringFromRecord(record: JsonRecord, keys: string[]) {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === "string" && value.trim()) return value.trim()
    if (typeof value === "number" && Number.isFinite(value)) return String(value)
  }
  return ""
}

function formatSupplementaryDataJson(value: unknown) {
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed) return "[]"
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2)
    } catch {
      return trimmed
    }
  }
  if (value === null || value === undefined) return "[]"
  return JSON.stringify(value, null, 2)
}

function supplementaryEditableRecords() {
  const data = parseSupplementaryJson(supplementaryMaterialForm.value.data_json)
  return supplementaryRecordsFromData(data).map((item) => ({ ...item }))
}

function updateSupplementaryDataJson(records: JsonRecord[]) {
  const data = parseSupplementaryJson(supplementaryMaterialForm.value.data_json)
  if (Array.isArray(data)) {
    supplementaryMaterialForm.value.data_json = JSON.stringify(records, null, 2)
    return
  }
  if (isJsonRecord(data)) {
    for (const key of ["items", "resources", "materials", "data", "data_json", "dataJson", "list"]) {
      if (Array.isArray(data[key])) {
        supplementaryMaterialForm.value.data_json = JSON.stringify({ ...data, [key]: records }, null, 2)
        return
      }
    }
  }
  supplementaryMaterialForm.value.data_json = JSON.stringify(records, null, 2)
}

function supplementaryItemRecordFromForm(existing?: JsonRecord) {
  const record: JsonRecord = { ...(existing || {}) }
  record.title = supplementaryItemForm.value.title.trim()
  record.chapter = supplementaryItemForm.value.chapter.trim()
  record.material_type = supplementaryItemForm.value.type.trim()
  record.type = supplementaryItemForm.value.type.trim()
  record.description = supplementaryItemForm.value.description.trim() || null
  record.resource_link = supplementaryItemForm.value.url.trim()
  if (supplementaryItemForm.value.duration.trim()) record.duration = supplementaryItemForm.value.duration.trim()
  else delete record.duration
  return record
}

function isSupplementaryLinkType(type = supplementaryItemForm.value.type) {
  return type === "Article" || type === "Link"
}

function isSupplementaryAssetRequired(type = supplementaryItemForm.value.type) {
  return (type === "Video" || type === "PDF") && editingSupplementaryItemIndex.value >= 0
}

function extractQuizRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  const record = value as JsonRecord
  return record.quiz && typeof record.quiz === "object" && !Array.isArray(record.quiz) ? record.quiz as JsonRecord : record
}

function scopeFromQuizzableType(value: unknown): QuizScope {
  const type = Number(value || 0)
  if (type === 3) return "course"
  if (type === 1) return "lesson"
  return "chapter"
}

function quizItemOwnerTitle(item: QuizListItem | null | undefined) {
  if (!item) return "-"
  if (item.ownerType === 3) return courseTitle(item.owner)
  if (item.ownerType === 2) return chapterTitle(item.chapter || item.owner)
  return lessonTitle(item.lesson || item.owner)
}

function courseFormFrom(course: JsonRecord): CourseForm {
  return {
    category_tips: String(course.category_tips || ""),
    title: String(course.title || ""),
    description: courseDescription(course),
    thumbnail_object_key: String(course.thumbnail_object_key || ""),
    thumbnail_file_hash: String(course.thumbnail_file_hash || ""),
    duration_min: String(course.duration_min || 0),
    certification_enabled: Boolean(course.certification_enabled),
    certification_def_id: String(course.certification_def_ulid || ""),
    course_gpath: String(course.course_gpath || ""),
  }
}

function coursePayload(version?: unknown) {
  const payload: JsonRecord = {
    category_tips: courseForm.value.category_tips.trim(),
    title: courseForm.value.title.trim(),
    description: courseForm.value.description.trim(),
    thumbnail_object_key: courseForm.value.thumbnail_object_key.trim(),
    thumbnail_file_hash: courseForm.value.thumbnail_file_hash.trim(),
    duration_min: Number(courseForm.value.duration_min || 0),
    certification_enabled: courseForm.value.certification_enabled,
    certification_def_id: courseForm.value.certification_def_id.trim(),
    course_gpath: courseForm.value.course_gpath.trim(),
  }
  if (version !== undefined) payload.version = Number(version || 0)
  return payload
}

function extractCourseRecord(record: JsonRecord | null | undefined) {
  if (!record) return null
  for (const key of ["course", "course_detail", "detail", "summary"]) {
    const value = record[key]
    if (isJsonRecord(value)) return value
  }
  return record
}

function mergeSelectedCourse(record: JsonRecord | null | undefined) {
  const course = extractCourseRecord(record)
  if (!course || !selectedCourse.value) return
  selectedCourse.value = { ...selectedCourse.value, ...course }
  courseForm.value = courseFormFrom(selectedCourse.value)
}

function resetContent() {
  courseDetail.value = null
  completeCourse.value = null
  chapters.value = []
  selectedChapter.value = null
  lessons.value = []
  materials.value = []
  selectedMaterial.value = null
  supplementaryMaterial.value = null
  quizzes.value = []
  selectedQuiz.value = null
  questions.value = []
  selectedQuestion.value = null
  options.value = []
  editingChapterId.value = ""
  editingLessonId.value = ""
  editingMaterialId.value = ""
  editingSupplementaryItemIndex.value = -1
  editingQuizId.value = ""
  editingQuestionId.value = ""
  editingOptionId.value = ""
  chapterForm.value = emptyChapterForm()
  lessonForm.value = emptyLessonForm()
  materialForm.value = emptyMaterialForm()
  supplementaryMaterialForm.value = emptySupplementaryMaterialForm()
  supplementaryItemForm.value = emptySupplementaryItemForm()
  quizForm.value = emptyQuizForm()
  questionForm.value = emptyQuestionForm()
  optionForm.value = emptyOptionForm()
}

async function loadCourses(pageToken = "") {
  loading.value = true
  try {
    const params = new URLSearchParams({ page_size: String(pageSize) })
    if (categoryFilter.value.trim()) params.set("category_tips", categoryFilter.value.trim())
    if (publishedOnly.value) params.set("published_only", "true")
    if (pageToken) params.set("page_token", pageToken)
    const data = await apiClient<JsonRecord>(`/api/lms/courses?${params}`)
    const list = Array.isArray(data.courses) ? data.courses : []
    const next = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    courses.value = pageToken ? [...courses.value, ...next] : next
    nextPageToken.value = String(data.next_page_token || "")
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.courseListLoadFailed))
  } finally {
    loading.value = false
  }
}

async function selectCourse(course: JsonRecord) {
  selectedCourse.value = course
  courseForm.value = courseFormFrom(course)
  resetContent()
  editorTab.value = "outline"
  collapsedOutlineKeys.value = new Set()
  courseView.value = "detail"
  await Promise.all([loadCourseDetail(), loadCompleteCourse(), loadChapters(), loadMaterials(), loadSupplementaryMaterial()])
}

async function openCourseDetailDialog(course: JsonRecord) {
  const id = courseId(course)
  if (!id) return
  courseDetailTarget.value = course
  courseDetailDialogDetail.value = null
  courseDetailDialogComplete.value = null
  courseDetailDialogOpen.value = true
  const [detailResult, completeResult] = await Promise.allSettled([
    apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(id)}/detail`),
    apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(id)}/complete`),
  ])
  if (courseDetailDialogCourseId.value !== id) return
  if (detailResult.status === "fulfilled") courseDetailDialogDetail.value = detailResult.value
  else console.error(detailResult.reason)
  if (completeResult.status === "fulfilled") courseDetailDialogComplete.value = completeResult.value
  else console.error(completeResult.reason)
}

function closeCourseDetailDialog() {
  courseDetailDialogOpen.value = false
  courseDetailTarget.value = null
  courseDetailDialogDetail.value = null
  courseDetailDialogComplete.value = null
}

function clearCourseSelection() {
  selectedCourse.value = null
  courseForm.value = emptyCourseForm()
  resetContent()
}

function newCourse() {
  courseCreateContext.value = {
    selectedCourse: selectedCourse.value,
    form: { ...courseForm.value },
    view: courseView.value,
  }
  selectedCourse.value = null
  courseForm.value = emptyCourseForm()
  courseView.value = "list"
  courseCreateOpen.value = true
}

function closeCourseCreate() {
  if (savingCourse.value) return
  const context = courseCreateContext.value
  courseCreateOpen.value = false
  selectedCourse.value = context?.selectedCourse || null
  courseForm.value = context ? { ...context.form } : emptyCourseForm()
  courseView.value = context?.view || "list"
  courseCreateContext.value = null
}

function backToCourseList() {
  courseView.value = "list"
}

async function loadCourseDetail() {
  if (!selectedCourseId.value) return
  detailLoading.value = true
  try {
    courseDetail.value = await apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/detail`)
    mergeSelectedCourse(courseDetail.value)
  } catch (err) {
    console.error(err)
    courseDetail.value = null
  } finally {
    detailLoading.value = false
  }
}

async function loadCompleteCourse() {
  if (!selectedCourseId.value) return
  completeLoading.value = true
  try {
    completeCourse.value = await apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/complete`)
    mergeSelectedCourse(extractCourseRecord(completeCourseRecord.value))
  } catch (err) {
    console.error(err)
    completeCourse.value = null
  } finally {
    completeLoading.value = false
  }
}

async function saveCourse() {
  if (!courseForm.value.title.trim()) {
    toast.error(copy.value.toasts.courseTitleRequired)
    return
  }
  if (!courseForm.value.course_gpath.trim()) {
    toast.error(copy.value.toasts.respathRequired)
    return
  }

  savingCourse.value = true
  const creating = !selectedCourseId.value
  try {
    if (selectedCourseId.value) {
      await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}`, {
        method: "PUT",
        body: JSON.stringify(coursePayload(selectedCourse.value?.version)),
      })
      toast.success(copy.value.toasts.courseUpdated)
    } else {
      const created = await apiClient<JsonRecord>("/api/lms/courses", {
        method: "POST",
        body: JSON.stringify(coursePayload()),
      })
      selectedCourse.value = created
      resetContent()
      toast.success(copy.value.toasts.courseCreated)
    }
    await loadCourses()
    if (selectedCourseId.value) {
      const refreshed = courses.value.find((item) => courseId(item) === selectedCourseId.value)
      if (refreshed) {
        selectedCourse.value = refreshed
        courseForm.value = courseFormFrom(refreshed)
      }
    }
    if (creating) {
      courseCreateOpen.value = false
      courseCreateContext.value = null
      courseView.value = "detail"
    }
    await Promise.all([loadCourseDetail(), loadCompleteCourse(), loadMaterials(), loadSupplementaryMaterial()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.courseSaveFailed))
  } finally {
    savingCourse.value = false
  }
}

const cloningCourseId = ref("")
async function cloneCourse(course: JsonRecord) {
  const id = courseId(course)
  if (!id || cloningCourseId.value) return
  cloningCourseId.value = id
  try {
    await apiClient<JsonRecord>("/api/lms/courses", {
      method: "POST",
      body: JSON.stringify({
        title: courseTitle(course) + " (副本)",
        from_course_id: id,
      })
    })
    toast.success((copy.value.toasts as any).courseCloneSuccess)
    await loadCourses()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, (copy.value.toasts as any).courseCloneFailed))
  } finally {
    cloningCourseId.value = ""
  }
}

async function publishCourse() {
  if (!selectedCourseId.value) return
  publishing.value = true
  try {
    await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/publish`, {
      method: "POST",
      body: JSON.stringify({ version: versionOf(selectedCourse.value) }),
    })
    toast.success(copy.value.toasts.coursePublished)
    await loadCourses()
    const refreshed = courses.value.find((item) => courseId(item) === selectedCourseId.value)
    if (refreshed) selectedCourse.value = refreshed
  } catch (err: any) {
    console.error(err)
    if (err?.status === 409) {
      toast.error(apiErrorMessage(err, (copy.value.toasts as any).coursePublishMissingConfig))
    } else {
      toast.error(apiErrorMessage(err, copy.value.toasts.coursePublishFailed))
    }
  } finally {
    publishing.value = false
  }
}

function deleteCourse() {
  if (!selectedCourseId.value || !selectedCourse.value) return
  if (courseStatusKey(selectedCourse.value) === "deprecated") return
  pendingDeleteCourse.value = selectedCourse.value
  courseDeleteConfirmOpen.value = true
}

function closeCourseDeleteConfirm() {
  if (deletingCourse.value) return
  courseDeleteConfirmOpen.value = false
  pendingDeleteCourse.value = null
}

async function confirmDeleteCourse() {
  const course = pendingDeleteCourse.value
  const id = courseId(course)
  if (!course || !id) return
  deletingCourse.value = true
  try {
    await apiClient(`/api/lms/courses/${encodeURIComponent(id)}?version=${versionOf(course)}`, { method: "DELETE" })
    toast.success(copy.value.toasts.courseDeleted)
    courseDeleteConfirmOpen.value = false
    pendingDeleteCourse.value = null
    clearCourseSelection()
    courseView.value = "list"
    await loadCourses()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.courseDeleteFailed))
  } finally {
    deletingCourse.value = false
  }
}

async function loadChapters() {
  if (!selectedCourseId.value) return
  chaptersLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/chapters`)
    const list = Array.isArray(data.chapters) ? data.chapters : []
    chapters.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.chaptersLoadFailed))
  } finally {
    chaptersLoading.value = false
  }
}

function selectChapterForContext(chapter: JsonRecord, editing = false) {
  selectedChapter.value = chapter
  editingChapterId.value = editing ? chapterId(chapter) : ""
  editingLessonId.value = ""
  lessonForm.value = emptyLessonForm()
  chapterForm.value = {
    title: String(chapter.title || ""),
    sort_order: String(chapter.sort_order || 1),
  }
  void loadLessons()
  newQuiz("chapter")
  void loadQuizzes("chapter")
}

function resetChapterState() {
  selectedChapter.value = null
  editingChapterId.value = ""
  chapterForm.value = emptyChapterForm()
  lessons.value = []
  editingLessonId.value = ""
  lessonForm.value = emptyLessonForm()
  newQuiz("chapter")
  quizzes.value = []
}

function openChapterDetail(chapter: JsonRecord) {
  selectChapterForContext(chapter)
  chapterActiveTab.value = "basic"
  chapterDialogMode.value = "detail"
  chapterDialogOpen.value = true
}

function editChapter(chapter: JsonRecord) {
  selectChapterForContext(chapter, true)
  chapterActiveTab.value = "basic"
  chapterDialogMode.value = "edit"
  chapterDialogOpen.value = true
}

function newChapter() {
  resetChapterState()
  chapterDialogMode.value = "create"
  const maxSort = chapters.value.reduce((max, c) => Math.max(max, Number(c.sort_order) || 0), 0)
  chapterForm.value.sort_order = String(maxSort + 1)
  chapterDialogOpen.value = true
}

function closeChapterDialog() {
  chapterDialogOpen.value = false
}

async function saveChapter() {
  if (!selectedCourseId.value || !chapterForm.value.title.trim()) {
    toast.error(copy.value.toasts.chapterRequired)
    return
  }

  const targetSort = Number(chapterForm.value.sort_order || 1)
  const isConflict = chapters.value.some(c => Number(c.sort_order || 0) === targetSort && chapterId(c) !== editingChapterId.value)
  if (isConflict) {
    toast.error((copy.value.toasts as any)?.duplicateChapterSort)
    return
  }

  savingChapter.value = true
  try {
    const body = JSON.stringify({
      course_id: selectedCourseId.value,
      title: chapterForm.value.title.trim(),
      sort_order: Number(chapterForm.value.sort_order || 1),
      version: selectedChapter.value?.version || 0,
    })
    if (editingChapterId.value) {
      await apiClient(`/api/lms/chapters/${encodeURIComponent(editingChapterId.value)}`, { method: "PUT", body })
      toast.success(copy.value.toasts.chapterUpdated)
    } else {
      await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/chapters`, { method: "POST", body })
      toast.success(copy.value.toasts.chapterCreated)
    }
    await loadChapters()
    resetChapterState()
    closeChapterDialog()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.chapterSaveFailed))
  } finally {
    savingChapter.value = false
  }
}

function deleteChapter(chapter: JsonRecord) {
  pendingDeleteChapter.value = chapter
  chapterDeleteConfirmOpen.value = true
}

function closeChapterDeleteConfirm() {
  if (deletingChapter.value) return
  chapterDeleteConfirmOpen.value = false
  pendingDeleteChapter.value = null
}

async function confirmDeleteChapter() {
  const chapter = pendingDeleteChapter.value
  const id = chapterId(chapter)
  if (!chapter || !id) return
  deletingChapter.value = true
  try {
    await apiClient(`/api/lms/chapters/${encodeURIComponent(id)}?version=${versionOf(chapter)}`, { method: "DELETE" })
    toast.success(copy.value.toasts.chapterDeleted)
    chapterDeleteConfirmOpen.value = false
    pendingDeleteChapter.value = null
    resetChapterState()
    await loadChapters()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.chapterDeleteFailed))
  } finally {
    deletingChapter.value = false
  }
}

async function loadLessons() {
  if (!selectedChapterId.value) return
  lessonsLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/chapters/${encodeURIComponent(selectedChapterId.value)}/lessons`)
    const list = Array.isArray(data.lessons) ? data.lessons : []
    lessons.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.lessonsLoadFailed))
  } finally {
    lessonsLoading.value = false
  }
}

function editLesson(lesson: JsonRecord, openDialog = true) {
  editingLessonId.value = lessonId(lesson)
  const ownerChapter = allLessonItems.value.find((item) => lessonId(item.lesson) === editingLessonId.value)?.chapter
  if (ownerChapter && chapterId(ownerChapter) !== selectedChapterId.value) {
    selectedChapter.value = ownerChapter
  }
  lessonForm.value = {
    chapter_id: chapterId(ownerChapter) || String(lesson.chapter_id || lesson.chapter_ulid || selectedChapterId.value),
    title: String(lesson.title || ""),
    sort_order: String(lesson.sort_order || 1),
    lesson_type: String(lesson.lesson_type || 2),
    body: String(lesson.body || ""),
    asset_object_key: String(lesson.media_object_key || lesson.asset_object_key || lesson.file_object_key || ""),
    asset_file_hash: String(lesson.media_file_hash || lesson.asset_file_hash || lesson.file_hash || ""),
  }
  if (quizForm.value.scope === "lesson") {
    newQuiz("lesson")
    void loadQuizzes("lesson")
  }
  if (openDialog) {
    lessonDialogMode.value = "edit"
    lessonDialogOpen.value = true
  }
}

function newLesson() {
  editingLessonId.value = ""
  lessonForm.value = emptyLessonForm()
  lessonForm.value.chapter_id = selectedChapterId.value
  const targetChapterId = selectedChapterId.value
  if (targetChapterId) {
    const maxSort = allLessonItems.value
      .filter(item => chapterId(item.chapter) === targetChapterId)
      .reduce((max, item) => Math.max(max, Number(item.lesson.sort_order) || 0), 0)
    lessonForm.value.sort_order = String(maxSort + 1)
  } else {
    lessonForm.value.sort_order = "1"
  }
}

function openLessonDetail(lesson: JsonRecord) {
  editLesson(lesson, false)
  lessonActiveTab.value = "basic"
  lessonDialogMode.value = "detail"
  lessonDialogOpen.value = true
}

function openNewLesson() {
  newLesson()
  lessonActiveTab.value = "basic"
  lessonDialogMode.value = "create"
  lessonDialogOpen.value = true
}

function closeLessonDialog() {
  lessonDialogOpen.value = false
}

const lessonFileInput = ref<HTMLInputElement | null>(null)
const uploadingLesson = ref(false)

async function handleLessonFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!selectedCourseId.value || !lessonForm.value.chapter_id || !editingLessonId.value) return

  uploadingLesson.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 3,
      course_ulid: selectedCourseId.value,
      chapter_ulid: lessonForm.value.chapter_id,
      lesson_ulid: editingLessonId.value,
      file_name: file.name,
      content_type: file.type || "application/octet-stream",
      file_hash: hashHex
    }
    const uploadRes = await apiClient<JsonRecord>("/api/lms/upload-url", { method: "POST", body: JSON.stringify(uploadUrlReq) })
    
    if (!uploadRes.upload_url) throw new Error("Missing upload URL")
    const uploadResponse = await fetch(String(uploadRes.upload_url), {
      method: "PUT",
      body: file,
      headers: uploadRes.signed_headers as Record<string, string> || {}
    })
    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.status}`)
    }

    lessonForm.value.asset_object_key = String(uploadRes.object_key)
    lessonForm.value.asset_file_hash = hashHex
    
    await saveLesson()
    toast.success(t.value.resourcePackFilesAdmin.toasts.fileUploadSuccess)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, uploadFailedText()))
  } finally {
    uploadingLesson.value = false
    if (lessonFileInput.value) lessonFileInput.value.value = ""
  }
}

async function saveLesson() {
  const targetChapterId = lessonForm.value.chapter_id
  const type = Number(lessonForm.value.lesson_type || 2)
  if (!targetChapterId || !lessonForm.value.title.trim()) {
    toast.error(copy.value.toasts.lessonRequired)
    return
  }
  if (type === 2 && !lessonForm.value.body.trim()) {
    toast.error(copy.value.toasts.lessonBodyRequired)
    return
  }
  if (lessonForm.value.lesson_type === '7' && !lessonForm.value.asset_object_key.trim()) {
    toast.error(copy.value.toasts.materialUrlRequired)
    return
  }

  const targetSort = Number(lessonForm.value.sort_order || 1)
  const isConflict = allLessonItems.value.some(item => chapterId(item.chapter) === targetChapterId && Number(item.lesson.sort_order || 0) === targetSort && lessonId(item.lesson) !== editingLessonId.value)
  if (isConflict) {
    toast.error((copy.value.toasts as any)?.duplicateLessonSort)
    return
  }

  savingLesson.value = true
  try {
    const body = JSON.stringify({
      chapter_id: targetChapterId,
      title: lessonForm.value.title.trim(),
      sort_order: Number(lessonForm.value.sort_order || 1),
      lesson_type: type,
      body: lessonForm.value.body,
      media_object_key: (type === 7 || type === 2) ? "" : lessonForm.value.asset_object_key.trim(),
      media_file_hash: (type === 7 || type === 2) ? "" : lessonForm.value.asset_file_hash.trim(),
      external_url: type === 7 ? lessonForm.value.asset_object_key.trim() : "",
      version: selectedLessonRecord.value?.version || 0,
    })
    if (editingLessonId.value) {
      await apiClient(`/api/lms/lessons/${encodeURIComponent(editingLessonId.value)}`, { method: "PUT", body })
      toast.success(copy.value.toasts.lessonUpdated)
      await Promise.all([loadLessons(), loadCompleteCourse(), loadCourseDetail()])
      newLesson()
      closeLessonDialog()
    } else {
      const res = await apiClient<JsonRecord>(`/api/lms/chapters/${encodeURIComponent(targetChapterId)}/lessons`, { method: "POST", body })
      toast.success(copy.value.toasts.lessonCreated)
      if ([1, 3, 4, 5, 6].includes(type)) {
        editingLessonId.value = String(res.lesson_ulid)
        toast.info((copy.value.toasts as any).lessonUploadFilePrompt)
        await Promise.all([loadLessons(), loadCompleteCourse(), loadCourseDetail()])
      } else {
        await Promise.all([loadLessons(), loadCompleteCourse(), loadCourseDetail()])
        newLesson()
        closeLessonDialog()
      }
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.lessonSaveFailed))
  } finally {
    savingLesson.value = false
  }
}

function deleteLesson(lesson: JsonRecord) {
  pendingDeleteLesson.value = lesson
  lessonDeleteConfirmOpen.value = true
}

function closeLessonDeleteConfirm() {
  if (deletingLesson.value) return
  lessonDeleteConfirmOpen.value = false
  pendingDeleteLesson.value = null
}

async function confirmDeletePendingLesson() {
  const lesson = pendingDeleteLesson.value
  const id = lessonId(lesson)
  if (!lesson || !id) return
  deletingLesson.value = true
  try {
    await apiClient(`/api/lms/lessons/${encodeURIComponent(id)}?version=${versionOf(lesson)}`, { method: "DELETE" })
    toast.success(copy.value.toasts.lessonDeleted)
    lessonDeleteConfirmOpen.value = false
    pendingDeleteLesson.value = null
    await Promise.all([loadLessons(), loadCompleteCourse(), loadCourseDetail()])
    newLesson()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.lessonDeleteFailed))
  } finally {
    deletingLesson.value = false
  }
}

async function loadMaterials() {
  if (!selectedCourseId.value) return
  materialsLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/materials`)
    const list = Array.isArray(data.materials) ? data.materials : []
    materials.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.materialsLoadFailed))
  } finally {
    materialsLoading.value = false
  }
}

async function loadSupplementaryMaterial() {
  if (!selectedCourseId.value) return
  supplementaryMaterialLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/supplementary-material`)
    const material = isJsonRecord(data.material) ? data.material : null
    supplementaryMaterial.value = material
    supplementaryMaterialForm.value = material
      ? {
          kind: String(material.kind || "supplementary_materials"),
          data_json: formatSupplementaryDataJson(material.data_json ?? material.dataJson),
        }
      : emptySupplementaryMaterialForm()
    const firstItem = parseSupplementaryMaterialItems(normalizeSupplementaryMaterials({
      ...(material || {}),
      kind: supplementaryMaterialForm.value.kind,
      data_json: supplementaryMaterialForm.value.data_json,
    }), "Chapter")[0]
    if (firstItem) editSupplementaryItem(firstItem, false)
    else newSupplementaryItem(false)
  } catch (err) {
    console.error(err)
    supplementaryMaterial.value = null
    supplementaryMaterialForm.value = emptySupplementaryMaterialForm()
    newSupplementaryItem(false)
  } finally {
    supplementaryMaterialLoading.value = false
  }
}

function resetMaterialEditor() {
  selectedMaterial.value = null
  editingMaterialId.value = ""
  materialForm.value = emptyMaterialForm()
  if (materialFileInput.value) materialFileInput.value.value = ""
}

function viewMaterial(material: JsonRecord) {
  selectedMaterial.value = material
  editingMaterialId.value = ""
  materialDialogMode.value = "detail"
  materialDialogOpen.value = true
}

function editMaterial(material: JsonRecord) {
  selectedMaterial.value = material
  editingMaterialId.value = materialId(material)
  materialForm.value = {
    title: String(material.title || ""),
    material_type: String(material.material_type || 1),
    description: String(material.description || ""),
    file_object_key: String(material.file_object_key || ""),
    file_hash: String(material.file_hash || ""),
    file_size: String(material.file_size || 0),
    sort_order: String(material.sort_order || 1),
  }
  materialDialogMode.value = "edit"
  materialDialogOpen.value = true
}

function newMaterial() {
  resetMaterialEditor()
  const maxSort = materials.value.reduce((max, m) => Math.max(max, Number(m.sort_order) || 0), 0)
  materialForm.value.sort_order = String(maxSort + 1)
  materialDialogMode.value = "create"
  materialDialogOpen.value = true
}

function closeMaterialDialog() {
  if (savingMaterial.value || uploadingMaterial.value) return
  materialDialogOpen.value = false
  resetMaterialEditor()
}

function editSupplementaryItem(item: SupplementaryMaterialItem, openDialog = true) {
  const records = supplementaryEditableRecords()
  const record = records[item.recordIndex] || {}
  editingSupplementaryItemIndex.value = item.recordIndex
  supplementaryItemForm.value = {
    chapter: stringFromRecord(record, ["chapter", "chapter_title", "chapterTitle", "section"]) || item.chapter,
    type: stringFromRecord(record, ["type", "material_type", "resource_type", "kind"]) || item.type || "Article",
    title: stringFromRecord(record, ["title", "name", "label", "heading"]) || item.title,
    description: stringFromRecord(record, ["description", "desc", "summary", "detail", "content"]) || item.description,
    url: stringFromRecord(record, ["resource_link", "resourceLink", "url", "link", "href", "external_url", "externalUrl"]) || item.url,
    duration: stringFromRecord(record, ["duration", "duration_min", "durationMin", "time", "length"]),
  }
  supplementaryItemDialogOpen.value = openDialog
}

function newSupplementaryItem(openDialog = true) {
  editingSupplementaryItemIndex.value = -1
  supplementaryItemForm.value = emptySupplementaryItemForm()
  supplementaryItemDialogOpen.value = openDialog
}

function closeSupplementaryItemDialog() {
  supplementaryItemDialogOpen.value = false
}

function openDetailDeleteConfirm(deleteInfo: PendingDetailDelete) {
  pendingDetailDelete.value = deleteInfo
  detailDeleteConfirmOpen.value = true
}

function closeDetailDeleteConfirm() {
  if (deletingDetail.value) return
  detailDeleteConfirmOpen.value = false
  pendingDetailDelete.value = null
}

async function saveSupplementaryItem() {
  if (!selectedCourseId.value) return
  if (!supplementaryItemForm.value.title.trim()) {
    toast.error(copy.value.toasts.materialTitleRequired)
    return
  }
  const type = supplementaryItemForm.value.type
  if (isSupplementaryLinkType(type) && !supplementaryItemForm.value.url.trim()) {
    toast.error(copy.value.toasts.materialUrlRequired)
    return
  }
  if (isSupplementaryAssetRequired(type) && !supplementaryItemForm.value.url.trim()) {
    toast.error(copy.value.toasts.materialUrlRequired)
    return
  }
  const records = supplementaryEditableRecords()
  if (editingSupplementaryItemIndex.value >= 0) {
    records[editingSupplementaryItemIndex.value] = supplementaryItemRecordFromForm(records[editingSupplementaryItemIndex.value])
  } else {
    editingSupplementaryItemIndex.value = records.length
    records.push(supplementaryItemRecordFromForm())
  }
  updateSupplementaryDataJson(records)
  await saveSupplementaryMaterial()
  supplementaryItemDialogOpen.value = false
}

function deleteSupplementaryItem() {
  if (editingSupplementaryItemIndex.value < 0) return
  const title = supplementaryItemForm.value.title || copy.value.fallbacks.material
  openDetailDeleteConfirm({
    kind: "supplementaryItem",
    title,
    description: copy.value.confirmDeleteMaterial(title),
    index: editingSupplementaryItemIndex.value,
  })
}

async function confirmDeleteSupplementaryItem(deleteInfo: PendingDetailDelete) {
  if (typeof deleteInfo.index !== "number" || deleteInfo.index < 0) return
  const records = supplementaryEditableRecords()
  records.splice(deleteInfo.index, 1)
  updateSupplementaryDataJson(records)
  newSupplementaryItem(false)
  await saveSupplementaryMaterial()
  supplementaryItemDialogOpen.value = false
}

async function saveSupplementaryMaterial() {
  if (!selectedCourseId.value) return
  if (!supplementaryMaterialForm.value.kind.trim()) {
    toast.error(copy.value.toasts.supplementaryKindRequired)
    return
  }
  try {
    JSON.parse(supplementaryMaterialForm.value.data_json)
  } catch {
    toast.error(copy.value.toasts.supplementaryInvalidJson)
    return
  }

  savingSupplementaryMaterial.value = true
  try {
    const body: JsonRecord = {
      kind: supplementaryMaterialForm.value.kind.trim(),
      data_json: supplementaryMaterialForm.value.data_json.trim(),
    }
    const id = supplementaryMaterialId(supplementaryMaterial.value)
    if (id) {
      body.version = versionOf(supplementaryMaterial.value)
      await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/supplementary-material/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) })
      toast.success(copy.value.toasts.supplementaryUpdated)
    } else {
      await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/supplementary-material`, { method: "POST", body: JSON.stringify(body) })
      toast.success(copy.value.toasts.supplementaryCreated)
    }
    await Promise.all([loadSupplementaryMaterial(), loadCompleteCourse(), loadCourseDetail()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.supplementarySaveFailed))
  } finally {
    savingSupplementaryMaterial.value = false
  }
}

function deleteSupplementaryMaterial() {
  const id = supplementaryMaterialId(supplementaryMaterial.value)
  if (!selectedCourseId.value || !id) return
  openDetailDeleteConfirm({
    kind: "supplementaryConfig",
    title: supplementaryMaterialForm.value.kind || copy.value.supplementaryTitle,
    description: copy.value.confirmDeleteSupplementaryConfig,
    id,
    version: versionOf(supplementaryMaterial.value),
  })
}

async function confirmDeleteSupplementaryMaterial(deleteInfo: PendingDetailDelete) {
  if (!selectedCourseId.value || !deleteInfo.id) return
  try {
    await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/supplementary-material/${encodeURIComponent(deleteInfo.id)}?version=${deleteInfo.version || 0}`, { method: "DELETE" })
    toast.success(copy.value.toasts.supplementaryDeleted)
    await Promise.all([loadSupplementaryMaterial(), loadCompleteCourse(), loadCourseDetail()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.supplementaryDeleteFailed))
    throw err
  }
}

const materialFileInput = ref<HTMLInputElement | null>(null)
const uploadingMaterial = ref(false)

async function handleMaterialFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!selectedCourseId.value || !editingMaterialId.value) return

  uploadingMaterial.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 2,
      course_ulid: selectedCourseId.value,
      material_ulid: editingMaterialId.value,
      file_name: file.name,
      content_type: file.type || "application/octet-stream",
      file_hash: hashHex
    }
    const uploadRes = await apiClient<JsonRecord>("/api/lms/upload-url", { method: "POST", body: JSON.stringify(uploadUrlReq) })
    
    if (!uploadRes.upload_url) throw new Error("Missing upload URL")
    const uploadResponse = await fetch(String(uploadRes.upload_url), {
      method: "PUT",
      body: file,
      headers: uploadRes.signed_headers as Record<string, string> || {}
    })
    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.status}`)
    }

    materialForm.value.file_object_key = String(uploadRes.object_key)
    materialForm.value.file_hash = hashHex
    materialForm.value.file_size = String(file.size)
    
    await saveMaterial()
    toast.success(t.value.resourcePackFilesAdmin.toasts.fileUploadSuccess)
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, uploadFailedText()))
  } finally {
    uploadingMaterial.value = false
    if (materialFileInput.value) materialFileInput.value.value = ""
  }
}

const supplementaryFileInput = ref<HTMLInputElement | null>(null)
const uploadingSupplementary = ref(false)

async function handleSupplementaryFileUpload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!selectedCourseId.value) return

  uploadingSupplementary.value = true
  try {
    const arrayBuffer = await file.arrayBuffer()
    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('')

    const uploadUrlReq = {
      upload_type: 1,
      course_ulid: selectedCourseId.value,
      file_name: file.name,
      content_type: file.type || "application/octet-stream",
      file_hash: hashHex
    }
    const uploadRes = await apiClient<JsonRecord>("/api/lms/upload-url", { method: "POST", body: JSON.stringify(uploadUrlReq) })
    
    if (!uploadRes.upload_url) throw new Error("Missing upload URL")
    const uploadResponse = await fetch(String(uploadRes.upload_url), {
      method: "PUT",
      body: file,
      headers: uploadRes.signed_headers as Record<string, string> || {}
    })
    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.status}`)
    }

    supplementaryItemForm.value.url = String(uploadRes.object_key)
    
    await saveSupplementaryItem()
    toast.success(t.value.resourcePackFilesAdmin.toasts.fileUploadSuccess)
  } catch (err) {
    console.error(err)
    toast.error(uploadFailedText())
  } finally {
    uploadingSupplementary.value = false
    if (supplementaryFileInput.value) supplementaryFileInput.value.value = ""
  }
}

async function saveMaterial() {
  if (!selectedCourseId.value || !materialForm.value.title.trim()) {
    toast.error(copy.value.toasts.materialFileRequired)
    return
  }

  const targetSort = Number(materialForm.value.sort_order || 1)
  const isConflict = materials.value.some(m => Number(m.sort_order || 0) === targetSort && materialId(m) !== editingMaterialId.value)
  if (isConflict) {
    toast.error((copy.value.toasts as any)?.duplicateMaterialSort)
    return
  }

  savingMaterial.value = true
  try {
    const body: JsonRecord = {
      title: materialForm.value.title.trim(),
      material_type: Number(materialForm.value.material_type || 0),
      description: materialForm.value.description.trim(),
      file_object_key: materialForm.value.file_object_key.trim(),
      file_hash: materialForm.value.file_hash.trim(),
      file_size: Number(materialForm.value.file_size || 0),
      sort_order: Number(materialForm.value.sort_order || 1),
    }
    if (editingMaterialId.value) {
      body.version = materials.value.find((item) => materialId(item) === editingMaterialId.value)?.version || 0
      await apiClient(`/api/lms/materials/${encodeURIComponent(editingMaterialId.value)}`, { method: "PUT", body: JSON.stringify(body) })
      toast.success(copy.value.toasts.materialUpdated)
    } else {
      await apiClient(`/api/lms/courses/${encodeURIComponent(selectedCourseId.value)}/materials`, { method: "POST", body: JSON.stringify(body) })
      toast.success(copy.value.toasts.materialCreated)
    }
    materialDialogOpen.value = false
    resetMaterialEditor()
    await Promise.all([loadMaterials(), loadCourseDetail(), loadCompleteCourse()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.materialSaveFailed))
  } finally {
    savingMaterial.value = false
  }
}

function deleteMaterial(material: JsonRecord) {
  const id = materialId(material)
  if (!id) return
  const title = materialTitle(material)
  openDetailDeleteConfirm({
    kind: "material",
    title,
    description: copy.value.confirmDeleteMaterial(title),
    id,
    version: versionOf(material),
  })
}

async function confirmDeleteMaterial(deleteInfo: PendingDetailDelete) {
  if (!deleteInfo.id) return
  try {
    await apiClient(`/api/lms/materials/${encodeURIComponent(deleteInfo.id)}?version=${deleteInfo.version || 0}`, { method: "DELETE" })
    toast.success(copy.value.toasts.materialDeleted)
    if (deleteInfo.id === selectedMaterialId.value) {
      materialDialogOpen.value = false
      resetMaterialEditor()
    }
    await Promise.all([loadMaterials(), loadCourseDetail(), loadCompleteCourse()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.materialDeleteFailed))
    throw err
  }
}

function defaultQuizOwnerId(scope: QuizScope) {
  if (scope === "course") return selectedCourseId.value
  if (scope === "chapter") {
    const current = selectedChapterId.value
    return current && quizChapterOptions.value.some((chapter) => chapterId(chapter) === current) ? current : ""
  }
  const current = editingLessonId.value
  return current && quizLessonOptions.value.some((item) => lessonId(item.lesson) === current) ? current : ""
}

function quizTarget(scope: QuizScope = quizForm.value.scope, ownerId = quizForm.value.owner_id) {
  if (scope === "course") {
    return { type: 3, id: selectedCourseId.value, label: copy.value.fallbacks.course, title: courseTitle(selectedCourse.value) }
  }
  if (scope === "chapter") {
    const chapter = chapterOptionById(ownerId)
    return { type: 2, id: ownerId, label: copy.value.fallbacks.chapter, title: chapterTitle(chapter) }
  }
  const lessonItem = lessonItemById(ownerId)
  return { type: 1, id: ownerId, label: copy.value.fallbacks.lesson, title: lessonTitle(lessonItem?.lesson) }
}

function quizTargetChapterTitle() {
  if (selectedQuizItem.value?.chapter) return chapterTitle(selectedQuizItem.value.chapter)
  if (quizForm.value.scope === "chapter") return chapterTitle(chapterOptionById(quizForm.value.owner_id))
  if (quizForm.value.scope === "lesson") return chapterTitle(lessonItemById(quizForm.value.owner_id)?.chapter)
  return "-"
}

function quizTargetLessonTitle() {
  if (selectedQuizItem.value?.lesson) return lessonTitle(selectedQuizItem.value.lesson)
  if (quizForm.value.scope === "lesson") return lessonTitle(lessonItemById(quizForm.value.owner_id)?.lesson)
  return "-"
}

function clearQuestionState() {
  questionDialogOpen.value = false
  questionDialogMode.value = "detail"
  selectedQuestion.value = null
  questions.value = []
  options.value = []
  editingQuestionId.value = ""
  editingOptionId.value = ""
  questionForm.value = emptyQuestionForm()
  optionForm.value = emptyOptionForm()
}

async function loadQuizzes(scope: QuizScope = quizForm.value.scope) {
  const target = quizTarget(scope)
  if (!target.id) {
    toast.error(copy.value.toasts.selectTargetFirst(target.label))
    return
  }

  quizzesLoading.value = true
  try {
    const params = new URLSearchParams({
      quizzable_type: String(target.type),
      quizzable_id: target.id,
    })
    const data = await apiClient<JsonRecord>(`/api/lms/quizzes?${params}`)
    const list = Array.isArray(data.quizzes) ? data.quizzes : []
    quizzes.value = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    selectedQuiz.value = null
    editingQuizId.value = ""
    clearQuestionState()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.quizzesLoadFailed))
  } finally {
    quizzesLoading.value = false
  }
}

async function refreshQuizBank() {
  if (!selectedCourseId.value) return
  quizzesLoading.value = true
  try {
    quizzes.value = []
    selectedQuiz.value = null
    editingQuizId.value = ""
    clearQuestionState()
    await loadCompleteCourse()
  } finally {
    quizzesLoading.value = false
  }
}

function editQuiz(quiz: JsonRecord, openDialog = true) {
  const item = allQuizItems.value.find((entry) => quizId(entry.quiz) === quizId(quiz))
  const scope = scopeFromQuizzableType(item?.ownerType || quiz.quizzable_type || quizForm.value.scope)
  if (item?.chapter) selectedChapter.value = item.chapter
  if (item?.lesson) editLesson(item.lesson, false)
  selectedQuiz.value = quiz
  editingQuizId.value = quizId(quiz)
  quizForm.value = {
    scope,
    owner_id: String(quiz.quizzable_ulid || quiz.quizzable_id || (scope === "course" ? selectedCourseId.value : scope === "chapter" ? chapterId(item?.chapter) : lessonId(item?.lesson)) || ""),
    title: String(quiz.title || ""),
    description: String(quiz.description || ""),
    passing_score: String(quiz.passing_score || 70),
    time_limit: String(quiz.time_limit || 0),
    randomize_questions: Boolean(quiz.randomize_questions),
    quiz_type: Number(quiz.quiz_type || 1),
  }
  questionDialogOpen.value = false
  void loadQuestions()
  if (openDialog) {
    quizDialogMode.value = "edit"
    quizDialogOpen.value = true
  }
}

function newQuiz(scope: QuizScope = "course") {
  selectedQuiz.value = null
  editingQuizId.value = ""
  quizForm.value = { ...emptyQuizForm(), scope, owner_id: defaultQuizOwnerId(scope) }
  clearQuestionState()
}

function openQuizDetail(quiz: JsonRecord) {
  editQuiz(quiz, false)
  quizActiveTab.value = "basic"
  quizDialogMode.value = "detail"
  quizDialogOpen.value = true
}

function openNewQuiz() {
  newQuiz()
  quizActiveTab.value = "basic"
  quizDialogMode.value = "create"
  quizDialogOpen.value = true
}

function changeQuizFormScope() {
  quizForm.value.owner_id = defaultQuizOwnerId(quizForm.value.scope)
}

function closeQuizDialog() {
  quizDialogOpen.value = false
  questionDialogOpen.value = false
}

async function saveQuiz() {
  if (!quizForm.value.title.trim()) {
    toast.error(copy.value.toasts.quizTitleRequired)
    return
  }
  const target = quizTarget()
  if (!target.id) {
    toast.error(copy.value.toasts.selectTargetFirst(target.label))
    return
  }

  savingQuiz.value = true
  try {
    const body: JsonRecord = {
      quizzable_type: target.type,
      quizzable_ulid: target.id,
      title: quizForm.value.title.trim(),
      description: quizForm.value.description.trim(),
      passing_score: Number(quizForm.value.passing_score || 0),
      time_limit: Number(quizForm.value.time_limit || 0),
      randomize_questions: quizForm.value.randomize_questions,
      quiz_type: Number(quizForm.value.quiz_type || 1),
    }
    if (editingQuizId.value) {
      body.version = Number(selectedQuiz.value?.version || quizzes.value.find((item) => quizId(item) === editingQuizId.value)?.version || 0)
      await apiClient(`/api/lms/quizzes/${encodeURIComponent(editingQuizId.value)}`, { method: "PUT", body: JSON.stringify(body) })
      toast.success(copy.value.toasts.quizUpdated)
      const scope = quizForm.value.scope
      newQuiz(scope)
      closeQuizDialog()
      await Promise.all([loadQuizzes(scope), loadCourseDetail(), loadCompleteCourse()])
    } else {
      const created = await apiClient<JsonRecord>("/api/lms/quizzes", { method: "POST", body: JSON.stringify(body) })
      const createdId = quizId(created)
      const scope = quizForm.value.scope
      await Promise.all([loadQuizzes(scope), loadCourseDetail(), loadCompleteCourse()])
      const createdQuiz = allQuizItems.value.find((item) => quizId(item.quiz) === createdId)?.quiz
        || quizzes.value.find((item) => quizId(item) === createdId)
        || { ...body, quiz_id: createdId, quiz_ulid: createdId, version: 1 }
      selectedQuiz.value = createdQuiz
      editingQuizId.value = createdId
      quizDialogMode.value = "edit"
      quizDialogOpen.value = false
      await loadQuestions(createdId)
      newQuestion()
      toast.success(copy.value.toasts.quizCreatedAddQuestions)
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.quizSaveFailed))
  } finally {
    savingQuiz.value = false
  }
}

function deleteQuiz(quiz: JsonRecord) {
  const id = quizId(quiz)
  if (!id) return
  const title = quizTitle(quiz)
  openDetailDeleteConfirm({
    kind: "quiz",
    title,
    description: copy.value.confirmDeleteQuiz(title),
    id,
    version: versionOf(quiz),
  })
}

async function confirmDeleteQuiz(deleteInfo: PendingDetailDelete) {
  if (!deleteInfo.id) return
  try {
    await apiClient(`/api/lms/quizzes/${encodeURIComponent(deleteInfo.id)}?version=${deleteInfo.version || 0}`, { method: "DELETE" })
    toast.success(copy.value.toasts.quizDeleted)
    const scope = quizForm.value.scope
    newQuiz(scope)
    await Promise.all([loadQuizzes(scope), loadCourseDetail(), loadCompleteCourse()])
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.quizDeleteFailed))
    throw err
  }
}

async function loadQuestions(id = selectedQuizId.value, resetEditor = true) {
  if (!id) return
  questionsLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/quizzes/${encodeURIComponent(id)}/questions`)
    let list = Array.isArray(data.questions) ? data.questions : []
    list = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    
    const details = await Promise.all(list.map(async (item) => {
      try {
        const detail = await apiClient<JsonRecord>(`/api/lms/questions/${encodeURIComponent(String(item.question_ulid || item.id))}`)
        return detail.question && typeof detail.question === "object" ? { ...item, ...detail.question } : item
      } catch (e) {
        return item
      }
    }))
    questions.value = details
    if (resetEditor) {
      selectedQuestion.value = null
      options.value = []
      editingQuestionId.value = ""
      editingOptionId.value = ""
      questionForm.value = emptyQuestionForm()
      optionForm.value = emptyOptionForm()
    }
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.questionsLoadFailed))
  } finally {
    questionsLoading.value = false
  }
}

function editQuestion(question: JsonRecord) {
  selectedQuestion.value = question
  editingQuestionId.value = questionId(question)
  questionDialogMode.value = "edit"
  questionDialogOpen.value = true
  questionForm.value = {
    question_text: String(question.question_text || ""),
    question_type: String(question.question_type || 1),
    points: String(question.points || 10),
    sort_order: String(question.sort_order || 1),
    is_required: question.is_required !== false,
    explanation: String(question.explanation || ""),
    media_items_json: String(question.media_items_json || "[]"),
  }
  void loadOptions()
}

function resetQuestionEditor() {
  selectedQuestion.value = null
  editingQuestionId.value = ""
  questionForm.value = emptyQuestionForm()
  const maxSort = questions.value.reduce((max, q) => Math.max(max, Number(q.sort_order) || 0), 0)
  questionForm.value.sort_order = String(maxSort + 1)
  options.value = []
  editingOptionId.value = ""
  optionForm.value = emptyOptionForm()
}

function newQuestion() {
  resetQuestionEditor()
  questionDialogMode.value = "create"
  questionDialogOpen.value = true
}

function viewQuestion(question: JsonRecord) {
  selectedQuestion.value = question
  editingQuestionId.value = ""
  editingOptionId.value = ""
  questionForm.value = emptyQuestionForm()
  optionForm.value = emptyOptionForm()
  questionDialogMode.value = "detail"
  questionDialogOpen.value = true
  void loadOptions()
}

function closeQuestionDialog() {
  questionDialogOpen.value = false
}

function openMediaConfig() {
  try {
    parsedMediaItems.value = JSON.parse(questionForm.value.media_items_json || "[]")
    if (!Array.isArray(parsedMediaItems.value)) parsedMediaItems.value = []
  } catch (e) {
    parsedMediaItems.value = []
  }
  advancedMediaDialogOpen.value = true
}

function saveMediaConfig() {
  questionForm.value.media_items_json = JSON.stringify(parsedMediaItems.value)
  advancedMediaDialogOpen.value = false
}

function extractQuestionRecord(value: unknown) {
  if (!isJsonRecord(value)) return null
  const question = value.question
  return isJsonRecord(question) ? question : value
}

function findSavedQuestion(body: JsonRecord, fallbackId = "") {
  if (fallbackId) {
    const byId = questions.value.find((item) => questionId(item) === fallbackId)
    if (byId) return byId
  }
  return questions.value.find((item) =>
    String(item.question_text || "").trim() === String(body.question_text || "").trim()
    && Number(item.sort_order || 0) === Number(body.sort_order || 0)
  ) || null
}

function addMediaItem() {
  parsedMediaItems.value.push({ type: "image", url: "" })
}

async function saveQuestion({ closeDialog = true, resetEditor = true, silentSuccess = false }: SaveQuestionOptions = {}) {
  if (!selectedQuizId.value || !questionForm.value.question_text.trim()) {
    toast.error(copy.value.toasts.questionRequired)
    return ""
  }
  const targetSort = Number(questionForm.value.sort_order || 1)
  const isConflict = questions.value.some(q => Number(q.sort_order || 0) === targetSort && questionId(q) !== editingQuestionId.value)
  if (isConflict) {
    toast.error((copy.value.toasts as any)?.duplicateQuestionSort)
    return ""
  }
  const mediaJson = questionForm.value.media_items_json.trim() || "[]"
  try {
    JSON.parse(mediaJson)
  } catch {
    toast.error(copy.value.toasts.mediaInvalidJson)
    return ""
  }

  savingQuestion.value = true
  let savedQuestionId = editingQuestionId.value
  try {
    const body: JsonRecord = {
      question_text: questionForm.value.question_text.trim(),
      question_type: Number(questionForm.value.question_type || 1),
      points: Number(questionForm.value.points || 0),
      sort_order: Number(questionForm.value.sort_order || 1),
      is_required: questionForm.value.is_required,
      explanation: questionForm.value.explanation.trim(),
      media_items_json: mediaJson,
    }
    if (editingQuestionId.value) {
      body.version = questions.value.find((item) => questionId(item) === editingQuestionId.value)?.version || 0
      const data = await apiClient<JsonRecord>(`/api/lms/questions/${encodeURIComponent(editingQuestionId.value)}`, { method: "PUT", body: JSON.stringify(body) })
      savedQuestionId = questionId(extractQuestionRecord(data)) || savedQuestionId
      if (!silentSuccess) toast.success(copy.value.toasts.questionUpdated)
    } else {
      const data = await apiClient<JsonRecord>(`/api/lms/quizzes/${encodeURIComponent(selectedQuizId.value)}/questions`, { method: "POST", body: JSON.stringify(body) })
      savedQuestionId = questionId(extractQuestionRecord(data))
      if (!silentSuccess) toast.success(copy.value.toasts.questionCreated)
    }
    await loadQuestions(selectedQuizId.value, resetEditor)
    if (!resetEditor) {
      const savedQuestion = findSavedQuestion(body, savedQuestionId)
      if (savedQuestion) {
        selectedQuestion.value = savedQuestion
        savedQuestionId = questionId(savedQuestion) || savedQuestionId
      } else if (savedQuestionId) {
        selectedQuestion.value = { ...(selectedQuestion.value || {}), ...body, question_ulid: savedQuestionId }
      }
      editingQuestionId.value = savedQuestionId
      questionDialogMode.value = "edit"
      return savedQuestionId
    }
    resetQuestionEditor()
    if (closeDialog) questionDialogOpen.value = false
    return savedQuestionId
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.questionSaveFailed))
    return ""
  } finally {
    savingQuestion.value = false
  }
}

function deleteQuestion(question: JsonRecord) {
  const id = questionId(question)
  if (!id) return
  const title = questionTitle(question)
  openDetailDeleteConfirm({
    kind: "question",
    title,
    description: copy.value.confirmDeleteQuestion(title),
    id,
    version: versionOf(question),
  })
}

async function confirmDeleteQuestion(deleteInfo: PendingDetailDelete) {
  if (!deleteInfo.id) return
  try {
    await apiClient(`/api/lms/questions/${encodeURIComponent(deleteInfo.id)}?version=${deleteInfo.version || 0}`, { method: "DELETE" })
    toast.success(copy.value.toasts.questionDeleted)
    await loadQuestions()
    resetQuestionEditor()
    questionDialogOpen.value = false
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.questionDeleteFailed))
    throw err
  }
}

async function loadOptions(id = selectedQuestionId.value) {
  if (!id) return
  optionsLoading.value = true
  try {
    const data = await apiClient<JsonRecord>(`/api/lms/questions/${encodeURIComponent(id)}/options`)
    let list = Array.isArray(data.options) ? data.options : []
    list = list.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))

    const details = await Promise.all(list.map(async (item) => {
      try {
        const detail = await apiClient<JsonRecord>(`/api/lms/options/${encodeURIComponent(String(item.option_ulid || item.id))}`)
        return detail.option && typeof detail.option === "object" ? { ...item, ...detail.option } : item
      } catch (e) {
        return item
      }
    }))
    options.value = details
    newOption()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.optionsLoadFailed))
  } finally {
    optionsLoading.value = false
  }
}

function editOption(option: JsonRecord) {
  editingOptionId.value = optionId(option)
  optionForm.value = {
    option_text: String(option.option_text || ""),
    is_correct: Boolean(option.is_correct),
    sort_order: String(option.sort_order || 1),
  }
}

function newOption() {
  editingOptionId.value = ""
  optionForm.value = emptyOptionForm()
  const maxSort = options.value.reduce((max, o) => Math.max(max, Number(o.sort_order) || 0), 0)
  optionForm.value.sort_order = String(maxSort + 1)
}

async function saveOptionForQuestion(questionIdValue = selectedQuestionId.value, { silentSuccess = false }: SaveOptionOptions = {}) {
  if (!questionIdValue || !optionForm.value.option_text.trim()) {
    toast.error(copy.value.toasts.optionRequired)
    return false
  }

  const qType = Number(selectedQuestion.value?.question_type || 0)
  if (qType === 3 && !editingOptionId.value && options.value.length >= 2) {
    toast.error((copy.value.toasts as any)?.judgementMaxOptions)
    return false
  }

  if ((qType === 1 || qType === 3) && optionForm.value.is_correct) {
    const hasOtherCorrect = options.value.some(o => o.is_correct && optionId(o) !== editingOptionId.value)
    if (hasOtherCorrect) {
      toast.error((copy.value.toasts as any)?.singleCorrectOptionLimit)
      return false
    }
  }
  const targetSort = Number(optionForm.value.sort_order || 1)
  const isConflict = options.value.some(o => Number(o.sort_order || 0) === targetSort && optionId(o) !== editingOptionId.value)
  if (isConflict) {
    toast.error((copy.value.toasts as any)?.duplicateOptionSort)
    return false
  }

  savingOption.value = true
  try {
    const body: JsonRecord = {
      option_text: optionForm.value.option_text.trim(),
      is_correct: optionForm.value.is_correct,
      sort_order: Number(optionForm.value.sort_order || 1),
    }
    if (editingOptionId.value) {
      body.version = options.value.find((item) => optionId(item) === editingOptionId.value)?.version || 0
      await apiClient(`/api/lms/options/${encodeURIComponent(editingOptionId.value)}`, { method: "PUT", body: JSON.stringify(body) })
      if (!silentSuccess) toast.success(copy.value.toasts.optionUpdated)
    } else {
      await apiClient(`/api/lms/questions/${encodeURIComponent(questionIdValue)}/options`, { method: "POST", body: JSON.stringify(body) })
      if (!silentSuccess) toast.success(copy.value.toasts.optionCreated)
    }
    await loadOptions(questionIdValue)
    newOption()
    return true
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.optionSaveFailed))
    return false
  } finally {
    savingOption.value = false
  }
}

async function saveOption() {
  await saveOptionForQuestion()
}

async function saveQuestionWithCurrentOption() {
  if (savingQuestion.value || savingOption.value) return
  if (!hasUnsavedCurrentOption.value) {
    await saveQuestion()
    return
  }

  const savedQuestionId = await saveQuestion({ closeDialog: false, resetEditor: false, silentSuccess: true })
  if (!savedQuestionId) return

  const optionSaved = await saveOptionForQuestion(savedQuestionId, { silentSuccess: true })
  if (!optionSaved) return

  toast.success(copy.value.toasts.questionAndCurrentOptionSaved)
  resetQuestionEditor()
  questionDialogOpen.value = false
}

function deleteOption(option: JsonRecord) {
  const id = optionId(option)
  if (!id) return
  const title = optionTitle(option)
  openDetailDeleteConfirm({
    kind: "option",
    title,
    description: copy.value.confirmDeleteOption(title),
    id,
    version: versionOf(option),
  })
}

async function confirmDeleteOption(deleteInfo: PendingDetailDelete) {
  if (!deleteInfo.id) return
  try {
    await apiClient(`/api/lms/options/${encodeURIComponent(deleteInfo.id)}?version=${deleteInfo.version || 0}`, { method: "DELETE" })
    toast.success(copy.value.toasts.optionDeleted)
    await loadOptions()
    newOption()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.optionDeleteFailed))
    throw err
  }
}

async function confirmDetailDelete() {
  const deleteInfo = pendingDetailDelete.value
  if (!deleteInfo) return
  deletingDetail.value = true
  try {
    if (deleteInfo.kind === "supplementaryItem") await confirmDeleteSupplementaryItem(deleteInfo)
    else if (deleteInfo.kind === "supplementaryConfig") await confirmDeleteSupplementaryMaterial(deleteInfo)
    else if (deleteInfo.kind === "material") await confirmDeleteMaterial(deleteInfo)
    else if (deleteInfo.kind === "quiz") await confirmDeleteQuiz(deleteInfo)
    else if (deleteInfo.kind === "question") await confirmDeleteQuestion(deleteInfo)
    else if (deleteInfo.kind === "option") await confirmDeleteOption(deleteInfo)
    detailDeleteConfirmOpen.value = false
    pendingDetailDelete.value = null
  } catch {
    // Each delete helper shows its own toast and keeps the confirmation open.
  } finally {
    deletingDetail.value = false
  }
}

async function importLmsJson() {
  if (!importJson.value.trim()) {
    toast.error(copy.value.toasts.importJsonRequired)
    return
  }
  try {
    JSON.parse(importJson.value)
  } catch {
    toast.error(copy.value.toasts.importInvalidJson)
    return
  }
  if (importScope.value === "quiz" && !selectedChapterId.value) {
    toast.error(copy.value.toasts.importQuizNeedsChapter)
    return
  }

  importing.value = true
  try {
    const body = importScope.value === "course"
      ? {
          scope: "course",
          category_tips: importCategoryTips.value.trim(),
          course_json: importJson.value,
        }
      : {
          scope: "quiz",
          quizzable_type: 2,
          quizzable_id: selectedChapterId.value,
          quiz_json: importJson.value,
        }
    await apiClient("/api/lms/import", { method: "POST", body: JSON.stringify(body) })
    toast.success(copy.value.toasts.imported)
    importOpen.value = false
    importJson.value = ""
    await loadCourses()
    if (selectedCourseId.value) await loadChapters()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, copy.value.toasts.importFailed))
  } finally {
    importing.value = false
  }
}

async function loadImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  importJson.value = await file.text()
  input.value = ""
}

watch([categoryFilter, publishedOnly], () => {
  nextPageToken.value = ""
  void loadCourses()
})

watch(() => courseForm.value.title, (newTitle, oldTitle) => {
  if (!isCreatingCourse.value) return
  const generatePath = (t: string) => t ? `/gcc/pipeline/core/${t.trim().toLowerCase().replace(/\s+/g, '_')}` : ''
  const newPath = generatePath(newTitle)
  const oldPath = generatePath(oldTitle)
  
  if (!courseForm.value.course_gpath || courseForm.value.course_gpath === oldPath) {
    courseForm.value.course_gpath = newPath
  }
})

watch(() => lessonForm.value.chapter_id, (newId, oldId) => {
  if (lessonDialogMode.value !== "create") return
  if (!newId || newId === oldId) return
  const maxSort = allLessonItems.value
    .filter(item => chapterId(item.chapter) === newId)
    .reduce((max, item) => Math.max(max, Number(item.lesson.sort_order) || 0), 0)
  lessonForm.value.sort_order = String(maxSort + 1)
})

onMounted(() => {
  void loadCourses()
})
</script>

<template>
  <main class="min-h-screen">
    <!-- 粘性紧凑顶栏 -->
    <header class="sticky top-0 z-20 border-b border-slate-200/70 bg-white/85 backdrop-blur">
      <div class="flex h-14 items-center gap-3 pl-14 pr-4 md:pl-6 md:pr-6">
        <h1 class="shrink-0 text-lg font-semibold tracking-tight text-ink" :title="copy.subtitle">{{ copy.title }}</h1>
        <p class="hidden min-w-0 truncate text-xs text-slate-400 lg:block">{{ copy.subtitle }}</p>
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <button v-if="courseView === 'list' && !isCreatingCourse" class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" :disabled="loading" @click="loadCourses()">
            <RefreshCw class="h-4 w-4" :class="loading ? 'animate-spin' : ''" />
            <span class="hidden sm:inline">{{ copy.refresh }}</span>
          </button>
          <button v-if="!isCreatingCourse" class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="importOpen = true">
            <FileJson class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.importJson }}</span>
          </button>
          <button v-if="courseView === 'detail'" class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="backToCourseList">
            {{ copy.backToList }}
          </button>
          <button v-if="!isCreatingCourse" class="ui-btn ui-btn-primary px-2.5 sm:px-3.5" type="button" @click="newCourse">
            <Plus class="h-4 w-4" />
            <span class="hidden sm:inline">{{ copy.newCourse }}</span>
          </button>
        </div>
      </div>
    </header>

    <div class="mx-auto max-w-[1500px] px-4 py-6 md:px-6">

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="courseCreateOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-3xl">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h2 class="text-[15px] font-semibold text-ink">{{ copy.newCourse }}</h2>
                  <p class="mt-0.5 text-xs text-slate-400">{{ copy.fillCourseHint }}</p>
                </div>
                <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50" type="button" :aria-label="copy.close" :disabled="savingCourse" @click="closeCourseCreate">
                  <X class="h-4 w-4" />
                </button>
              </div>

              <form class="flex min-h-0 flex-1 flex-col" @submit.prevent="saveCourse">
                <div class="ui-modal-body grid content-start gap-4 md:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.courseTitle }}</span>
                    <input v-model="courseForm.title" class="ui-input" />
                  </label>
                  <label v-if="false" class="grid gap-1.5">
                    <span class="ui-label">{{ copy.categoryTips }}</span>
                    <input v-model="courseForm.category_tips" class="ui-input" />
                  </label>
                  <label class="grid gap-1.5 md:col-span-2">
                    <span class="ui-label">{{ copy.description }}</span>
                    <textarea v-model="courseForm.description" class="ui-textarea min-h-20" />
                  </label>
                  <details class="group md:col-span-2">
                    <summary class="inline-flex cursor-pointer select-none items-center gap-1 rounded-lg text-xs font-medium text-slate-500 transition-colors duration-150 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:ring-offset-2">
                      {{ (copy as any).advancedConfig }}
                      <ChevronDown class="h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <div class="mt-4 grid gap-3 md:grid-cols-1">
                      <label class="grid gap-1.5">
                        <span class="ui-label flex items-center gap-1.5">
                          <span><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.courseGpath }}</span>
                          <span class="group/tooltip relative inline-flex cursor-help rounded-md text-slate-400 outline-none transition-colors duration-150 hover:text-slate-700 focus-visible:text-slate-700 focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:ring-offset-1" tabindex="0" :aria-label="copy.courseGpathHint">
                            <Info class="h-4 w-4" aria-hidden="true" />
                            <span role="tooltip" class="pointer-events-none absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-card transition-opacity duration-150 group-hover/tooltip:opacity-100 group-focus/tooltip:opacity-100">
                              {{ copy.courseGpathHint }}
                            </span>
                          </span>
                        </span>
                        <input v-model="courseForm.course_gpath" class="ui-input" placeholder="/gcc/pipeline/..." />
                        <p v-if="duplicateGpathWarning" class="text-xs font-medium text-red-600">{{ copy.duplicateGpathWarning }}</p>
                      </label>
                    </div>
                  </details>
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.durationMin }}</span>
                    <input v-model="courseForm.duration_min" class="ui-input tnum" type="number" min="0" />
                  </label>
                  <label v-if="false" class="grid gap-1.5">
                    <span class="ui-label">{{ copy.thumbnailObjectKey }}</span>
                    <input v-model="courseForm.thumbnail_object_key" class="ui-input" />
                  </label>
                  <label v-if="false" class="grid gap-1.5">
                    <span class="ui-label">{{ copy.thumbnailFileHash }}</span>
                    <input v-model="courseForm.thumbnail_file_hash" class="ui-input" />
                  </label>
                </div>
                <div class="ui-modal-foot flex-col sm:flex-row">
                  <button v-if="canPublishSelectedCourse" class="ui-btn ui-btn-secondary w-full sm:w-auto" :disabled="!selectedCourseId || publishing" type="button" @click="publishCourse">
                    {{ publishing ? copy.publishing : copy.publishCourse }}
                  </button>
                  <button class="ui-btn ui-btn-primary w-full sm:w-auto" :disabled="savingCourse" type="submit">
                    <Loader2 v-if="savingCourse" class="h-4 w-4 animate-spin" />
                    <Save v-else class="h-4 w-4" />
                    {{ savingCourse ? copy.saving : copy.saveCourse }}
                  </button>
                </div>
              </form>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="courseDetailDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-4xl">
              <div class="ui-modal-head">
                <div class="min-w-0">
                  <h2 class="text-[15px] font-semibold text-ink">{{ copy.courseTopData }}</h2>
                  <p class="mt-0.5"><UlidChip :value="courseDetailDialogCourseId" /></p>
                </div>
                <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeCourseDetailDialog">
                  <X class="h-4 w-4" />
                </button>
              </div>

              <div class="ui-modal-body">
                <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="text-xs font-medium text-slate-500">{{ copy.stats.chapters }}</div>
                    <div class="tnum mt-1 text-xl font-semibold tracking-tight text-ink">{{ courseDetailDialogChapterCount }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="text-xs font-medium text-slate-500">{{ copy.stats.lessons }}</div>
                    <div class="tnum mt-1 text-xl font-semibold tracking-tight text-ink">{{ courseDetailDialogLessonCount }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="text-xs font-medium text-slate-500">{{ copy.stats.quizzes }}</div>
                    <div class="tnum mt-1 text-xl font-semibold tracking-tight text-ink">{{ courseDetailDialogQuizCount }}</div>
                  </div>
                  <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="text-xs font-medium text-slate-500">{{ copy.stats.materials }}</div>
                    <div class="tnum mt-1 text-xl font-semibold tracking-tight text-ink">{{ courseDetailDialogMaterialCount }}</div>
                  </div>
                </div>

                <div class="mt-4 rounded-lg p-4 ring-1 ring-slate-900/5">
                  <div class="max-h-[56vh] space-y-3 overflow-y-auto overscroll-contain pr-0 md:pr-2">
                    <ReadonlyField v-for="entry in courseRecordEntries(courseDetailTarget)" :key="`course-dialog-${entry.key}`" :label="courseReadonlyFieldLabel(entry.key)" :text="entry.value" min-height="48px" />
                  </div>
                </div>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>

    <Transition name="fade" mode="out-in">
    <section v-if="courseView === 'list'" key="course-list" class="ui-card overflow-hidden">
      <div class="border-b border-slate-100 px-4 py-4 md:px-5">
        <div class="flex flex-wrap items-center gap-2" role="tablist">
          <button
            v-for="chip in statusChips"
            :key="chip.value"
            type="button"
            role="tab"
            :aria-selected="statusFilter === chip.value"
            class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
            :class="statusFilter === chip.value
              ? 'bg-accent-600 text-white shadow-sm'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 ring-inset hover:bg-slate-50 hover:text-slate-900 hover:ring-slate-300'"
            @click="selectStatusChip(chip.value)"
          >
            {{ chip.label }}
            <span class="tnum rounded-full px-1.5 text-[11px]" :class="statusFilter === chip.value ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'">{{ chip.count }}</span>
          </button>
        </div>
        <div class="mt-3 grid gap-3 lg:grid-cols-[1fr_auto]">
          <div class="relative min-w-0">
            <input v-model="categoryFilter" class="ui-input pr-9" :placeholder="copy.categoryPlaceholder" />
            <button
              v-if="categoryFilter"
              type="button"
              class="absolute right-1.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
              :aria-label="copy.clearCategoryFilter"
              :title="copy.clearCategoryFilter"
              @click="categoryFilter = ''"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </div>
          <label class="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-sm font-medium text-slate-600 ring-1 ring-slate-200 ring-inset">
            <input v-model="publishedOnly" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" />
            {{ copy.publishedOnly }}
          </label>
        </div>
      </div>

      <div v-if="loading && !courses.length" class="flex items-center justify-center gap-2 px-4 py-12 text-center text-sm text-slate-400">
        <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
        {{ copy.loading }}
      </div>
      <div v-else-if="!filteredCourses.length" class="ui-empty">
        <div class="ui-empty-icon"><BookOpen class="h-5 w-5" /></div>
        <p class="text-sm font-medium text-slate-600">{{ courses.length ? t.common.noResults : copy.emptyCourses }}</p>
      </div>
      <div v-else>
        <div class="hidden grid-cols-[minmax(0,1fr)_110px_220px_120px_150px_20px] gap-6 border-b border-slate-200/70 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500 lg:grid">
          <span>{{ copy.columns.course }}</span>
          <span>{{ copy.columns.version }}</span>
          <span>{{ copy.columns.updatedAt }}</span>
          <span class="text-right">{{ copy.columns.status }}</span>
          <span class="text-right">{{ copy.columns.action }}</span>
          <span aria-hidden="true"></span>
        </div>
        <div
          v-for="course in filteredCourses"
          :key="courseId(course)"
          class="block w-full cursor-pointer border-b border-slate-100 px-4 py-4 text-left transition-colors duration-150 last:border-b-0 hover:bg-slate-50 md:py-3"
          :class="[
            courseId(course) === selectedCourseId ? 'bg-accent-50/60' : '',
            courseStatusKey(course) === 'deprecated' ? 'opacity-60 hover:opacity-100' : '',
          ]"
          role="button"
          tabindex="0"
          @click="selectCourse(course)"
          @keyup.enter="selectCourse(course)"
        >
          <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_110px_220px_120px_150px_20px] lg:items-center lg:gap-6">
            <div class="min-w-0">
              <div class="break-words text-sm font-medium text-ink lg:truncate">{{ courseTitle(course) }}</div>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                <span class="max-w-full break-words">{{ course.category_tips || copy.uncategorized }}</span>
                <UlidChip :value="courseId(course)" />
              </div>
            </div>
            <div class="flex items-center justify-between gap-3 py-1 text-sm text-slate-600 lg:block lg:p-0">
              <span class="ui-label lg:hidden">{{ copy.columns.version }}</span>
              <span class="tnum">{{ course.version || 0 }}</span>
            </div>
            <div class="flex items-center justify-between gap-3 py-1 text-sm text-slate-600 lg:block lg:p-0">
              <span class="ui-label lg:hidden">{{ copy.updatedShort }}</span>
              <span class="tnum">{{ formatDate(String(course.updated_at || course.created_at || "")) }}</span>
            </div>
            <span class="flex items-center justify-between gap-3 py-1 lg:block lg:justify-self-end lg:p-0">
              <span class="ui-label lg:hidden">{{ copy.columns.status }}</span>
              <span class="ui-badge" :class="badgeClass(courseStatusBadgeValue(course))">
                {{ courseStatusLabel(course) }}
              </span>
            </span>
            <div class="flex items-center gap-1 lg:justify-end">
              <button class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click.stop="selectCourse(course)">
                {{ copy.edit }}
              </button>
              <Loader2 v-if="cloningCourseId === courseId(course)" class="h-3.5 w-3.5 animate-spin text-accent-500" />
              <RowMenu :items="courseRowMenuItems" @select="(key) => onCourseRowMenu(course, key)" />
            </div>
            <ChevronRight class="hidden h-4 w-4 shrink-0 text-slate-300 lg:block" aria-hidden="true" />
          </div>
        </div>
      </div>
      <div v-if="nextPageToken" class="border-t border-slate-100 px-4 py-3 md:px-5">
        <button class="ui-btn ui-btn-secondary w-full" type="button" :disabled="!nextPageToken || loading" @click="loadCourses(nextPageToken)">
          {{ copy.loadMore }}
        </button>
      </div>
    </section>

    <div v-else key="course-editor" class="space-y-4 md:space-y-6">
      <section class="ui-card p-4 md:p-5">
        <div class="flex flex-wrap items-center gap-3">
          <button class="ui-btn ui-btn-secondary px-2.5 sm:px-3.5" type="button" @click="backToCourseList">
            <ArrowLeft class="h-4 w-4" />
            <span class="hidden sm:inline">{{ t.common.backToList }}</span>
          </button>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="max-w-full truncate text-[15px] font-semibold text-ink">{{ selectedCourseId ? courseTitle(selectedCourse) : copy.newCourse }}</h2>
              <span v-if="selectedCourseId" class="ui-badge shrink-0" :class="badgeClass(selectedCourseStatusBadge)">
                {{ courseStatusLabel(selectedCourse) }}
              </span>
              <span v-if="selectedCourseId" class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.columns.version }} {{ versionOf(selectedCourse) }}</span>
            </div>
            <div class="mt-1"><UlidChip :value="selectedCourseId" /></div>
          </div>
        </div>
        <div class="mt-4 overflow-x-auto">
          <div class="ui-tabs w-max" role="tablist">
            <button v-if="showCourseContentSections" class="ui-tab" :class="editorTab === 'outline' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="editorTab === 'outline'" @click="editorTab = 'outline'">
              {{ copy.chapterListTitle }}
              <span v-if="outlineChapterCount" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ outlineChapterCount }}</span>
            </button>
            <button v-if="showCourseContentSections" class="ui-tab" :class="editorTab === 'materials' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="editorTab === 'materials'" @click="editorTab = 'materials'">
              {{ copy.materialsTitle }}
              <span v-if="materialsTabCount" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ materialsTabCount }}</span>
            </button>
            <button v-if="showCourseContentSections" class="ui-tab" :class="editorTab === 'quizzes' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="editorTab === 'quizzes'" @click="editorTab = 'quizzes'">
              {{ copy.quizBankTitle }}
              <span v-if="allQuizItems.length" class="tnum rounded bg-slate-200/70 px-1.5 text-[11px] text-slate-500">{{ allQuizItems.length }}</span>
            </button>
            <button class="ui-tab" :class="editorTab === 'info' || !showCourseContentSections ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="editorTab === 'info' || !showCourseContentSections" @click="editorTab = 'info'">
              {{ copy.courseTopData }}
            </button>
          </div>
        </div>
      </section>

      <section v-show="editorTab === 'info' || !showCourseContentSections" class="ui-card overflow-hidden">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="min-w-0">
            <h2 class="text-[15px] font-semibold text-ink">{{ copy.courseTopData }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.fillCourseHint }}</p>
          </div>
        </div>

        <div class="p-4 md:p-5">
          <form class="grid gap-4 lg:grid-cols-2" @submit.prevent="saveCourse">
            <label class="grid gap-1.5">
              <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.courseTitle }}</span>
              <input v-model="courseForm.title" class="ui-input" />
            </label>
            <label v-if="false" class="grid gap-1.5">
              <span class="ui-label">{{ copy.categoryTips }}</span>
              <input v-model="courseForm.category_tips" class="ui-input" />
            </label>
            <label class="grid gap-1.5 lg:col-span-2">
              <span class="ui-label">{{ copy.description }}</span>
              <textarea v-model="courseForm.description" class="ui-textarea min-h-20" />
            </label>
            <details class="group lg:col-span-2">
              <summary class="inline-flex cursor-pointer select-none items-center gap-1 rounded-lg text-xs font-medium text-slate-500 transition-colors duration-150 hover:text-slate-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:ring-offset-2">
                {{ (copy as any).advancedConfig }}
                <ChevronDown class="h-4 w-4 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div class="mt-4 grid gap-3 lg:grid-cols-1">
                <label class="grid gap-1.5">
                  <span class="ui-label flex items-center gap-1.5">
                    <span><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.courseGpath }}</span>
                    <span class="group/tooltip relative inline-flex cursor-help rounded-md text-slate-400 outline-none transition-colors duration-150 hover:text-slate-700 focus-visible:text-slate-700 focus-visible:ring-2 focus-visible:ring-accent-500/60 focus-visible:ring-offset-1" tabindex="0" :aria-label="copy.courseGpathHint">
                      <Info class="h-4 w-4" aria-hidden="true" />
                      <span role="tooltip" class="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-md bg-slate-900 px-3 py-2 text-xs font-medium leading-5 text-white opacity-0 shadow-card transition-opacity duration-150 group-hover/tooltip:opacity-100 group-focus/tooltip:opacity-100">
                        {{ copy.courseGpathHint }}
                      </span>
                    </span>
                  </span>
                  <input v-model="courseForm.course_gpath" class="ui-input" placeholder="/gcc/pipeline/..." />
                  <p v-if="duplicateGpathWarning" class="text-xs font-medium text-red-600">{{ copy.duplicateGpathWarning }}</p>
                </label>
              </div>
            </details>
            <label class="grid gap-1.5">
              <span class="ui-label">{{ copy.durationMin }}</span>
              <input v-model="courseForm.duration_min" class="ui-input tnum" type="number" min="0" />
            </label>
            <label v-if="false" class="grid gap-1.5">
              <span class="ui-label">{{ copy.thumbnailObjectKey }}</span>
              <input v-model="courseForm.thumbnail_object_key" class="ui-input" />
            </label>
            <label v-if="false" class="grid gap-1.5">
              <span class="ui-label">{{ copy.thumbnailFileHash }}</span>
              <input v-model="courseForm.thumbnail_file_hash" class="ui-input" />
            </label>
          </form>
        </div>
      </section>

      <template v-if="showCourseContentSections">
        <Teleport to="body">
          <Transition name="fade">
            <div v-if="courseDeleteConfirmOpen && pendingDeleteCourse" class="ui-modal-mask">
              <Transition name="pop" appear>
                <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
                  <div class="ui-modal-body py-5">
                    <div class="flex items-start gap-4">
                      <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                        <AlertTriangle class="h-5 w-5" />
                      </div>
                      <div class="min-w-0">
                        <h2 class="text-[15px] font-semibold text-ink">{{ copy.courseDeleteConfirmTitle }}</h2>
                        <p class="mt-1 text-sm text-slate-600">{{ copy.courseDeleteConfirmDescription }}</p>
                      </div>
                    </div>
                    <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="break-words text-sm font-medium text-ink">{{ courseTitle(pendingDeleteCourse) }}</div>
                      <div class="mt-1"><UlidChip :value="courseId(pendingDeleteCourse)" /></div>
                      <div class="tnum mt-1 text-xs text-slate-400">{{ copy.readonlyCourseFieldLabels.version }}: {{ versionOf(pendingDeleteCourse) }}</div>
                    </div>
                  </div>
                  <div class="ui-modal-foot">
                    <button class="ui-btn ui-btn-secondary" type="button" :disabled="deletingCourse" @click="closeCourseDeleteConfirm">{{ copy.cancel }}</button>
                    <button class="ui-btn ui-btn-danger" type="button" :disabled="deletingCourse" @click="confirmDeleteCourse">
                      {{ deletingCourse ? copy.deleting : copy.confirmDeleteAction }}
                    </button>
                  </div>
                </div>
              </Transition>
            </div>
          </Transition>
        </Teleport>

      <section v-show="editorTab === 'outline'" class="ui-card overflow-hidden" :class="!selectedCourseId ? 'opacity-50' : ''">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="min-w-0">
            <h2 class="text-[15px] font-semibold text-ink">{{ copy.chapterListTitle }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.chapterListDescription }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button v-if="canEditCourseContent" class="ui-btn ui-btn-secondary" :disabled="!selectedCourseId" type="button" @click="openNewLesson">
              <Plus class="h-4 w-4" />
              {{ copy.newLesson }}
            </button>
            <button v-if="canEditCourseContent" class="ui-btn ui-btn-primary" :disabled="!selectedCourseId" type="button" @click="newChapter">
              <Plus class="h-4 w-4" />
              {{ copy.newChapter }}
            </button>
          </div>
        </div>
        <div v-if="chaptersLoading || completeLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-center text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!outlineGroups.length" class="ui-empty">
          <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.emptyChapters }}</p>
        </div>
        <div v-else class="space-y-3 p-4 md:p-5">
          <article v-for="group in outlineGroups" :key="group.key" class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
            <div
              class="flex flex-wrap items-center gap-2 bg-slate-50/60 px-3.5 py-3"
              :class="[
                collapsedOutlineKeys.has(group.key) ? '' : 'border-b border-slate-100',
                group.chapter && chapterId(group.chapter) === selectedChapterId ? 'bg-accent-50/60' : '',
              ]"
            >
              <button
                type="button"
                class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                :aria-expanded="!collapsedOutlineKeys.has(group.key)"
                :title="collapsedOutlineKeys.has(group.key) ? t.common.expand : t.common.collapse"
                @click="toggleOutlineGroup(group.key)"
              >
                <ChevronDown class="h-4 w-4 transition-transform duration-200" :class="collapsedOutlineKeys.has(group.key) ? '-rotate-90' : ''" />
              </button>
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="max-w-full truncate text-sm font-medium text-ink">{{ group.chapter ? chapterTitle(group.chapter) : copy.unselectedChapter }}</span>
                  <span v-if="group.chapter && isChapterEmpty(group.chapter)" class="ui-badge shrink-0 border-red-200 bg-red-50 text-red-700">{{ (copy as any).missingConfig }}</span>
                  <span class="tnum shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.countText(group.lessons.length) }}</span>
                  <span v-if="group.chapter" class="tnum hidden shrink-0 text-xs text-slate-400 sm:inline">{{ copy.sortMeta(group.chapter.sort_order || 0) }}</span>
                </div>
                <div v-if="group.chapter" class="mt-0.5"><UlidChip :value="chapterId(group.chapter)" /></div>
              </div>
              <div v-if="group.chapter" class="flex shrink-0 items-center gap-1">
                <button v-if="canEditCourseContent" class="hidden h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900 sm:inline-flex" type="button" @click="openNewLessonInChapter(group.chapter)">
                  <Plus class="mr-1 h-3.5 w-3.5" />
                  {{ copy.newLesson }}
                </button>
                <button v-if="canEditCourseContent" class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click="editChapter(group.chapter)">
                  {{ copy.editChapter }}
                </button>
                <button v-else class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900" type="button" @click="openChapterDetail(group.chapter)">
                  {{ copy.viewDetails }}
                </button>
                <RowMenu :items="chapterRowMenuItems" @select="(key) => group.chapter && onChapterRowMenu(group.chapter, key)" />
              </div>
            </div>
            <div v-show="!collapsedOutlineKeys.has(group.key)">
              <div v-if="!group.lessons.length" class="px-4 py-4 text-sm text-slate-400">{{ copy.emptyLessons }}</div>
              <div v-else class="divide-y divide-slate-100">
                <div
                  v-for="item in group.lessons"
                  :key="lessonId(item.lesson)"
                  class="flex flex-wrap items-center gap-2 px-3.5 py-2.5 transition-colors duration-150 hover:bg-slate-50 sm:pl-8"
                  :class="lessonId(item.lesson) === editingLessonId ? 'bg-accent-50/60' : ''"
                >
                  <CornerDownRight class="hidden h-3.5 w-3.5 shrink-0 text-slate-300 sm:block" aria-hidden="true" />
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="max-w-full truncate text-sm font-medium text-ink">{{ lessonTitle(item.lesson) }}</span>
                      <span class="ui-badge shrink-0 border-slate-200 bg-slate-50 text-slate-600">{{ lessonTypeLabel(item.lesson.lesson_type) }}</span>
                      <span v-if="isLessonEmpty(item.lesson)" class="ui-badge shrink-0 border-red-200 bg-red-50 text-red-700">{{ (copy as any).missingConfig }}</span>
                      <span class="tnum hidden shrink-0 text-xs text-slate-400 sm:inline">{{ copy.sortMeta(item.lesson.sort_order || 0) }}</span>
                    </div>
                    <div class="mt-0.5"><UlidChip :value="lessonId(item.lesson)" /></div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <button v-if="canEditCourseContent" class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click="editLesson(item.lesson)">
                      {{ copy.editLesson }}
                    </button>
                    <button v-else class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900" type="button" @click="openLessonDetail(item.lesson)">
                      {{ copy.viewDetails }}
                    </button>
                    <RowMenu :items="lessonRowMenuItems" @select="(key) => onLessonRowMenu(item.lesson, key)" />
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </section>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="chapterDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-3xl">
                <div class="ui-modal-head">
                  <div class="min-w-0">
                    <h2 class="text-[15px] font-semibold text-ink">{{ chapterDialogMode === "create" ? copy.createChapter : chapterDialogMode === "edit" ? copy.editChapter : copy.chapterDetailTitle }}</h2>
                    <p class="mt-0.5 truncate text-xs text-slate-400">{{ chapterDialogMode === "detail" ? chapterTitle(selectedChapter) : copy.chapterDetailEmptyHint }}</p>
                  </div>
                  <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeChapterDialog">
                    <X class="h-4 w-4" />
                  </button>
                </div>

                <div class="ui-modal-body">
                  <div v-if="chapterDialogMode !== 'create'" class="ui-tabs mb-4" role="tablist">
                    <button class="ui-tab" :class="chapterActiveTab === 'basic' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="chapterActiveTab === 'basic'" @click="chapterActiveTab = 'basic'">{{ (copy as any).basicInfo }}</button>
                    <button class="ui-tab" :class="chapterActiveTab === 'prerequisites' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="chapterActiveTab === 'prerequisites'" @click="chapterActiveTab = 'prerequisites'">{{ (copy as any).prerequisites }}</button>
                  </div>
                  <div v-show="chapterActiveTab === 'basic'">
                    <div v-if="chapterDialogMode === 'detail'" class="rounded-lg p-4 ring-1 ring-slate-900/5">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.chapterRawFields }}</h3>
                    <p class="mt-0.5 text-xs text-slate-400">{{ copy.systemReadonlyHint }}</p>
                    <div v-if="!selectedChapterId" class="ui-empty">
                      <div class="ui-empty-icon"><Inbox class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.noSelectedChapter }}</p>
                    </div>
                    <div v-else class="mt-3 grid gap-3 md:grid-cols-2">
                      <ReadonlyField v-for="entry in chapterRecordEntries(selectedChapter)" :key="`chapter-dialog-${entry.key}`" :label="entry.label" :text="entry.value" />
                    </div>
                  </div>

                  <form v-else class="space-y-4" @submit.prevent="saveChapter">
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.chapterTitlePlaceholder }}</span>
                      <input v-model="chapterForm.title" class="ui-input" :placeholder="copy.chapterTitlePlaceholder" />
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label">{{ copy.sort }}</span>
                      <input v-model="chapterForm.sort_order" class="ui-input tnum" :placeholder="copy.sort" type="number" min="1" />
                    </label>
                  </form>
                  </div>
                  <div v-if="chapterActiveTab === 'prerequisites' && chapterDialogMode !== 'create'" class="mt-2">
                    <LmsPrerequisitesTab :targetEntityType="3" :targetEntityId="selectedChapterId" :course="completeCourseRecord" :copy="copy" />
                  </div>
                </div>

                <div v-if="canEditCourseContent && chapterDialogMode !== 'detail' && chapterActiveTab === 'basic'" class="ui-modal-foot">
                  <button class="ui-btn ui-btn-primary min-w-[160px]" :disabled="!selectedCourseId || savingChapter" type="button" @click="saveChapter">
                    <Loader2 v-if="savingChapter" class="h-4 w-4 animate-spin" />
                    <Save v-else class="h-4 w-4" />
                    {{ savingChapter ? copy.saving : copy.saveChapter }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="chapterDeleteConfirmOpen && pendingDeleteChapter" class="ui-modal-mask">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
                <div class="ui-modal-body py-5">
                  <div class="flex items-start gap-4">
                    <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                      <AlertTriangle class="h-5 w-5" />
                    </div>
                    <div class="min-w-0">
                      <h2 class="text-[15px] font-semibold text-ink">{{ copy.chapterDeleteConfirmTitle }}</h2>
                      <p class="mt-1 text-sm text-slate-600">{{ copy.chapterDeleteConfirmDescription }}</p>
                    </div>
                  </div>
                  <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="break-words text-sm font-medium text-ink">{{ chapterTitle(pendingDeleteChapter) }}</div>
                    <div class="mt-1"><UlidChip :value="chapterId(pendingDeleteChapter)" /></div>
                  </div>
                </div>
                <div class="ui-modal-foot">
                  <button class="ui-btn ui-btn-secondary" type="button" :disabled="deletingChapter" @click="closeChapterDeleteConfirm">{{ copy.cancel }}</button>
                  <button class="ui-btn ui-btn-danger" type="button" :disabled="deletingChapter" @click="confirmDeleteChapter">
                    {{ deletingChapter ? copy.deleting : copy.confirmDeleteAction }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="lessonDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-3xl">
                <div class="ui-modal-head">
                  <div class="min-w-0">
                    <h2 class="text-[15px] font-semibold text-ink">{{ lessonDialogMode === "create" ? copy.createLesson : lessonDialogMode === "edit" ? copy.editLesson : copy.lessonDetailTitle }}</h2>
                    <p class="mt-0.5 truncate text-xs text-slate-400">{{ lessonDialogMode === "detail" ? lessonTitle(selectedLessonRecord) : copy.lessonDetailEmptyHint }}</p>
                  </div>
                  <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeLessonDialog">
                    <X class="h-4 w-4" />
                  </button>
                </div>

                <div class="ui-modal-body">
                  <div v-if="lessonDialogMode !== 'create'" class="ui-tabs mb-4" role="tablist">
                    <button class="ui-tab" :class="lessonActiveTab === 'basic' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="lessonActiveTab === 'basic'" @click="lessonActiveTab = 'basic'">{{ (copy as any).basicInfo }}</button>
                    <button class="ui-tab" :class="lessonActiveTab === 'prerequisites' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="lessonActiveTab === 'prerequisites'" @click="lessonActiveTab = 'prerequisites'">{{ (copy as any).prerequisites }}</button>
                  </div>
                  <div v-show="lessonActiveTab === 'basic'">
                    <div v-if="lessonDialogMode === 'detail'" class="space-y-4">
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="text-xs font-medium text-accent-700">{{ copy.ownerChapter }}</div>
                      <div class="mt-1 text-sm font-semibold text-ink">{{ selectedLessonOwnerChapter ? chapterTitle(selectedLessonOwnerChapter) : (selectedChapterId ? chapterTitle(selectedChapter) : copy.unselectedChapter) }}</div>
                      <div class="mt-1"><UlidChip :value="selectedLessonOwnerChapter ? chapterId(selectedLessonOwnerChapter) : selectedChapterId" /></div>
                    </div>
                    <div class="rounded-lg p-4 ring-1 ring-slate-900/5">
                      <h3 class="text-[15px] font-semibold text-ink">{{ copy.readonlyFields }}</h3>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.systemReadonlyHint }}</p>
                      <div v-if="!selectedLessonRecord" class="ui-empty">
                        <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                        <p class="text-sm font-medium text-slate-600">{{ copy.noSelectedLesson }}</p>
                      </div>
                      <div v-else class="mt-3 grid gap-3 md:grid-cols-2">
                        <ReadonlyField v-for="entry in lessonRecordEntries(selectedLessonRecord)" :key="`lesson-dialog-${entry.key}`" :label="entry.label" :text="entry.value" />
                      </div>
                    </div>
                  </div>

                  <form v-else class="space-y-4" @submit.prevent="saveLesson">
                    <div class="rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-900/5">
                      {{ copy.saveBelongsToChapter }}{{ lessonForm.chapter_id ? chapterTitle(chapterById(lessonForm.chapter_id)) : copy.selectChapter }}
                    </div>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.ownerChapter }}</span>
                      <select v-model="lessonForm.chapter_id" class="ui-input">
                        <option value="">{{ copy.selectChapter }}</option>
                        <option v-for="chapter in chapters" :key="chapterId(chapter)" :value="chapterId(chapter)">{{ chapterTitle(chapter) }}</option>
                      </select>
                      <span v-if="!chapters.length" class="text-xs font-medium text-amber-700">{{ copy.noChapterOwnerOptions }}</span>
                    </label>
                    <label class="grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.lessonTitlePlaceholder }}</span>
                      <input v-model="lessonForm.title" class="ui-input" :placeholder="copy.lessonTitlePlaceholder" />
                    </label>
                    <div class="grid items-start gap-3 sm:grid-cols-2">
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.sort }}</span>
                        <input v-model="lessonForm.sort_order" class="ui-input tnum" placeholder="1" type="number" min="1" />
                        <span class="block text-xs text-slate-400">{{ copy.sortOrderHint }}</span>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.lessonColumns.type }}</span>
                        <select v-model="lessonForm.lesson_type" class="ui-input">
                          <option value="1">{{ copy.lessonTypes.video }}</option>
                          <option value="2">{{ copy.lessonTypes.text }}</option>
                          <option value="3">{{ copy.lessonTypes.pdf }}</option>
                          <option value="4">{{ copy.lessonTypes.image }}</option>
                          <option value="5">{{ copy.lessonTypes.audio }}</option>
                          <option value="6">{{ copy.lessonTypes.file }}</option>
                          <option value="7">{{ copy.lessonTypes.link }}</option>
                        </select>
                        <span class="block select-none text-xs text-transparent">{{ copy.sortOrderHint }}</span>
                      </label>
                    </div>
                    <label class="grid gap-1.5">
                      <span class="ui-label">
                        <span v-if="lessonForm.lesson_type === '2'" class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.lessonFieldLabels.body }}
                      </span>
                      <textarea v-model="lessonForm.body" class="ui-textarea min-h-24" :placeholder="copy.lessonBodyPlaceholder" />
                    </label>
                    <template v-if="lessonForm.lesson_type === '7'">
                      <label class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ (copy as any).externalUrl }}</span>
                        <input v-model="lessonForm.asset_object_key" class="ui-input" placeholder="https://" />
                      </label>
                    </template>
                    <template v-else-if="lessonForm.lesson_type !== '2'">
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ (copy as any).assetObjectKeyLabel }}</span>
                        <input v-model="lessonForm.asset_object_key" class="ui-input" :placeholder="copy.assetObjectKeyPlaceholder" />
                        <span v-if="!editingLessonId" class="text-xs font-medium text-amber-700">
                          {{ (copy as any).uploadAfterSaveHint }}
                        </span>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">
                          {{ copy.assetFileHash }}
                          <span class="ml-2 cursor-help rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500" :title="copy.assetHashHint">?</span>
                        </span>
                        <input v-model="lessonForm.asset_file_hash" class="ui-input" :placeholder="copy.assetFileHashPlaceholder" />
                      </label>
                    </template>
                  </form>
                  </div>
                  <div v-if="lessonActiveTab === 'prerequisites' && lessonDialogMode !== 'create'" class="mt-2">
                    <LmsPrerequisitesTab :targetEntityType="1" :targetEntityId="editingLessonId" :course="completeCourseRecord" :copy="copy" />
                  </div>
                </div>

                <div v-if="canEditCourseContent && lessonDialogMode !== 'detail' && lessonActiveTab === 'basic'" class="ui-modal-foot flex-wrap justify-between">
                  <div class="min-w-0 flex-1" v-if="editingLessonId && lessonForm.lesson_type !== '7' && lessonForm.lesson_type !== '2'">
                    <input type="file" ref="lessonFileInput" class="hidden" @change="handleLessonFileUpload" />
                    <button type="button" class="ui-btn ui-btn-secondary w-full" :disabled="uploadingLesson" @click="lessonFileInput?.click()">
                      <Loader2 v-if="uploadingLesson" class="h-4 w-4 animate-spin" />
                      <UploadCloud v-else class="h-4 w-4" />
                      {{ uploadingLesson ? (copy as any).uploading : (copy as any).uploadLessonFile }}
                    </button>
                  </div>
                  <div class="min-w-0 flex-1" v-else></div>
                  <button class="ui-btn ui-btn-primary min-w-[160px]" :disabled="savingLesson || uploadingLesson || !lessonForm.chapter_id" type="button" @click="saveLesson">
                    <Loader2 v-if="savingLesson" class="h-4 w-4 animate-spin" />
                    <Save v-else class="h-4 w-4" />
                    {{ savingLesson ? copy.saving : copy.saveLesson }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="lessonDeleteConfirmOpen && pendingDeleteLesson" class="ui-modal-mask">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
                <div class="ui-modal-body py-5">
                  <div class="flex items-start gap-4">
                    <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                      <AlertTriangle class="h-5 w-5" />
                    </div>
                    <div class="min-w-0">
                      <h2 class="text-[15px] font-semibold text-ink">{{ copy.lessonDeleteConfirmTitle }}</h2>
                      <p class="mt-1 text-sm text-slate-600">{{ copy.lessonDeleteConfirmDescription }}</p>
                    </div>
                  </div>
                  <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="break-words text-sm font-medium text-ink">{{ lessonTitle(pendingDeleteLesson) }}</div>
                    <div class="mt-1"><UlidChip :value="lessonId(pendingDeleteLesson)" /></div>
                  </div>
                </div>
                <div class="ui-modal-foot">
                  <button class="ui-btn ui-btn-secondary" type="button" :disabled="deletingLesson" @click="closeLessonDeleteConfirm">{{ copy.cancel }}</button>
                  <button class="ui-btn ui-btn-danger" type="button" :disabled="deletingLesson" @click="confirmDeletePendingLesson">
                    {{ deletingLesson ? copy.deleting : copy.confirmDeleteAction }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="detailDeleteConfirmOpen && pendingDetailDelete" class="ui-modal-mask z-[60]">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-md" role="dialog" aria-modal="true">
                <div class="ui-modal-body py-5">
                  <div class="flex items-start gap-4">
                    <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                      <AlertTriangle class="h-5 w-5" />
                    </div>
                    <div class="min-w-0">
                      <h2 class="text-[15px] font-semibold text-ink">{{ copy.confirmDeleteAction }}</h2>
                      <p class="mt-1 text-sm text-slate-600">{{ pendingDetailDelete.description }}</p>
                    </div>
                  </div>
                  <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                    <div class="break-words text-sm font-medium text-ink">{{ pendingDetailDelete.title }}</div>
                    <div v-if="pendingDetailDelete.id" class="mt-1"><UlidChip :value="pendingDetailDelete.id" /></div>
                    <div v-if="pendingDetailDelete.version !== undefined" class="tnum mt-1 text-xs text-slate-400">{{ copy.readonlyCourseFieldLabels.version }}: {{ pendingDetailDelete.version }}</div>
                  </div>
                </div>
                <div class="ui-modal-foot">
                  <button class="ui-btn ui-btn-secondary" type="button" :disabled="deletingDetail" @click="closeDetailDeleteConfirm">{{ copy.cancel }}</button>
                  <button class="ui-btn ui-btn-danger" type="button" :disabled="deletingDetail" @click="confirmDetailDelete">
                    {{ deletingDetail ? copy.deleting : copy.confirmDeleteAction }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <section v-show="editorTab === 'materials'" class="ui-card overflow-hidden" :class="!selectedCourseId ? 'opacity-50' : ''">
        <div class="border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="min-w-0">
            <h2 class="text-[15px] font-semibold text-ink">{{ copy.materialsTitle }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.materialsDescription }}</p>
          </div>
        </div>

        <div class="space-y-4 p-4 md:p-5">
          <div class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4">
              <div class="min-w-0">
                <h3 class="text-[15px] font-semibold text-ink">{{ copy.supplementaryTitle }}</h3>
                <p class="mt-0.5 text-xs text-slate-400">{{ copy.supplementaryDescription }}</p>
              </div>
              <div class="flex items-center gap-2">
                <span class="tnum rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">{{ copy.countText(supplementaryMaterialItems.length) }}</span>
                <button class="ui-btn ui-btn-secondary" :disabled="!selectedCourseId || supplementaryMaterialLoading" type="button" @click="loadSupplementaryMaterial">
                  {{ copy.refresh }}
                </button>
                <button v-if="canEditCourseContent" class="ui-btn ui-btn-primary" :disabled="!selectedCourseId" type="button" @click="newSupplementaryItem()">
                  <Plus class="h-4 w-4" />
                  {{ copy.add }}
                </button>
              </div>
            </div>
            <div v-if="supplementaryMaterialLoading" class="flex items-center justify-center gap-2 px-6 py-12 text-center text-sm text-slate-400">
              <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
              {{ copy.loading }}
            </div>
            <div v-else-if="!supplementaryMaterialItems.length" class="ui-empty">
              <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
              <p class="text-sm font-medium text-slate-600">{{ copy.noSupplementaryMaterials }}</p>
              <p class="text-xs text-slate-400">{{ copy.supplementaryEmptyHint }}</p>
            </div>
            <div v-else class="overflow-x-auto">
              <table class="min-w-full text-left text-sm">
                <thead class="ui-table-head">
                  <tr>
                    <th class="ui-th">{{ copy.supplementaryColumns.chapter }}</th>
                    <th class="ui-th w-24 whitespace-nowrap text-center">{{ copy.supplementaryColumns.type }}</th>
                    <th class="ui-th">{{ copy.supplementaryColumns.titleDescription }}</th>
                    <th class="ui-th">{{ copy.supplementaryColumns.resourceLink }}</th>
                    <th class="ui-th w-24 text-right">{{ copy.columns.action }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr
                    v-for="item in supplementaryMaterialItems"
                    :key="item.key"
                    class="transition-colors duration-150 hover:bg-slate-50"
                    :class="item.recordIndex === editingSupplementaryItemIndex ? 'bg-accent-50/60' : ''"
                  >
                    <td class="ui-td whitespace-nowrap text-slate-600">
                      <span class="tnum mr-2 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-500">#{{ item.recordIndex + 1 }}</span>
                      {{ item.chapter }}
                    </td>
                    <td class="ui-td w-24 whitespace-nowrap text-center">
                      <span class="ui-badge" :class="supplementaryTypeClass(item.type)">{{ supplementaryTypeLabel(item.type) }}</span>
                    </td>
                    <td class="ui-td">
                      <div class="flex items-center gap-2 overflow-hidden">
                        <span class="truncate font-medium text-ink">{{ item.title }}</span>
                        <span v-if="isSupplementaryMaterialEmpty(item)" class="ui-badge shrink-0 border-red-200 bg-red-50 text-red-700">{{ (copy as any).missingConfig }}</span>
                      </div>
                      <div v-if="item.description" class="mt-0.5 max-w-2xl text-xs text-slate-400">{{ item.description }}</div>
                    </td>
                    <td class="ui-td">
                      <a v-if="item.url && item.url.startsWith('http')" class="inline-flex max-w-xs items-center gap-1 text-xs font-medium text-accent-700 transition-colors duration-150 hover:underline" :href="item.url" target="_blank" rel="noreferrer" @click.stop>
                        <span class="truncate">{{ item.url }}</span>
                        <ExternalLink class="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </a>
                      <UlidChip v-else :value="item.url" />
                    </td>
                    <td class="ui-td w-24 whitespace-nowrap text-right">
                      <button class="inline-flex h-8 items-center justify-center whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-150" :class="canEditCourseContent ? 'text-accent-700 hover:bg-accent-50' : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900'" type="button" @click.stop="editSupplementaryItem(item)">
                        {{ canEditCourseContent ? copy.edit : copy.viewDetails }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <Teleport to="body">
            <Transition name="fade">
              <div v-if="supplementaryItemDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
                <Transition name="pop" appear>
                  <form class="ui-modal-panel max-w-2xl" @submit.prevent="canEditCourseContent && saveSupplementaryItem()">
                    <div class="ui-modal-head">
                      <div class="min-w-0">
                        <h3 class="text-[15px] font-semibold text-ink">{{ !canEditCourseContent ? copy.viewDetails : editingSupplementaryItemIndex >= 0 ? copy.editSupplementaryItem : copy.newSupplementaryItem }}</h3>
                        <p class="mt-0.5 text-xs text-slate-400">{{ copy.supplementaryItemDescription }}</p>
                      </div>
                      <button
                        class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700"
                        type="button"
                        :aria-label="copy.close"
                        @click="closeSupplementaryItemDialog"
                      >
                        <X class="h-4 w-4" />
                      </button>
                    </div>
                    <div class="ui-modal-body">
                      <div class="grid gap-4">
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.ownerChapter }}</span>
                          <select v-model="supplementaryItemForm.chapter" class="ui-input" :disabled="!canEditCourseContent">
                            <option value="">{{ copy.globalSupplementaryOption }}</option>
                            <option v-for="ch in chapters" :key="chapterId(ch)" :value="chapterTitle(ch)">
                              {{ chapterTitle(ch) }}
                            </option>
                          </select>
                        </label>
                        <div class="grid gap-3 sm:grid-cols-2">
                          <label class="grid gap-1.5">
                            <span class="ui-label">{{ copy.materialType }}</span>
                            <select v-model="supplementaryItemForm.type" class="ui-input" :disabled="!canEditCourseContent">
                              <option value="Article">{{ copy.supplementaryTypes.article }}</option>
                              <option value="Video">{{ copy.supplementaryTypes.video }}</option>
                              <option value="PDF">{{ copy.supplementaryTypes.pdf }}</option>
                              <option value="Link">{{ copy.supplementaryTypes.link }}</option>
                              <option value="Other">{{ copy.materialTypes.other }}</option>
                            </select>
                          </label>
                          <label class="grid gap-1.5">
                            <span class="ui-label">{{ copy.durationNote }}</span>
                            <input v-model="supplementaryItemForm.duration" class="ui-input" :placeholder="copy.durationPlaceholder" :disabled="!canEditCourseContent" />
                          </label>
                        </div>
                        <label class="grid gap-1.5">
                          <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.titleField }}</span>
                          <input v-model="supplementaryItemForm.title" class="ui-input" :placeholder="copy.materialTitlePlaceholder" :disabled="!canEditCourseContent" />
                        </label>
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.description }}</span>
                          <textarea v-model="supplementaryItemForm.description" class="ui-textarea min-h-20 disabled:bg-slate-50 disabled:text-slate-400" :placeholder="copy.descriptionPlaceholder" :disabled="!canEditCourseContent" />
                        </label>
                        <template v-if="isSupplementaryLinkType()">
                          <label class="grid gap-1.5">
                            <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ (copy as any).externalUrl }}</span>
                            <input v-model="supplementaryItemForm.url" class="ui-input" placeholder="https://..." :disabled="!canEditCourseContent" />
                          </label>
                        </template>
                        <template v-else>
                          <label class="grid gap-1.5">
                            <span class="ui-label"><span v-if="isSupplementaryAssetRequired()" class="mr-1 text-red-500" aria-hidden="true">*</span>{{ (copy as any).assetObjectKeyLabel }}</span>
                            <input v-model="supplementaryItemForm.url" class="ui-input" :placeholder="copy.assetObjectKeyPlaceholder" :disabled="!canEditCourseContent" />
                            <span v-if="editingSupplementaryItemIndex < 0" class="text-xs font-medium text-amber-700">
                              {{ (copy as any).uploadAfterSaveHintSupplementary }}
                            </span>
                          </label>
                          <div v-if="canEditCourseContent && editingSupplementaryItemIndex >= 0" class="flex gap-3">
                            <input type="file" ref="supplementaryFileInput" class="hidden" @change="handleSupplementaryFileUpload" />
                            <button type="button" class="ui-btn ui-btn-secondary w-full" :disabled="uploadingSupplementary" @click="supplementaryFileInput?.click()">
                              <Loader2 v-if="uploadingSupplementary" class="h-4 w-4 animate-spin" />
                              <UploadCloud v-else class="h-4 w-4" />
                              {{ uploadingSupplementary ? (copy as any).uploading : (copy as any).uploadSupplementaryFile }}
                            </button>
                          </div>
                        </template>
                      </div>
                    </div>
                    <div v-if="canEditCourseContent" class="ui-modal-foot">
                      <button v-if="editingSupplementaryItemIndex >= 0" class="ui-btn ui-btn-danger mr-auto" type="button" @click="deleteSupplementaryItem">
                        <Trash2 class="h-4 w-4" />
                        {{ copy.deleteThisItem }}
                      </button>
                      <button class="ui-btn ui-btn-secondary" type="button" @click="closeSupplementaryItemDialog">
                        {{ copy.cancel }}
                      </button>
                      <button class="ui-btn ui-btn-primary" :disabled="!selectedCourseId || savingSupplementaryMaterial" type="submit">
                        {{ savingSupplementaryMaterial ? copy.saving : copy.saveThisMaterial }}
                      </button>
                    </div>
                  </form>
                </Transition>
              </div>
            </Transition>
          </Teleport>

          <div v-if="false" class="rounded-lg p-4 ring-1 ring-slate-900/5">
            <details>
              <summary class="cursor-pointer text-sm font-medium text-slate-600">{{ copy.supplementaryAdvancedTitle }}</summary>
              <div class="mt-4 grid gap-4">
                <label class="grid gap-1.5">
                  <span class="ui-label">{{ copy.kind }}</span>
                  <input v-model="supplementaryMaterialForm.kind" class="ui-input" placeholder="supplementary_materials" />
                  <span class="block text-xs text-slate-400">{{ copy.kindHint }}</span>
                </label>
                <label class="grid gap-1.5">
                  <span class="ui-label">{{ copy.dataJson }}</span>
                  <textarea v-model="supplementaryMaterialForm.data_json" class="ui-textarea min-h-64 font-mono text-xs leading-5" :placeholder="copy.supplementaryJsonPlaceholder" />
                  <span class="block text-xs text-slate-400">{{ copy.supplementaryAdvancedHint }}</span>
                </label>
                <div class="grid gap-2 sm:grid-cols-2">
                  <button class="ui-btn ui-btn-primary" :disabled="!selectedCourseId || savingSupplementaryMaterial" type="button" @click="saveSupplementaryMaterial">
                    {{ savingSupplementaryMaterial ? copy.saving : copy.saveWholeJson }}
                  </button>
                  <button class="ui-btn ui-btn-danger" :disabled="!supplementaryMaterialId(supplementaryMaterial)" type="button" @click="deleteSupplementaryMaterial">
                    {{ copy.deleteWholeConfig }}
                  </button>
                </div>
              </div>
            </details>

            <div v-if="supplementaryMaterial" class="mt-5 border-t border-slate-100 pt-4">
              <h4 class="text-[15px] font-semibold text-ink">{{ copy.supplementaryRawFields }}</h4>
              <div class="mt-3 max-h-48 space-y-3 overflow-y-auto pr-1">
                <ReadonlyField v-for="entry in supplementaryRecordEntries(supplementaryMaterial)" :key="`supplementary-${entry.key}`" :label="entry.label" :text="entry.value" />
              </div>
            </div>
          </div>
        </div>

        <div class="border-t border-slate-100 px-4 pt-4 md:px-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <h3 class="text-[15px] font-semibold text-ink">{{ copy.normalMaterialsTitle }}</h3>
              <p class="mt-0.5 text-xs text-slate-400">{{ copy.normalMaterialsDescription }}</p>
            </div>
            <button v-if="canEditCourseContent" class="ui-btn ui-btn-primary" :disabled="!selectedCourseId" type="button" @click="newMaterial">
              <Plus class="h-4 w-4" />
              {{ copy.newNormalMaterial }}
            </button>
          </div>
        </div>
        <div class="p-4 md:p-5">
          <div class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
            <div v-if="materialsLoading" class="flex items-center justify-center gap-2 px-6 py-12 text-center text-sm text-slate-400">
              <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
              {{ copy.loading }}
            </div>
            <div v-else-if="!materials.length" class="ui-empty">
              <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
              <p class="text-sm font-medium text-slate-600">{{ copy.emptyMaterials }}</p>
            </div>
            <div v-else class="overflow-x-auto">
              <table class="min-w-full text-left text-sm">
                <thead class="ui-table-head">
                  <tr>
                    <th class="ui-th">{{ copy.materialTitlePlaceholder }}</th>
                    <th class="ui-th">{{ copy.materialType }}</th>
                    <th class="ui-th">{{ copy.fileObjectKey }}</th>
                    <th class="ui-th">{{ copy.sort }}</th>
                    <th class="ui-th w-48 text-right">{{ copy.chapterColumns.action }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr v-for="material in materials" :key="materialId(material)" class="transition-colors duration-150 hover:bg-slate-50">
                    <td class="ui-td">
                      <div class="font-medium text-ink">{{ materialTitle(material) }}</div>
                      <div v-if="material.description" class="mt-0.5 line-clamp-2 text-xs text-slate-400">{{ material.description }}</div>
                    </td>
                    <td class="ui-td text-slate-600">{{ materialTypeLabel(material.material_type) }}</td>
                    <td class="ui-td max-w-[520px]">
                      <UlidChip :value="String(material.file_object_key || '')" />
                    </td>
                    <td class="ui-td tnum text-slate-600">{{ material.sort_order || 0 }}</td>
                    <td class="ui-td w-48 whitespace-nowrap text-right">
                      <div class="inline-flex items-center justify-end gap-1">
                        <button v-if="canEditCourseContent" class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click="editMaterial(material)">{{ copy.edit }}</button>
                        <button v-else class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900" type="button" @click="viewMaterial(material)">{{ copy.viewDetails }}</button>
                        <RowMenu :items="materialRowMenuItems" @select="(key) => onMaterialRowMenu(material, key)" />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <Teleport to="body">
          <Transition name="fade">
            <div v-if="materialDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
              <Transition name="pop" appear>
                <div v-if="materialDialogMode === 'detail'" class="ui-modal-panel max-w-4xl">
                  <div class="ui-modal-head">
                    <div class="min-w-0">
                      <h2 class="text-[15px] font-semibold text-ink">{{ copy.materialRawFields }}</h2>
                      <p class="mt-0.5 break-all text-xs text-slate-400">{{ materialTitle(selectedMaterialRecord) }}</p>
                    </div>
                    <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeMaterialDialog">
                      <X class="h-4 w-4" />
                    </button>
                  </div>
                  <div class="ui-modal-body">
                    <div v-if="selectedMaterialRecord" class="grid gap-3 md:grid-cols-2">
                      <ReadonlyField
                        v-for="entry in materialRecordEntries(selectedMaterialRecord)"
                        :key="`material-detail-${entry.key}`"
                        :label="entry.label"
                        :text="entry.value"
                        :min-height="materialReadonlyMinHeight(entry.key)"
                      />
                    </div>
                    <div v-else class="ui-empty">
                      <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyMaterials }}</p>
                    </div>
                  </div>
                </div>

                <form v-else class="ui-modal-panel max-w-2xl" @submit.prevent="canEditCourseContent && saveMaterial()">
                  <div class="ui-modal-head">
                    <div class="min-w-0">
                      <h2 class="text-[15px] font-semibold text-ink">{{ materialDialogMode === "edit" ? copy.editMaterial : copy.createMaterial }}</h2>
                      <p class="mt-0.5 text-xs text-slate-400">{{ copy.normalMaterialsDescription }}</p>
                    </div>
                    <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeMaterialDialog">
                      <X class="h-4 w-4" />
                    </button>
                  </div>
                  <div class="ui-modal-body">
                    <div class="grid gap-4">
                      <label class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.materialTitlePlaceholder }}</span>
                        <input v-model="materialForm.title" class="ui-input" :placeholder="copy.materialTitlePlaceholder" />
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.materialType }}</span>
                        <select v-model="materialForm.material_type" class="ui-input">
                          <option value="1">{{ copy.materialTypes.textbook }}</option>
                          <option value="2">{{ copy.materialTypes.slides }}</option>
                          <option value="3">{{ copy.materialTypes.reference }}</option>
                          <option value="4">{{ copy.materialTypes.other }}</option>
                        </select>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.description }}</span>
                        <textarea v-model="materialForm.description" class="ui-textarea min-h-20" :placeholder="copy.materialDescriptionPlaceholder" />
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.fileObjectKey }}</span>
                        <input v-model="materialForm.file_object_key" class="ui-input" :placeholder="copy.fileObjectKeyPlaceholder" />
                        <span class="block text-xs text-slate-400">{{ copy.fileObjectKeyHint }}</span>
                        <span v-if="!editingMaterialId" class="block text-xs font-medium text-amber-700">
                          {{ (copy as any).uploadAfterSaveHintMaterial }}
                        </span>
                      </label>
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.fileHash }}</span>
                        <input v-model="materialForm.file_hash" class="ui-input" :placeholder="copy.fileHashPlaceholder" />
                        <span class="block text-xs text-slate-400">{{ copy.fileHashHint }}</span>
                      </label>
                      <div class="grid gap-3 sm:grid-cols-2">
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.fileSizeBytes }}</span>
                          <input v-model="materialForm.file_size" class="ui-input tnum" :placeholder="copy.fileSizePlaceholder" type="number" min="0" />
                          <span class="block text-xs text-slate-400">{{ copy.fileSizeHint }}</span>
                        </label>
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.sort }}</span>
                          <input v-model="materialForm.sort_order" class="ui-input tnum" placeholder="1" type="number" min="1" />
                          <span class="block text-xs text-slate-400">{{ copy.sortHint }}</span>
                        </label>
                      </div>
                      <div v-if="selectedMaterialRecord" class="border-t border-slate-100 pt-4">
                        <h4 class="text-[15px] font-semibold text-ink">{{ copy.materialRawFields }}</h4>
                        <div class="mt-3 max-h-56 space-y-3 overflow-y-auto pr-1">
                          <ReadonlyField
                            v-for="entry in materialRecordEntries(selectedMaterialRecord)"
                            :key="`material-edit-${entry.key}`"
                            :label="entry.label"
                            :text="entry.value"
                            :min-height="materialReadonlyMinHeight(entry.key)"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div v-if="canEditCourseContent" class="ui-modal-foot flex-wrap justify-between">
                    <div class="min-w-0 flex-1">
                      <div v-if="editingMaterialId" class="flex gap-3">
                        <input type="file" ref="materialFileInput" class="hidden" @change="handleMaterialFileUpload" />
                        <button type="button" class="ui-btn ui-btn-secondary w-full" :disabled="uploadingMaterial" @click="materialFileInput?.click()">
                          <Loader2 v-if="uploadingMaterial" class="h-4 w-4 animate-spin" />
                          <UploadCloud v-else class="h-4 w-4" />
                          {{ uploadingMaterial ? (copy as any).uploading : (copy as any).uploadFile }}
                        </button>
                      </div>
                    </div>
                    <button class="ui-btn ui-btn-primary min-w-[140px]" :disabled="!selectedCourseId || savingMaterial || uploadingMaterial" type="submit">
                      <Loader2 v-if="savingMaterial" class="h-4 w-4 animate-spin" />
                      {{ savingMaterial ? copy.saving : copy.saveMaterial }}
                    </button>
                  </div>
                </form>
              </Transition>
            </div>
          </Transition>
        </Teleport>
      </section>

      <section v-show="editorTab === 'quizzes'" class="ui-card overflow-hidden" :class="!selectedCourseId ? 'opacity-50' : ''">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 md:px-5">
          <div class="min-w-0">
            <h2 class="text-[15px] font-semibold text-ink">{{ copy.quizBankTitle }}</h2>
            <p class="mt-0.5 text-xs text-slate-400">{{ copy.quizBankDescription }}</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button
              class="ui-btn ui-btn-secondary"
              :disabled="!selectedCourseId"
              type="button"
              @click="refreshQuizBank"
            >
              {{ copy.loadQuizzes }}
            </button>
            <button
              v-if="canEditCourseContent"
              class="ui-btn ui-btn-primary"
              :disabled="!selectedCourseId"
              type="button"
              @click="openNewQuiz"
            >
              <Plus class="h-4 w-4" />
              {{ copy.newQuiz }}
            </button>
          </div>
        </div>

        <div v-if="quizzesLoading" class="flex items-center justify-center gap-2 px-4 py-12 text-center text-sm text-slate-400">
          <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
          {{ copy.loading }}
        </div>
        <div v-else-if="!allQuizItems.length" class="ui-empty">
          <div class="ui-empty-icon"><ListChecks class="h-5 w-5" /></div>
          <p class="text-sm font-medium text-slate-600">{{ copy.emptyQuizzes }}</p>
        </div>
        <div v-else>
          <div class="hidden grid-cols-[minmax(0,1fr)_170px_220px_110px_110px_240px] gap-6 border-b border-slate-200/70 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500 lg:grid">
            <span>{{ copy.quizColumns.quiz }}</span>
            <span>{{ copy.quizColumns.ownerType }}</span>
            <span>{{ copy.quizColumns.owner }}</span>
            <span class="text-center">{{ copy.quizColumns.passingScore }}</span>
            <span class="text-center">{{ copy.quizColumns.questions }}</span>
            <span class="text-center">{{ copy.quizColumns.action }}</span>
          </div>
          <div
            v-for="item in allQuizItems"
            :key="quizId(item.quiz)"
            class="grid w-full gap-3 border-b border-slate-100 px-4 py-4 text-left transition-colors duration-150 last:border-b-0 hover:bg-slate-50 lg:grid-cols-[minmax(0,1fr)_170px_220px_110px_110px_240px] lg:items-center lg:gap-6 lg:py-3"
            :class="quizId(item.quiz) === selectedQuizId ? 'bg-accent-50/60' : ''"
          >
            <div class="min-w-0">
              <div class="flex items-center gap-2 overflow-hidden">
                <span class="truncate text-sm font-medium text-ink">{{ quizTitle(item.quiz) }}</span>
                <span v-if="isQuizEmpty(item)" class="ui-badge shrink-0 border-red-200 bg-red-50 text-red-700">{{ (copy as any).missingConfig }}</span>
              </div>
              <div class="mt-0.5"><UlidChip :value="quizId(item.quiz)" /></div>
            </div>
            <div class="text-sm text-slate-600">
              <span class="ui-label mr-2 lg:hidden">{{ copy.quizColumns.ownerType }}</span>{{ quizzableTypeLabel(item.ownerType) }}
            </div>
            <div class="min-w-0 text-sm text-slate-600">
              <span class="ui-label mr-2 lg:hidden">{{ copy.quizColumns.owner }}</span><span class="truncate">{{ quizItemOwnerTitle(item) }}</span>
            </div>
            <div class="tnum text-sm text-slate-600 lg:text-center">
              <span class="ui-label mr-2 lg:hidden">{{ copy.quizColumns.passingScore }}</span>{{ item.quiz.passing_score || 0 }}
            </div>
            <div class="tnum text-sm text-slate-600 lg:text-center">
              <span class="ui-label mr-2 lg:hidden">{{ copy.quizColumns.questions }}</span>{{ item.questionCount }}
            </div>
            <div class="flex items-center justify-start gap-1 lg:justify-center">
              <button v-if="canEditCourseContent" class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click="editQuiz(item.quiz)">
                {{ copy.editQuiz }}
              </button>
              <button v-else class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900" type="button" @click="openQuizDetail(item.quiz)">
                {{ copy.viewDetails }}
              </button>
              <RowMenu :items="quizRowMenuItems" @select="(key) => onQuizRowMenu(item.quiz, key)" />
            </div>
          </div>
        </div>
      </section>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="quizDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-4xl">
                <div class="ui-modal-head">
                  <div class="min-w-0">
                    <h2 class="text-[15px] font-semibold text-ink">{{ quizDialogMode === "create" ? copy.createQuiz : quizDialogMode === "edit" ? copy.editQuiz : copy.quizDetailTitle }}</h2>
                    <p class="mt-0.5 truncate text-xs text-slate-400">{{ quizDialogMode === "create" ? copy.quizDetailEmptyHint : quizTitle(selectedQuiz) }}</p>
                  </div>
                  <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeQuizDialog">
                    <X class="h-4 w-4" />
                  </button>
                </div>

                <div class="ui-modal-body space-y-5">
                  <div v-if="quizDialogMode !== 'create'" class="ui-tabs" role="tablist">
                    <button class="ui-tab" :class="quizActiveTab === 'basic' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="quizActiveTab === 'basic'" @click="quizActiveTab = 'basic'">{{ (copy as any).basicInfo }}</button>
                    <button class="ui-tab" :class="quizActiveTab === 'prerequisites' ? 'ui-tab-active' : ''" type="button" role="tab" :aria-selected="quizActiveTab === 'prerequisites'" @click="quizActiveTab = 'prerequisites'">{{ (copy as any).prerequisites }}</button>
                  </div>
                  <div v-show="quizActiveTab === 'basic'" class="space-y-5">
                    <div class="grid gap-3 lg:grid-cols-3">
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="text-xs font-medium text-accent-700">{{ copy.owner }}</div>
                      <div class="mt-1 text-sm font-semibold text-ink">{{ selectedQuizItem ? quizzableTypeLabel(selectedQuizItem.ownerType) : copy.ownerLevelQuiz(quizTarget().label) }}</div>
                    </div>
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="text-xs font-medium text-slate-500">{{ copy.ownerChapterLabel }}</div>
                      <div class="mt-1 text-sm font-semibold text-ink">{{ quizTargetChapterTitle() }}</div>
                    </div>
                    <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                      <div class="text-xs font-medium text-slate-500">{{ copy.ownerLessonLabel }}</div>
                      <div class="mt-1 text-sm font-semibold text-ink">{{ quizTargetLessonTitle() }}</div>
                    </div>
                  </div>

                  <section v-if="quizDialogMode === 'detail'" class="rounded-lg p-4 ring-1 ring-slate-900/5">
                    <h3 class="text-[15px] font-semibold text-ink">{{ copy.quizReadonlyFields }}</h3>
                    <div class="mt-3 grid gap-3 md:grid-cols-2">
                      <ReadonlyField v-for="entry in quizRecordEntries(selectedQuiz)" :key="`quiz-detail-${entry.key}`" :label="entry.label" :text="entry.value" />
                    </div>
                  </section>

                  <form v-else class="rounded-lg p-4 ring-1 ring-slate-900/5" @submit.prevent="canEditCourseContent && saveQuiz()">
                    <h3 class="text-[15px] font-semibold text-ink">{{ editingQuizId ? copy.editQuiz : copy.createQuiz }}</h3>
                    <div class="mt-3 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-900/5">
                      {{ copy.saveQuizOwner }}{{ quizTarget().label }} - {{ quizTarget().id ? quizTarget().title : copy.unselectedTarget(quizTarget().label) }}
                    </div>
                    <div class="mt-4 grid gap-3 sm:grid-cols-2">
                      <label class="grid gap-1.5">
                        <span class="ui-label">{{ copy.quizOwnerType }}</span>
                        <select v-model="quizForm.scope" class="ui-input" @change="changeQuizFormScope">
                          <option value="course">{{ copy.quizScopes.course }}</option>
                          <option value="chapter">{{ copy.quizScopes.chapter }}</option>
                          <option value="lesson">{{ copy.quizScopes.lesson }}</option>
                        </select>
                      </label>
                      <label v-if="quizForm.scope === 'chapter'" class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.quizOwnerObject }}</span>
                        <select v-model="quizForm.owner_id" class="ui-input">
                          <option value="">{{ copy.selectChapter }}</option>
                          <option v-for="chapter in quizChapterOptions" :key="chapterId(chapter)" :value="chapterId(chapter)">{{ chapterTitle(chapter) }}</option>
                        </select>
                      </label>
                      <label v-else-if="quizForm.scope === 'lesson'" class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.quizOwnerObject }}</span>
                        <select v-model="quizForm.owner_id" class="ui-input">
                          <option value="">{{ copy.selectLesson }}</option>
                          <option v-for="item in quizLessonOptions" :key="lessonId(item.lesson)" :value="lessonId(item.lesson)">{{ chapterTitle(item.chapter) }} - {{ lessonTitle(item.lesson) }}</option>
                        </select>
                      </label>
                      <div v-else class="grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.quizOwnerObject }}</span>
                        <div class="flex h-9 items-center rounded-lg bg-slate-50 px-3 text-sm text-slate-600 ring-1 ring-slate-200 ring-inset">{{ courseTitle(selectedCourse) }}</div>
                      </div>
                    </div>
                    <p v-if="quizForm.scope === 'chapter' && !quizChapterOptions.length" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
                      {{ copy.noChapterOwnerOptions }}
                    </p>
                    <p v-if="quizForm.scope === 'lesson' && !quizLessonOptions.length" class="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
                      {{ copy.noLessonOwnerOptions }}
                    </p>
                    <label class="mt-3 grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.quizTitlePlaceholder }}</span>
                      <input v-model="quizForm.title" class="ui-input" :placeholder="copy.quizTitlePlaceholder" />
                    </label>
                    <label class="mt-3 grid gap-1.5">
                      <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.quizFieldLabels.quiz_type }}</span>
                      <select v-model.number="quizForm.quiz_type" class="ui-input">
                        <option :value="1">{{ (copy as any).quizTypeMustPass }}</option>
                        <option :value="2">{{ (copy as any).quizTypeSkippable }}</option>
                      </select>
                    </label>
                    <textarea v-model="quizForm.description" class="ui-textarea mt-3 min-h-20" :placeholder="copy.description" />
                    <div class="mt-3 grid gap-3 sm:grid-cols-2">
                      <input v-model="quizForm.passing_score" class="ui-input tnum" :placeholder="copy.passingScorePlaceholder" type="number" />
                      <input v-model="quizForm.time_limit" class="ui-input tnum" :placeholder="copy.timeLimitPlaceholder" type="number" />
                    </div>
                    <label class="mt-3 inline-flex items-center gap-2 text-sm font-medium text-slate-600">
                      <input v-model="quizForm.randomize_questions" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" />
                      {{ copy.randomizeQuestions }}
                    </label>
                    <p v-if="quizDialogMode === 'create'" class="mt-3 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-900/5">
                      {{ copy.quizQuestionsAfterSaveHint }}
                    </p>
                  </form>

                  <section v-if="selectedQuizId && quizDialogMode !== 'create'" class="overflow-hidden rounded-lg ring-1 ring-slate-900/5">
                    <div class="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4">
                      <div class="min-w-0">
                        <h3 class="text-[15px] font-semibold text-ink">{{ copy.questionListTitle }}</h3>
                        <p class="mt-0.5 text-xs text-slate-400">{{ copy.questionListDescription }}</p>
                      </div>
                      <button v-if="canEditCourseContent && quizDialogMode !== 'detail'" class="ui-btn ui-btn-primary" :disabled="!selectedQuizId" type="button" @click="newQuestion">
                        <Plus class="h-4 w-4" />
                        {{ copy.newQuestion }}
                      </button>
                    </div>
                    <div v-if="questionsLoading" class="flex items-center justify-center gap-2 px-4 py-10 text-center text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loading }}
                    </div>
                    <div v-else-if="!questions.length" class="ui-empty">
                      <div class="ui-empty-icon"><HelpCircle class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyQuestions }}</p>
                    </div>
                    <div v-else class="overflow-hidden">
                      <div class="hidden grid-cols-[minmax(0,1fr)_180px_110px_220px] gap-5 border-b border-slate-200/70 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-500 lg:grid">
                        <span>{{ copy.questionStemLabel }}</span>
                        <span>{{ copy.questionTypePoints }}</span>
                        <span class="text-center">{{ copy.sort }}</span>
                        <span class="text-right">{{ copy.quizColumns.action }}</span>
                      </div>
                      <div class="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                        <div
                          v-for="question in questions"
                          :key="questionId(question)"
                          class="grid gap-3 px-4 py-4 transition-colors duration-150 hover:bg-slate-50 lg:grid-cols-[minmax(0,1fr)_180px_110px_220px] lg:items-center lg:gap-5 lg:py-3"
                          :class="questionId(question) === selectedQuestionId ? 'bg-accent-50/60' : ''"
                        >
                          <div class="min-w-0">
                            <div class="line-clamp-2 text-sm font-medium text-ink">{{ questionTitle(question) }}</div>
                            <div class="mt-0.5"><UlidChip :value="questionId(question)" /></div>
                          </div>
                          <div class="text-sm text-slate-600">
                            <span class="ui-label mr-2 lg:hidden">{{ copy.questionTypePoints }}</span>{{ copy.questionMeta(questionTypeLabel(question.question_type), question.points || 0) }}
                          </div>
                          <div class="tnum text-sm text-slate-600 lg:text-center">
                            <span class="ui-label mr-2 lg:hidden">{{ copy.sort }}</span>{{ question.sort_order || 0 }}
                          </div>
                          <div class="flex flex-wrap items-center justify-start gap-1 lg:justify-end">
                            <template v-if="canEditCourseContent && quizDialogMode !== 'detail'">
                              <button class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-accent-700 transition-colors duration-150 hover:bg-accent-50" type="button" @click="editQuestion(question)">
                                {{ copy.edit }}
                              </button>
                              <RowMenu :items="questionRowMenuItems" @select="(key) => onQuestionRowMenu(question, key)" />
                            </template>
                            <button v-else class="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-[13px] font-medium text-slate-600 transition-colors duration-150 hover:bg-slate-900/5 hover:text-slate-900" type="button" @click="viewQuestion(question)">
                              {{ copy.viewDetails }}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </section>
                  </div>
                  <div v-if="quizActiveTab === 'prerequisites' && quizDialogMode !== 'create'" class="mt-2">
                    <LmsPrerequisitesTab :targetEntityType="2" :targetEntityId="selectedQuizId" :course="completeCourseRecord" :copy="copy" />
                  </div>
                </div>

                <div v-if="canEditCourseContent && quizDialogMode !== 'detail' && quizActiveTab === 'basic'" class="ui-modal-foot">
                  <button class="ui-btn ui-btn-primary min-w-[160px]" :disabled="savingQuiz || !quizTarget().id" type="button" @click="saveQuiz">
                    <Loader2 v-if="savingQuiz" class="h-4 w-4 animate-spin" />
                    <Save v-else class="h-4 w-4" />
                    {{ savingQuiz ? copy.saving : quizDialogMode === "create" ? copy.saveQuizAndAddQuestions : copy.saveQuiz }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>

      <Teleport to="body">
        <Transition name="fade">
          <div v-if="questionDialogOpen" class="ui-modal-mask" role="dialog" aria-modal="true">
            <Transition name="pop" appear>
              <div class="ui-modal-panel max-w-3xl">
                <div class="ui-modal-head">
                  <div class="min-w-0">
                    <h2 class="text-[15px] font-semibold text-ink">{{ questionDialogMode === "create" ? copy.createQuestion : questionDialogMode === "edit" ? copy.editQuestion : copy.questionDetailTitle }}</h2>
                    <p class="mt-0.5 truncate text-xs text-slate-400">{{ selectedQuestionId ? questionTitle(selectedQuestion) : copy.questionDetailEmptyHint }}</p>
                  </div>
                  <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="closeQuestionDialog">
                    <X class="h-4 w-4" />
                  </button>
                </div>

                <div class="ui-modal-body space-y-5">
                  <section class="rounded-lg ring-1 ring-slate-900/5">
                    <div class="grid gap-3 p-4 sm:grid-cols-2">
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="text-xs font-medium text-accent-700">{{ copy.ownerQuiz }}</div>
                        <div class="mt-1 text-sm font-semibold text-ink">{{ selectedQuizId ? quizTitle(selectedQuiz) : copy.unselectedQuiz }}</div>
                        <div class="mt-1"><UlidChip :value="selectedQuizId" /></div>
                      </div>
                      <div class="rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="text-xs font-medium text-slate-500">{{ copy.questionTypePoints }}</div>
                        <div class="mt-1 text-sm font-semibold text-ink">{{ copy.questionMeta(selectedQuestion ? questionTypeLabel(selectedQuestion.question_type) : questionTypeLabel(questionForm.question_type), selectedQuestion?.points || questionForm.points || 0) }}</div>
                      </div>
                    </div>
                    <form v-if="canEditCourseContent && quizDialogMode !== 'detail' && questionDialogMode !== 'detail'" id="lms-question-form" class="border-t border-slate-100 p-4" @submit.prevent="saveQuestionWithCurrentOption">
                      <h4 class="text-[15px] font-semibold text-ink">{{ editingQuestionId ? copy.editQuestion : copy.createQuestion }}</h4>
                      <label class="mt-3 grid gap-1.5">
                        <span class="ui-label"><span class="mr-1 text-red-500" aria-hidden="true">*</span>{{ copy.questionStemLabel }}</span>
                        <textarea v-model="questionForm.question_text" class="ui-textarea min-h-24" :placeholder="copy.questionTextPlaceholder" />
                      </label>
                      <label class="mt-3 grid gap-1.5">
                        <span class="ui-label">{{ copy.explanationLabel }}</span>
                        <textarea v-model="questionForm.explanation" class="ui-textarea min-h-24" :placeholder="copy.explanationPlaceholder" maxlength="1024" />
                      </label>
                      <div class="mt-3 grid gap-3 sm:grid-cols-3">
                        <select v-model="questionForm.question_type" class="ui-input" :title="copy.questionTypePoints">
                          <option value="1">{{ copy.questionTypes.single }}</option>
                          <option value="2">{{ copy.questionTypes.multiple }}</option>
                          <option value="3">{{ copy.questionTypes.judgement }}</option>
                        </select>
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.pointsPlaceholder }}</span>
                          <input v-model="questionForm.points" class="ui-input tnum" :placeholder="copy.pointsPlaceholder" type="number" />
                        </label>
                        <label class="grid gap-1.5">
                          <span class="ui-label">{{ copy.sort }}</span>
                          <input v-model="questionForm.sort_order" class="ui-input tnum" :placeholder="copy.sort" type="number" />
                        </label>
                      </div>
                      <label class="mt-3 inline-flex items-center gap-2 text-sm font-medium text-slate-600">
                        <input v-model="questionForm.is_required" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" />
                        {{ copy.required }}
                      </label>
                      <div class="mt-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-900/5">
                        <div class="flex items-center justify-between gap-3">
                          <div class="min-w-0">
                            <div class="text-sm font-medium text-slate-700">{{ copy.mediaJsonLabel }}</div>
                            <div class="mt-0.5 text-xs text-slate-400">{{ copy.mediaJsonHint }}</div>
                          </div>
                          <button type="button" class="ui-btn ui-btn-secondary" @click="openMediaConfig">
                            {{ copy.configureMediaJson }}
                          </button>
                        </div>
                      </div>
                    </form>
                  </section>

                  <section v-if="showQuestionOptionsSection" class="rounded-lg ring-1 ring-slate-900/5">
                    <div class="border-b border-slate-100 px-4 py-4">
                      <h3 class="text-[15px] font-semibold text-ink">{{ copy.optionsTitle }}</h3>
                      <p class="mt-0.5 text-xs text-slate-400">{{ selectedQuestionId ? copy.optionsSelectedHint : copy.optionsNeedQuestionHint }}</p>
                    </div>
                    <div v-if="optionsLoading" class="flex items-center justify-center gap-2 px-4 py-10 text-center text-sm text-slate-400">
                      <Loader2 class="h-4 w-4 animate-spin text-accent-500" />
                      {{ copy.loading }}
                    </div>
                    <div v-else-if="!options.length" class="ui-empty">
                      <div class="ui-empty-icon"><ListChecks class="h-5 w-5" /></div>
                      <p class="text-sm font-medium text-slate-600">{{ copy.emptyOptions }}</p>
                    </div>
                    <div v-else class="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                      <div v-for="option in options" :key="optionId(option)" class="flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-150" :class="optionId(option) === editingOptionId ? 'bg-accent-50/60' : ''">
                        <button v-if="canEditCourseContent && questionDialogMode !== 'detail'" class="flex-1 text-left" type="button" @click="editOption(option)">
                          <div class="text-sm font-medium text-ink">{{ optionTitle(option) }}</div>
                          <div class="tnum mt-0.5 text-xs" :class="option.is_correct ? 'text-accent-700' : 'text-slate-400'">
                            {{ option.is_correct ? copy.correctAnswer : copy.normalOption }} - {{ copy.sortMeta(option.sort_order || 0) }}
                          </div>
                        </button>
                        <div v-else class="flex-1">
                          <div class="text-sm font-medium text-ink">{{ optionTitle(option) }}</div>
                          <div class="tnum mt-0.5 text-xs" :class="option.is_correct ? 'text-accent-700' : 'text-slate-400'">
                            {{ option.is_correct ? copy.correctAnswer : copy.normalOption }} - {{ copy.sortMeta(option.sort_order || 0) }}
                          </div>
                        </div>
                        <button v-if="canEditCourseContent && quizDialogMode !== 'detail' && questionDialogMode !== 'detail'" class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-red-50 hover:text-red-600" type="button" :aria-label="copy.delete" :title="copy.delete" @click="deleteOption(option)">
                          <Trash2 class="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <form v-if="canEditCourseContent && quizDialogMode !== 'detail' && questionDialogMode !== 'detail'" id="lms-option-form" class="border-t border-slate-100 p-4" @submit.prevent="saveOption">
                      <div class="flex items-center justify-between gap-3">
                        <h4 class="text-[15px] font-semibold text-ink">{{ editingOptionId ? copy.editOption : copy.createOption }}</h4>
                        <button class="ui-btn ui-btn-secondary" :disabled="!selectedQuestionId || savingOption || savingQuestion" type="button" @click="newOption">
                          <Plus class="h-4 w-4" />
                          {{ copy.newOption }}
                        </button>
                      </div>
                      <input v-model="optionForm.option_text" class="ui-input mt-3" :placeholder="copy.optionTextPlaceholder" />
                      <div class="mt-3 flex items-center gap-3">
                        <label class="grid flex-1 gap-1.5">
                          <span class="ui-label">{{ copy.sort }}</span>
                          <input v-model="optionForm.sort_order" class="ui-input tnum" :placeholder="copy.sort" type="number" />
                        </label>
                        <label class="inline-flex h-9 shrink-0 items-center gap-2 self-end rounded-lg bg-slate-50 px-3.5 text-sm font-medium text-slate-600 ring-1 ring-slate-200 ring-inset">
                          <input v-model="optionForm.is_correct" class="h-4 w-4 shrink-0 accent-accent-600" type="checkbox" />
                          {{ copy.correctAnswer }}
                        </label>
                      </div>
                      <div class="mt-3 flex justify-end">
                        <button class="ui-btn ui-btn-primary w-full sm:w-auto" :disabled="!selectedQuestionId || savingOption || savingQuestion" type="submit">
                          <Loader2 v-if="savingOption" class="h-4 w-4 animate-spin" />
                          <Save v-else class="h-4 w-4" />
                          {{ savingOption ? copy.saving : copy.saveCurrentOption }}
                        </button>
                      </div>
                    </form>
                    <div v-if="selectedQuestion" class="border-t border-slate-100 p-4">
                      <h4 class="text-[15px] font-semibold text-ink">{{ copy.quizReadonlyFields }}</h4>
                      <div class="mt-3 max-h-72 space-y-3 overflow-y-auto pr-1">
                        <ReadonlyField v-for="entry in questionRecordEntries(selectedQuestion)" :key="`question-dialog-${entry.key}`" :label="entry.label" :text="entry.value" />
                      </div>
                    </div>
                  </section>
                </div>
                <div v-if="canEditCourseContent && quizDialogMode !== 'detail' && questionDialogMode !== 'detail'" class="ui-modal-foot flex-col sm:flex-row">
                  <button class="ui-btn ui-btn-primary w-full sm:w-auto" :disabled="!selectedQuizId || savingQuestion || savingOption" type="button" @click="saveQuestionWithCurrentOption">
                    {{ savingQuestion || savingOption ? copy.saving : questionSaveButtonLabel }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </Transition>
      </Teleport>
      </template>

      <div class="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-slate-200/70 bg-white/90 px-4 backdrop-blur md:-mx-6 md:px-6">
        <div class="flex items-center gap-2 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <button class="ui-btn ui-btn-primary" type="button" :disabled="savingCourse" @click="saveCourse">
            <Loader2 v-if="savingCourse" class="h-4 w-4 animate-spin" />
            <Save v-else class="h-4 w-4" />
            {{ savingCourse ? copy.saving : copy.saveCourse }}
          </button>
          <button v-if="canPublishSelectedCourse" class="ui-btn ui-btn-secondary" type="button" :disabled="!selectedCourseId || publishing || savingCourse" @click="publishCourse">
            <Loader2 v-if="publishing" class="h-4 w-4 animate-spin" />
            {{ publishing ? copy.publishing : copy.publishCourse }}
          </button>
          <span v-if="courseFormDirty" class="hidden text-xs text-amber-600 sm:inline">{{ t.common.unsaved }}</span>
          <button v-if="canDeleteSelectedCourse" class="ui-btn ui-btn-danger ml-auto" type="button" :disabled="!selectedCourseId || deletingCourse" @click="deleteCourse">
            <Trash2 class="h-4 w-4" />
            {{ copy.deleteCourse }}
          </button>
        </div>
      </div>
    </div>
    </Transition>

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="importOpen" class="ui-modal-mask" @click.self="importOpen = false">
          <Transition name="pop" appear>
            <div class="ui-modal-panel max-w-3xl" role="dialog" aria-modal="true">
              <div class="ui-modal-head">
                <h2 class="min-w-0 truncate text-[15px] font-semibold text-ink">{{ copy.importTitle }}</h2>
                <button class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="importOpen = false">
                  <X class="h-4 w-4" />
                </button>
              </div>
              <div class="ui-modal-body">
                <div class="grid gap-4 sm:grid-cols-2">
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.importType }}</span>
                    <select v-model="importScope" class="ui-input">
                      <option value="course">{{ copy.importCourse }}</option>
                      <option value="quiz">{{ copy.importChapterQuiz }}</option>
                    </select>
                  </label>
                  <label class="grid gap-1.5">
                    <span class="ui-label">{{ copy.categoryTips }}</span>
                    <input v-model="importCategoryTips" class="ui-input" :placeholder="copy.importCategoryPlaceholder" />
                  </label>
                </div>
                <label class="mt-4 grid gap-1.5">
                  <span class="ui-label">{{ copy.jsonFile }}</span>
                  <input class="ui-input py-1.5" type="file" accept=".json,application/json" @change="loadImportFile" />
                </label>
                <textarea v-model="importJson" class="ui-textarea mt-4 min-h-64 font-mono text-xs leading-5 md:min-h-80" :placeholder="copy.pasteJsonPlaceholder" />
              </div>
              <div class="ui-modal-foot">
                <button class="ui-btn ui-btn-primary" :disabled="importing" type="button" @click="importLmsJson">
                  <Loader2 v-if="importing" class="h-4 w-4 animate-spin" />
                  <UploadCloud v-else class="h-4 w-4" />
                  {{ importing ? copy.importing : copy.startImport }}
                </button>
              </div>
            </div>
          </Transition>
        </div>
      </Transition>
    </Teleport>
    </div>
  </main>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="advancedMediaDialogOpen" class="ui-modal-mask z-[70]" role="dialog" aria-modal="true">
        <Transition name="pop" appear>
          <div class="ui-modal-panel max-w-2xl">
            <div class="ui-modal-head">
              <h2 class="text-[15px] font-semibold text-ink">{{ copy.mediaJsonLabel }}</h2>
              <button class="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700" type="button" :aria-label="copy.close" @click="advancedMediaDialogOpen = false">
                <X class="h-4 w-4" />
              </button>
            </div>
            <div class="ui-modal-body bg-slate-50">
              <div v-if="!parsedMediaItems.length" class="ui-empty">
                <div class="ui-empty-icon"><FileText class="h-5 w-5" /></div>
                <p class="text-xs text-slate-400">{{ copy.mediaJsonHint }}</p>
              </div>
              <div class="grid gap-3">
                <div v-for="(item, index) in parsedMediaItems" :key="index" class="flex items-start gap-2 rounded-lg bg-white p-3 ring-1 ring-slate-900/5">
                  <label class="grid w-32 shrink-0 gap-1.5">
                    <span class="ui-label">{{ copy.mediaType }}</span>
                    <select v-model="item.type" class="ui-input">
                      <option value="image">Image (图片)</option>
                      <option value="video">Video (视频)</option>
                    </select>
                  </label>
                  <label class="grid min-w-0 flex-1 gap-1.5">
                    <span class="ui-label">{{ copy.mediaUrl }}</span>
                    <input v-model="item.url" class="ui-input" placeholder="https://" />
                  </label>
                  <button type="button" class="mt-6 inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 transition-colors duration-150 hover:bg-red-50" @click="parsedMediaItems.splice(index, 1)" :title="copy.deleteMedia">
                    <Trash2 class="h-4 w-4" />
                  </button>
                </div>
              </div>
              <button type="button" @click="addMediaItem" class="mt-4 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white text-sm font-medium text-slate-500 transition-colors duration-150 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-700">
                <Plus class="h-4 w-4" />
                {{ copy.addMedia }}
              </button>
            </div>
            <div class="ui-modal-foot">
              <button class="ui-btn ui-btn-secondary" type="button" @click="advancedMediaDialogOpen = false">{{ copy.cancelConfig }}</button>
              <button class="ui-btn ui-btn-primary" type="button" @click="saveMediaConfig">{{ copy.confirmConfig }}</button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

