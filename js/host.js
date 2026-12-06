// 선생님(호스트) 화면과 게임 판정. 모든 상태는 이 기기의 메모리에 있고 IndexedDB 에 백업됩니다.
import { h, mount, toast, makeCode, fmtTime, debounce, keepAwake, enterFullscreen, PLAYER_COLORS, joinUrl, CFG } from './util.js'
import { idbGet, idbSet, idbDel } from './store.js'
import { openHost } from './transport/index.js'
import { openDiagnostics } from './diag.js'
import { loadScenes, canvasFromSrc, canvasFromBlob, compressImage } from './bg.js'
import { charSize, makeDefaultPaint, makeMask, compose, alphaOf } from './character.js'
import { SeekView } from './seekview.js'
import qrcode from '../vendor/qrcode.js'

const SAVE_KEY = 'host-game'
const MODES = {
  all: { title: '모두 숨고 모두 찾기', desc: '모두가 숨은 뒤, 모두가 친구들을 찾아요. 한 판에 다 함께 할 수 있어요.', icon: '🌀' },
  team: { title: '팀 대항', desc: 'A팀이 숨고 B팀이 찾은 뒤, 다음 판에 바꿔요. 팀 점수를 겨뤄요.', icon: '⚔️' },
  tagger: { title: '술래 정하기', desc: '술래 몇 명이 나머지 친구들을 찾아요. 술래는 선생님이 누르거나 무작위로 정해요.', icon: '🙈' }
}
const DEFAULT_SETTINGS = { mode: 'all', hideSec: 180, seekSec: 180, size: 'm', eyes: true, cooldownSec: 2, sceneId: 'palace' }

let G = null // 저장되는 게임 상태
let T = null // 전송 계층
let scenes = []
let bgCanvas = null
let bgBlob = null
const conn2pid = new Map()
const pid2conn = new Map()
const alpha = new Map() // hiderId -> {w,h,a}
const cooldown = new Map()
const sentHiders = new Map() // connId -> round
let ui = {} // 현재 화면 요소
let tickTimer = null
let phaseTimer = null

const now = () => Date.now()
const players = () => Object.values(G.players)
const online = () => players().filter((p) => p.online)

export async function startHost() {
  keepAwake()
  scenes = await loadScenes()
  const saved = await idbGet(SAVE_KEY)
  if (saved && now() - saved.savedAt < 6 * 3600e3 && saved.code) {
    mount(h('div.page.center',
      h('div.card',
        h('h2', '진행 중이던 방이 있어요'),
        h('p', `방 코드 `, h('b.code-inline', saved.code), ` · 학생 ${Object.keys(saved.players || {}).length}명 · ${saved.round || 0}판째`),
        h('p.muted', '선생님 화면이 새로고침되거나 꺼졌다 켜져도 이어서 할 수 있어요. 학생들은 그대로 두면 자동으로 다시 연결돼요.'),
        h('div.row',
          h('button.big.primary', { onclick: () => resume(saved) }, '이어하기'),
          h('button.big', { onclick: async () => { await idbDel(SAVE_KEY); setupScreen() } }, '새로 시작')))))
    return
  }
  setupScreen()
}

// ───────────── 설정 화면 ─────────────
function setupScreen(existing) {
  const s = { ...DEFAULT_SETTINGS, ...(existing || JSON.parse(localStorage.getItem('gamtwo-settings') || 'null') || {}) }
  let upload = null // {blob,w,h,canvas,name}
  if (existing && G?.bg?.kind === 'upload' && bgBlob) upload = { blob: bgBlob, w: G.bg.w, h: G.bg.h, name: G.bg.title, id: G.bg.id, canvas: bgCanvas }
  let sel = existing && G?.bg?.kind === 'upload' ? 'upload' : s.sceneId
  const body = h('div.setup')
  const fileInput = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: async (e) => {
    const f = e.target.files[0]
    if (!f) return
    toast('그림을 줄이는 중…')
    const c = await compressImage(f)
    upload = { ...c, name: f.name.replace(/\.[^.]+$/, ''), id: makeCode(8) }
    sel = 'upload'
    toast(`그림 준비 완료 (${Math.round(c.blob.size / 1024)}KB, ${c.w}×${c.h})`)
    render()
  } })
  const opt = (label, val, cur, set) => h('button.opt' + (cur === val ? '.on' : ''), { onclick: () => { set(val); render() } }, label)
  const render = () => {
    body.replaceChildren(
      h('section',
        h('h3', '1. 숨을 그림 고르기'),
        h('div.scene-grid',
          ...scenes.map((sc) => h('button.scene' + (sel === sc.id ? '.on' : ''), { onclick: () => { sel = sc.id; render() } },
            h('img', { src: sc.thumb, alt: sc.title }), h('span', sc.title))),
          h('button.scene.upload' + (sel === 'upload' ? '.on' : ''), { onclick: () => (upload ? ((sel = 'upload'), render()) : fileInput.click()) },
            upload ? h('img', { src: upload.canvas ? upload.canvas.toDataURL('image/jpeg', 0.5) : '' }) : h('div.plus', '＋'),
            h('span', upload ? '올린 그림' : '내 그림 올리기')),
          upload && h('button.ghost.small', { onclick: () => fileInput.click() }, '다른 그림 올리기')),
        h('p.muted', '사진이나 그림 파일, 또는 태블릿 카메라로 찍은 그림을 올릴 수 있어요. 자동으로 작게 줄여서 학생들에게 보내요.')),
      h('section',
        h('h3', '2. 놀이 방식'),
        h('div.mode-grid', ...Object.entries(MODES).map(([k, m]) => h('button.mode' + (s.mode === k ? '.on' : ''), { onclick: () => { s.mode = k; render() } },
          h('div.icon', m.icon), h('b', m.title), h('p', m.desc))))),
      h('section.settings',
        h('h3', '3. 시간과 난이도'),
        h('div.setrow', h('label', '숨는 시간'), ...[60, 120, 180, 300].map((v) => opt(`${v / 60}분`, v, s.hideSec, (x) => (s.hideSec = x)))),
        h('div.setrow', h('label', '찾는 시간'), ...[60, 120, 180, 300].map((v) => opt(`${v / 60}분`, v, s.seekSec, (x) => (s.seekSec = x)))),
        h('div.setrow', h('label', '캐릭터 크기'), opt('작게(어려움)', 's', s.size, (x) => (s.size = x)), opt('보통', 'm', s.size, (x) => (s.size = x)), opt('크게(쉬움)', 'l', s.size, (x) => (s.size = x))),
        h('div.setrow', h('label', '도깨비 눈'), opt('보이기(쉬움)', true, s.eyes, (x) => (s.eyes = x)), opt('숨기기(어려움)', false, s.eyes, (x) => (s.eyes = x))),
        h('div.setrow', h('label', '헛짚으면 쉬기'), ...[1, 2, 3, 5].map((v) => opt(`${v}초`, v, s.cooldownSec, (x) => (s.cooldownSec = x))))),
      h('div.row.sticky-bottom',
        existing && h('button.big', { onclick: () => lobbyScreen() }, '취소'),
        h('button.big.primary', { onclick: go }, existing ? '이대로 바꾸기' : '방 만들기 ▶'))
    )
  }
  const go = async () => {
    if (sel === 'upload' && !upload) return toast('그림을 먼저 올려 주세요')
    const { sceneId: _drop, ...rest } = s
    const settings = { ...rest, sceneId: sel === 'upload' ? s.sceneId : sel }
    localStorage.setItem('gamtwo-settings', JSON.stringify(settings))
    let bg
    if (sel === 'upload') {
      bg = { kind: 'upload', id: upload.id, w: upload.w, h: upload.h, title: upload.name || '선생님 그림', caption: '' }
      bgBlob = upload.blob
      bgCanvas = upload.canvas || (await canvasFromBlob(upload.blob))
      await idbSet('bg:' + bg.id, bgBlob)
    } else {
      const sc = scenes.find((x) => x.id === sel)
      bg = { kind: 'scene', id: sc.id, src: sc.src, w: sc.w, h: sc.h, title: sc.title, caption: sc.caption }
      bgCanvas = await canvasFromSrc(sc.src)
      bgBlob = null
    }
    if (existing) {
      G.settings = settings
      G.bg = bg
      G.phase = 'lobby'
      G.hides = {}
      alpha.clear()
      sentHiders.clear()
      saveSoon()
      broadcast()
      lobbyScreen()
    } else {
      await createRoom(settings, bg)
    }
  }
  mount(h('div.page',
    h('header.top', h('h1', '👹 도깨비감투 숨바꼭질'), h('span.muted', '선생님 화면'),
      h('div.spacer'), h('button.ghost', { onclick: () => openDiagnostics(() => T, 'teacher') }, '🔍 연결 진단')),
    body, fileInput))
  render()
}

// ───────────── 방 만들기 / 이어하기 ─────────────
async function createRoom(settings, bg) {
  G = { code: makeCode(5), createdAt: now(), settings, bg, players: {}, round: 0, phase: 'lobby', endsAt: 0, hiders: [], seekers: [], hides: {}, teamTurn: 'A', lastResult: null }
  await connect()
  saveSoon()
  lobbyScreen()
}

async function resume(saved) {
  G = saved
  for (const p of players()) p.online = false
  if (G.bg.kind === 'upload') {
    bgBlob = await idbGet('bg:' + G.bg.id)
    if (!bgBlob) { toast('저장된 그림이 없어 기본 그림으로 바꿨어요'); const sc = scenes[0]; G.bg = { kind: 'scene', id: sc.id, src: sc.src, w: sc.w, h: sc.h, title: sc.title, caption: sc.caption } }
  }
  bgCanvas = G.bg.kind === 'upload' ? await canvasFromBlob(bgBlob) : await canvasFromSrc(G.bg.src)
  for (const [id, hd] of Object.entries(G.hides || {})) if (hd.png) alpha.set(id, await alphaOf(hd.png))
  await connect()
  if (G.phase === 'collect' || G.phase === 'seek-prep') { G.phase = 'hide'; G.endsAt = now() + 3000 }
  showPhase()
}

async function connect() {
  T = await openHost(G.code, {
    onJoin: () => {},
    onLeave: (connId) => {
      const pid = conn2pid.get(connId)
      conn2pid.delete(connId)
      sentHiders.delete(connId)
      if (pid && pid2conn.get(pid) === connId) {
        pid2conn.delete(pid)
        if (G.players[pid]) G.players[pid].online = false
        refresh()
        broadcast()
      }
    },
    onMessage: (connId, m) => handle(connId, m)
  })
  if (tickTimer) clearInterval(tickTimer)
  tickTimer = setInterval(tick, 250)
  window.addEventListener('beforeunload', () => saveNow())
}

const saveNow = () => G && idbSet(SAVE_KEY, { ...G, savedAt: now() })
const saveSoon = debounce(saveNow, 700)

// ───────────── 메시지 처리 ─────────────
function send(pid, m) {
  const c = pid2conn.get(pid)
  if (c) T.send(c, m)
}

function handle(connId, m) {
  if (!m || typeof m !== 'object') return
  if (m.t === 'hello') return hello(connId, m)
  const pid = conn2pid.get(connId)
  if (!pid || !G.players[pid]) return
  if (m.t === 'paint') return gotPaint(pid, m)
  if (m.t === 'tap') return gotTap(pid, m)
  if (m.t === 'needbg') return sendBg(connId)
  if (m.t === 'need-hiders') { sentHiders.delete(connId); return sendHiders(pid) }
}

function uniqueName(name, selfId) {
  name = String(name || '').trim().slice(0, 12) || '친구'
  const taken = new Set(players().filter((p) => p.id !== selfId).map((p) => p.name))
  if (!taken.has(name)) return name
  for (let i = 2; ; i++) if (!taken.has(`${name}${i}`)) return `${name}${i}`
}

function hello(connId, m) {
  let p = G.players[m.clientId]
  if (!p) {
    // 같은 이름의 연결 끊긴 학생이 있으면 그 자리를 이어받음 (태블릿 브라우저가 새로 열린 경우)
    const nm = String(m.name || '').trim().slice(0, 12)
    const old = players().find((x) => !x.online && x.name === nm)
    if (old) {
      delete G.players[old.id]
      if (G.hides[old.id]) { G.hides[m.clientId] = G.hides[old.id]; delete G.hides[old.id]; alpha.set(m.clientId, alpha.get(old.id)) }
      for (const arr of [G.hiders, G.seekers]) { const i = arr.indexOf(old.id); if (i >= 0) arr[i] = m.clientId }
      for (const hd of Object.values(G.hides)) if (hd.foundBy === old.id) hd.foundBy = m.clientId
      p = { ...old, id: m.clientId }
    } else {
      const used = new Set(players().map((x) => x.color))
      const color = PLAYER_COLORS.find((c) => !used.has(c)) || PLAYER_COLORS[players().length % PLAYER_COLORS.length]
      const a = players().filter((x) => x.team === 'A').length, b = players().filter((x) => x.team === 'B').length
      p = { id: m.clientId, name: uniqueName(nm, m.clientId), color, team: a <= b ? 'A' : 'B', score: 0, tagger: false, joinedAt: now() }
    }
    G.players[p.id] = p
    lateJoin(p.id)
  }
  // 이전 연결 정리
  const prev = pid2conn.get(p.id)
  if (prev && prev !== connId) conn2pid.delete(prev)
  p.online = true
  conn2pid.set(connId, p.id)
  pid2conn.set(p.id, connId)
  sentHiders.delete(connId)
  send(p.id, { t: 'welcome', id: p.id, name: p.name })
  sendState(p.id)
  if (G.phase === 'seek' || G.phase === 'result') sendHiders(p.id)
  refresh()
  broadcast()
  saveSoon()
}

function lateJoin(pid) {
  if (G.phase === 'lobby') return
  const p = G.players[pid]
  const shouldHide = G.settings.mode === 'all' || (G.settings.mode === 'team' ? p.team === G.teamTurn : !p.tagger)
  if (G.phase === 'hide' || G.phase === 'collect') {
    if (shouldHide) G.hiders.includes(pid) || G.hiders.push(pid)
    else G.seekers.includes(pid) || G.seekers.push(pid)
  } else if (G.phase === 'seek') {
    if (G.settings.mode === 'all' || !shouldHide) G.seekers.includes(pid) || G.seekers.push(pid)
  }
}

async function sendBg(connId) {
  if (G.bg.kind !== 'upload' || !bgBlob) return
  try {
    await T.sendBinary(connId, bgBlob, { kind: 'bg', id: G.bg.id, type: bgBlob.type || 'image/jpeg' })
  } catch (e) {
    console.warn('그림 보내기 실패', e)
  }
}

function roleOf(pid) {
  if (G.phase === 'lobby') return 'wait'
  const hid = G.hiders.includes(pid), sk = G.seekers.includes(pid)
  if (G.phase === 'hide' || G.phase === 'collect' || G.phase === 'seek-prep') return hid ? 'hider' : sk ? 'seeker' : 'watch'
  if (G.phase === 'seek') return hid && sk ? 'both' : sk ? 'seeker' : hid ? 'hider' : 'watch'
  return 'result'
}

function foundList() {
  return Object.entries(G.hides).filter(([, hd]) => hd.foundBy).map(([id, hd]) => ({ id, by: hd.foundBy, byName: G.players[hd.foundBy]?.name || '', name: G.players[id]?.name || '', at: hd.foundAt }))
}

function stateFor(pid) {
  const p = G.players[pid]
  const hd = G.hides[pid]
  return {
    t: 'state',
    code: G.code,
    phase: G.phase === 'collect' || G.phase === 'seek-prep' ? 'hide' : G.phase,
    collecting: G.phase === 'collect' || G.phase === 'seek-prep',
    round: G.round,
    mode: G.settings.mode,
    teamTurn: G.teamTurn,
    now: now(),
    endsAt: G.endsAt,
    role: roleOf(pid),
    me: { id: p.id, name: p.name, color: p.color, team: p.team, score: p.score, tagger: p.tagger },
    eyes: G.settings.eyes,
    size: charSize(G.bg.h, G.settings.size),
    bg: G.bg,
    players: players().map((x) => ({ id: x.id, name: x.name, color: x.color, team: x.team, score: x.score, online: !!x.online, tagger: x.tagger })),
    hide: hd ? { x: hd.x, y: hd.y, ready: !!hd.ready, foundBy: hd.foundBy || null, auto: !!hd.auto } : null,
    found: foundList(),
    totals: { hiders: G.hiders.length, found: foundList().length },
    cooldownUntil: cooldown.get(pid) || 0,
    result: G.phase === 'result' ? G.lastResult : null
  }
}

function sendState(pid) { send(pid, stateFor(pid)) }

const broadcast = debounce(() => {
  for (const pid of pid2conn.keys()) sendState(pid)
}, 80)

function hidersPayload(withNames) {
  return G.hiders.filter((id) => G.hides[id]?.png).map((id) => {
    const hd = G.hides[id]
    return { id, x: hd.x, y: hd.y, w: hd.w, h: hd.h, png: hd.png, name: withNames ? G.players[id]?.name : undefined }
  })
}

function sendHiders(pid) {
  const c = pid2conn.get(pid)
  if (!c) return
  const key = `${G.round}:${G.phase}`
  if (sentHiders.get(c) === key) return
  sentHiders.set(c, key)
  // 찾는 중에는 이름을 빼고 보냄
  T.send(c, { t: 'hiders', round: G.round, list: hidersPayload(G.phase === 'result') })
}

async function gotPaint(pid, m) {
  if (!(G.phase === 'hide' || G.phase === 'collect') || m.round !== G.round || !G.hiders.includes(pid)) return
  const sz = charSize(G.bg.h, G.settings.size)
  if (typeof m.png !== 'string' || !m.png.startsWith('data:image/') || m.png.length > 400000) return
  const x = Math.max(0, Math.min(G.bg.w - sz.w, Math.round(m.x))), y = Math.max(0, Math.min(G.bg.h - sz.h, Math.round(m.y)))
  G.hides[pid] = { x, y, w: sz.w, h: sz.h, png: m.png, ready: !!m.ready || !!G.hides[pid]?.ready, at: now() }
  try { alpha.set(pid, await alphaOf(m.png)) } catch {}
  refresh()
  saveSoon()
  if (m.ready) sendState(pid)
  if (G.phase === 'hide' && G.hiders.length && G.hiders.every((id) => G.hides[id]?.ready || !G.players[id]?.online)) {
    if (G.hiders.some((id) => G.hides[id]?.ready)) {
      toast('모두 숨었어요! 곧 찾기 시작')
      G.endsAt = Math.min(G.endsAt, now() + 3000)
      broadcast()
    }
  }
}

function hitTest(id, x, y, r) {
  const hd = G.hides[id]
  const al = alpha.get(id)
  if (!hd || !al) return false
  const lx = x - hd.x, ly = y - hd.y
  if (lx < -r || ly < -r || lx > hd.w + r || ly > hd.h + r) return false
  const step = Math.max(1, r / 4)
  for (let dy = -r; dy <= r; dy += step) {
    for (let dx = -r; dx <= r; dx += step) {
      if (dx * dx + dy * dy > r * r) continue
      const px = Math.floor(((lx + dx) / hd.w) * al.w), py = Math.floor(((ly + dy) / hd.h) * al.h)
      if (px < 0 || py < 0 || px >= al.w || py >= al.h) continue
      if (al.a[py * al.w + px] > 100) return true
    }
  }
  return false
}

function gotTap(pid, m) {
  if (G.phase !== 'seek') return
  const role = roleOf(pid)
  if (role !== 'seeker' && role !== 'both') return
  const t = now()
  if ((cooldown.get(pid) || 0) > t) return send(pid, { t: 'tapres', ok: false, wait: true, cooldownUntil: cooldown.get(pid), now: t })
  const x = Number(m.x), y = Number(m.y)
  const r = Math.max(2, Math.min(40, Number(m.r) || 8))
  const cands = G.hiders.filter((id) => id !== pid && G.hides[id] && !G.hides[id].foundBy && hitTest(id, x, y, r))
  if (!cands.length) {
    // 이미 찾은 친구나 자기 자신을 누른 건 벌칙 없음
    const harmless = G.hiders.some((id) => (id === pid || G.hides[id]?.foundBy) && hitTest(id, x, y, r))
    if (!harmless) cooldown.set(pid, t + G.settings.cooldownSec * 1000)
    return send(pid, { t: 'tapres', ok: false, harmless, x, y, cooldownUntil: cooldown.get(pid) || 0, now: t })
  }
  const dist = (id) => { const hd = G.hides[id]; return Math.hypot(hd.x + hd.w / 2 - x, hd.y + hd.h / 2 - y) }
  const hit = cands.sort((a, b) => dist(a) - dist(b))[0]
  G.hides[hit].foundBy = pid
  G.hides[hit].foundAt = t
  G.players[pid].score += 1
  send(pid, { t: 'tapres', ok: true, hider: hit, x, y, now: t })
  const ev = { t: 'event', kind: 'found', hider: hit, hiderName: G.players[hit]?.name, seeker: pid, seekerName: G.players[pid]?.name }
  for (const q of pid2conn.keys()) send(q, ev)
  if (ui.seek) ui.seek.effect(G.hides[hit].x + G.hides[hit].w / 2, G.hides[hit].y + G.hides[hit].h / 2, 'hit')
  toast(`${ev.seekerName} 이(가) ${ev.hiderName} 을(를) 찾았어요!`)
  broadcast()
  refresh()
  saveSoon()
  const left = G.hiders.filter((id) => G.hides[id] && !G.hides[id].foundBy)
  if (!left.length) G.endsAt = Math.min(G.endsAt, now() + 2500)
}

// ───────────── 진행 ─────────────
function pickRoles() {
  const on = online().map((p) => p.id)
  const mode = G.settings.mode
  if (mode === 'all') { G.hiders = [...on]; G.seekers = [...on] }
  else if (mode === 'team') {
    G.hiders = on.filter((id) => G.players[id].team === G.teamTurn)
    G.seekers = on.filter((id) => G.players[id].team !== G.teamTurn)
  } else {
    let tag = on.filter((id) => G.players[id].tagger)
    if (!tag.length) {
      const n = Math.max(1, Math.ceil(on.length / 4))
      tag = [...on].sort(() => Math.random() - 0.5).slice(0, n)
      for (const p of players()) p.tagger = tag.includes(p.id)
    }
    G.seekers = tag
    G.hiders = on.filter((id) => !tag.includes(id))
  }
}

function startRound() {
  if (!online().length) return toast('아직 들어온 학생이 없어요')
  pickRoles()
  if (!G.hiders.length) return toast('숨을 학생이 없어요. 팀이나 술래를 확인해 주세요')
  if (G.settings.mode !== 'all' && !G.seekers.length) return toast('찾을 학생이 없어요. 팀이나 술래를 확인해 주세요')
  G.round += 1
  G.hides = {}
  alpha.clear()
  cooldown.clear()
  G.phase = 'hide'
  G.endsAt = now() + G.settings.hideSec * 1000
  G.lastResult = null
  saveSoon()
  broadcast()
  showPhase()
}

function addTime(sec) {
  G.endsAt = Math.max(G.endsAt, now()) + sec * 1000
  broadcast()
  saveSoon()
}

let lastNet = 0
function updateNet() {
  if (!ui.net || !T || now() - lastNet < 1000) return
  lastNet = now()
  const st = T.status()
  const waited = (now() - st.startedAt) / 1000
  const e = st.errors || {}
  let cls = 'ok', msg = `🟢 연결 준비 완료 (중계 서버 ${st.relays.open}곳) · 학생 기기 ${st.conns}대 연결`
  if (!st.relays.open) {
    cls = waited > 8 ? 'bad' : 'wait'
    msg = waited > 8 ? '⛔ 중계 서버에 연결하지 못했어요. 학생들이 들어올 수 없어요.' : '⏳ 중계 서버에 연결하는 중…'
  } else if (e.peerConnectFailed) {
    cls = 'warn'
    msg += ` · ⚠️ 직접 연결 실패 ${e.peerConnectFailed}번`
  }
  ui.net.className = 'net ' + cls
  ui.net.replaceChildren(h('span', msg), cls !== 'ok' && cls !== 'wait' ? h('button.small', { onclick: () => openDiagnostics(() => T, 'teacher') }, '왜 그런지 보기') : '')
}

function tick() {
  if (!G) return
  updateNet()
  if (ui.timer) ui.timer.textContent = G.endsAt ? fmtTime(G.endsAt - now()) : ''
  if (ui.timer) ui.timer.classList.toggle('urgent', G.endsAt - now() < 15000)
  if (G.phase === 'hide' && now() >= G.endsAt) beginCollect()
  else if (G.phase === 'collect' && now() >= G.endsAt) beginSeek()
  else if (G.phase === 'seek' && now() >= G.endsAt) endSeek()
}

function beginCollect() {
  G.phase = 'collect'
  G.endsAt = now() + 2500
  for (const pid of G.hiders) send(pid, { t: 'collect' })
  broadcast()
}

function randomSpot(sz) {
  return { x: Math.round(Math.random() * (G.bg.w - sz.w)), y: Math.round(Math.random() * (G.bg.h - sz.h)) }
}

async function beginSeek() {
  if (G.phase !== 'collect') return
  G.phase = 'seek-prep'
  const sz = charSize(G.bg.h, G.settings.size)
  const mask = makeMask(sz.w, sz.h)
  for (const pid of G.hiders) {
    if (G.hides[pid]?.png) continue
    const p = G.players[pid]
    const png = compose(makeDefaultPaint(sz.w, sz.h, p?.color || '#e63946'), mask, G.settings.eyes).toDataURL('image/png')
    G.hides[pid] = { ...randomSpot(sz), w: sz.w, h: sz.h, png, auto: true, at: now() }
    alpha.set(pid, await alphaOf(png))
  }
  if (G.settings.mode === 'all') G.seekers = [...new Set([...G.seekers, ...online().map((p) => p.id)])]
  G.phase = 'seek'
  G.endsAt = now() + G.settings.seekSec * 1000
  sentHiders.clear()
  for (const pid of pid2conn.keys()) sendHiders(pid)
  broadcast()
  saveSoon()
  showPhase()
}

function endSeek() {
  if (G.phase !== 'seek') return
  G.phase = 'result'
  G.endsAt = 0
  const survivors = G.hiders.filter((id) => G.hides[id] && !G.hides[id].foundBy)
  for (const id of survivors) if (G.players[id]) G.players[id].score += 2
  const finds = {}
  for (const f of foundList()) finds[f.by] = (finds[f.by] || 0) + 1
  const topSeeker = Object.entries(finds).sort((a, b) => b[1] - a[1])[0]
  const lastFound = foundList().sort((a, b) => b.at - a.at)[0]
  G.lastResult = {
    round: G.round,
    survivors: survivors.map((id) => G.players[id]?.name),
    topSeeker: topSeeker ? { name: G.players[topSeeker[0]]?.name, n: topSeeker[1] } : null,
    lastFound: lastFound?.name || null,
    teams: G.settings.mode === 'team' ? { A: players().filter((p) => p.team === 'A').reduce((s, p) => s + p.score, 0), B: players().filter((p) => p.team === 'B').reduce((s, p) => s + p.score, 0) } : null
  }
  sentHiders.clear()
  for (const pid of pid2conn.keys()) sendHiders(pid)
  broadcast()
  saveSoon()
  showPhase()
}

function nextRound() {
  if (G.settings.mode === 'team') G.teamTurn = G.teamTurn === 'A' ? 'B' : 'A'
  if (G.settings.mode === 'tagger') for (const p of players()) p.tagger = false
  startRound()
}

function backToLobby() {
  G.phase = 'lobby'
  G.endsAt = 0
  broadcast()
  saveSoon()
  lobbyScreen()
}

async function closeRoom() {
  if (!confirm('방을 닫을까요? 학생들의 연결이 끊어져요.')) return
  await idbDel(SAVE_KEY)
  await T?.close()
  location.href = location.pathname
}

// ───────────── 화면 ─────────────
function showPhase() {
  if (G.phase === 'lobby') return lobbyScreen()
  if (G.phase === 'hide' || G.phase === 'collect') return hideScreen()
  if (G.phase === 'seek' || G.phase === 'seek-prep') return seekScreen()
  return resultScreen()
}

function refresh() {
  ui.refresh?.()
}

function topBar(extra) {
  ui.timer = h('div.timer')
  return h('header.top',
    h('div.codebox', h('small', '방 코드'), h('b.code', G.code)),
    h('div.phase-label', { title: G.bg.title }, extra),
    h('div.spacer'),
    ui.timer,
    h('button.ghost', { onclick: () => openDiagnostics(() => T, 'teacher') }, '🔍 진단'),
    h('button.ghost', { onclick: enterFullscreen }, '⛶'))
}

function qrSvg(text) {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true })
}

function playerChip(p) {
  const mode = G.settings.mode
  const act = mode === 'team' ? () => { p.team = p.team === 'A' ? 'B' : 'A'; refresh(); broadcast(); saveSoon() }
    : mode === 'tagger' ? () => { p.tagger = !p.tagger; refresh(); broadcast(); saveSoon() } : null
  return h('div.chip' + (p.online ? '' : '.off') + (p.tagger && mode === 'tagger' ? '.tagger' : ''), { style: { borderColor: p.color } },
    h('span.dot', { style: { background: p.color } }),
    h('span.nm', { onclick: act }, p.name),
    mode === 'team' && h('span.team.' + p.team, { onclick: act }, p.team + '팀'),
    mode === 'tagger' && h('span.tag', { onclick: act }, p.tagger ? '🙈 술래' : '숨기'),
    h('span.score', `${p.score}점`),
    h('button.x', { title: '내보내기', onclick: () => kick(p.id) }, '×'))
}

function kick(pid) {
  const p = G.players[pid]
  if (!confirm(`${p.name} 을(를) 방에서 내보낼까요?`)) return
  const c = pid2conn.get(pid)
  if (c) T.kick(c)
  delete G.players[pid]
  pid2conn.delete(pid)
  G.hiders = G.hiders.filter((x) => x !== pid)
  G.seekers = G.seekers.filter((x) => x !== pid)
  refresh(); broadcast(); saveSoon()
}

function lobbyScreen() {
  ui = {}
  const url = joinUrl(G.code)
  const list = h('div.chips')
  const count = h('span')
  const startBtn = h('button.big.primary', { onclick: startRound }, '숨바꼭질 시작 ▶')
  ui.refresh = () => {
    const ps = players().sort((a, b) => a.joinedAt - b.joinedAt)
    list.replaceChildren(...(ps.length ? ps.map(playerChip) : [h('p.muted', '아직 아무도 들어오지 않았어요. 학생 태블릿으로 QR 을 찍어 보세요.')]))
    count.textContent = `${online().length}명 접속`
    startBtn.disabled = !online().length
  }
  const m = MODES[G.settings.mode]
  mount(h('div.page',
    topBar(h('span', `${m.icon} ${m.title} · ${G.bg.title}`)),
    h('div.lobby',
      h('div.join-card',
        h('h2', '학생 태블릿으로 들어오기'),
        h('div.qr', { html: qrSvg(url) }),
        h('p', '카메라로 QR 을 찍거나, 아래 주소로 들어와서'),
        h('p.url', url.replace(/\?.*$/, '')),
        h('p', '방 코드 ', h('b.code-big', G.code), ' 를 넣어요.'),
        (ui.net = h('div.net.wait', '⏳ 연결 상태 확인 중…'))),
      h('div.players-card',
        h('div.row', h('h2', '들어온 친구들 '), count, h('div.spacer'),
          G.settings.mode === 'tagger' && h('button.small', { onclick: () => { const on = online(); for (const p of players()) p.tagger = false; const n = Math.max(1, Math.ceil(on.length / 4)); [...on].sort(() => Math.random() - 0.5).slice(0, n).forEach((p) => (p.tagger = true)); refresh(); broadcast() } }, '🎲 술래 무작위'),
          G.settings.mode === 'team' && h('button.small', { onclick: () => { [...players()].sort(() => Math.random() - 0.5).forEach((p, i) => (p.team = i % 2 ? 'B' : 'A')); refresh(); broadcast() } }, '🎲 팀 섞기')),
        G.settings.mode === 'team' && h('p.muted', `이름을 누르면 팀이 바뀌어요. 이번 판은 ${G.teamTurn}팀이 숨어요.`),
        G.settings.mode === 'tagger' && h('p.muted', '이름을 누르면 술래가 돼요. 아무도 안 정하면 4명 중 1명꼴로 무작위로 정해요.'),
        list,
        h('div.row',
          h('button', { onclick: () => setupScreen(G.settings) }, '⚙️ 그림·방식 바꾸기'),
          h('button.ghost', { onclick: closeRoom }, '방 닫기'),
          h('div.spacer'),
          startBtn)))))
  refresh()
}

function captionBox() {
  return G.bg.caption ? h('div.caption', h('b', `📜 ${G.bg.title}`), h('p', G.bg.caption)) : null
}

function hideScreen() {
  ui = {}
  const grid = h('div.hider-grid')
  ui.refresh = () => {
    const ids = G.hiders
    grid.replaceChildren(...ids.map((id) => {
      const p = G.players[id] || { name: '?', color: '#888' }
      const hd = G.hides[id]
      return h('div.hider' + (hd?.ready ? '.ready' : ''),
        hd?.png ? h('img', { src: hd.png }) : h('div.empty', '자리 고르는 중'),
        h('span', { style: { color: p.color } }, p.name, p.online ? '' : ' (끊김)'),
        hd?.ready && h('em', '다 숨었어요'))
    }))
  }
  const seekNames = G.settings.mode === 'all' ? '모두' : G.seekers.map((id) => G.players[id]?.name).join(', ')
  mount(h('div.page',
    topBar(h('span', `${G.round}판 · 🫥 숨는 중`)),
    h('div.phase-main',
      h('div.phase-head',
        h('h2', '도깨비들이 숨고 있어요!'),
        h('p', `찾을 사람: ${seekNames}. 찾는 친구들은 화면의 그림을 잘 봐 두세요.`)),
      captionBox(),
      grid,
      h('div.row',
        h('button', { onclick: () => addTime(30) }, '+30초'),
        h('div.spacer'),
        h('button.big.primary', { onclick: () => { G.endsAt = now(); tick() } }, '지금 찾기 시작 ▶')))))
  refresh()
}

function seekScreen() {
  ui = {}
  const sv = new SeekView({ bg: bgCanvas })
  ui.seek = sv
  const board = h('div.board')
  const remain = h('b')
  const peek = h('button', {
    onpointerdown: () => sv.setReveal(true), onpointerup: () => sv.setReveal(false), onpointerleave: () => sv.setReveal(false)
  }, '👀 누르는 동안 정답 보기')
  ui.refresh = () => {
    sv.setFound(foundList())
    const left = G.hiders.filter((id) => G.hides[id] && !G.hides[id].foundBy).length
    remain.textContent = `${left} / ${G.hiders.length}`
    board.replaceChildren(...scoreRows())
  }
  sv.setHiders(G.hiders.filter((id) => G.hides[id]).map((id) => ({ ...G.hides[id], id, name: G.players[id]?.name })))
  mount(h('div.page.fill',
    topBar(h('span', `${G.round}판 · 🔎 찾는 중`)),
    h('div.split',
      h('div.view', sv.el),
      h('aside.side',
        h('p', '남은 도깨비 ', remain),
        board,
        peek,
        h('button', { onclick: () => addTime(30) }, '+30초'),
        h('button.primary', { onclick: () => { G.endsAt = now(); tick() } }, '끝내고 정답 보기')))))
  refresh()
}

function scoreRows() {
  const ps = players().sort((a, b) => b.score - a.score)
  const rows = ps.map((p, i) => h('div.srow', h('span.rank', i + 1), h('span.dot', { style: { background: p.color } }), h('span.nm', p.name + (p.online ? '' : ' (끊김)')),
    G.settings.mode === 'team' && h('span.team.' + p.team, p.team), h('b', p.score)))
  if (G.settings.mode === 'team') {
    const t = { A: 0, B: 0 }
    for (const p of players()) t[p.team] += p.score
    rows.unshift(h('div.teams', h('span.team.A', `A팀 ${t.A}`), h('span.team.B', `B팀 ${t.B}`)))
  }
  return rows
}

function resultScreen() {
  ui = {}
  const sv = new SeekView({ bg: bgCanvas })
  sv.setHiders(G.hiders.filter((id) => G.hides[id]).map((id) => ({ ...G.hides[id], id, name: G.players[id]?.name })))
  sv.setFound(foundList())
  sv.setReveal(true)
  const r = G.lastResult || {}
  mount(h('div.page.fill',
    topBar(h('span', `${G.round}판 결과`)),
    h('div.split',
      h('div.view', sv.el),
      h('aside.side',
        h('h2', '🎉 결과'),
        r.survivors?.length ? h('p', '🏆 끝까지 안 들킨 도깨비: ', h('b', r.survivors.join(', ')), ' (+2점)') : h('p', '모두 찾았어요!'),
        r.topSeeker && h('p', '🔎 최고의 술래: ', h('b', `${r.topSeeker.name} (${r.topSeeker.n}명)`)),
        r.lastFound && h('p', '🥈 가장 늦게 들킨 도깨비: ', h('b', r.lastFound)),
        h('div.board', ...scoreRows()),
        h('button.big.primary', { onclick: nextRound }, G.settings.mode === 'team' ? `다음 판 (${G.teamTurn === 'A' ? 'B' : 'A'}팀이 숨기) ▶` : '다음 판 ▶'),
        h('button', { onclick: backToLobby }, '대기실로'),
        h('button', { onclick: () => setupScreen(G.settings) }, '⚙️ 그림·방식 바꾸기')))))
}
