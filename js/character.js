// 도깨비감투를 쓴 도깨비 캐릭터 모양. 60×80 칸을 기준으로 그린 뒤 실제 크기로 늘립니다.
export const BASE_W = 60
export const BASE_H = 80
export const SIZE_FRAC = { s: 0.085, m: 0.115, l: 0.155 } // 배경 높이에 대한 캐릭터 키 비율

export function charSize(bgH, size = 'm') {
  const h = Math.max(24, Math.round(bgH * (SIZE_FRAC[size] || SIZE_FRAC.m)))
  return { w: Math.round((h * BASE_W) / BASE_H), h }
}

function rr(p, x, y, w, h, r) {
  p.moveTo(x + r, y)
  p.arcTo(x + w, y, x + w, y + h, r)
  p.arcTo(x + w, y + h, x, y + h, r)
  p.arcTo(x, y + h, x, y, r)
  p.arcTo(x, y, x + w, y, r)
  p.closePath()
}

function ell(p, cx, cy, rx, ry) {
  p.moveTo(cx + rx, cy)
  p.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
  p.closePath()
}

export function silhouette() {
  const p = new Path2D()
  // 뿔
  p.moveTo(27, 7); p.lineTo(31, 0); p.lineTo(34, 7); p.closePath()
  // 감투
  p.moveTo(13, 20); p.bezierCurveTo(13, 2, 47, 2, 47, 20); p.closePath()
  rr(p, 9, 17, 42, 7, 3)
  // 얼굴
  ell(p, 30, 33, 17, 14)
  // 몸통
  rr(p, 14, 42, 32, 29, 9)
  // 팔
  ell(p, 11, 53, 6, 9)
  ell(p, 49, 53, 6, 9)
  // 방망이
  rr(p, 50, 36, 7, 24, 3)
  ell(p, 53.5, 36, 6, 6)
  // 다리
  rr(p, 18, 66, 10, 14, 4)
  rr(p, 32, 66, 10, 14, 4)
  return p
}

function hatPath() {
  const p = new Path2D()
  p.moveTo(13, 20); p.bezierCurveTo(13, 2, 47, 2, 47, 20); p.closePath()
  rr(p, 9, 17, 42, 7, 3)
  return p
}

export function makeMask(w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.scale(w / BASE_W, h / BASE_H)
  ctx.fillStyle = '#000'
  ctx.fill(silhouette(), 'nonzero')
  return c
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * f)))
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`
}

// 처음 칠해진 모습: 자기 색 + 까만 감투 + 테두리 (모두 덧칠 가능)
export function makeDefaultPaint(w, h, color) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  ctx.fillStyle = color
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.scale(w / BASE_W, h / BASE_H)
  ctx.fillStyle = '#26262b'
  ctx.fill(hatPath())
  ctx.fillStyle = shade(color, 0.75)
  ctx.beginPath(); ctx.ellipse(30, 58, 10, 8, 0, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#7a5a2a'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(50, 44); ctx.lineTo(57, 44); ctx.moveTo(50, 52); ctx.lineTo(57, 52); ctx.stroke()
  ctx.strokeStyle = shade(color, 0.45)
  ctx.lineWidth = 2.2
  ctx.stroke(silhouette())
  ctx.restore()
  return c
}

export function drawEyes(ctx, w, h) {
  ctx.save()
  ctx.scale(w / BASE_W, h / BASE_H)
  for (const x of [24, 36]) {
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.arc(x, 31, 4.2, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#111'
    ctx.beginPath(); ctx.arc(x + 0.6, 31.6, 2.2, 0, Math.PI * 2); ctx.fill()
  }
  ctx.restore()
}

// 칠한 층 + 모양 자르기 + (선택) 눈 → 최종 캐릭터 그림
export function compose(paint, mask, eyes, out) {
  const w = paint.width, h = paint.height
  out = out || document.createElement('canvas')
  out.width = w; out.height = h
  const ctx = out.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(paint, 0, 0)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  if (eyes) drawEyes(ctx, w, h)
  return out
}

// 캐릭터 그림을 받은 쪽에서 맞았는지 판정할 수 있도록 알파 채널을 읽어 둡니다.
export async function alphaOf(dataUrl) {
  const img = await new Promise((res, rej) => {
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = rej
    i.src = dataUrl
  })
  const c = document.createElement('canvas')
  c.width = img.width; c.height = img.height
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0)
  const d = ctx.getImageData(0, 0, c.width, c.height).data
  const a = new Uint8Array(c.width * c.height)
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]
  return { w: c.width, h: c.height, a, img }
}
