<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useData } from '@/stores/data'
import { useUi } from '@/stores/ui'
import { useSync } from '@/stores/sync'
import { createTag, put, removeTag } from '@/lib/repo'
import { useReorder } from '@/lib/reorderAnim'
import { GripVertical, Pencil, Plus } from '@/lib/uiIcons'
import PopupDialog from '@/components/PopupDialog.vue'
import PageHeader from '@/components/PageHeader.vue'

/** Add, edit, reorder and delete tags. The list follows the user's own order; a tag opens its works/series page, the grip reorders it, the pencil edits it. */
const data = useData()
const ui = useUi()
const sync = useSync()
const text = ref('')
const open = ref(false)

const rows = computed(() => data.tagsByUse.map((t) => ({ id: t.id, name: t.name, count: data.tagUse.get(t.id) ?? 0 })))
type Row = (typeof rows.value)[number]

async function add() {
  const name = text.value.trim()
  if (!name) return
  await createTag(name)
  text.value = ''
  open.value = false
}

// ---- drag the grip to reorder; every drop saves the new order ----
const box = ref<HTMLElement>()
const { shown, dragging, start } = useReorder(box, rows, {
  idOf: (r) => r.id,
  commit: async (next) => {
    for (const [i, r] of next.entries()) {
      const t = data.tags.find((x) => x.id === r.id)
      // the rows are reactive proxies, which IndexedDB cannot store: copy them into plain data first
      if (t && t.order !== i) await put('tags', { ...(JSON.parse(JSON.stringify(t)) as typeof t), order: i })
    }
  },
})
function startDrag(e: PointerEvent, id: string) {
  if (!sync.guardEdit()) return
  start(e, id)
}

const editing = ref<Row | null>(null)
const editName = ref('')
const editOpen = computed({ get: () => editing.value !== null, set: (v) => !v && (editing.value = null) })
function edit(r: Row) {
  if (!sync.guardEdit()) return
  editing.value = r
  editName.value = r.name
}
async function rename() {
  const r = editing.value
  const v = editName.value.trim()
  if (!r || !v) return
  if (v !== r.name) await put('tags', { ...data.tags.find((t) => t.id === r.id)!, name: v })
  editing.value = null
}
async function del() {
  const r = editing.value
  if (!r) return
  const msg = r.count ? `${r.count} 部作品使用中，刪除後只會移除這個標記。` : undefined
  editing.value = null
  if (!(await ui.confirm(`刪除「${r.name}」？`, { message: msg, danger: true, confirmText: '刪除' }))) return
  await removeTag(r.id)
}
</script>

<template>
  <PageHeader title="標籤" back="/settings">
    <template #right>
      <button class="inline-flex size-10 items-center justify-center text-ink transition active:scale-90" aria-label="新增標籤" @click="sync.guardEdit() && (open = true)"><Plus :size="28" :stroke-width="2" /></button>
    </template>
  </PageHeader>
  <p v-if="!rows.length" class="empty-state [--empty-top:10rem]">還沒有標籤</p>
  <TransitionGroup v-else ref="box" tag="ul" :name="dragging ? 'reorder' : 'none'" class="relative card divide-y divide-line p-0" @contextmenu.prevent>
    <li
      v-for="r in shown"
      :key="r.id"
      class="relative flex items-center gap-1 py-1 pr-2 pl-4 select-none [-webkit-touch-callout:none] first:rounded-t-2xl last:rounded-b-2xl"
      :class="dragging === r.id && 'z-10 rounded-2xl bg-surface shadow-lg transition-none!'"
    >
      <RouterLink :to="`/?tag=${r.id}`" class="absolute inset-0 rounded-[inherit] transition active:bg-surface-2" :aria-label="r.name" draggable="false" />
      <div class="pointer-events-none relative flex min-w-0 flex-1 items-center gap-2 py-2 text-left">
        <span class="truncate">{{ r.name }}</span>
        <span class="shrink-0 text-xs text-muted">{{ r.count }}</span>
      </div>
      <button class="relative inline-flex size-10 shrink-0 items-center justify-center text-ink transition active:scale-90" :aria-label="`編輯${r.name}`" title="編輯標籤" @click.stop="edit(r)"><Pencil :size="18" /></button>
      <span class="relative inline-flex size-10 shrink-0 cursor-grab touch-none items-center justify-center text-muted select-none active:cursor-grabbing" aria-label="拖動調整順序" role="button" @pointerdown.stop.prevent="startDrag($event, r.id)"><GripVertical :size="18" /></span>
    </li>
  </TransitionGroup>

  <PopupDialog v-model="open">
    <form class="card w-full max-w-[21rem] space-y-4 p-5 shadow-xl" role="dialog" aria-label="新增標籤" @submit.prevent="add">
      <h2 class="text-lg leading-snug font-bold">新增標籤</h2>
      <input v-model="text" class="input" placeholder="標籤名稱" />
      <button type="submit" class="btn btn-primary w-full disabled:opacity-40" :disabled="!text.trim()">新增</button>
    </form>
  </PopupDialog>

  <PopupDialog v-model="editOpen">
    <form class="card w-full max-w-[21rem] space-y-4 p-5 shadow-xl" role="dialog" aria-label="編輯標籤" @submit.prevent="rename">
      <h2 class="text-lg leading-snug font-bold">編輯標籤</h2>
      <input v-model="editName" class="input" placeholder="標籤名稱" />
      <div class="flex gap-3">
        <button type="button" class="btn btn-ghost shrink-0 px-3.5 text-sm text-danger" @click="del">刪除</button>
        <button type="submit" class="btn btn-primary min-w-0 flex-1 disabled:opacity-40" :disabled="!editName.trim()">儲存</button>
      </div>
    </form>
  </PopupDialog>
</template>
