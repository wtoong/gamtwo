// 숨는 사람 화면: 자리 정하기 → 덧칠하기
import { h, toast } from './util.js'
import { Viewport } from './viewport.js'
import { makeMask, makeDefaultPaint, compose } from './character.js'

const PALETTE = ['#1b1b1b', '#ffffff', '#c8433a', '#2d4f8a', '#f1d36b', '#3d7a5a', '#7a4a2a', '#a99f8d', '#e8dcc2', '#6f8a6a', '#f08a2a', '#3a3d42', '#8fb8d8', '#b48f63']

export class Painter {
  // opts: {bg: HTMLCanvasElement (원본 크기), size:{w,h}, color, eyes, pos:{x,y}|null, savedPaint: dataURL|null, onChange(state), onReady()}
  constructor(opts) {
    this.o = opts
    this.bg = opts.bg
    this.w = opts.size.w
    this.hgt = opts.size.h
    this.mask = makeMask(this.w, this.hgt)
    this.paintC = makeDefaultPaint(this.w, this.hgt, opts.color)
    this.pctx = this.paintC.getContext('2d', { willReadFrequently: true })
    this.comp = compose(this.paintC, this.mask, opts.eyes)
    this.pos = opts.pos || null
    this.step = this.pos ? 'paint' : 'place'
    this.tool = 'brush'
    this.lastPaintTool = 'brush'
    this.sizeIdx = 1
    this.color = '#6f8a6a'
    this.recent = []
    this.undo = []
    this.bgCtx = this.bg.getContext('2d', { willReadFrequently: true })
    if (opts.savedPaint) this.restore(opts.savedPaint)

    this.vp = new Viewport({
      worldW: this.bg.width,
      worldH: this.bg.height,
      draw: (ctx, vp) => this.draw(ctx, vp),
      overlay: (ctx, vp) => this.overlay(ctx, vp),
      onTap: (x, y) => this.tap(x, y),
      mode: this.step === 'paint' ? 'draw' : 'pan',
      onDraw: {
        start: (p) => this.strokeStart(p),
        move: (p) => this.strokeMove(p),
        end: () => this.strokeEnd(),
        cancel: () => this.strokeCancel()
      }
    })
    this.toolbar = h('div.toolbar')
    this.hint = h('div.hint')
    this.el = h('div.painter', this.hint, this.vp.el, this.toolbar)
    this.renderToolbar()
    if (this.step === 'paint') this.vp.focus(this.pos.x, this.pos.y, this.w, this.hgt, 2.4)
  }

  destroy() { this.vp.destroy() }

  get brushSize() { return [0.05, 0.1, 0.2][this.sizeIdx] * this.hgt }

  setStep(step) {
    this.step = step
    this.vp.mode = step === 'paint' ? 'draw' : 'pan'
    if (step === 'paint') this.vp.focus(this.pos.x, this.pos.y, this.w, this.hgt, 2.4)
    else this.vp.fit()
    this.renderToolbar()
    this.vp.render()
  }

  tap(x, y) {
    if (this.step !== 'place') return
    this.pos = {
      x: Math.round(Math.min(this.bg.width - this.w, Math.max(0, x - this.w / 2))),
      y: Math.round(Math.min(this.bg.height - this.hgt, Math.max(0, y - this.hgt / 2)))
    }
    this.renderToolbar()
    this.vp.render()
    this.changed()
  }

  // 화면 그리기
  draw(ctx) {
    ctx.drawImage(this.bg, 0, 0)
    if (!this.pos) return
    const smooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(this.comp, this.pos.x, this.pos.y)
    ctx.imageSmoothingEnabled = smooth
  }

  overlay(ctx, vp) {
    if (!this.pos) return
    const a = vp.toScreen(this.pos.x, this.pos.y)
    const b = vp.toScreen(this.pos.x + this.w, this.pos.y + this.hgt)
    ctx.save()
    ctx.setLineDash([6, 5])
    ctx.lineWidth = 2
    ctx.strokeStyle = this.step === 'place' ? '#ffe14d' : 'rgba(255,255,255,0.55)'
    ctx.strokeRect(a.x - 4, a.y - 4, b.x - a.x + 8, b.y - a.y + 8)
    ctx.restore()
  }

  // 칠하기
  local(p) { return { x: p.x - this.pos.x, y: p.y - this.pos.y } }

  strokeStart(p) {
    if (this.tool === 'eyedrop') {
      this.pickColor(p)
      this.stroking = false
      return
    }
    this.pushUndo()
    this.stroking = true
    this.last = this.local(p)
    this.dab(this.last, this.last)
  }

  strokeMove(p) {
    if (!this.stroking) return
    const q = this.local(p)
    this.dab(this.last, q)
    this.last = q
  }

  strokeEnd() {
    if (!this.stroking) return
    this.stroking = false
    this.changed()
  }

  strokeCancel() {
    if (!this.stroking) return
    this.stroking = false
    this.popUndo()
  }

  dab(a, b) {
    const ctx = this.pctx
    const s = this.brushSize
    if (this.tool === 'speckle') {
      const n = Math.max(3, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 2) + 4)
      ctx.fillStyle = this.color
      for (let i = 0; i < n; i++) {
        const t = Math.random()
        const ang = Math.random() * Math.PI * 2, r = Math.random() * s * 0.9
        const x = a.x + (b.x - a.x) * t + Math.cos(ang) * r
        const y = a.y + (b.y - a.y) * t + Math.sin(ang) * r
        const d = Math.max(1, s * (0.12 + Math.random() * 0.15))
        ctx.fillRect(x - d / 2, y - d / 2, d, d)
      }
    } else {
      ctx.strokeStyle = this.color
      ctx.lineWidth = s
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x + 0.01, b.y)
      ctx.stroke()
    }
    this.recompose()
  }

  fillAll() {
    this.pushUndo()
    this.pctx.fillStyle = this.color
    this.pctx.fillRect(0, 0, this.w, this.hgt)
    this.recompose()
    this.changed()
  }

  pickColor(p) {
    const x = Math.floor(p.x), y = Math.floor(p.y)
    let d
    const lx = x - this.pos.x, ly = y - this.pos.y
    if (lx >= 0 && ly >= 0 && lx < this.w && ly < this.hgt) {
      const c = this.comp.getContext('2d').getImageData(lx, ly, 1, 1).data
      if (c[3] > 200) d = c
    }
    if (!d) {
      if (x < 0 || y < 0 || x >= this.bg.width || y >= this.bg.height) return
      d = this.bgCtx.getImageData(x, y, 1, 1).data
    }
    const hex = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('')
    this.setColor(hex, true)
    this.tool = this.lastPaintTool
    this.renderToolbar()
    toast('색을 골랐어요')
  }

  setColor(c, remember) {
    this.color = c
    if (remember) {
      this.recent = [c, ...this.recent.filter((x) => x !== c)].slice(0, 6)
    }
    this.renderToolbar()
  }

  recompose() {
    compose(this.paintC, this.mask, this.o.eyes, this.comp)
    this.vp.render()
  }

  pushUndo() {
    this.undo.push(this.pctx.getImageData(0, 0, this.w, this.hgt))
    if (this.undo.length > 30) this.undo.shift()
  }

  popUndo() {
    const d = this.undo.pop()
    if (!d) return false
    this.pctx.putImageData(d, 0, 0)
    this.recompose()
    return true
  }

  changed() { this.o.onChange?.(this) }

  // 내보내기
  // 보낼 그림: 되면 WebP(점묘 무늬도 작게), 안 되면 PNG
  pngDataURL() {
    const webp = this.comp.toDataURL('image/webp', 0.9)
    return webp.startsWith('data:image/webp') ? webp : this.comp.toDataURL('image/png')
  }
  paintDataURL() { return this.paintC.toDataURL('image/png') }
  restore(dataUrl) {
    const img = new Image()
    img.onload = () => {
      this.pctx.clearRect(0, 0, this.w, this.hgt)
      this.pctx.drawImage(img, 0, 0, this.w, this.hgt)
      this.recompose()
    }
    img.src = dataUrl
  }

  // 도구 모음
  renderToolbar() {
    const tb = this.toolbar
    if (this.step === 'place') {
      this.hint.textContent = this.pos ? '이 자리가 좋으면 “여기 숨기”를 눌러요. 다른 곳을 누르면 옮겨져요.' : '그림에서 숨을 곳을 손가락으로 콕 눌러요.'
      tb.replaceChildren(
        h('button.big.primary', { disabled: !this.pos, onclick: () => this.setStep('paint') }, '여기 숨기 ✔'))
      return
    }
    this.hint.textContent = '한 손가락으로 칠하고, 두 손가락으로 움직이거나 확대해요. 스포이드로 배경 색을 콕 집어 오세요.'
    const toolBtn = (id, label) => h('button.tool' + (this.tool === id ? '.on' : ''), {
      onclick: () => {
        this.tool = id
        if (id !== 'eyedrop') this.lastPaintTool = id
        this.renderToolbar()
      }
    }, label)
    const swatch = (c, cls = '') => h('button.swatch' + cls + (this.color === c ? '.on' : ''), { style: { background: c }, title: c, onclick: () => this.setColor(c, false) })
    tb.replaceChildren(
      h('div.tgroup',
        toolBtn('eyedrop', '💧 스포이드'),
        toolBtn('brush', '🖌️ 붓'),
        toolBtn('speckle', '✨ 점묘')),
      h('div.tgroup',
        ...['작게', '보통', '크게'].map((l, i) => h('button.size' + (this.sizeIdx === i ? '.on' : ''), { onclick: () => { this.sizeIdx = i; this.renderToolbar() } },
          h('span.dot', { style: { width: 6 + i * 6 + 'px', height: 6 + i * 6 + 'px' } }), l))),
      h('div.tgroup.colors',
        h('span.current', { style: { background: this.color } }),
        ...this.recent.map((c) => swatch(c, '.recent')),
        ...PALETTE.map((c) => swatch(c))),
      h('div.tgroup',
        h('button', { onclick: () => { this.popUndo() ? this.changed() : toast('더 되돌릴 게 없어요') } }, '↩️ 되돌리기'),
        h('button', { onclick: () => this.fillAll() }, '🪣 전체 칠하기'),
        h('button', { onclick: () => this.vp.fit() }, '🔭 멀리서 보기'),
        h('button', { onclick: () => this.vp.focus(this.pos.x, this.pos.y, this.w, this.hgt, 2.4) }, '🔍 가까이'),
        h('button', { onclick: () => this.setStep('place') }, '📍 자리 옮기기'))
    )
  }
}
