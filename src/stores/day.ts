import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { dayEnd, dayOf, formatDayLabel, formatHour, setRolloverHour, today } from '@/lib/date'
import { useSettings } from './settings'
import { useUi } from './ui'

const LAST_DAY_KEY = 'ml.lastDay'

/**
 * Watches the app's day (which changes at the rollover hour) and reminds the user when it does,
 * so a late-night entry is not made on what feels like the previous day.
 */
export const useDay = defineStore('day', () => {
  const settings = useSettings()
  const ui = useUi()
  /** today in the app's reckoning */
  const day = ref(today())
  let timer: ReturnType<typeof setTimeout> | undefined
  let started = false

  function announce(d: string) {
    ui.toast(
      `已換日（${formatHour(settings.s.rolloverHour)}）：現在是 ${formatDayLabel(d)}`,
      'info',
      undefined,
      6000,
    )
  }
  function remember(d: string) {
    try {
      localStorage.setItem(LAST_DAY_KEY, d)
    } catch {
      /* storage blocked: only this visit's reminder is skipped */
    }
  }
  function check() {
    const now = today()
    if (now === day.value) return
    day.value = now
    remember(now)
    announce(now)
  }
  /** wake at the next rollover; also checked when the page becomes visible again in case the timer was throttled */
  function schedule() {
    clearTimeout(timer)
    const now = Date.now()
    const hour = settings.s.rolloverHour
    const next = dayEnd(dayOf(now, hour), hour)
    timer = setTimeout(
      () => {
        check()
        schedule()
      },
      Math.max(250, next - now + 100),
    )
  }
  function wake() {
    check()
    schedule()
  }

  function init() {
    if (started) return
    started = true
    const current = today()
    day.value = current
    try {
      const prev = localStorage.getItem(LAST_DAY_KEY)
      if (prev && prev !== current) announce(current)
      remember(current)
    } catch {
      /* storage blocked */
    }
    schedule()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') wake()
    })
    window.addEventListener('focus', wake)
    // changing the rollover hour moves today by itself; don't announce that as a new day
    watch(
      () => settings.s.rolloverHour,
      (h) => {
        setRolloverHour(h)
        const now = today()
        day.value = now
        remember(now)
        schedule()
      },
    )
  }

  return { day, init, check }
})
