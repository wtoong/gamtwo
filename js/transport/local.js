// 같은 브라우저의 탭끼리 BroadcastChannel 로 주고받는 시험용 전송 계층.
// 주소에 ?transport=local 을 붙이면 네트워크 없이 선생님/학생 화면을 탭 여러 개로 시험할 수 있습니다.
// 다른 전송 계층(예: Cloudflare 중계)을 만들 때 이 파일이 가장 짧은 본보기입니다.
import { randomId } from '../util.js'

const PING_MS = 1000
const LOST_MS = 4000

export async function openHost(code, on) {
  const ch = new BroadcastChannel('gamtwo:' + code)
  const conns = new Map() // connId -> lastSeen
  const startedAt = Date.now()
  const hid = randomId(6) // 선생님 화면을 새로고침하면 바뀜 → 학생이 다시 인사하게 함
  const post = (m) => ch.postMessage({ ...m, from: 'host', hid })
  ch.onmessage = ({ data: m }) => {
    if (!m || m.from === 'host' || (m.to && m.to !== 'host')) return
    const id = m.from
    if (m.k === 'join') {
      const isNew = !conns.has(id)
      conns.set(id, Date.now())
      post({ k: 'ok', to: id })
      if (isNew) on.onJoin?.(id)
      return
    }
    if (!conns.has(id)) return
    conns.set(id, Date.now())
    if (m.k === 'msg') on.onMessage?.(id, m.d)
    if (m.k === 'bye') { conns.delete(id); on.onLeave?.(id) }
  }
  const timer = setInterval(() => {
    post({ k: 'ping' })
    const now = Date.now()
    for (const [id, seen] of conns) if (now - seen > LOST_MS) { conns.delete(id); on.onLeave?.(id) }
  }, PING_MS)
  post({ k: 'ping' })
  return {
    kind: 'local',
    send: (connId, d) => conns.has(connId) && post({ k: 'msg', to: connId, d }),
    async sendBinary(connId, blob, metadata, onProgress) {
      onProgress?.(1)
      post({ k: 'bin', to: connId, blob, metadata })
    },
    kick: (connId) => post({ k: 'kick', to: connId }),
    status: () => ({ kind: 'local', conns: conns.size, startedAt, errors: {}, relays: { total: 1, open: 1, list: [{ url: 'BroadcastChannel', state: '연결됨', open: true }] } }),
    async close() { clearInterval(timer); ch.close() }
  }
}

export async function openClient(code, clientId, on) {
  const ch = new BroadcastChannel('gamtwo:' + code)
  const me = clientId + ':' + randomId(4)
  let connected = false
  let hostSeen = 0
  let hostId = null
  const startedAt = Date.now()
  const post = (m) => ch.postMessage({ ...m, from: me, to: 'host' })
  ch.onmessage = ({ data: m }) => {
    if (!m || m.from !== 'host' || (m.to && m.to !== me)) return
    hostSeen = Date.now()
    if (m.k === 'ok' && (!connected || m.hid !== hostId)) { connected = true; hostId = m.hid; on.onHost?.() }
    if (!connected) return
    if (m.k === 'msg') on.onMessage?.(m.d)
    if (m.k === 'bin') { on.onProgress?.(1, m.metadata); on.onBinary?.(m.blob, m.metadata) }
    if (m.k === 'kick') on.onKicked?.()
  }
  const timer = setInterval(() => {
    if (connected && Date.now() - hostSeen > LOST_MS) { connected = false; on.onHostLost?.() }
    post({ k: 'join' })
  }, PING_MS)
  post({ k: 'join' })
  return {
    kind: 'local',
    send: (d) => connected && post({ k: 'msg', d }),
    status: () => ({ kind: 'local', connected, startedAt, hostSeenAt: hostSeen, errors: {}, relays: { total: 1, open: 1, list: [{ url: 'BroadcastChannel', state: '연결됨', open: true }] } }),
    async close() { clearInterval(timer); post({ k: 'bye' }); ch.close() }
  }
}
