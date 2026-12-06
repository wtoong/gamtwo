// 확대/이동이 되는 그림 화면 (손가락 하나: 이동 또는 칠하기, 두 손가락: 확대/이동)
import { h } from './util.js'

export class Viewport {
  constructor({ worldW, worldH, draw, onTap, mode = 'pan', onDraw, overlay }) {
    this.worldW = worldW
    this.worldH = worldH
    this.drawFn = draw
    this.overlayFn = overlay
    this.onTap = onTap
    this.onDraw = onDraw
    this.mode = mode
    this.scale = 1
    this.ox = 0
    this.oy = 0
    this.pointers = new Map()
    this.canvas = h('canvas.vp-canvas')
    this.zoomUi = h('div.vp-zoom',
      h('button', { onclick: () => this.zoomBy(1.5), title: '확대' }, '＋'),
      h('button', { onclick: () => this.zoomBy(1 / 1.5), title: '축소' }, '－'),
      h('button', { onclick: () => this.fit(), title: '전체 보기' }, '⤢'))
    this.el = h('div.vp', this.canvas, this.zoomUi)
    this.ctx = this.canvas.getContext('2d')
    this._fitted = false
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(this.el)
    const c = this.canvas
    c.addEventListener('pointerdown', (e) => this.down(e))
    c.addEventListener('pointermove', (e) => this.move(e))
    c.addEventListener('pointerup', (e) => this.up(e))
    c.addEventListener('pointercancel', (e) => this.up(e, true))
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const r = c.getBoundingClientRect()
      this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top)
    }, { passive: false })
  }

  destroy() { this.ro.disconnect() }

  resize() {
    const r = this.el.getBoundingClientRect()
    if (!r.width || !r.height) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.vw = r.width
    this.vh = r.height
    this.dpr = dpr
    this.canvas.width = Math.round(r.width * dpr)
    this.canvas.height = Math.round(r.height * dpr)
    if (!this._fitted) {
      this._fitted = true
      if (this._pendingFocus) this.focus(...this._pendingFocus)
      else this.fit()
    } else this.clamp()
    this.render()
  }

  fitScale() { return Math.min(this.vw / this.worldW, this.vh / this.worldH) }

  fit() {
    if (!this.vw) return
    this.scale = this.fitScale()
    this.ox = (this.vw - this.worldW * this.scale) / 2
    this.oy = (this.vh - this.worldH * this.scale) / 2
    this.render()
  }

  // 특정 영역(x,y,w,h)이 꽉 차게 보이도록
  focus(x, y, w, hgt, pad = 1.6) {
    if (!this.vw) { this._pendingFocus = [x, y, w, hgt, pad]; return }
    const s = Math.min(this.vw / (w * pad), this.vh / (hgt * pad))
    this.scale = Math.min(s, this.maxScale())
    this.ox = this.vw / 2 - (x + w / 2) * this.scale
    this.oy = this.vh / 2 - (y + hgt / 2) * this.scale
    this.clamp()
    this.render()
  }

  maxScale() { return Math.max(this.fitScale() * 12, 3) }

  zoomBy(f, cx = this.vw / 2, cy = this.vh / 2) {
    const ns = Math.min(this.maxScale(), Math.max(this.fitScale() * 0.9, this.scale * f))
    const wx = (cx - this.ox) / this.scale, wy = (cy - this.oy) / this.scale
    this.scale = ns
    this.ox = cx - wx * ns
    this.oy = cy - wy * ns
    this.clamp()
    this.render()
  }

  clamp() {
    const W = this.worldW * this.scale, H = this.worldH * this.scale
    const mx = Math.min(this.vw * 0.5, W * 0.5), my = Math.min(this.vh * 0.5, H * 0.5)
    if (W <= this.vw) this.ox = Math.min(Math.max(this.ox, -mx * 0.2), this.vw - W + mx * 0.2)
    else this.ox = Math.min(mx, Math.max(this.vw - W - mx, this.ox))
    if (H <= this.vh) this.oy = Math.min(Math.max(this.oy, -my * 0.2), this.vh - H + my * 0.2)
    else this.oy = Math.min(my, Math.max(this.vh - H - my, this.oy))
  }

  toWorld(sx, sy) { return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale } }
  local(e) {
    const r = this.canvas.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  down(e) {
    this.canvas.setPointerCapture?.(e.pointerId)
    const p = this.local(e)
    this.pointers.set(e.pointerId, { ...p, sx: p.x, sy: p.y, t0: performance.now() })
    if (this.pointers.size === 1) {
      this.moved = false
      this.gesture = this.mode === 'draw' ? 'draw' : 'pan'
      if (this.gesture === 'draw') this.onDraw?.start(this.toWorld(p.x, p.y), this)
    } else if (this.pointers.size === 2) {
      if (this.gesture === 'draw') this.onDraw?.cancel?.()
      this.gesture = 'pinch'
      const [a, b] = [...this.pointers.values()]
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: this.scale, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, ox: this.ox, oy: this.oy }
    }
  }

  move(e) {
    const pt = this.pointers.get(e.pointerId)
    if (!pt) return
    const p = this.local(e)
    const dx = p.x - pt.x, dy = p.y - pt.y
    pt.x = p.x; pt.y = p.y
    if (Math.hypot(p.x - pt.sx, p.y - pt.sy) > 8) this.moved = true
    if (this.gesture === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()]
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
      const P = this.pinch
      const ns = Math.min(this.maxScale(), Math.max(this.fitScale() * 0.9, P.s * (d / P.d)))
      const wx = (P.mx - P.ox) / P.s, wy = (P.my - P.oy) / P.s
      this.scale = ns
      this.ox = mx - wx * ns
      this.oy = my - wy * ns
      this.clamp()
      this.render()
    } else if (this.gesture === 'pan') {
      this.ox += dx; this.oy += dy
      this.clamp()
      this.render()
    } else if (this.gesture === 'draw') {
      this.onDraw?.move(this.toWorld(p.x, p.y), this)
    }
  }

  up(e, cancelled) {
    const pt = this.pointers.get(e.pointerId)
    if (!pt) return
    this.pointers.delete(e.pointerId)
    if (this.gesture === 'draw' && this.pointers.size === 0) {
      cancelled ? this.onDraw?.cancel?.() : this.onDraw?.end?.(this)
      this.gesture = null
    } else if (this.gesture === 'pan' && this.pointers.size === 0) {
      if (!cancelled && !this.moved && performance.now() - pt.t0 < 600) {
        const w = this.toWorld(pt.x, pt.y)
        this.onTap?.(w.x, w.y, { scale: this.scale, sx: pt.x, sy: pt.y })
      }
      this.gesture = null
    } else if (this.gesture === 'pinch' && this.pointers.size === 0) {
      this.gesture = null
    }
  }

  render() {
    if (this._raf) return
    this._raf = requestAnimationFrame(() => {
      this._raf = 0
      this.paint()
    })
  }

  paint() {
    const { ctx, dpr } = this
    if (!dpr) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#20232a'
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(dpr * this.scale, 0, 0, dpr * this.scale, dpr * this.ox, dpr * this.oy)
    ctx.imageSmoothingEnabled = this.scale < 2.5
    this.drawFn?.(ctx, this)
    if (this.overlayFn) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      this.overlayFn(ctx, this)
    }
  }

  // 화면 좌표 변환 (overlay 에서 사용)
  toScreen(x, y) { return { x: x * this.scale + this.ox, y: y * this.scale + this.oy } }
}
