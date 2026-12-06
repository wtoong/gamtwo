// 찾기 화면 / 결과 화면 / 선생님 진행 화면에서 쓰는 합성 그림 보기
import { Viewport } from './viewport.js'

export class SeekView {
  // opts: {bg: canvas, onTap(x,y,info)}
  constructor({ bg, onTap }) {
    this.bg = bg
    this.hiders = [] // {id, x,y,w,h, img, name, color}
    this.found = new Map() // hiderId -> {byName}
    this.reveal = false
    this.highlight = null
    this.effects = []
    this.vp = new Viewport({
      worldW: bg.width,
      worldH: bg.height,
      draw: (ctx) => this.draw(ctx),
      overlay: (ctx, vp) => this.overlay(ctx, vp),
      onTap: (x, y, info) => {
        this.effect(x, y, 'tap')
        onTap?.(x, y, info)
      }
    })
    this.el = this.vp.el
  }

  destroy() { this.vp.destroy(); cancelAnimationFrame(this._anim) }

  async setHiders(list) {
    const loaded = await Promise.all(list.map((hd) => new Promise((res) => {
      const img = new Image()
      img.onload = () => res({ ...hd, img })
      img.onerror = () => res({ ...hd, img: null })
      img.src = hd.png
    })))
    this.hiders = loaded
    this.vp.render()
  }

  setFound(list) {
    this.found = new Map(list.map((f) => [f.id, f]))
    this.vp.render()
  }

  setReveal(v) { this.reveal = v; this.vp.render() }
  setHighlight(id) { this.highlight = id; this.vp.render() }

  effect(x, y, kind) {
    this.effects.push({ x, y, kind, t0: performance.now() })
    this.animate()
  }

  animate() {
    cancelAnimationFrame(this._anim)
    const step = () => {
      const now = performance.now()
      this.effects = this.effects.filter((e) => now - e.t0 < 900)
      this.vp.render()
      if (this.effects.length) this._anim = requestAnimationFrame(step)
    }
    this._anim = requestAnimationFrame(step)
  }

  draw(ctx) {
    ctx.drawImage(this.bg, 0, 0)
    for (const hd of this.hiders) if (hd.img) ctx.drawImage(hd.img, hd.x, hd.y, hd.w, hd.h)
  }

  overlay(ctx, vp) {
    const now = performance.now()
    ctx.save()
    ctx.font = 'bold 14px system-ui, sans-serif'
    ctx.textAlign = 'center'
    for (const hd of this.hiders) {
      const f = this.found.get(hd.id)
      const show = f || this.reveal || hd.id === this.highlight
      if (!show) continue
      const a = vp.toScreen(hd.x, hd.y), b = vp.toScreen(hd.x + hd.w, hd.y + hd.h)
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2
      const r = Math.max(18, Math.hypot(b.x - a.x, b.y - a.y) / 2 + 6)
      ctx.lineWidth = 4
      ctx.strokeStyle = f ? '#2ee86b' : hd.id === this.highlight ? '#ffe14d' : '#ff4d6d'
      ctx.setLineDash(f ? [] : [8, 6])
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke()
      const label = (hd.name || f?.name || '') + (f?.byName ? ` ← ${f.byName}` : '')
      if (label) {
        const tw = ctx.measureText(label).width + 12
        ctx.fillStyle = 'rgba(0,0,0,0.7)'
        ctx.fillRect(cx - tw / 2, cy + r + 4, tw, 20)
        ctx.fillStyle = '#fff'
        ctx.fillText(label, cx, cy + r + 19)
      }
    }
    ctx.setLineDash([])
    for (const e of this.effects) {
      const k = (now - e.t0) / 900
      const p = vp.toScreen(e.x, e.y)
      ctx.globalAlpha = 1 - k
      ctx.lineWidth = 4
      if (e.kind === 'miss') {
        ctx.strokeStyle = '#ff3b3b'
        const s = 14
        ctx.beginPath(); ctx.moveTo(p.x - s, p.y - s); ctx.lineTo(p.x + s, p.y + s); ctx.moveTo(p.x + s, p.y - s); ctx.lineTo(p.x - s, p.y + s); ctx.stroke()
      } else {
        ctx.strokeStyle = e.kind === 'hit' ? '#2ee86b' : '#ffffff'
        ctx.beginPath(); ctx.arc(p.x, p.y, 10 + k * 30, 0, Math.PI * 2); ctx.stroke()
      }
    }
    ctx.restore()
  }
}
