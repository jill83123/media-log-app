/** how often an open, visible app asks the server whether a new version is out */
export const AUTO_UPDATE_CHECK_MS = 5 * 60 * 1000

/** several browser events can fire together when coming back; check at most this often */
export const MIN_AUTO_CHECK_GAP_MS = 30 * 1000

/** automatic update checks only run while the app is in front */
export function autoCheckDue(lastCheckAt: number, now: number, visible: boolean): boolean {
  return visible && now - lastCheckAt >= MIN_AUTO_CHECK_GAP_MS
}
