import { ref, watch, type Ref } from 'vue'
import { db } from '@/db'
import { aiToken } from '@/lib/google/gis'
import { downloadFile } from '@/lib/google/drive'

const urls = new Map<string, string>()
const inflight = new Map<string, Promise<string | undefined>>()
const thumbs = new Map<string, string>()
const thumbInflight = new Map<string, Promise<string>>()

/** Step-down an image to 1:1 physical thumbnail width so low-DPR desktop screens avoid browser downscaling aliasing. */
async function downscaleThumb(url: string, targetW: number, noCache: boolean): Promise<string> {
  const key = `${targetW}:${url}`
  const cached = thumbs.get(key)
  if (cached) return cached
  let p = thumbInflight.get(key)
  if (!p) {
    p = (async () => {
      try {
        const img = new Image()
        img.crossOrigin = 'anonymous'
        img.referrerPolicy = noCache ? 'same-origin' : 'no-referrer'
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('load failed'))
          img.src = url
        })
        let w = img.naturalWidth
        let h = img.naturalHeight
        if (!w || !h || w <= targetW) {
          thumbs.set(key, url)
          return url
        }
        let cur: CanvasImageSource = img
        while (w * 0.5 > targetW) {
          const nw = Math.max(targetW, Math.round(w * 0.5))
          const nh = Math.max(1, Math.round(h * (nw / w)))
          const c = document.createElement('canvas')
          c.width = nw
          c.height = nh
          const ctx = c.getContext('2d')!
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(cur, 0, 0, nw, nh)
          cur = c
          w = nw
          h = nh
        }
        const fh = Math.max(1, Math.round(h * (targetW / w)))
        const out = document.createElement('canvas')
        out.width = targetW
        out.height = fh
        const ctx = out.getContext('2d')!
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(cur, 0, 0, targetW, fh)
        const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/webp', 0.9))
        const result = blob ? URL.createObjectURL(blob) : url
        thumbs.set(key, result)
        return result
      } catch {
        thumbs.set(key, url)
        return url
      } finally {
        thumbInflight.delete(key)
      }
    })()
    thumbInflight.set(key, p)
  }
  return p
}

/**
 * Where to load a cover from. Web addresses and local pictures are used as they are;
 * `drive:<id>` covers come from the copy kept on this device, or are downloaded once from Google Drive.
 */
export async function resolveCover(src: string | undefined): Promise<string | undefined> {
  if (!src || !src.startsWith('drive:')) return src
  const id = src.slice('drive:'.length)
  const known = urls.get(id)
  if (known) return known
  let p = inflight.get(id)
  if (!p) {
    p = (async () => {
      try {
        let row = await db.images.get(id)
        if (!row) {
          const token = await aiToken()
          if (!token) return undefined
          const blob = await downloadFile(token, id)
          row = { id, blob }
          await db.images.put(row)
        }
        const url = URL.createObjectURL(row.blob)
        urls.set(id, url)
        return url
      } catch {
        return undefined
      } finally {
        inflight.delete(id)
      }
    })()
    inflight.set(id, p)
  }
  return p
}

/** a reactive src for <img>: updates when the cover is a Drive file or desktop thumbnail finishes processing */
export function useCover(src: () => string | undefined, opts?: { thumb?: boolean | number; noCache?: boolean }): Ref<string | undefined> {
  const out = ref<string | undefined>()
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio : 2
  const thumbW = opts?.thumb ? Math.round((typeof opts.thumb === 'number' ? opts.thumb : 37) * Math.max(1, dpr)) : 0
  const useThumb = Boolean(thumbW && dpr < 2)

  function applyResolved(s: string | undefined, resolved: string | undefined) {
    if (src() !== s) return
    if (!resolved || !useThumb) {
      out.value = resolved
      return
    }
    const cached = thumbs.get(`${thumbW}:${resolved}`)
    if (cached) {
      out.value = cached
      return
    }
    out.value = resolved
    void downscaleThumb(resolved, thumbW, Boolean(opts?.noCache)).then((u) => {
      if (src() === s) out.value = u
    })
  }

  watch(
    src,
    (s) => {
      if (!s?.startsWith('drive:')) applyResolved(s, s)
      else {
        out.value = undefined
        void resolveCover(s).then((u) => applyResolved(s, u))
      }
    },
    { immediate: true },
  )
  return out
}
