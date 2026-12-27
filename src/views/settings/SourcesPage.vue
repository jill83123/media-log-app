<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { defaultSourcesFor, SOURCE_LIST, sourceGroup, sourcesFor, suitableSourcesFor, type SourceId } from '@/lib/search'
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
/** every kind of work has its own tab; manga, novel and book are listed separately but share the same sources */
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
const defaults = computed(() => defaultSourcesFor(cur.value))
const info = (id: SourceId) => SOURCE_LIST.find((s) => s.id === id)!

function defaultAllOrder(type: string): SourceId[] {
  const suitable = suitableSourcesFor(type)
  const defs = defaultSourcesFor(type).filter((id) => suitable.includes(id))
  return [...defs, ...suitable.filter((id) => !defs.includes(id))]
}

const allOrder = computed<SourceId[]>(() => {
  const suitable = suitableSourcesFor(cur.value)
  const saved = (settings.s.sourceOrderByType[sourceGroup(cur.value)] ?? []) as SourceId[]
  const base = saved.length
    ? saved.filter((id) => suitable.includes(id))
    : [...on.value, ...suitable.filter((id) => !on.value.includes(id))]
  return [...base, ...suitable.filter((id) => !base.includes(id))]
})

/** every source, whether on or off, can be dragged to reorder */
const sourceRows = ref<HTMLElement>()
const { shown: orderedAll, dragging, start: startDrag } = useReorder(sourceRows, allOrder, { idOf: (id) => id, commit: saveOrder })
const rows = computed(() => orderedAll.value.map((id) => ({ ...info(id), on: on.value.includes(id) })))
const isDefault = (type: string) => {
  const key = sourceGroup(type)
  return (
    (!settings.s.sourcesByType[key] || settings.s.sourcesByType[key]!.join() === defaultSourcesFor(type).join()) &&
    (!settings.s.sourceOrderByType[key] || settings.s.sourceOrderByType[key]!.join() === defaultAllOrder(type).join())
  )
}
const curChanged = computed(() => !isDefault(cur.value))

function saveOrder(list: SourceId[]): void {
  const key = sourceGroup(cur.value)
  settings.s.sourceOrderByType = { ...settings.s.sourceOrderByType, [key]: list }
  settings.s.sourcesByType = { ...settings.s.sourcesByType, [key]: list.filter((id) => on.value.includes(id)) }
}
function toggle(id: SourceId, v: boolean) {
  const key = sourceGroup(cur.value)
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
  const keys = sourceGroup(cur.value) === 'book' ? ['book', 'manga', 'novel'] : [cur.value]
  const nextSources = { ...settings.s.sourcesByType }
  const nextOrder = { ...settings.s.sourceOrderByType }
  for (const k of keys) {
    delete nextSources[k]
    delete nextOrder[k]
  }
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

  <TransitionGroup ref="sourceRows" tag="ul" :name="dragging ? 'reorder' : 'none'" :css="!!dragging" class="card inset-divide relative mb-3 p-0">
    <li v-for="r in rows" :key="r.id" class="relative flex items-center gap-2 px-5 py-3 transition-shadow" :class="dragging === r.id && 'z-10 rounded-xl bg-surface shadow-lg transition-none!'">
      <div class="min-w-0 flex-1" :class="!r.on && 'opacity-50'">
        <p>{{ r.label }}<span v-if="!defaults.includes(r.id)" class="ml-1.5 text-xs text-muted">（預設關閉）</span></p>
        <p class="mt-0.5 text-xs text-muted">{{ r.hint }}</p>
      </div>
      <span class="icon-btn cursor-grab touch-none border-0 bg-transparent text-muted select-none active:cursor-grabbing" aria-label="拖動調整順序" role="button" @pointerdown.prevent="startDrag($event, r.id)"><GripVertical :size="18" /></span>
      <ToggleSwitch class="ml-2" :model-value="r.on" :label="r.label" @update:model-value="toggle(r.id, $event)" />
    </li>
  </TransitionGroup>
  <p v-if="!on.length" class="mb-5 px-1 text-xs text-danger">這個類型沒有開啟任何來源，搜尋不會有結果。</p>
</template>
