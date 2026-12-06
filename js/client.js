// 학생 화면
import { h, mount, toast, fmtTime, debounce, keepAwake, enterFullscreen, randomId, cleanCode, CFG } from './util.js'
import { idbGet, idbSet } from './store.js'
import { openClient } from './transport/index.js'
import { openDiagnostics, runDiagnostics, renderDiagnostics } from './diag.js'
import { canvasFromSrc, canvasFromBlob } from './bg.js'
import { Painter } from './painter.js'
import { SeekView } from './seekview.js'
import { Viewport } from './viewport.js'

const SESS = 'gamtwo-client'
let T = null
let me = null // {code, name, clientId}
let S = null // 마지막 상태
let offset = 0
let bg = { key: null, canvas: null, loading: null }
let pendingBg = null
let hiders = { round: -1, list: [] }
let screen = { key: null, update: null, destroy: null }
let lostOverlay = null
let timerEl = null

const hostNow = () => Date.now() + offset

export function startClient(codeFromUrl) {
  const sess = JSON.parse(sessionStorage.getItem(SESS) || 'null')
  if (sess && (!codeFromUrl || sess.code === codeFromUrl)) return connect(sess)
  joinScreen(codeFromUrl)
}

function joinScreen(code, err) {
  const codeIn = h('input.code-input', { value: code || '', placeholder: 'ABCDE', maxLength: 8, autocapitalize: 'characters', autocomplete: 'off' })
  const nameIn = h('input', { value: localStorage.getItem('gamtwo-name') || '', placeholder: '이름 (예: 김하늘)', maxLength: 12 })
  const go = () => {
    const c = cleanCode(codeIn.value)
    const n = nameIn.value.trim()
    if (c.length < 4) return toast('방 코드를 확인해 주세요')
    if (!n) return toast('이름을 적어 주세요')
    localStorage.setItem('gamtwo-name', n)
    keepAwake()
    enterFullscreen()
    connect({ code: c, name: n, clientId: randomId(12) })
  }
  mount(h('div.page.center',
    h('div.card.join',
      h('h1', '👹 도깨비감투 숨바꼭질'),
      err && h('p.err', err),
      h('label', '방 코드'), codeIn,
      h('label', '내 이름'), nameIn,
      h('button.big.primary', { onclick: go }, '들어가기'),
      h('button.ghost.small', { onclick: () => openDiagnostics(null, 'student') }, '🔍 연결 진단'))))
  ;(code ? nameIn : codeIn).focus()
  nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && go())
}

async function connect(sess) {
  me = sess
  sessionStorage.setItem(SESS, JSON.stringify(sess))
  keepAwake()
  connectingScreen()
  T = await openClient(sess.code, sess.clientId, {
    onHost: () => {
      lostOverlay?.remove()
      lostOverlay = null
      T.send({ t: 'hello', clientId: me.clientId, name: me.name })
      if (pendingBg) T.send({ t: 'needbg', id: pendingBg.id })
    },
    onHostLost: showLost,
    onMessage,
    onProgress: (p, meta) => meta?.kind === 'bg' && setLoading(`그림 받는 중… ${Math.round(p * 100)}%`),
    onBinary: (blob, meta) => {
      if (meta?.kind === 'bg' && pendingBg && meta.id === pendingBg.id) {
        idbSet('bgc:' + meta.id, blob)
        pendingBg.resolve(blob)
        pendingBg = null
      }
    },
    onKicked: () => {
      sessionStorage.removeItem(SESS)
      T.close()
      mount(h('div.page.center', h('div.card', h('h2', '방에서 나왔어요'), h('p', '선생님이 방에서 내보냈어요.'), h('button.big', { onclick: () => joinScreen(me.code) }, '다시 들어가기'))))
    }
  })
  setInterval(tick, 250)
}

function connectingScreen() {
  const lines = h('ul.steps')
  const diagBox = h('div')
  const started = Date.now()
  let autoDiag = false
  const upd = async () => {
    if (S || !T) return
    const st = T.status()
    const secs = Math.round((Date.now() - started) / 1000)
    lines.replaceChildren(...[
      h('li', st.relays.open ? `✅ 중계 서버 연결됨 (${st.relays.open}곳)` : `⏳ 중계 서버에 연결하는 중… (${secs}초)`),
      h('li', st.connected ? '✅ 선생님 기기와 연결됨' : `⏳ 선생님 기기를 찾는 중… (${secs}초)`),
      st.errors?.peerConnectFailed ? h('li.bad', `⛔ 선생님 기기를 찾았지만 직접 연결이 ${st.errors.peerConnectFailed}번 실패했어요`) : null].filter(Boolean))
    if (!autoDiag && secs >= 15) {
      autoDiag = true
      diagBox.replaceChildren(h('p.muted', '연결이 오래 걸려서 원인을 검사하고 있어요…'))
      const r = await runDiagnostics({ transport: T, role: 'student' })
      if (!S) diagBox.replaceChildren(renderDiagnostics(r))
    }
  }
  const iv = setInterval(() => (S ? clearInterval(iv) : upd()), 1000)
  mount(h('div.page.center',
    h('div.card',
      h('h2', `방 ${me.code} 에 들어가는 중`),
      h('p', `${me.name} 님, 잠깐만 기다려 주세요.`),
      lines,
      diagBox,
      h('div.row',
        h('button', { onclick: () => openDiagnostics(() => T, 'student') }, '🔍 연결 진단'),
        h('button.ghost', { onclick: () => { sessionStorage.removeItem(SESS); location.href = location.pathname + '?r=' + me.code + (CFG.transport !== 'trystero' ? '&transport=' + CFG.transport : '') } }, '코드·이름 다시 쓰기')))))
  upd()
}

function showLost() {
  if (lostOverlay) return
  const t0 = Date.now()
  const sec = h('span', '0')
  const iv = setInterval(() => (lostOverlay ? (sec.textContent = Math.round((Date.now() - t0) / 1000)) : clearInterval(iv)), 1000)
  lostOverlay = h('div.lost',
    h('div.card',
      h('h2', '📡 선생님 기기와 연결이 끊겼어요'),
      h('p', '자동으로 다시 연결하는 중이에요… (', sec, '초)'),
      h('p.muted', '선생님 화면이 꺼졌거나(화면 잠금) 새로고침 중일 수 있어요. 그림은 이 태블릿에 저장돼 있어요.'),
      h('button', { onclick: () => openDiagnostics(() => T, 'student') }, '🔍 왜 안 되는지 진단')))
  document.body.append(lostOverlay)
}

function setLoading(msg) {
  const el = document.querySelector('.loading-msg')
  if (el) el.textContent = msg
}

// ───────────── 메시지 ─────────────
async function onMessage(m) {
  if (!m) return
  if (m.t === 'welcome') {
    if (m.name !== me.name) { me.name = m.name; sessionStorage.setItem(SESS, JSON.stringify(me)) }
    return
  }
  if (m.t === 'state') {
    offset = m.now - Date.now()
    const first = !S
    S = m
    if (first || bg.key !== m.bg.kind + ':' + m.bg.id) {
      if (!bg.canvas || bg.key !== m.bg.kind + ':' + m.bg.id) mount(h('div.page.center', h('div.card', h('h2', '그림을 준비하고 있어요'), h('p.loading-msg', '잠깐만요…'))))
      screen.key = null
      await ensureBg(m.bg)
      if (S !== m) return // 그 사이 새 상태가 왔으면 그쪽이 처리
    }
    return render()
  }
  if (m.t === 'hiders') {
    hiders = { round: m.round, list: m.list }
    screen.onHiders?.()
    return
  }
  if (m.t === 'tapres') return screen.onTapRes?.(m)
  if (m.t === 'event' && m.kind === 'found') {
    if (m.hider === me.clientId) toast(`앗! ${m.seekerName} 에게 들켰어요!`, 'bad')
    else if (m.seeker !== me.clientId) toast(`${m.seekerName} 이(가) ${m.hiderName} 을(를) 찾았어요`)
    return
  }
  if (m.t === 'collect') return screen.onCollect?.()
}

async function ensureBg(b) {
  const key = b.kind + ':' + b.id
  if (bg.key === key && bg.canvas) return
  if (bg.loading?.key === key) return bg.loading.p
  const p = (async () => {
    let c
    if (b.kind === 'scene') c = await canvasFromSrc(b.src)
    else {
      let blob = await idbGet('bgc:' + b.id)
      if (!blob) {
        setLoading('선생님 기기에서 그림을 받는 중…')
        blob = await new Promise((resolve) => {
          pendingBg = { id: b.id, resolve }
          T.send({ t: 'needbg', id: b.id })
        })
      }
      c = await canvasFromBlob(blob)
    }
    bg = { key, canvas: c, loading: null }
  })()
  bg.loading = { key, p }
  return p
}

// ───────────── 화면 고르기 ─────────────
function render() {
  const role = S.role
  const key = `${S.phase}|${S.round}|${role}|${bg.key}`
  if (screen.key === key) return screen.update?.()
  screen.destroy?.()
  screen = { key }
  if (S.phase === 'lobby') waitScreen()
  else if (S.phase === 'hide' && role === 'hider') hideScreen()
  else if (S.phase === 'hide') previewScreen()
  else if (S.phase === 'seek' && (role === 'seeker' || role === 'both')) seekScreen()
  else if (S.phase === 'seek') watchScreen()
  else resultScreen()
  screen.update?.()
}

function bar(label, ...extra) {
  timerEl = h('div.timer')
  const chip = h('span.mechip', { style: { borderColor: S.me.color } }, h('span.dot', { style: { background: S.me.color } }), S.me.name)
  return h('header.top.small',
    chip,
    h('span.phase-label', label),
    h('div.spacer'),
    ...extra,
    timerEl,
    h('button.ghost.icon', { title: '연결 진단', onclick: () => openDiagnostics(() => T, 'student') }, '🔍'))
}

function tick() {
  if (!timerEl || !S) return
  const left = S.endsAt ? S.endsAt - hostNow() : 0
  timerEl.textContent = S.endsAt ? fmtTime(left) : ''
  timerEl.classList.toggle('urgent', S.endsAt && left < 15000)
  screen.tick?.()
}

function teamText() {
  if (S.mode === 'team') return `${S.me.team}팀`
  if (S.mode === 'tagger') return S.me.tagger ? '🙈 술래' : '숨는 도깨비'
  return ''
}

function waitScreen() {
  const list = h('div.chips')
  screen.update = () => {
    list.replaceChildren(...S.players.map((p) => h('div.chip' + (p.online ? '' : '.off'), { style: { borderColor: p.color } }, h('span.dot', { style: { background: p.color } }), h('span.nm', p.name),
      S.mode === 'team' && h('span.team.' + p.team, p.team + '팀'), S.mode === 'tagger' && p.tagger && h('span.tag', '🙈'))))
  }
  mount(h('div.page',
    bar('대기실'),
    h('div.wait',
      h('h2', `${S.me.name} 님, 들어왔어요! ${teamText()}`),
      h('p', '선생님이 시작하면 숨바꼭질이 시작돼요.'),
      list,
      S.bg.caption && h('div.caption', h('b', `📜 ${S.bg.title}`), h('p', S.bg.caption)),
      h('img.preview', { src: bg.canvas.toDataURL('image/jpeg', 0.6) }))))
}

function previewScreen() {
  const vp = new Viewport({ worldW: bg.canvas.width, worldH: bg.canvas.height, draw: (ctx) => ctx.drawImage(bg.canvas, 0, 0) })
  screen.destroy = () => vp.destroy()
  const msg = S.role === 'seeker' ? '🙈 친구들이 숨는 중이에요! 그림을 잘 봐 두면 나중에 달라진 곳을 찾기 쉬워요.' : '이번 판은 구경하는 차례예요.'
  mount(h('div.page.fill', bar(`${S.round}판 · 숨는 중`), h('div.hint', msg), h('div.view', vp.el)))
}

function hideScreen() {
  const pkey = `gamtwo-paint:${me.code}:${S.round}`
  const saved = JSON.parse(sessionStorage.getItem(pkey) || 'null')
  const pos = S.hide ? { x: S.hide.x, y: S.hide.y } : saved?.pos || null
  let ready = !!S.hide?.ready
  const sendNow = (extra = {}) => {
    if (!painter.pos) return
    const png = painter.pngDataURL()
    T.send({ t: 'paint', round: S.round, x: painter.pos.x, y: painter.pos.y, png, ready, ...extra })
  }
  const sendSoon = debounce(() => sendNow(), 1200)
  const painter = new Painter({
    bg: bg.canvas,
    size: S.size,
    color: S.me.color,
    eyes: S.eyes,
    pos,
    savedPaint: saved?.paint || null,
    onChange: (p) => {
      try { sessionStorage.setItem(pkey, JSON.stringify({ pos: p.pos, paint: p.paintDataURL() })) } catch {}
      sendSoon()
    }
  })
  const readyBtn = h('button.primary', { onclick: () => {
    if (!painter.pos) return toast('먼저 숨을 자리를 골라요')
    ready = true
    sendNow({ ready: true })
    toast('다 숨었다고 알렸어요! 시간이 남으면 더 칠해도 돼요')
    screen.update()
  } }, '다 숨었어요 ✔')
  const cover = h('div.cover', h('div.card', h('h2', '⏰ 시간 끝!'), h('p', '숨은 모습을 선생님께 보내는 중…')))
  cover.style.display = 'none'
  screen.destroy = () => painter.destroy()
  screen.onCollect = () => sendNow()
  screen.update = () => {
    readyBtn.textContent = ready ? '✔ 다 숨었어요 (다시 보내기)' : '다 숨었어요 ✔'
    cover.style.display = S.collecting ? '' : 'none'
  }
  // 재접속했을 때 이미 칠한 게 있으면 바로 보냄
  if (pos && saved?.paint) setTimeout(() => sendNow(), 600)
  mount(h('div.page.fill',
    bar(`${S.round}판 · 🫥 숨기`, readyBtn),
    h('div.view.painter-wrap', painter.el, cover)))
}

function hiderStatus() {
  const f = S.found.find((x) => x.id === me.clientId)
  if (!S.hide) return '이번 판에는 숨지 않았어요'
  if (f) return `😵 ${f.byName} 에게 들켰어요`
  if (S.phase === 'result') return '🏆 끝까지 안 들켰어요! (+2점)'
  return S.hide.auto ? '😅 자리를 안 골라서 아무 데나 숨겨졌어요 (아직 안 들켰어요)' : '🤫 아직 안 들켰어요!'
}

function useSeekView(onTap) {
  const sv = new SeekView({ bg: bg.canvas, onTap })
  const load = () => {
    if (hiders.round === S.round) sv.setHiders(hiders.list.map((x) => ({ ...x })))
  }
  screen.onHiders = load
  load()
  const ask = setTimeout(() => hiders.round !== S.round && T.send({ t: 'need-hiders' }), 2500)
  screen.destroy = () => { clearTimeout(ask); sv.destroy() }
  return sv
}

function seekScreen() {
  const status = h('div.status')
  const cool = h('div.cooldown')
  const sv = useSeekView((x, y, info) => {
    if ((S.cooldownUntil || 0) > hostNow()) return toast('잠깐! 쉬는 중이에요')
    T.send({ t: 'tap', x, y, r: 16 / info.scale })
  })
  if (S.role === 'both') sv.setHighlight(me.clientId)
  screen.onTapRes = (m) => {
    if (m.ok) { sv.effect(m.x, m.y, 'hit'); toast('찾았다! +1점', 'good') }
    else if (m.wait) toast('잠깐! 쉬는 중이에요')
    else if (m.harmless) toast('이미 찾은 도깨비예요')
    else { sv.effect(m.x, m.y, 'miss'); S.cooldownUntil = m.cooldownUntil }
  }
  screen.tick = () => {
    const w = (S.cooldownUntil || 0) - hostNow()
    cool.style.display = w > 0 ? '' : 'none'
    if (w > 0) cool.textContent = `헛짚었어요! ${Math.ceil(w / 1000)}초 쉬기`
  }
  screen.update = () => {
    sv.setFound(S.found.map((f) => ({ ...f, byName: f.byName })))
    const mine = S.found.filter((f) => f.by === me.clientId).length
    status.replaceChildren(...[
      h('span', `찾은 도깨비 ${S.totals.found} / ${S.totals.hiders}`),
      h('span', `내가 찾은 수 ${mine}`),
      S.role === 'both' && h('span', hiderStatus()),
      h('span', `내 점수 ${S.me.score}`)].filter(Boolean))
  }
  mount(h('div.page.fill',
    bar(`${S.round}판 · 🔎 찾기`),
    h('div.hint', '숨은 도깨비를 찾으면 콕 눌러요! 두 손가락으로 크게 볼 수 있어요. 헛짚으면 잠깐 쉬어야 해요.'),
    h('div.view', sv.el, cool),
    status))
}

function watchScreen() {
  const status = h('div.status')
  const sv = useSeekView(null)
  sv.setHighlight(me.clientId)
  screen.update = () => {
    sv.setFound(S.found)
    status.replaceChildren(h('span', hiderStatus()), h('span', `찾은 도깨비 ${S.totals.found} / ${S.totals.hiders}`), h('span', `내 점수 ${S.me.score}`))
  }
  mount(h('div.page.fill', bar(`${S.round}판 · 숨어 있는 중`), h('div.hint', '노란 동그라미가 나예요. 친구들이 나를 찾고 있어요. 숨죽이고 기다려요!'), h('div.view', sv.el), status))
}

function resultScreen() {
  const sv = useSeekView(null)
  sv.setReveal(true)
  const r = S.result || {}
  screen.onHiders = () => hiders.round === S.round && sv.setHiders(hiders.list).then(() => sv.setFound(S.found))
  screen.update = () => sv.setFound(S.found)
  const ranks = [...S.players].sort((a, b) => b.score - a.score)
  const myRank = ranks.findIndex((p) => p.id === me.clientId) + 1
  mount(h('div.page.fill',
    bar(`${S.round}판 결과`),
    h('div.split',
      h('div.view', sv.el),
      h('aside.side',
        h('h2', '🎉 결과'),
        h('p', `내 점수 ${S.me.score}점 · ${myRank}등`),
        h('p', hiderStatus()),
        r.survivors?.length ? h('p', '🏆 끝까지 안 들킨 도깨비: ', h('b', r.survivors.join(', '))) : null,
        r.topSeeker && h('p', '🔎 최고의 술래: ', h('b', `${r.topSeeker.name} (${r.topSeeker.n}명)`)),
        r.teams && h('p', `A팀 ${r.teams.A}점 : B팀 ${r.teams.B}점`),
        h('p.muted', '선생님이 다음 판을 시작할 때까지 기다려요.')))))
}
