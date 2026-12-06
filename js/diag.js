// 연결 진단: 왜 연결이 안 되는지 화면에 쉬운 말로 보여 줍니다.
import { CFG, h } from './util.js'

function testWebSocket(url, ms = 5000) {
  return new Promise((resolve) => {
    const t0 = performance.now()
    let ws
    const done = (ok, why) => {
      clearTimeout(timer)
      try { ws && ws.close() } catch {}
      resolve({ url, ok, why, ms: Math.round(performance.now() - t0) })
    }
    const timer = setTimeout(() => done(false, '응답 없음(시간 초과)'), ms)
    try {
      ws = new WebSocket(url)
      ws.onopen = () => done(true)
      ws.onerror = () => done(false, '접속 거부/차단')
    } catch (e) {
      done(false, String(e.message || e))
    }
  })
}

async function gatherCandidates(iceServers, ms = 6000) {
  const types = new Set()
  const samples = []
  let pc
  try {
    pc = new RTCPeerConnection({ iceServers })
  } catch (e) {
    return { error: String(e.message || e), types: [], samples }
  }
  pc.createDataChannel('diag')
  const done = new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    pc.onicecandidate = (e) => {
      if (!e.candidate) { clearTimeout(timer); resolve(); return }
      const c = e.candidate.candidate
      const m = c.match(/ typ (\w+)/)
      if (m) types.add(m[1])
      if (samples.length < 8) samples.push(c.replace(/ generation.*$/, ''))
    }
  })
  try {
    await pc.setLocalDescription(await pc.createOffer())
    await done
  } catch (e) {
    return { error: String(e.message || e), types: [...types], samples }
  } finally {
    pc.close()
  }
  return { types: [...types], samples }
}

// 같은 기기 안에서 두 연결을 이어 보는 검사 (브라우저의 WebRTC 자체가 동작하는지)
async function loopback(ms = 5000) {
  try {
    const a = new RTCPeerConnection(), b = new RTCPeerConnection()
    a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate).catch(() => {})
    b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate).catch(() => {})
    const ch = a.createDataChannel('x')
    const ok = new Promise((res) => {
      const timer = setTimeout(() => res(false), ms)
      ch.onopen = () => { clearTimeout(timer); res(true) }
    })
    await a.setLocalDescription(await a.createOffer())
    await b.setRemoteDescription(a.localDescription)
    await b.setLocalDescription(await b.createAnswer())
    await a.setRemoteDescription(b.localDescription)
    const r = await ok
    a.close(); b.close()
    return r
  } catch {
    return false
  }
}

export async function runDiagnostics({ transport, role } = {}) {
  const st = transport?.status?.() || null
  const kind = st?.kind || CFG.transport
  const r = { role, kind, online: navigator.onLine, rtc: 'RTCPeerConnection' in window, secure: window.isSecureContext, at: new Date().toLocaleTimeString('ko-KR') }
  if (kind === 'local') {
    r.relayTests = [{ url: 'BroadcastChannel (같은 브라우저 시험 모드)', ok: 'BroadcastChannel' in window }]
    r.stun = { types: ['host'], samples: [] }
    r.loop = true
  } else {
    let urls = []
    try { urls = (await import('./transport/trystero.js')).relayUrls() } catch {}
    const [relayTests, stun, turn, loop] = await Promise.all([
      Promise.all(urls.slice(0, 8).map((u) => testWebSocket(u))),
      r.rtc ? gatherCandidates(CFG.stun.map((u) => ({ urls: u }))) : { types: [], samples: [] },
      r.rtc && CFG.turn.length ? gatherCandidates(CFG.turn) : null,
      r.rtc ? loopback() : false
    ])
    Object.assign(r, { relayTests, stun, turn, loop })
  }
  r.status = st
  r.findings = conclude(r)
  return r
}

function conclude(r) {
  const out = [] // {level:'ok'|'warn'|'bad', title, detail, fix}
  const st = r.status
  if (!r.online) out.push({ level: 'bad', title: '기기가 인터넷에 연결되어 있지 않아요', detail: '와이파이가 꺼져 있거나 로그인이 필요한 학교 와이파이일 수 있어요.', fix: '와이파이 연결과 로그인 화면이 있는지 확인해 주세요.' })
  if (!r.rtc) out.push({ level: 'bad', title: '이 브라우저는 실시간 연결(WebRTC)을 지원하지 않아요', detail: '오래된 브라우저이거나 관리 정책으로 꺼져 있어요.', fix: '크롬, 웨일, 사파리 최신 버전으로 열어 주세요.' })
  if (!r.loop && r.rtc) out.push({ level: 'bad', title: '이 기기 안에서도 WebRTC 연결이 안 돼요', detail: '브라우저 설정이나 관리 정책(MDM)이 WebRTC 를 막고 있을 수 있어요.', fix: '다른 브라우저로 열어 보거나 학교 기기 관리 담당에게 WebRTC 허용을 요청해 주세요.' })
  const relOk = (r.relayTests || []).filter((x) => x.ok).length
  const liveOpen = st?.relays?.open ?? 0
  if (r.kind !== 'local') {
    if (relOk === 0 && liveOpen === 0) {
      out.push({ level: 'bad', title: '서로를 찾아 주는 중계 서버(시그널링)가 막혀 있어요', detail: `공개 nostr 중계 서버(wss://…) ${r.relayTests?.length || 0}곳에 모두 접속하지 못했어요. 학교망 방화벽이 이런 웹소켓 접속을 막으면 선생님 기기와 학생 기기가 서로를 찾을 수 없어요.`, fix: '휴대폰 핫스팟으로 바꿔서 되면 학교망 차단이 원인이에요. 정보 담당 선생님께 wss 접속 허용을 요청하거나, 개발자가 전용 중계 서버(Cloudflare) 버전으로 바꿔야 해요.' })
    } else {
      out.push({ level: 'ok', title: `중계 서버 접속 가능 (${Math.max(relOk, liveOpen)}곳)`, detail: '서로를 찾는 단계는 문제없어요.' })
    }
    const types = r.stun?.types || []
    if (r.rtc && !types.includes('srflx') && !(r.turn?.types || []).includes('relay')) {
      out.push({ level: 'warn', title: '바깥으로 나가는 UDP(STUN)가 막혀 있어요', detail: '이 경우 같은 와이파이 안의 기기끼리 직접 통신할 수 있어야만 연결돼요. 학교 와이파이가 기기끼리 통신까지 막으면(“AP 격리”, “클라이언트 격리”) 연결할 수 없어요.', fix: '선생님 기기와 학생 기기가 같은 와이파이에 있는지 확인해 주세요. 그래도 안 되면 TURN 서버나 전용 중계 서버가 필요해요(config.js).' })
    } else if (r.rtc) {
      out.push({ level: 'ok', title: '직접 연결용 주소 확인(STUN) 성공', detail: `찾은 연결 후보: ${types.join(', ')}` })
    }
    if (r.turn) {
      const ok = (r.turn.types || []).includes('relay')
      out.push({ level: ok ? 'ok' : 'warn', title: ok ? 'TURN 중계 서버 사용 가능' : 'TURN 서버에 접속하지 못했어요', detail: ok ? 'P2P 가 막혀도 TURN 으로 돌아갈 수 있어요.' : 'config.js 의 turn 설정(주소·계정)을 확인해 주세요.' })
    }
  }
  const e = st?.errors || {}
  if (e.peerConnectFailed > 0) {
    out.push({ level: 'bad', title: `상대 기기를 찾았지만 직접 연결이 ${e.peerConnectFailed}번 실패했어요`, detail: '중계 서버로 서로를 찾는 데는 성공했는데, 기기끼리 실제로 이어지는 단계(P2P)에서 막혔어요. 학교 와이파이의 AP 격리 또는 UDP 차단 때문인 경우가 대부분이에요.', fix: '휴대폰 핫스팟에서는 되는지 확인해 보세요. 학교망에서 계속 안 되면 TURN 서버(config.js) 또는 Cloudflare 중계 버전이 필요해요.' })
  }
  if (e.decryptFailed > 0) out.push({ level: 'warn', title: '다른 버전의 게임 기기와 신호가 섞였어요', detail: '같은 방 코드로 다른 설정의 기기가 있는 것 같아요.', fix: '선생님 화면을 새로고침해 새 방을 만들어 주세요.' })
  if (r.role === 'student' && st && !st.connected) {
    const waited = Math.round((Date.now() - st.startedAt) / 1000)
    const fine = out.every((f) => f.level === 'ok')
    if (fine && waited > 10) {
      out.push({ level: 'warn', title: `선생님 기기를 ${waited}초째 찾는 중이에요`, detail: '이 기기의 네트워크는 문제가 없어 보여요. 방 코드가 틀렸거나, 선생님 화면이 꺼졌거나(화면 잠금), 선생님 기기의 네트워크가 막혀 있을 수 있어요.', fix: '방 코드를 다시 확인하고, 선생님 기기에서도 “연결 진단”을 눌러 보세요.' })
    }
  }
  if (r.role === 'student' && st?.connected) out.push({ level: 'ok', title: '선생님 기기와 연결되어 있어요' })
  if (r.role === 'teacher' && st) out.push({ level: 'ok', title: `지금 연결된 학생 기기: ${st.conns}대` })
  if (!r.secure) out.push({ level: 'warn', title: 'https 주소가 아니에요', detail: '화면 꺼짐 방지 같은 기능이 동작하지 않아요.', fix: 'https:// 로 시작하는 주소로 열어 주세요.' })
  return out
}

export function renderDiagnostics(r) {
  const icon = { ok: '✅', warn: '⚠️', bad: '⛔' }
  const worst = r.findings.some((f) => f.level === 'bad') ? 'bad' : r.findings.some((f) => f.level === 'warn') ? 'warn' : 'ok'
  const headline = { ok: '연결에 문제가 보이지 않아요', warn: '주의할 점이 있어요', bad: '연결이 안 되는 원인을 찾았어요' }[worst]
  return h('div.diag',
    h('h3', `${icon[worst]} ${headline}`),
    h('ul.findings', r.findings.map((f) => h('li.' + f.level,
      h('b', `${icon[f.level]} ${f.title}`),
      f.detail && h('p', f.detail),
      f.fix && h('p.fix', '👉 ' + f.fix)))),
    h('details',
      h('summary', '개발자용 자세한 정보'),
      h('pre', JSON.stringify({
        시각: r.at, 전송: r.kind, https: r.secure, 온라인: r.online, WebRTC: r.rtc, 자체연결: r.loop,
        중계서버검사: (r.relayTests || []).map((x) => `${x.ok ? 'O' : 'X'} ${x.url} ${x.ok ? x.ms + 'ms' : x.why || ''}`),
        사용중인중계: r.status?.relays?.list?.map((x) => `${x.state} ${x.url}`),
        STUN후보: r.stun, TURN후보: r.turn,
        오류: r.status?.errors, 갈래: r.status?.slot
      }, null, 2))))
}

export function openDiagnostics(getTransport, role) {
  const body = h('div.diag-body', h('p.muted', '검사하는 중이에요… (최대 10초)'))
  const close = () => overlay.remove()
  const run = async () => {
    body.replaceChildren(h('p.muted', '검사하는 중이에요… (최대 10초)'))
    const r = await runDiagnostics({ transport: getTransport?.(), role })
    body.replaceChildren(renderDiagnostics(r))
  }
  const overlay = h('div.modal', { onclick: (e) => e.target === overlay && close() },
    h('div.modal-card',
      h('div.modal-head', h('h2', '🔍 연결 진단'), h('button.ghost', { onclick: close }, '닫기')),
      body,
      h('div.row', h('button', { onclick: run }, '다시 검사'))))
  document.body.append(overlay)
  run()
}
