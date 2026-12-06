// 기본 배경 그림 생성기 (브라우저 canvas 2D).
// tools/render-scenes.mjs 가 이 파일을 브라우저에서 실행해 scenes/*.jpg 로 저장합니다.
// 실존 그림을 베끼지 않고, 한국 전통 소재를 절차적으로 그린 그림입니다.

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`

function makeTools(ctx, seed) {
  const R = rng(seed)
  const r = (a = 1, b) => (b === undefined ? R() * a : a + R() * (b - a))
  const ri = (a, b) => Math.floor(r(a, b + 1))
  const pick = (arr) => arr[Math.floor(R() * arr.length)]
  const jit = (v, j) => v + r(-j, j)
  return { R, r, ri, pick, jit }
}

// 잔 질감 (점묘)
function grain(ctx, x, y, w, h, n, colors, size, t) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = t.pick(colors)
    const s = t.r(size * 0.4, size)
    ctx.fillRect(x + t.r(w), y + t.r(h), s, s)
  }
}

function blob(ctx, cx, cy, rx, ry, t, pts = 12, wob = 0.18) {
  ctx.beginPath()
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2
    const k = 1 + t.r(-wob, wob)
    const x = cx + Math.cos(a) * rx * k
    const y = cy + Math.sin(a) * ry * k
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)
  }
  ctx.closePath()
}

// 기와 지붕: 가운데가 처지고 양 끝이 들린 곡선 지붕
function roof(ctx, cx, y, w, h, t, opt = {}) {
  const lift = opt.lift ?? h * 0.45
  const tileDark = opt.dark ?? '#3a3d42'
  const tileLight = opt.light ?? '#5a5f66'
  const l = cx - w / 2, rr = cx + w / 2
  const top = y - h
  const ridgeW = w * (opt.ridge ?? 0.55)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(l - w * 0.02, y - lift)
  ctx.quadraticCurveTo(cx, y + h * 0.12, rr + w * 0.02, y - lift)
  ctx.quadraticCurveTo(rr - w * 0.08, top + h * 0.35, cx + ridgeW / 2, top)
  ctx.lineTo(cx - ridgeW / 2, top)
  ctx.quadraticCurveTo(l + w * 0.08, top + h * 0.35, l - w * 0.02, y - lift)
  ctx.closePath()
  const g = ctx.createLinearGradient(0, top, 0, y)
  g.addColorStop(0, tileLight)
  g.addColorStop(1, tileDark)
  ctx.fillStyle = g
  ctx.fill()
  ctx.clip()
  // 기와 골 (세로줄)
  const n = Math.floor(w / (opt.tile ?? 9))
  for (let i = 0; i <= n; i++) {
    const x = l + (i / n) * w
    ctx.strokeStyle = i % 2 ? 'rgba(20,22,25,0.55)' : 'rgba(140,145,150,0.35)'
    ctx.lineWidth = opt.tile ? opt.tile * 0.35 : 3
    ctx.beginPath()
    ctx.moveTo(cx + (x - cx) * (ridgeW / w), top)
    ctx.lineTo(x, y + h * 0.1)
    ctx.stroke()
  }
  // 막새 줄 (처마 끝)
  ctx.restore()
  ctx.strokeStyle = '#1e2023'
  ctx.lineWidth = Math.max(2, h * 0.06)
  ctx.beginPath()
  ctx.moveTo(l - w * 0.02, y - lift)
  ctx.quadraticCurveTo(cx, y + h * 0.12, rr + w * 0.02, y - lift)
  ctx.stroke()
  // 용마루
  ctx.fillStyle = '#2b2d31'
  ctx.fillRect(cx - ridgeW / 2 - 4, top - h * 0.08, ridgeW + 8, h * 0.1)
  ctx.fillStyle = '#e8e4da'
  ctx.fillRect(cx - ridgeW / 2 - 4, top - h * 0.015, ridgeW + 8, h * 0.025)
  // 양끝 치미
  ctx.fillStyle = '#2b2d31'
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(cx + s * (ridgeW / 2 + 4), top - h * 0.08)
    ctx.quadraticCurveTo(cx + s * (ridgeW / 2 + h * 0.18), top - h * 0.25, cx + s * (ridgeW / 2 + h * 0.08), top - h * 0.3)
    ctx.lineTo(cx + s * (ridgeW / 2 - 2), top + h * 0.02)
    ctx.fill()
  }
}

// 단청 띠
function dancheong(ctx, x, y, w, h, t) {
  ctx.fillStyle = '#2f7a6a'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = '#3f62a8'
  ctx.fillRect(x, y + h * 0.65, w, h * 0.35)
  const step = h * 1.1
  for (let px = x + step / 2; px < x + w; px += step) {
    ctx.fillStyle = '#c8433a'
    ctx.beginPath(); ctx.arc(px, y + h * 0.35, h * 0.26, 0, 7); ctx.fill()
    ctx.fillStyle = '#f1d36b'
    ctx.beginPath(); ctx.arc(px, y + h * 0.35, h * 0.12, 0, 7); ctx.fill()
    ctx.fillStyle = '#e9e4d6'
    ctx.fillRect(px + step * 0.3, y + h * 0.1, h * 0.1, h * 0.5)
  }
  ctx.fillStyle = '#e9e4d6'
  ctx.fillRect(x, y + h * 0.62, w, h * 0.05)
}

function lattice(ctx, x, y, w, h, color, frame, cell) {
  ctx.fillStyle = frame
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = color
  const pad = 3
  ctx.fillRect(x + pad, y + pad, w - pad * 2, h - pad * 2)
  ctx.strokeStyle = frame
  ctx.lineWidth = Math.max(1.5, cell * 0.18)
  for (let gx = x + pad + cell; gx < x + w - pad; gx += cell) {
    ctx.beginPath(); ctx.moveTo(gx, y + pad); ctx.lineTo(gx, y + h - pad); ctx.stroke()
  }
  for (let gy = y + pad + cell; gy < y + h - pad; gy += cell) {
    ctx.beginPath(); ctx.moveTo(x + pad, gy); ctx.lineTo(x + w - pad, gy); ctx.stroke()
  }
}

function hall(ctx, cx, baseY, w, bodyH, t, opt = {}) {
  const l = cx - w / 2
  const roofH = opt.roofH ?? bodyH * 0.9
  // 몸체
  ctx.fillStyle = opt.wall ?? '#7b2e24'
  ctx.fillRect(l + w * 0.06, baseY - bodyH, w * 0.88, bodyH)
  const cols = opt.cols ?? 6
  const cw = (w * 0.88) / cols
  for (let i = 0; i < cols; i++) {
    const x = l + w * 0.06 + i * cw
    lattice(ctx, x + cw * 0.12, baseY - bodyH * 0.78, cw * 0.76, bodyH * 0.76, opt.door ?? '#b98a52', '#5b3a22', Math.max(5, cw * 0.12))
  }
  for (let i = 0; i <= cols; i++) {
    const x = l + w * 0.06 + i * cw
    ctx.fillStyle = '#a8352a'
    ctx.fillRect(x - cw * 0.06, baseY - bodyH, cw * 0.12, bodyH)
  }
  dancheong(ctx, l + w * 0.04, baseY - bodyH - bodyH * 0.16, w * 0.92, bodyH * 0.18, t)
  roof(ctx, cx, baseY - bodyH - bodyH * 0.1, w * 1.18, roofH, t, opt.roof)
}

function stoneField(ctx, x0, y0, w, h, t, opt = {}) {
  // 박석: 원근이 있는 불규칙 돌판
  let y = y0
  let rowH = opt.rowStart ?? 14
  const base = opt.base ?? [38, 12, 70]
  while (y < y0 + h) {
    const cellW = rowH * t.r(1.4, 2.3)
    let x = x0 - t.r(cellW)
    while (x < x0 + w) {
      const cw = cellW * t.r(0.7, 1.35)
      ctx.beginPath()
      ctx.moveTo(t.jit(x, 2), t.jit(y, 1.5))
      ctx.lineTo(t.jit(x + cw, 2), t.jit(y, 1.5))
      ctx.lineTo(t.jit(x + cw, 2), t.jit(y + rowH, 1.5))
      ctx.lineTo(t.jit(x, 2), t.jit(y + rowH, 1.5))
      ctx.closePath()
      ctx.fillStyle = hsl(base[0] + t.r(-8, 8), base[1] + t.r(-6, 6), base[2] + t.r(-9, 7))
      ctx.fill()
      ctx.strokeStyle = 'rgba(70,60,50,0.55)'
      ctx.lineWidth = Math.max(1, rowH * 0.06)
      ctx.stroke()
      x += cw
    }
    y += rowH
    rowH *= opt.grow ?? 1.07
  }
  grain(ctx, x0, y0, w, h, Math.floor(w * h / 60), ['rgba(60,50,40,0.18)', 'rgba(255,255,245,0.18)', 'rgba(110,100,85,0.2)'], 3, t)
}

function cloud(ctx, x, y, s, t, color = 'rgba(255,255,255,0.85)') {
  ctx.fillStyle = color
  for (let i = 0; i < 7; i++) {
    ctx.beginPath()
    ctx.ellipse(x + t.r(-s, s), y + t.r(-s * 0.25, s * 0.25), s * t.r(0.35, 0.7), s * t.r(0.2, 0.35), 0, 0, 7)
    ctx.fill()
  }
}

function mountainRange(ctx, w, baseY, peakY, t, fill, rough = 40, step = 18, inside) {
  ctx.beginPath()
  ctx.moveTo(0, baseY)
  let y = baseY - t.r(rough)
  for (let x = 0; x <= w; x += step) {
    const cx = w * t.r(0.35, 0.45)
    const env = 1 - Math.min(1, Math.abs(x - cx) / (w * 0.55))
    y = baseY - (baseY - peakY) * Math.pow(env, 1.3) + t.r(-rough, rough) * 0.5
    ctx.lineTo(x, y)
  }
  ctx.lineTo(w, baseY)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (inside) { ctx.save(); ctx.clip(); inside(); ctx.restore() }
}

function trees(ctx, x, y, w, h, t, n, colors) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = t.pick(colors)
    ctx.beginPath()
    ctx.arc(x + t.r(w), y + t.r(h), t.r(3, 9), 0, 7)
    ctx.fill()
  }
}

// ───────────────────── 1. 궁궐 마당 ─────────────────────
function palace(ctx, W, H) {
  const t = makeTools(ctx, 11)
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.45)
  sky.addColorStop(0, '#8fb8d8'); sky.addColorStop(1, '#e6eef0')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  for (let i = 0; i < 6; i++) cloud(ctx, t.r(W), t.r(30, 180), t.r(40, 90), t)
  // 북악산
  mountainRange(ctx, W, H * 0.5, H * 0.08, t, '#6f8a6a', 30, 14, () =>
    trees(ctx, 0, H * 0.08, W, H * 0.42, t, 2200, ['#4e6b4a', '#5d7d56', '#3f5a3d', '#7d9670']))
  mountainRange(ctx, W, H * 0.6, H * 0.3, t, '#5c7a58', 18, 22, () =>
    trees(ctx, 0, H * 0.3, W, H * 0.3, t, 1500, ['#3f5a3d', '#4f6c49', '#6e8a62']))
  // 행각 (좌우 긴 건물)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const cx = W / 2 + side * (W * 0.33 + i * W * 0.12)
      const by = H * 0.6 + i * H * 0.05
      const s = 1 + i * 0.25
      ctx.fillStyle = '#e9e1cf'
      ctx.fillRect(cx - 85 * s, by - 55 * s, 170 * s, 55 * s)
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = '#a8352a'
        ctx.fillRect(cx - 85 * s + k * 56 * s, by - 55 * s, 8 * s, 55 * s)
        lattice(ctx, cx - 75 * s + k * 56 * s, by - 46 * s, 38 * s, 40 * s, '#c79a60', '#5b3a22', 7 * s)
      }
      dancheong(ctx, cx - 88 * s, by - 66 * s, 176 * s, 12 * s, t)
      roof(ctx, cx, by - 60 * s, 210 * s, 46 * s, t, { tile: 6 * s })
    }
  }
  // 월대 (기단)
  const plY = H * 0.62
  ctx.fillStyle = '#cfc4ad'
  ctx.fillRect(W * 0.22, plY - 10, W * 0.56, 70)
  ctx.fillStyle = '#b9ad94'
  ctx.fillRect(W * 0.22, plY + 40, W * 0.56, 20)
  for (let x = W * 0.22; x < W * 0.78; x += 16) {
    ctx.fillStyle = '#ddd4c0'; ctx.fillRect(x, plY - 24, 6, 16)
  }
  ctx.fillStyle = '#ddd4c0'; ctx.fillRect(W * 0.22, plY - 28, W * 0.56, 5)
  // 근정전
  hall(ctx, W / 2, plY - 10, W * 0.44, H * 0.16, t, { cols: 7, roofH: H * 0.1, roof: { tile: 8 } })
  // 2층 지붕
  const upperY = plY - 10 - H * 0.16 - H * 0.12
  ctx.fillStyle = '#7b2e24'
  ctx.fillRect(W / 2 - W * 0.15, upperY - H * 0.05, W * 0.3, H * 0.06)
  for (let i = 0; i < 9; i++) {
    lattice(ctx, W / 2 - W * 0.15 + 8 + i * (W * 0.3 - 16) / 9, upperY - H * 0.045, (W * 0.3 - 16) / 9 - 6, H * 0.05, '#c79a60', '#5b3a22', 6)
  }
  dancheong(ctx, W / 2 - W * 0.155, upperY - H * 0.065, W * 0.31, 14, t)
  roof(ctx, W / 2, upperY - H * 0.055, W * 0.42, H * 0.11, t, { tile: 8 })
  // 박석 마당
  stoneField(ctx, 0, plY + 60, W, H - plY - 60, t, { rowStart: 12, grow: 1.1 })
  // 삼도 (가운데 길)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(W / 2 - 60, plY + 60); ctx.lineTo(W / 2 + 60, plY + 60)
  ctx.lineTo(W / 2 + 170, H); ctx.lineTo(W / 2 - 170, H); ctx.closePath()
  ctx.clip()
  stoneField(ctx, W / 2 - 180, plY + 60, 360, H, makeTools(ctx, 7), { rowStart: 16, grow: 1.12, base: [40, 18, 78] })
  ctx.restore()
  // 품계석
  for (let row = 0; row < 6; row++) {
    const y = plY + 100 + row * row * 9 + row * 40
    const s = 0.7 + row * 0.22
    for (const side of [-1, 1]) {
      const x = W / 2 + side * (110 + row * 40)
      ctx.fillStyle = '#a99f8d'
      ctx.fillRect(x - 9 * s, y - 34 * s, 18 * s, 34 * s)
      ctx.beginPath(); ctx.moveTo(x - 9 * s, y - 34 * s); ctx.lineTo(x, y - 44 * s); ctx.lineTo(x + 9 * s, y - 34 * s); ctx.fill()
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(x - 9 * s, y - 2 * s, 26 * s, 5 * s)
      ctx.fillStyle = '#8b8170'; ctx.fillRect(x - 4 * s, y - 26 * s, 8 * s, 14 * s)
    }
  }
  // 드므 (물항아리)
  for (const x of [W * 0.2, W * 0.8]) {
    ctx.fillStyle = '#4a4034'
    ctx.beginPath(); ctx.ellipse(x, plY + 5, 34, 26, 0, 0, 7); ctx.fill()
    ctx.fillStyle = '#6a5b48'; ctx.fillRect(x - 36, plY - 22, 72, 8)
    ctx.fillStyle = '#857a66'; ctx.fillRect(x - 28, plY + 26, 56, 10)
  }
}

// ───────────────────── 2. 한옥 마을과 장독대 ─────────────────────
function hanok(ctx, W, H) {
  const t = makeTools(ctx, 22)
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.5)
  sky.addColorStop(0, '#f0c98f'); sky.addColorStop(1, '#f7ead2')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  mountainRange(ctx, W, H * 0.5, H * 0.12, t, '#b9a27c', 25, 16, () =>
    trees(ctx, 0, H * 0.12, W, H * 0.38, t, 1800, ['#a5875a', '#c19a5b', '#8f7550', '#b2603a', '#c4813f']))
  mountainRange(ctx, W, H * 0.55, H * 0.28, t, '#93805d', 15, 20, () =>
    trees(ctx, 0, H * 0.28, W, H * 0.27, t, 1200, ['#8a6b44', '#a35a35', '#7a6a49', '#c27a3a']))
  // 뒷줄 한옥
  const houses = [[W * 0.15, H * 0.5, 300], [W * 0.45, H * 0.48, 360], [W * 0.78, H * 0.5, 320]]
  for (const [cx, by, w] of houses) {
    ctx.fillStyle = '#efe6d2'
    ctx.fillRect(cx - w * 0.42, by - 90, w * 0.84, 90)
    for (let i = 0; i < 5; i++) {
      const x = cx - w * 0.42 + i * w * 0.168
      ctx.fillStyle = '#6b4a2e'; ctx.fillRect(x, by - 90, 8, 90)
      lattice(ctx, x + 14, by - 76, w * 0.168 - 22, 62, '#f3ecdc', '#6b4a2e', 9)
    }
    ctx.fillStyle = '#6b4a2e'; ctx.fillRect(cx - w * 0.42, by - 98, w * 0.84, 10)
    roof(ctx, cx, by - 92, w * 1.15, 80, t, { tile: 9, dark: '#34373b', light: '#62666c' })
    ctx.fillStyle = '#b8a888'; ctx.fillRect(cx - w * 0.46, by, w * 0.92, 18)
  }
  // 흙담
  const wallY = H * 0.62
  ctx.fillStyle = '#b48f63'
  ctx.fillRect(0, wallY - 70, W, 70)
  for (let i = 0; i < 260; i++) {
    const x = t.r(W), y = wallY - 62 + t.r(56)
    blob(ctx, x, y, t.r(7, 16), t.r(5, 10), t, 9, 0.2)
    ctx.fillStyle = t.pick(['#8c7a68', '#a39582', '#776656', '#c2b39b', '#6d6459'])
    ctx.fill()
    ctx.strokeStyle = 'rgba(60,45,30,0.35)'; ctx.lineWidth = 1.5; ctx.stroke()
  }
  ctx.fillStyle = '#3a3d42'; ctx.fillRect(0, wallY - 84, W, 16)
  for (let x = 0; x < W; x += 14) {
    ctx.fillStyle = '#272a2e'; ctx.beginPath(); ctx.arc(x + 7, wallY - 68, 7, 0, Math.PI); ctx.fill()
  }
  // 땅
  const g = ctx.createLinearGradient(0, wallY, 0, H)
  g.addColorStop(0, '#c9a97a'); g.addColorStop(1, '#a98757')
  ctx.fillStyle = g; ctx.fillRect(0, wallY, W, H - wallY)
  grain(ctx, 0, wallY, W, H - wallY, 9000, ['#8e714a', '#d8bf94', '#9d7f55', '#7a6142', '#e2cfa8'], 5, t)
  for (let i = 0; i < 160; i++) {
    const x = t.r(W), y = t.r(wallY + 10, H)
    ctx.strokeStyle = t.pick(['#6f7a3a', '#8a8d42', '#5d6a33', '#a0904a'])
    ctx.lineWidth = 2
    for (let k = 0; k < 6; k++) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + t.r(-10, 10), y - t.r(8, 22)); ctx.stroke()
    }
  }
  // 감나무
  const tx = W * 0.86, ty = H * 0.95
  const branch = (x, y, len, ang, wdt, d) => {
    const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len
    ctx.strokeStyle = '#4b3423'; ctx.lineWidth = wdt; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo((x + x2) / 2 + t.r(-20, 20), (y + y2) / 2, x2, y2); ctx.stroke()
    if (d > 0) {
      branch(x2, y2, len * t.r(0.6, 0.78), ang - t.r(0.25, 0.6), wdt * 0.65, d - 1)
      branch(x2, y2, len * t.r(0.6, 0.78), ang + t.r(0.25, 0.6), wdt * 0.65, d - 1)
    } else {
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = t.pick(['#c96b2a', '#7e8a3a', '#a2662b', '#6f7d34'])
        ctx.beginPath(); ctx.ellipse(x2 + t.r(-14, 14), y2 + t.r(-14, 14), t.r(5, 9), t.r(3, 6), t.r(3), 0, 7); ctx.fill()
      }
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = t.pick(['#ec7b1e', '#f08a2a', '#e06a17'])
        ctx.beginPath(); ctx.arc(x2 + t.r(-12, 12), y2 + t.r(-6, 12), t.r(7, 11), 0, 7); ctx.fill()
      }
    }
  }
  branch(tx, ty, 230, -Math.PI / 2 - 0.1, 30, 6)
  // 장독대
  const jx = W * 0.08, jy = H * 0.73, jw = W * 0.62, jh = H * 0.2
  ctx.fillStyle = '#8f8574'
  ctx.beginPath(); ctx.moveTo(jx + 30, jy - 40); ctx.lineTo(jx + jw - 30, jy - 40); ctx.lineTo(jx + jw, jy + jh); ctx.lineTo(jx, jy + jh); ctx.closePath(); ctx.fill()
  ctx.save(); ctx.clip()
  for (let i = 0; i < 700; i++) {
    blob(ctx, jx + t.r(jw), jy - 40 + t.r(jh + 40), t.r(6, 14), t.r(4, 8), t, 8, 0.25)
    ctx.fillStyle = t.pick(['#7a7060', '#9a917f', '#6b6252', '#b0a690', '#a39886']); ctx.fill()
  }
  ctx.restore()
  for (let i = 0; i < 90; i++) {
    blob(ctx, jx + t.r(jw), jy + jh - t.r(14), t.r(10, 20), t.r(6, 10), t, 9, 0.2)
    ctx.fillStyle = t.pick(['#7a7060', '#9a917f', '#6b6252', '#b0a690']); ctx.fill()
  }
  const jars = []
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 9; i++) {
      jars.push([jx + 40 + i * (jw - 80) / 8 + t.r(-14, 14) + (row % 2) * 30, jy + 18 + row * 46, t.r(0.55, 1.05) * (0.8 + row * 0.15)])
    }
  }
  for (const [x, y, s] of jars) {
    const w = 56 * s, h = 70 * s
    const gj = ctx.createRadialGradient(x - w * 0.25, y - h * 0.3, 2, x, y - h * 0.2, w)
    const hue = t.r(18, 30)
    gj.addColorStop(0, hsl(hue, 45, 42)); gj.addColorStop(0.5, hsl(hue, 50, 24)); gj.addColorStop(1, hsl(hue, 40, 12))
    ctx.fillStyle = gj
    ctx.beginPath()
    ctx.moveTo(x - w * 0.3, y)
    ctx.bezierCurveTo(x - w * 0.75, y - h * 0.35, x - w * 0.55, y - h * 0.85, x - w * 0.28, y - h * 0.9)
    ctx.lineTo(x + w * 0.28, y - h * 0.9)
    ctx.bezierCurveTo(x + w * 0.55, y - h * 0.85, x + w * 0.75, y - h * 0.35, x + w * 0.3, y)
    ctx.closePath(); ctx.fill()
    ctx.strokeStyle = 'rgba(230,200,150,0.35)'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(x - w * 0.5, y - h * 0.55); ctx.quadraticCurveTo(x, y - h * 0.48, x + w * 0.5, y - h * 0.55); ctx.stroke()
    ctx.fillStyle = hsl(hue, 40, 20)
    ctx.beginPath(); ctx.ellipse(x, y - h * 0.92, w * 0.34, h * 0.07, 0, 0, 7); ctx.fill()
    ctx.fillStyle = hsl(hue, 35, 30)
    ctx.beginPath(); ctx.ellipse(x, y - h * 0.97, w * 0.3, h * 0.07, 0, Math.PI, 0); ctx.fill()
    ctx.fillRect(x - w * 0.05, y - h * 1.07, w * 0.1, h * 0.06)
  }
}

// ───────────────────── 3. 책가도 ─────────────────────
function chaekgado(ctx, W, H) {
  const t = makeTools(ctx, 33)
  ctx.fillStyle = '#e8dcc2'; ctx.fillRect(0, 0, W, H)
  grain(ctx, 0, 0, W, H, 20000, ['rgba(120,90,50,0.08)', 'rgba(255,255,255,0.15)'], 4, t)
  const cols = 4, rows = 3
  const fx = 40, fy = 30, fw = W - 80, fh = H - 60
  const cw = fw / cols, chh = fh / rows
  const wood = (x, y, w, h) => {
    ctx.fillStyle = '#7a4a2a'; ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = 'rgba(40,20,10,0.35)'; ctx.lineWidth = 1
    for (let i = 0; i < Math.max(w, h) / 5; i++) {
      ctx.beginPath()
      if (w > h) { const yy = y + t.r(h); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy + t.r(-2, 2)) } else { const xx = x + t.r(w); ctx.moveTo(xx, y); ctx.lineTo(xx + t.r(-2, 2), y + h) }
      ctx.stroke()
    }
  }
  const backs = ['#3f6f8a', '#e3d3ad', '#5c8a6f', '#d9c79e', '#b5523d', '#e6dcc4']
  const bookColors = ['#2d4f8a', '#b33a2e', '#d9a441', '#3d7a5a', '#4a4f5c', '#8a3a5c', '#e8e0c8', '#2b6a7a']
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = fx + c * cw, y = fy + r * chh
      ctx.fillStyle = t.pick(backs); ctx.fillRect(x, y, cw, chh)
      // 무늬 벽지
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      for (let k = 0; k < 40; k++) { ctx.beginPath(); ctx.arc(x + t.r(cw), y + t.r(chh), t.r(2, 6), 0, 7); ctx.fill() }
      const floor = y + chh - 16
      const kind = (r * cols + c) % 4
      let px = x + 22
      if (kind === 0 || kind === 2) {
        // 누운 책 더미 + 서 있는 책
        let sy = floor
        const sw = cw * t.r(0.42, 0.55)
        for (let b = 0; b < t.ri(4, 7); b++) {
          const bh = t.r(14, 24), bw = sw * t.r(0.85, 1)
          const bx = px + t.r(-6, 6)
          ctx.fillStyle = t.pick(bookColors); ctx.fillRect(bx, sy - bh, bw, bh)
          ctx.fillStyle = '#f1ead6'; ctx.fillRect(bx + bw - 10, sy - bh + 2, 10, bh - 4)
          ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1
          for (let l = 0; l < 4; l++) { ctx.beginPath(); ctx.moveTo(bx + bw - 10, sy - bh + 4 + l * (bh - 8) / 3); ctx.lineTo(bx + bw, sy - bh + 4 + l * (bh - 8) / 3); ctx.stroke() }
          ctx.fillStyle = '#c8433a'; ctx.fillRect(bx + bw * 0.3, sy - bh, 4, bh)
          sy -= bh
        }
        px += sw + 20
        while (px < x + cw - 40) {
          const bw = t.r(16, 30), bh = t.r(chh * 0.45, chh * 0.75)
          ctx.fillStyle = t.pick(bookColors); ctx.fillRect(px, floor - bh, bw, bh)
          ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(px + 3, floor - bh + 10, bw - 6, 8)
          px += bw + 2
        }
      } else if (kind === 1) {
        // 청자 / 백자 항아리
        for (let v = 0; v < 2; v++) {
          const vx = x + cw * (0.3 + v * 0.42), vh = chh * t.r(0.5, 0.72), vw = vh * t.r(0.45, 0.7)
          const celadon = v === 0
          const gv = ctx.createLinearGradient(vx - vw, 0, vx + vw, 0)
          gv.addColorStop(0, celadon ? '#5f8f7c' : '#d6d9d8'); gv.addColorStop(0.4, celadon ? '#9cc3ae' : '#fbfbf7'); gv.addColorStop(1, celadon ? '#4c7564' : '#b8bcba')
          ctx.fillStyle = gv
          ctx.beginPath()
          ctx.moveTo(vx - vw * 0.25, floor)
          ctx.bezierCurveTo(vx - vw * 1.1, floor - vh * 0.3, vx - vw * 0.7, floor - vh * 0.8, vx - vw * 0.18, floor - vh * 0.85)
          ctx.lineTo(vx - vw * 0.22, floor - vh); ctx.lineTo(vx + vw * 0.22, floor - vh)
          ctx.lineTo(vx + vw * 0.18, floor - vh * 0.85)
          ctx.bezierCurveTo(vx + vw * 0.7, floor - vh * 0.8, vx + vw * 1.1, floor - vh * 0.3, vx + vw * 0.25, floor)
          ctx.closePath(); ctx.fill()
          // 무늬
          ctx.strokeStyle = celadon ? 'rgba(40,70,60,0.6)' : '#2f4f9a'; ctx.lineWidth = 2
          for (let k = 0; k < 7; k++) {
            const a = t.r(-0.6, 0.6), yy = floor - vh * t.r(0.25, 0.7)
            ctx.beginPath(); ctx.arc(vx + a * vw, yy, t.r(4, 9), 0, 5); ctx.stroke()
          }
          ctx.beginPath(); ctx.moveTo(vx - vw * 0.6, floor - vh * 0.55); ctx.quadraticCurveTo(vx, floor - vh * 0.45, vx + vw * 0.6, floor - vh * 0.55); ctx.stroke()
        }
      } else {
        // 문방구: 붓통, 벼루, 두루마리, 과일
        const bx = x + cw * 0.18, bh = chh * 0.4
        ctx.fillStyle = '#6f4b2a'; ctx.fillRect(bx, floor - bh, 46, bh)
        ctx.strokeStyle = '#3e2715'; ctx.lineWidth = 2
        for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(bx, floor - bh + k * bh / 4 + 8); ctx.lineTo(bx + 46, floor - bh + k * bh / 4 + 8); ctx.stroke() }
        for (let k = 0; k < 6; k++) {
          const ax = bx + 6 + k * 7, len = t.r(40, 80)
          ctx.strokeStyle = '#c9a25a'; ctx.lineWidth = 4
          ctx.beginPath(); ctx.moveTo(ax, floor - bh); ctx.lineTo(ax + t.r(-14, 14), floor - bh - len); ctx.stroke()
        }
        ctx.fillStyle = '#2b2b2e'; ctx.fillRect(x + cw * 0.45, floor - 18, cw * 0.28, 18)
        ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(x + cw * 0.52, floor - 12, 12, 4, 0, 0, 7); ctx.fill()
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = t.pick(['#e9dfc3', '#d8c79b', '#c7d6d8'])
          ctx.fillRect(x + cw * 0.45 + k * 10, floor - 18 - 24 - k * 12, cw * 0.4, 14)
          ctx.fillStyle = '#7a4a2a'; ctx.fillRect(x + cw * 0.45 + k * 10 - 5, floor - 20 - 24 - k * 12, 6, 18)
        }
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = t.pick(['#c23b2f', '#e2a62a', '#d4552c'])
          ctx.beginPath(); ctx.arc(x + cw * 0.8 + k * 16, floor - 14 - (k % 2) * 16, 13, 0, 7); ctx.fill()
          ctx.fillStyle = '#4d6b2f'; ctx.fillRect(x + cw * 0.8 + k * 16 - 2, floor - 30 - (k % 2) * 16, 4, 6)
        }
      }
      // 선반 판
      wood(x, y + chh - 16, cw, 16)
    }
  }
  for (let c = 0; c <= cols; c++) wood(fx + c * cw - 8, fy, 16, fh)
  wood(fx - 8, fy - 14, fw + 16, 16)
  wood(fx - 8, fy + fh - 4, fw + 16, 24)
}

// ───────────────────── 4. 십장생 ─────────────────────
function sipjangsaeng(ctx, W, H) {
  const t = makeTools(ctx, 44)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#d9c89a'); sky.addColorStop(1, '#efe2bf')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  grain(ctx, 0, 0, W, H, 16000, ['rgba(120,90,40,0.07)', 'rgba(255,250,230,0.12)'], 4, t)
  // 해
  ctx.fillStyle = '#d2462f'; ctx.beginPath(); ctx.arc(W * 0.82, H * 0.14, 62, 0, 7); ctx.fill()
  // 구름 (영지 모양)
  const scrollCloud = (x, y, s) => {
    ctx.fillStyle = '#f7f1e1'; ctx.strokeStyle = '#7b8fa8'; ctx.lineWidth = 3
    for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(x + i * s * 0.5, y + (i % 2) * s * 0.12, s * 0.32, 0, 7); ctx.fill(); ctx.stroke()
      ctx.beginPath(); ctx.arc(x + i * s * 0.5, y + (i % 2) * s * 0.12, s * 0.15, 0, 5); ctx.stroke()
    }
  }
  for (let i = 0; i < 6; i++) scrollCloud(t.r(W * 0.9), t.r(40, H * 0.3), t.r(50, 80))
  // 청록 산
  const peak = (x, base, w, h, c1, c2) => {
    ctx.beginPath(); ctx.moveTo(x - w / 2, base)
    const n = 9
    for (let i = 1; i < n; i++) {
      const px = x - w / 2 + (i / n) * w
      const env = Math.sin((i / n) * Math.PI)
      ctx.lineTo(px + t.r(-10, 10), base - h * env * t.r(0.75, 1.05))
    }
    ctx.lineTo(x + w / 2, base); ctx.closePath()
    const g = ctx.createLinearGradient(0, base - h, 0, base)
    g.addColorStop(0, c1); g.addColorStop(1, c2)
    ctx.fillStyle = g; ctx.fill()
    ctx.strokeStyle = '#3d5a4a'; ctx.lineWidth = 3; ctx.stroke()
    ctx.strokeStyle = 'rgba(40,70,60,0.5)'; ctx.lineWidth = 2
    for (let k = 0; k < 10; k++) {
      const sx = x + t.r(-w * 0.3, w * 0.3)
      ctx.beginPath(); ctx.moveTo(sx, base - h * t.r(0.2, 0.8)); ctx.lineTo(sx + t.r(-20, 20), base - t.r(10)); ctx.stroke()
    }
  }
  peak(W * 0.2, H * 0.62, 520, 420, '#2f7d6f', '#a7c49a')
  peak(W * 0.55, H * 0.6, 460, 330, '#3c8a74', '#b5cfa2')
  peak(W * 0.35, H * 0.66, 380, 240, '#24685f', '#9dbd8d')
  peak(W * 0.9, H * 0.64, 420, 280, '#2f7d6f', '#a7c49a')
  // 물결
  const waterY = H * 0.66
  ctx.fillStyle = '#6f97a8'; ctx.fillRect(0, waterY, W, H - waterY)
  ctx.strokeStyle = '#e8f0ee'; ctx.lineWidth = 3
  for (let y = waterY + 12; y < H; y += 22) {
    for (let x = (y / 22 % 2) * 20; x < W + 20; x += 40) {
      ctx.beginPath(); ctx.arc(x, y, 18, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke()
    }
  }
  // 땅 & 바위
  ctx.fillStyle = '#9fb27d'
  ctx.beginPath(); ctx.moveTo(W * 0.5, H); ctx.quadraticCurveTo(W * 0.55, waterY - 10, W, waterY - 30); ctx.lineTo(W, H); ctx.fill()
  grain(ctx, W * 0.5, waterY - 30, W * 0.5, H, 5000, ['#7f9563', '#b7c48f', '#6d8457', '#c8c08a'], 5, t)
  const rock = (x, y, s) => {
    blob(ctx, x, y, s, s * 0.7, t, 10, 0.28)
    ctx.fillStyle = t.pick(['#6d8a8a', '#7f9a90', '#5c7a7a']); ctx.fill()
    ctx.strokeStyle = '#2f4a4a'; ctx.lineWidth = 3; ctx.stroke()
    ctx.strokeStyle = 'rgba(30,60,60,0.5)'; ctx.lineWidth = 2
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.arc(x + t.r(-s * 0.5, s * 0.5), y + t.r(-s * 0.3, s * 0.3), t.r(s * 0.2, s * 0.4), 0, 2); ctx.stroke() }
  }
  for (let i = 0; i < 9; i++) rock(t.r(W * 0.05, W * 0.95), t.r(waterY - 10, H - 30), t.r(40, 90))
  // 소나무
  const pine = (x, y, h) => {
    ctx.strokeStyle = '#7a3d24'; ctx.lineWidth = h * 0.06; ctx.lineCap = 'round'
    ctx.beginPath(); ctx.moveTo(x, y)
    const pts = [[x + h * 0.15, y - h * 0.3], [x - h * 0.1, y - h * 0.6], [x + h * 0.08, y - h]]
    ctx.bezierCurveTo(...pts[0], ...pts[1], ...pts[2]); ctx.stroke()
    ctx.strokeStyle = 'rgba(40,15,5,0.5)'; ctx.lineWidth = 2
    for (let k = 0; k < 14; k++) { const yy = y - t.r(h * 0.9); ctx.beginPath(); ctx.arc(x + t.r(-6, 6), yy, 6, 0, 3); ctx.stroke() }
    for (let k = 0; k < 7; k++) {
      const by = y - h * t.r(0.4, 1), bx = x + t.r(-h * 0.08, h * 0.08)
      const dir = k % 2 ? 1 : -1
      const ex = bx + dir * h * t.r(0.2, 0.42), ey = by - t.r(10, 30)
      ctx.strokeStyle = '#6b3520'; ctx.lineWidth = h * 0.02
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke()
      for (let m = 0; m < 5; m++) {
        const cx = bx + (ex - bx) * (m / 4) + t.r(-10, 10), cy = by + (ey - by) * (m / 4) - t.r(4, 12)
        ctx.fillStyle = t.pick(['#1f5a3a', '#2d6e45', '#3c7f50'])
        ctx.beginPath(); ctx.ellipse(cx, cy, h * 0.07, h * 0.03, t.r(-0.2, 0.2), Math.PI, 0); ctx.fill()
        ctx.strokeStyle = 'rgba(200,230,190,0.4)'; ctx.lineWidth = 1
        for (let q = -3; q <= 3; q++) { ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + q * h * 0.02, cy - h * 0.028); ctx.stroke() }
      }
    }
  }
  pine(W * 0.72, H * 0.98, 520)
  pine(W * 0.93, H * 0.9, 380)
  // 학
  const crane = (x, y, s, flip) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(flip ? -s : s, s)
    ctx.fillStyle = '#fbfaf5'; ctx.strokeStyle = '#333'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 16, -0.2, 0, 7); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.moveTo(-30, 4); ctx.lineTo(-62, 14); ctx.lineTo(-28, -6); ctx.fill()
    ctx.strokeStyle = '#222'; ctx.lineWidth = 5
    ctx.beginPath(); ctx.moveTo(30, -6); ctx.quadraticCurveTo(46, -40, 36, -62); ctx.stroke()
    ctx.fillStyle = '#d63b2f'; ctx.beginPath(); ctx.arc(36, -64, 5, 0, 7); ctx.fill()
    ctx.strokeStyle = '#555'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(38, -64); ctx.lineTo(58, -58); ctx.stroke()
    ctx.strokeStyle = '#333'; ctx.lineWidth = 2
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(4, 70); ctx.moveTo(8, 12); ctx.lineTo(16, 70); ctx.stroke()
    ctx.restore()
  }
  crane(W * 0.62, H * 0.82, 1.1, false)
  crane(W * 0.42, H * 0.25, 0.8, true)
  // 불로초
  for (let i = 0; i < 14; i++) {
    const x = t.r(W * 0.5, W * 0.98), y = t.r(H * 0.78, H * 0.98)
    ctx.strokeStyle = '#7a3a24'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + t.r(-6, 6), y - 22); ctx.stroke()
    ctx.fillStyle = t.pick(['#b8452c', '#c96a2f', '#a33a26'])
    ctx.beginPath(); ctx.ellipse(x, y - 24, 16, 9, 0, Math.PI, 0); ctx.fill()
    ctx.strokeStyle = '#f1d38a'; ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.ellipse(x, y - 24, 11, 5, 0, Math.PI, 0); ctx.stroke()
  }
  // 거북
  ctx.save(); ctx.translate(W * 0.2, H * 0.88)
  ctx.fillStyle = '#5e7a4a'; ctx.beginPath(); ctx.ellipse(0, 0, 46, 26, 0, Math.PI, 0); ctx.fill()
  ctx.strokeStyle = '#2f4a2a'; ctx.lineWidth = 2
  for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 15, 0); ctx.lineTo(k * 10, -24); ctx.stroke() }
  ctx.fillStyle = '#7f9a5e'; ctx.beginPath(); ctx.ellipse(52, -6, 12, 8, 0, 0, 7); ctx.fill()
  ctx.restore()
}

export const SCENES = {
  palace: { draw: palace },
  hanok: { draw: hanok },
  chaekgado: { draw: chaekgado },
  sipjangsaeng: { draw: sipjangsaeng }
}

export function drawScene(ctx, id, W, H) {
  ctx.save()
  SCENES[id].draw(ctx, W, H)
  ctx.restore()
}
