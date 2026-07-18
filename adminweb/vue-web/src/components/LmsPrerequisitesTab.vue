<script setup lang="ts">
import { ListChecks, Loader2, Plus, Trash2 } from "lucide-vue-next"
import { computed, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import { apiClient } from "@/lib/apiClient"
import { apiErrorMessage } from "@/lib/apiErrorMessage"
import type { JsonRecord } from "@/lib/display"

const props = defineProps<{
  targetEntityType: 1 | 2 | 3 // 1: LESSON, 2: QUIZ, 3: CHAPTER
  targetEntityId: string
  course: JsonRecord | null // The CompleteCourse
  copy: any
}>()

const loading = ref(false)
const prerequisites = ref<JsonRecord[]>([])

const adding = ref(false)
const formRequiredEntity = ref("")
const formRequiredResult = ref<number>(1)

// Flatten all available entities from the course tree
const availableEntities = computed(() => {
  if (!props.course) return []

  const entities: { id: string; type: number; title: string; result: number }[] = []

  const chapters = (props.course.chapters || []) as any[]
  chapters.forEach((chapterDetail: any) => {
    const chapter = chapterDetail.chapter
    const chapterIdStr = String(chapter?.chapter_id || chapter?.chapter_ulid || "")
    if (chapter && chapterIdStr !== props.targetEntityId) {
      entities.push({
        id: chapterIdStr,
        type: 3, // CHAPTER
        title: `[${props.copy.chapter || '章节'}] ${chapter.title}`,
        result: 1 // COMPLETED
      })
    }

    const lessons = (chapterDetail.lessons || []) as any[]
    lessons.forEach((lessonDetail: any) => {
      const lesson = lessonDetail.lesson
      const lessonIdStr = String(lesson?.lesson_id || lesson?.lesson_ulid || "")
      if (lesson && lessonIdStr !== props.targetEntityId) {
        entities.push({
          id: lessonIdStr,
          type: 1, // LESSON
          title: `[${props.copy.lesson || '课时'}] ${lesson.title}`,
          result: 1 // COMPLETED
        })
      }

      const quizzes = (lessonDetail.quizzes || []) as any[]
      quizzes.forEach((quizDetail: any) => {
        const quiz = quizDetail.quiz
        const quizIdStr = String(quiz?.quiz_id || quiz?.quiz_ulid || "")
        if (quiz && quizIdStr !== props.targetEntityId) {
          entities.push({
            id: quizIdStr,
            type: 2, // QUIZ
            title: `[${props.copy.quiz || '测验'}] ${quiz.title}`,
            result: 2 // PASSED
          })
        }
      })
    })

    const chapterQuizzes = (chapterDetail.quizzes || []) as any[]
    chapterQuizzes.forEach((quizDetail: any) => {
      const quiz = quizDetail.quiz
      const quizIdStr = String(quiz?.quiz_id || quiz?.quiz_ulid || "")
      if (quiz && quizIdStr !== props.targetEntityId) {
        entities.push({
          id: quizIdStr,
          type: 2, // QUIZ
          title: `[${props.copy.quiz || '测验'}] ${quiz.title}`,
          result: 2 // PASSED
        })
      }
    })
  })

  const courseQuizzes = (props.course.quizzes || []) as any[]
  courseQuizzes.forEach((quizDetail: any) => {
    const quiz = quizDetail.quiz
    const quizIdStr = String(quiz?.quiz_id || quiz?.quiz_ulid || "")
    if (quiz && quizIdStr !== props.targetEntityId) {
      entities.push({
        id: quizIdStr,
        type: 2, // QUIZ
        title: `[${props.copy.quiz || '测验'}] ${quiz.title}`,
        result: 2 // PASSED
      })
    }
  })

  return entities
})

const selectedEntityType = computed(() => {
  const entity = availableEntities.value.find(e => e.id === formRequiredEntity.value)
  return entity ? entity.type : 0
})

watch(formRequiredEntity, () => {
  const entity = availableEntities.value.find(e => e.id === formRequiredEntity.value)
  if (entity) {
    formRequiredResult.value = entity.type === 2 ? 2 : 1
  }
})

async function loadPrerequisites() {
  if (!props.targetEntityId) return

  loading.value = true
  try {
    const res = await apiClient<any>(`/api/lms/prerequisites?target_entity_type=${props.targetEntityType}&target_entity_id=${props.targetEntityId}`, {
      method: 'GET'
    })
    prerequisites.value = res?.prerequisites || []
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, props.copy.loadFailed || 'Load failed'))
  } finally {
    loading.value = false
  }
}

async function addPrerequisite() {
  if (!formRequiredEntity.value) return

  const entity = availableEntities.value.find(e => e.id === formRequiredEntity.value)
  if (!entity) return

  adding.value = true
  try {
    await apiClient("/api/lms/prerequisites", {
      method: "POST",
      body: JSON.stringify({
        required_entity_type: entity.type,
        required_entity_ulid: entity.id,
        required_result: formRequiredResult.value,
        target_entity_type: props.targetEntityType,
        target_entity_ulid: props.targetEntityId
      })
    })
    toast.success(props.copy.addSuccess || 'Added successfully')
    formRequiredEntity.value = ""
    await loadPrerequisites()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, props.copy.addFailed || 'Add failed'))
  } finally {
    adding.value = false
  }
}

async function deletePrerequisite(prerequisite: JsonRecord) {
  if (!confirm(props.copy.deleteConfirm || 'Are you sure?')) return

  try {
    const pId = prerequisite.prerequisite_id || prerequisite.prerequisite_ulid
    const version = prerequisite.version || 1
    await apiClient(`/api/lms/prerequisites/${pId}?version=${version}`, { method: "DELETE" })
    toast.success(props.copy.deleteSuccess || 'Deleted successfully')
    await loadPrerequisites()
  } catch (err) {
    console.error(err)
    toast.error(apiErrorMessage(err, props.copy.deleteFailed || 'Delete failed'))
  }
}

function entityName(id: string) {
  const entity = availableEntities.value.find(e => e.id === id)
  return entity ? entity.title : id
}

watch(() => props.targetEntityId, (newId) => {
  if (newId) {
    loadPrerequisites()
  } else {
    prerequisites.value = []
  }
})

onMounted(() => {
  loadPrerequisites()
})
</script>

<template>
  <div class="space-y-6 rounded-[14px] border border-edge p-4 md:p-5">
    <div>
      <h3 class="text-base font-semibold text-ink">{{ copy.prerequisites || '前置条件' }}</h3>
      <p class="mt-1 text-sm text-slate-500">{{ copy.prerequisitesDesc || '添加必须完成的课时或测验' }}</p>
    </div>

    <div v-if="loading" class="space-y-3">
      <div class="skeleton h-12 w-full" />
      <div class="skeleton h-12 w-4/5" />
    </div>
    <div v-else>
      <div v-if="prerequisites.length === 0" class="ui-empty">
        <div class="ui-empty-icon">
          <ListChecks class="h-6 w-6" />
        </div>
        <p class="ui-empty-title">{{ copy.noPrerequisites || '尚未添加前置条件' }}</p>
      </div>
      <div v-else class="divide-y divide-hairline overflow-hidden rounded-[14px] border border-edge">
        <div v-for="item in prerequisites" :key="String(item.prerequisite_id || item.prerequisite_ulid)" class="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-brass-50/40">
          <div class="min-w-0">
            <div class="break-words text-sm font-medium text-ink">{{ entityName(String(item.required_entity_id || item.required_entity_ulid)) }}</div>
            <div class="mt-0.5 text-xs text-slate-400">
              {{ item.required_result === 2 || item.required_result === 'PREREQUISITE_RESULT_PASSED' ? (copy.mustPass || '必须通过') : (copy.mustComplete || '必须完成') }}
            </div>
          </div>
          <button class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-danger-50 hover:text-danger-600" type="button" :aria-label="copy.delete" @click="deletePrerequisite(item)">
            <Trash2 class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>

    <form class="flex flex-wrap items-end gap-3 border-t border-hairline pt-5" @submit.prevent="addPrerequisite">
      <label class="grid min-w-[200px] flex-1 gap-1.5">
        <span class="ui-label">{{ copy.requireEntity || '要求完成项' }}</span>
        <select v-model="formRequiredEntity" class="ui-input" required>
          <option value="" disabled>{{ copy.selectRequireEntity || '请选择一个课时/章节/测验' }}</option>
          <option v-for="entity in availableEntities" :key="entity.id" :value="entity.id">
            {{ entity.title }}
          </option>
        </select>
      </label>
      <label v-if="selectedEntityType === 2" class="grid w-[150px] gap-1.5">
        <span class="ui-label">{{ copy.requireStandard || '要求标准' }}</span>
        <select v-model="formRequiredResult" class="ui-input" required>
          <option :value="2">{{ copy.mustPass || '必须通过' }}</option>
          <option :value="1">{{ copy.mustComplete || '必须完成' }}</option>
        </select>
      </label>
      <button class="ui-btn ui-btn-primary" type="submit" :disabled="!formRequiredEntity || adding">
        <Loader2 v-if="adding" class="h-4 w-4 animate-spin" />
        <Plus v-else class="h-4 w-4" />
        {{ copy.add || '添加' }}
      </button>
    </form>
  </div>
</template>
