<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatHour } from '@/lib/date'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { usePush } from '@/stores/push'
import { ChevronRight } from '@/lib/uiIcons'
import PageHeader from '@/components/PageHeader.vue'
import PickSheet from '@/components/PickSheet.vue'
import TimePickerSheet from '@/components/TimePickerSheet.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'

const settings = useSettings()
const ui = useUi()
const push = usePush()
const timeOpen = ref(false)
const hasWorker = computed(() => !!settings.workerUrl())
const remindDisabled = computed(() => !settings.s.remindEnabled || !hasWorker.value || push.busy)
async function toggleRemind(on: boolean) {
  try {
    if (on) await push.enable()
    else await push.disable()
  } catch (e) {
    ui.toast((e as Error).message, 'error')
  }
}
async function testPush() {
  try {
    await push.test()
    ui.toast('已送出，稍等幾秒', 'success')
  } catch (e) {
    ui.toast((e as Error).message, 'error')
  }
}

const hourItems = Array.from({ length: 13 }, (_, h) => ({
  value: h,
  label: h === 4 ? '04:00（預設）' : formatHour(h),
}))
const rolloverOpen = ref(false)
const rolloverLabel = computed(
  () =>
    hourItems.find((i) => i.value === settings.s.rolloverHour)?.label ??
    formatHour(settings.s.rolloverHour),
)
function setHour(h: number) {
  if (h === settings.s.rolloverHour) return
  settings.s.rolloverHour = h
  ui.toast('已更新換日時間', 'success')
}
</script>

<template>
  <PageHeader title="每日提醒／換日時間" back="/settings" />
  <h2 class="section-title">每日提醒</h2>
  <p v-if="!push.supported" class="-mt-1 mb-3 px-1 text-xs text-muted">
    這個瀏覽器不支援推播（iPhone 需先「加入主畫面」再從主畫面開啟）。
  </p>
  <p v-else-if="!hasWorker" class="-mt-1 mb-3 px-1 text-xs text-muted">
    要先到「同步與服務」設定 Worker 網址，才能開啟提醒。
  </p>
  <div v-if="push.supported" class="card mb-5 space-y-2 px-4 py-3">
    <div class="flex min-h-9 items-center justify-between">
      <span>開啟提醒</span
      ><ToggleSwitch
        :model-value="settings.s.remindEnabled"
        :disabled="push.busy || !hasWorker"
        @update:model-value="toggleRemind"
      />
    </div>
    <button
      class="flex w-full items-center justify-between py-2 disabled:opacity-40"
      :disabled="remindDisabled"
      @click="timeOpen = true"
    >
      <span>提醒時間</span>
      <span class="flex items-center gap-1 text-ink">
        {{ settings.s.remindTime }}
        <ChevronRight :size="16" class="shrink-0 text-muted" />
      </span>
    </button>
    <button
      class="py-1.5 text-sm text-primary disabled:opacity-40"
      :disabled="remindDisabled"
      @click="testPush"
    >
      傳一則測試通知
    </button>
    <p v-if="push.error" class="text-xs text-danger">{{ push.error }}</p>
  </div>
  <TimePickerSheet v-model:open="timeOpen" v-model="settings.s.remindTime" title="提醒時間" />
  <h2 class="section-title">換日時間</h2>
  <p class="-mt-1 mb-3 px-1 text-xs text-muted">這個時間之前記的進度，會算在前一天。</p>
  <div class="card mb-5 px-4 py-3">
    <button class="flex w-full items-center justify-between py-2" @click="rolloverOpen = true">
      <span>換日時間</span>
      <span class="flex items-center gap-1 text-ink">
        {{ rolloverLabel }}
        <ChevronRight :size="16" class="shrink-0 text-muted" />
      </span>
    </button>
  </div>
  <PickSheet
    v-model:open="rolloverOpen"
    :model-value="settings.s.rolloverHour"
    title="換日時間"
    :items="hourItems"
    @pick="setHour"
  />
</template>
