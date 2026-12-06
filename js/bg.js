// 배경 그림 불러오기와 압축
import { loadImage } from './util.js'

export const MAX_SIDE = 1600

export async function loadScenes() {
  try {
    const r = await fetch('scenes/scenes.json', { cache: 'no-cache' })
    return await r.json()
  } catch {
    return []
  }
}

export function toCanvas(img) {
  const c = document.createElement('canvas')
  c.width = img.naturalWidth || img.width
  c.height = img.naturalHeight || img.height
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0)
  return c
}

export async function canvasFromSrc(src) {
  return toCanvas(await loadImage(src))
}

export async function canvasFromBlob(blob) {
  const url = URL.createObjectURL(blob)
  try {
    return toCanvas(await loadImage(url))
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 선생님이 올린 사진/그림을 태블릿에 보내기 좋은 크기로 줄입니다. (긴 변 1600px, JPEG)
export async function compressImage(file, maxSide = MAX_SIDE, quality = 0.82) {
  let src
  try {
    src = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    const url = URL.createObjectURL(file)
    src = await loadImage(url)
    URL.revokeObjectURL(url)
  }
  const sw = src.width, sh = src.height
  const k = Math.min(1, maxSide / Math.max(sw, sh))
  const w = Math.round(sw * k), h = Math.round(sh * k)
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(src, 0, 0, w, h)
  let blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality))
  // 그래도 크면 한 번 더 줄이기
  if (blob.size > 450 * 1024) blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.68))
  return { blob, w, h, canvas: c }
}
