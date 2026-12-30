<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useData } from '@/stores/data'
import { useSettings } from '@/stores/settings'
import { useLongPress, useReorder } from '@/lib/reorderAnim'
import type { SeriesRow } from '@/lib/seriesList'
import { GripVertical } from '@/lib/uiIcons'
import RatingBadge from '@/components/RatingBadge.vue'
import WorkCover from '@/components/WorkCover.vue'

/**
 * Series as a list or as covers (the first work's); a tap opens the series. The rows come already filtered and ordered.
 * Pressing and holding a row asks for the order to be edited: while `editing`, the rows carry a grip (or can be dragged directly in grid mode),
 * and every new order is reported; saving it is up to the page.
 */
const props = defineProps<{ rows: SeriesRow[]; searching?: boolean; editing?: boolean; sortable?: boolean; emptyText?: string }>()
const emit = defineEmits<{ edit: []; order: [string[]] }>()
const data = useData()
const settings = useSettings()
const grid = computed(() => settings.s.seriesListView === 'grid')

// ---- press and hold: edit the order ----
const { press: holdPress, swallowClick } = useLongPress(500, 8)
function press(e: PointerEvent) {
  if (props.editing || props.sortable === false) return
  holdPress(e, () => emit('edit'))
}

// ---- drag to reorder (editing only, both list grip and grid covers) ----
const work = ref<SeriesRow[] | null>(null)
watch(
  () => props.editing,
  (on) => (work.value = on ? [...props.rows] : null),
  { immediate: true },
)
const source = computed(() => (props.editing ? (work.value ?? props.rows) : props.rows))
const box = ref<HTMLElement>()
const { shown, dragging, start } = useReorder(box, source, {
  idOf: (r) => r.id,
  layout: () => (grid.value ? 'grid' : 'list'),
  commit: (next) => {
    work.value = next
    emit(
      'order',
      next.map((r) => r.id),
    )
  },
})

function gridDown(e: PointerEvent, id: string) {
  if (!props.editing) return press(e)
  start(e, id, e.currentTarget as HTMLElement)
}
</script>

<template>
  <p v-if="data.ready && !rows.length" class="empty-state [--empty-top:20rem]">{{ searching ? '沒有符合的系列' : (emptyText ?? '這個類型還沒有系列') }}</p>
  <!-- covers: while editing, a series is picked up anywhere and follows the finger while the others slide out of the way -->
  <TransitionGroup
    v-else-if="grid"
    ref="box"
    tag="ul"
    :name="dragging ? 'reorder' : 'none'"
    class="relative grid grid-cols-3 gap-x-3 gap-y-4"
    @contextmenu.prevent
  >
    <li
      v-for="r in shown"
      :key="r.id"
      class="select-none [-webkit-touch-callout:none]"
      :class="[editing && 'cursor-grab touch-none', dragging === r.id && 'relative z-10 transition-none! [&>a]:!scale-105 [&_.lift]:!shadow-xl']"
      @pointerdown="gridDown($event, r.id)"
      @click.capture="swallowClick"
    >
      <RouterLink :to="`/series/${r.id}`" draggable="false" class="block transition-[scale] duration-200" :class="editing && 'pointer-events-none'">
        <div class="lift relative rounded-xl transition-shadow duration-200" :class="r.cover && 'shadow-sm'">
          <WorkCover :src="r.cover" :title="r.name" class="aspect-[7/10] w-full" />
          <!-- how many works it holds (counted in 個, as the settings do: what a work is called differs by type): the same dark label the works' covers carry -->
          <span class="absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white backdrop-blur-sm">{{ r.count }} 個</span>
        </div>
        <p class="mt-1.5 line-clamp-2 text-xs leading-snug font-medium">{{ r.name }}</p>
        <RatingBadge v-if="r.rating != null" :value="r.rating" class="mt-0.5 text-xs" />
      </RouterLink>
    </li>
  </TransitionGroup>
  <TransitionGroup v-else ref="box" tag="ul" :name="dragging ? 'reorder' : 'none'" class="relative space-y-2" @contextmenu.prevent>
    <li
      v-for="r in shown"
      :key="r.id"
      class="relative select-none [-webkit-touch-callout:none]"
      :class="dragging === r.id && 'z-10 transition-none! [&>a]:!bg-surface [&>a]:!shadow-lg'"
      @pointerdown="press"
      @click.capture="swallowClick"
    >
      <RouterLink :to="`/series/${r.id}`" draggable="false" class="card flex h-16 items-center gap-3 overflow-hidden pl-3 transition-[scale,box-shadow] duration-200" :class="editing ? 'pointer-events-none pr-12' : 'pr-3'">
        <WorkCover :src="r.cover" :title="r.name" :icon-size="13" :thumb="31" class="h-11 w-[31px] shrink-0" />
        <p class="min-w-0 flex-1 truncate text-sm font-medium">{{ r.name }}<span class="ml-2 text-xs font-normal text-muted">{{ r.count }}</span></p>
        <RatingBadge v-if="r.rating != null" :value="r.rating" class="shrink-0 text-xs leading-none" />
      </RouterLink>
      <span v-if="editing" class="circle-btn absolute top-1/2 right-1 -translate-y-1/2 cursor-grab touch-none text-muted select-none active:cursor-grabbing" aria-label="拖動調整順序" role="button" @pointerdown.stop.prevent="start($event, r.id)"><GripVertical :size="18" /></span>
    </li>
  </TransitionGroup>
</template>
