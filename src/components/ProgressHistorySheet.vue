<script setup lang="ts">
import { formatDateTime } from '@/lib/date'
import { progressChangeDiff, progressValueText, type ProgressChangeGroup } from '@/lib/progressChanges'
import { Trash2 } from '@/lib/uiIcons'
import BottomSheet from './BottomSheet.vue'

defineProps<{ changes: ProgressChangeGroup[]; multiRound?: boolean }>()
const emit = defineEmits<{ remove: [group: ProgressChangeGroup]; clear: [] }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <BottomSheet v-model="open" title="修改紀錄" hint="保留最近 1 年，可單筆或全部刪除">
    <ul v-if="changes.length" class="space-y-2">
      <li v-for="c in changes" :key="c.key" class="card flex items-center gap-3 py-3 pr-2">
        <div class="min-w-0 flex-1">
          <p class="text-xs text-muted">{{ formatDateTime(c.at) }}</p>
          <p class="mt-1 flex flex-wrap items-baseline gap-x-1 text-sm">
            <span v-if="multiRound || c.round > 1" class="self-center rounded-full bg-primary-soft px-2 py-0.5 text-xs mr-1 font-semibold text-primary-strong">{{ c.round }} 刷</span>
            <span class="text-muted">{{ progressValueText(c.before, c.unit) }}</span>
            <span class="text-muted" aria-hidden="true">→</span>
            <span class="font-semibold">{{ progressValueText(c.after, c.unit) }}</span>
            <span v-if="progressChangeDiff(c)" class="text-xs text-muted">{{ progressChangeDiff(c) }}</span>
          </p>
        </div>
        <button class="icon-btn border-0 bg-transparent text-muted" aria-label="刪除這筆修改紀錄" title="刪除" @click="emit('remove', c)">
          <Trash2 :size="17" />
        </button>
      </li>
    </ul>
    <div v-else class="py-10 text-center">
      <p class="text-sm font-semibold text-muted">還沒有修改紀錄</p>
      <p class="mt-1.5 text-xs leading-5 text-muted">調整進度時，會自動記下修改時間與前後進度</p>
    </div>
    <template v-if="changes.length" #footer>
      <button class="btn btn-ghost w-full text-danger" @click="emit('clear')"><Trash2 :size="16" />清除全部</button>
    </template>
  </BottomSheet>
</template>
