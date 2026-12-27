<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { defaultSourcesFor, SOURCE_LIST, sourcesFor, suitableSourcesFor, type SourceId } from '@/lib/search'
import { workTypes } from '@/lib/meta'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { GripVertical, RotateCcw } from '@/lib/uiIcons'
import PageHeader from '@/components/PageHeader.vue'
import ToggleSwitch from '@/components/ToggleSwitch.vue'
import { useReorder } from '@/lib/reorderAnim'

const route = useRoute()
const window = globalThis.window
const settings = useSettings()
const ui = useUi()
/** every kind of work keeps its own on/off and order; manga, novel and book just offer the same sources */
const types = computed(() => workTypes())
const tabFor = (t: unknown) =>
  typeof t === 'string' ? types.value.find((x) => x.value === t)?.value : undefined
/** the kind of work whose sources are being set: comes from ?type= when opened from the search sheet */
const cur = ref<string>(tabFor(route.query.type) ?? types.value[0]?.value ?? 'anime')
watch(
  () => route.query.type,
  (t) => {
    const v = tabFor(t)
    if (v) cur.value = v
  },
)

const mine = () => settings.s.sourcesByType as Record<string, SourceId[]>
/** this type's sources that are on, in its order */
const on = computed(() => sourcesFor(cur.value, mine()))
/** rows are reused between tabs, so skip the toggle animation for the one frame the new state lands on */
const switching = ref(false)
let switchFrame = 0
watch(cur, () => {
  switching.value = true
  cancelAnimationFrame(switchFrame)
  requestAnimationFrame(() => {
    switchFrame = requestAnimationFrame(() => (switching.value = false))
  })
})
const info = (id: SourceId) => SOURCE_LIST.find((s) => s.id === id)!

function defaultAllOrder(type: string): SourceId[] {
  const suitable = suitableSourcesFor(type)
  const defs = defaultSourcesFor(type).filter((id) => suitable.includes(id))
  return [...defs, ...suitable.filter((id) => !defs.includes(id))]
}

const allOrder = computed<SourceId[]>(() => {
  const suitable = suitableSourcesFor(cur.value)
  const saved = (settings.s.sourceOrderByType[cur.value] ?? []) as SourceId[]
  const base = saved.length
    ? saved.filter((id) => suitable.includes(id))
    : [...on.value, ...suitable.filter((id) => !on.value.includes(id))]
  return [...base, ...suitable.filter((id) => !base.includes(id))]
})

/** every source, whether on or off, can be dragged to reorder */
const sourceRows = ref<HTMLElement>()
const { shown: orderedAll, dragging, start: startDrag } = useReorder(sourceRows, allOrder, { idOf: (id) => id, commit: saveOrder })
const rows = computed(() => orderedAll.value.map((id) => ({ ...info(id), on: on.value.includes(id) })))
const isDefault = (type: string) =>
  (!settings.s.sourcesByType[type] || settings.s.sourcesByType[type]!.join() === defaultSourcesFor(type).join()) &&
  (!settings.s.sourceOrderByType[type] || settings.s.sourceOrderByType[type]!.join() === defaultAllOrder(type).join())
const curChanged = computed(() => !isDefault(cur.value))

function saveOrder(list: SourceId[]): void {
  const key = cur.value
  settings.s.sourceOrderByType = { ...settings.s.sourceOrderByType, [key]: list }
  settings.s.sourcesByType = { ...settings.s.sourcesByType, [key]: list.filter((id) => on.value.includes(id)) }
}
function toggle(id: SourceId, v: boolean) {
  const key = cur.value
  const order = allOrder.value
  const nextOn = order.filter((x) => (x === id ? v : on.value.includes(x)))
  // remember the full order before `on` changes, otherwise an unset order would fall back to [on…, off…] and move the toggled row
  if (!settings.s.sourceOrderByType[key])
    settings.s.sourceOrderByType = { ...settings.s.sourceOrderByType, [key]: order }
  settings.s.sourcesByType = { ...settings.s.sourcesByType, [key]: nextOn }
}
async function reset() {
  const label = types.value.find((t) => t.value === cur.value)?.label ?? cur.value
  if (!(await ui.confirm(`還原「${label}」的預設來源與順序？`, { confirmText: '還原' }))) return
  const key = cur.value
  const nextSources = { ...settings.s.sourcesByType }
  const nextOrder = { ...settings.s.sourceOrderByType }
  delete nextSources[key]
  delete nextOrder[key]
  settings.s.sourcesByType = nextSources
  settings.s.sourceOrderByType = nextOrder
  ui.toast('已還原預設', 'success')
}
</script>

<template>
  <PageHeader title="搜尋來源" :back="window.history.state?.back ? undefined : '/settings'">
    <template #right><button class="circle-btn disabled:opacity-30" :disabled="!curChanged" aria-label="還原預設" @click="reset"><RotateCcw :size="20" /></button></template>
  </PageHeader>
  <div v-drag-scroll class="scrollbar-none -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 py-1">
    <button v-for="t in types" :key="t.value" class="chip shrink-0" :class="cur === t.value && 'chip-on'" @click="cur = t.value">{{ t.label }}</button>
  </div>
  <p v-if="!on.length" class="-mt-1 mb-3 px-1 text-xs text-danger">這個類型沒有開啟任何來源，搜尋不會有結果。</p>

  <TransitionGroup ref="sourceRows" tag="ul" :name="dragging ? 'reorder' : 'none'" :css="!!dragging" class="card inset-divide relative mb-3 p-0">
    <li v-for="r in rows" :key="r.id" class="relative flex items-center gap-2 px-5 py-3 transition-shadow" :class="dragging === r.id && 'z-10 rounded-xl bg-surface shadow-lg transition-none!'">
      <div class="min-w-0 flex-1" :class="!r.on && 'opacity-50'">
        <p>{{ r.label }}</p>
        <p class="mt-0.5 text-xs text-muted">{{ r.hint }}</p>
      </div>
      <span class="icon-btn cursor-grab touch-none border-0 bg-transparent text-muted select-none active:cursor-grabbing" aria-label="拖動調整順序" role="button" @pointerdown.prevent="startDrag($event, r.id)"><GripVertical :size="18" /></span>
      <ToggleSwitch class="ml-2" :model-value="r.on" :label="r.label" :instant="switching" @update:model-value="toggle(r.id, $event)" />
    </li>
  </TransitionGroup>
</template>
