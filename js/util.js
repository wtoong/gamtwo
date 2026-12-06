export const CFG = Object.assign(
  { transport: 'trystero', appId: 'gamtwo.dokkaebi-gamtu.v1', turn: [], relayUrls: [], stun: [], slots: 10 },
  window.GAMTWO_CONFIG || {}
)

// URL 로 시험용 덮어쓰기: ?transport=local
{
  const q = new URLSearchParams(location.search)
  if (q.get('transport')) CFG.transport = q.get('transport')
  // 개발용: ?relay=ws://localhost:7777 로 시그널링 중계 서버를 바꿔 시험
  if (q.get('relay')) CFG.relayUrls = q.getAll('relay')
}

export const $ = (sel, root = document) => root.querySelector(sel)

// 작은 DOM 헬퍼: h('div.cls', {onclick}, child...)
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.')
  const el = document.createElement(name || 'div')
  if (classes.length) el.className = classes.join(' ')
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props)
    props = null
  }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v)
    else if (k === 'html') el.innerHTML = v
    else if (k in el && k !== 'list') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue
    el.append(c instanceof Node ? c : document.createTextNode(String(c)))
  }
  return el
}

export function mount(el) {
  const app = $('#app')
  app.replaceChildren(el)
  return el
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function makeCode(n = 5) {
  const a = crypto.getRandomValues(new Uint8Array(n))
  return Array.from(a, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('')
}
export function cleanCode(s) {
  return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
}
export function randomId(n = 12) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join('')
}

export function hashStr(s) {
  let x = 2166136261
  for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619)
  return x >>> 0
}

let toastTimer
export function toast(msg, kind = '') {
  let el = $('#toast')
  if (!el) { el = h('div'); el.id = 'toast'; document.body.append(el) }
  el.className = 'show ' + kind
  el.textContent = msg
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (el.className = ''), 2600)
}

export function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function debounce(fn, ms) {
  let t
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms) }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('그림을 불러오지 못했어요: ' + src))
    img.src = src
  })
}

export function blobToDataURL(blob) {
  return new Promise((resolve) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.readAsDataURL(blob)
  })
}

// 화면 꺼짐 방지
let wakeLock = null
let wantWake = false
export async function keepAwake() {
  wantWake = true
  try {
    if ('wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen')
      wakeLock.addEventListener('release', () => (wakeLock = null))
    }
  } catch (e) {
    console.warn('wake lock 실패', e)
  }
}
document.addEventListener('visibilitychange', () => {
  if (wantWake && document.visibilityState === 'visible') keepAwake()
})
export const wakeLockSupported = () => 'wakeLock' in navigator

export async function enterFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen()
  } catch {}
}

export const PLAYER_COLORS = ['#e63946', '#1d7bf2', '#f4a100', '#8e44ad', '#16a085', '#ff5fa2', '#2ecc71', '#ff7f11', '#00b4d8', '#c0392b', '#6c5ce7', '#d35400']

export function joinUrl(code) {
  const u = new URL(location.href)
  u.search = ''
  u.hash = ''
  u.searchParams.set('r', code)
  if (CFG.transport !== 'trystero') u.searchParams.set('transport', CFG.transport)
  const relays = new URLSearchParams(location.search).getAll('relay')
  for (const r of relays) u.searchParams.append('relay', r)
  return u.toString()
}
