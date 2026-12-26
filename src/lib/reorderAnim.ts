import { computed, nextTick, onBeforeUnmount, ref, shallowRef, type Ref } from 'vue'

type ElementHandle = HTMLElement | { $el?: unknown } | undefined

function elementOf(value: ElementHandle): HTMLElement | undefined {
  if (value && typeof (value as HTMLElement).getBoundingClientRect === 'function') return value as HTMLElement
  const el = value && typeof value === 'object' ? (value as { $el?: unknown }).$el : undefined
  return el && typeof (el as HTMLElement).getBoundingClientRect === 'function' ? (el as HTMLElement) : undefined
}

type ReorderLayout = 'list' | 'grid'

type ReorderOptions<T> = {
  idOf: (item: T) => string
  commit: (items: T[]) => void | Promise<void>
  itemSelector?: string
  layout?: ReorderLayout | (() => ReorderLayout)
  /** Keep a brief settle class on the dropped item so its translate slides back to 0. */
  settleMs?: number
}

/**
 * Shared pointer reorder interaction for vertical lists and 2D grids.
 * Coalesces pointer work to rAF, applies swap hysteresis, locks touch scroll,
 * auto-scrolls near viewport edges, and mutates `translate` directly on the DOM.
 */
export function useReorder<T>(box: Ref<ElementHandle>, source: Readonly<Ref<T[]>>, options: ReorderOptions<T>) {
  const draft = shallowRef<T[] | null>(null)
  const dragging = ref<string | null>(null)
  const settling = ref<string | null>(null)
  const shown = computed(() => draft.value ?? source.value)

  let row: HTMLElement | null = null
  let pointerX = 0
  let pointerY = 0
  let grabX = 0
  let grabY = 0
  let frame = 0
  let active = false
  let settleTimer = 0

  const layoutOf = (): ReorderLayout => (typeof options.layout === 'function' ? options.layout() : (options.layout ?? 'list'))

  const draggableRows = () => {
    const el = elementOf(box.value)
    if (!el) return []
    return [...el.children].filter((child): child is HTMLElement => {
      return child instanceof HTMLElement && (!options.itemSelector || child.matches(options.itemSelector))
    })
  }

  const offsetIn = (item: HTMLElement, el: HTMLElement) => ({
    left: item.offsetLeft - (item.offsetParent === el ? 0 : el.offsetLeft),
    top: item.offsetTop - (item.offsetParent === el ? 0 : el.offsetTop),
  })

  const applyPointer = async () => {
    frame = 0
    const el = elementOf(box.value)
    if (!active || !row || !el || !dragging.value || !draft.value) return

    const boxRect = el.getBoundingClientRect()
    const px = pointerX - boxRect.left
    const py = pointerY - boxRect.top
    const mode = layoutOf()
    let rows = draggableRows()
    const current = draft.value
    const from = current.findIndex((item) => options.idOf(item) === dragging.value)

    let to = 0
    let best = Infinity
    rows.forEach((item, i) => {
      const pos = offsetIn(item, el)
      const cy = pos.top + item.offsetHeight / 2
      const dist = mode === 'grid' ? Math.hypot(px - (pos.left + item.offsetWidth / 2), py - cy) : Math.abs(py - cy)
      if (dist < best) {
        best = dist
        to = i
      }
    })

    const here = rows[from]
    const herePos = here ? offsetIn(here, el) : { left: 0, top: 0 }
    const hereCy = here ? herePos.top + here.offsetHeight / 2 : 0
    const hereDist = here
      ? mode === 'grid'
        ? Math.hypot(px - (herePos.left + here.offsetWidth / 2), py - hereCy)
        : Math.abs(py - hereCy)
      : 0

    // require a small extra distance past the midpoint so a shaky pointer does not flip items back and forth
    if (from >= 0 && to !== from && here && best + 10 < hereDist) {
      const next = [...current]
      next.splice(to, 0, next.splice(from, 1)[0]!)
      draft.value = next
      // wait for Vue to place the item before measuring its new layout offset (prevents a 1-frame jump)
      await nextTick()
      if (!active) return
      rows = draggableRows()
    }

    const currentRow = rows.find((item) => item.dataset.reorderId === dragging.value)
    if (currentRow) {
      const pos = offsetIn(currentRow, el)
      const w = currentRow.offsetWidth
      const h = currentRow.offsetHeight
      const centreY = Math.min(boxRect.bottom - h / 2, Math.max(boxRect.top + h / 2, pointerY - grabY))
      const dy = centreY - (boxRect.top + pos.top + h / 2)
      if (mode === 'grid') {
        const centreX = Math.min(boxRect.right - w / 2, Math.max(boxRect.left + w / 2, pointerX - grabX))
        const dx = centreX - (boxRect.left + pos.left + w / 2)
        currentRow.style.translate = `${dx}px ${dy}px`
      } else {
        currentRow.style.translate = `0 ${dy}px`
      }
    }

    if (pointerY < 90) window.scrollBy(0, -10)
    else if (pointerY > window.innerHeight - 90) window.scrollBy(0, 10)

    if (active) frame = requestAnimationFrame(applyPointer)
  }

  const move = (e: PointerEvent) => {
    pointerX = e.clientX
    pointerY = e.clientY
  }

  const preventScroll = (e: TouchEvent) => e.preventDefault()

  const cleanupListeners = () => {
    window.removeEventListener('touchmove', preventScroll)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
  }

  const stop = async (commitChanges = true) => {
    const wasActive = active
    active = false
    if (frame) cancelAnimationFrame(frame)
    frame = 0
    cleanupListeners()
    document.body.classList.remove('is-reordering')

    const droppedId = dragging.value
    const droppedRow = row
    row = null
    dragging.value = null

    if (droppedRow) {
      if (commitChanges && options.settleMs && droppedId) {
        settling.value = droppedId
        clearTimeout(settleTimer)
        settleTimer = window.setTimeout(() => {
          if (settling.value === droppedId) settling.value = null
        }, options.settleMs)
      }
      droppedRow.style.removeProperty('translate')
      droppedRow.style.removeProperty('will-change')
      droppedRow.style.removeProperty('transition')
    }

    const next = draft.value
    if (!wasActive || !next) {
      draft.value = null
      return
    }

    const changed = next.some((item, i) => options.idOf(item) !== options.idOf(source.value[i]!))
    if (commitChanges && changed) {
      await options.commit(next)
    }
    draft.value = null
  }

  function end() {
    void stop(true)
  }

  function start(e: PointerEvent, id: string, targetRow?: HTMLElement, clientX = e.clientX, clientY = e.clientY) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const handle = e.currentTarget as HTMLElement | null
    const li = targetRow ?? handle?.closest('li') ?? null
    if (!li) return

    clearTimeout(settleTimer)
    settling.value = null
    row = li
    draft.value = [...source.value]
    dragging.value = id
    pointerX = clientX
    pointerY = clientY
    const r = row.getBoundingClientRect()
    grabX = clientX - (r.left + r.width / 2)
    grabY = clientY - (r.top + r.height / 2)
    row.dataset.reorderId = id
    row.style.willChange = 'translate'
    // disable TransitionGroup's move transition on the carried item so it stays glued to the pointer
    row.style.transition = 'none'
    active = true
    document.body.classList.add('is-reordering')
    window.addEventListener('touchmove', preventScroll, { passive: false })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    frame = requestAnimationFrame(applyPointer)
  }

  onBeforeUnmount(() => {
    clearTimeout(settleTimer)
    void stop(false)
  })

  return { shown, dragging, settling, start }
}

/**
 * Press-and-hold detector using window listeners so pointer movement outside the row still cancels cleanly.
 */
export function useLongPress(holdMs = 420, slop = 8) {
  let timer = 0
  let fromX = 0
  let fromY = 0
  let lastX = 0
  let lastY = 0
  let swallow = false
  let swallowTimer = 0

  const cancel = () => {
    clearTimeout(timer)
    timer = 0
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', cancel)
    window.removeEventListener('pointercancel', cancel)
  }

  const onMove = (e: PointerEvent) => {
    lastX = e.clientX
    lastY = e.clientY
    if (Math.hypot(lastX - fromX, lastY - fromY) > slop) cancel()
  }

  function press(e: PointerEvent, onHold: (clientX: number, clientY: number) => void) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    cancel()
    fromX = lastX = e.clientX
    fromY = lastY = e.clientY
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', cancel)
    window.addEventListener('pointercancel', cancel)
    timer = window.setTimeout(() => {
      cancel()
      swallow = true
      clearTimeout(swallowTimer)
      swallowTimer = window.setTimeout(() => (swallow = false), 350)
      navigator.vibrate?.(12)
      onHold(lastX, lastY)
    }, holdMs)
  }

  function swallowClick(e: MouseEvent) {
    if (!swallow) return
    e.preventDefault()
    e.stopPropagation()
  }

  onBeforeUnmount(() => {
    cancel()
    clearTimeout(swallowTimer)
  })

  return { press, cancel, swallowClick }
}
