import { ref } from 'vue'
import { registerSW } from 'virtual:pwa-register'
import { useUi } from '@/stores/ui'
import { AUTO_UPDATE_CHECK_MS, autoCheckDue } from './updateSchedule'

/** how long a manual check waits for a new service worker to finish installing */
const INSTALL_WAIT_MS = 30_000

/** a new version has been downloaded and waits for a reload */
export const updateReady = ref(false)
export const checking = ref(false)

let reg: ServiceWorkerRegistration | undefined
let reload: ((reloadPage?: boolean) => Promise<void>) | undefined
let lastAutoCheck = 0

function offer() {
  useUi().toast('有新版本可以使用', 'info', { label: '更新', run: applyUpdate }, 20_000)
}

/** Ask the server for a new version when the app is visible and enough time has passed since the last check. */
function autoCheck() {
  if (!reg) return
  const now = Date.now()
  if (!autoCheckDue(lastAutoCheck, now, document.visibilityState === 'visible')) return
  lastAutoCheck = now
  void reg.update().catch(() => {})
}

/** Resolve once the installing worker finishes downloading (or fails), instead of guessing with a timer. */
function waitForInstall(worker: ServiceWorker): Promise<ServiceWorkerState | 'timeout'> {
  const settled = (state: ServiceWorkerState) => state === 'installed' || state === 'activated' || state === 'redundant'
  if (settled(worker.state)) return Promise.resolve(worker.state)

  return new Promise((resolve) => {
    function finish(state: ServiceWorkerState | 'timeout') {
      worker.removeEventListener('statechange', onChange)
      clearTimeout(timer)
      resolve(state)
    }
    function onChange() {
      if (settled(worker.state)) finish(worker.state)
    }
    const timer = setTimeout(() => finish('timeout'), INSTALL_WAIT_MS)
    worker.addEventListener('statechange', onChange)
  })
}

/** Registers the service worker, and looks for new versions now and then and whenever the app comes back. */
export function initUpdater() {
  reload = registerSW({
    immediate: true,
    onNeedRefresh() {
      if (updateReady.value) return
      updateReady.value = true
      offer()
    },
    onRegisteredSW(_url, r) {
      reg = r
      if (!r) return
      setInterval(autoCheck, AUTO_UPDATE_CHECK_MS)
      document.addEventListener('visibilitychange', autoCheck)
      window.addEventListener('focus', autoCheck)
      window.addEventListener('online', autoCheck)
      window.addEventListener('pageshow', autoCheck)
    },
  })
}

/** Reload into the new version. */
export function applyUpdate() {
  void reload?.(true)
}

/** The "check for updates" button: look now and say what was found. */
export async function checkForUpdate() {
  const ui = useUi()
  if (updateReady.value) return offer()
  if (!reg) return ui.toast('目前的環境不支援更新檢查', 'info')
  checking.value = true
  try {
    await reg.update()
    // a found update shows up as an installing or waiting worker
    const worker = reg.installing ?? reg.waiting
    if (!worker) {
      ui.toast('已是最新版本', 'success')
      return
    }
    const state = await waitForInstall(worker)
    if (state === 'redundant') {
      ui.toast('檢查失敗，請確認網路連線', 'error')
      return
    }
    if (state === 'timeout') {
      ui.toast('發現新版本，下載中…完成後會通知您', 'info')
      return
    }
    if (updateReady.value) return
    updateReady.value = true
    offer()
  } catch {
    ui.toast('檢查失敗，請確認網路連線', 'error')
  } finally {
    checking.value = false
  }
}
