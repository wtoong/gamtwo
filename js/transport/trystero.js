// Trystero(공개 nostr 시그널링 + WebRTC) 전송 계층.
//
// 구조: 선생님 기기는 방 코드마다 CFG.slots 개의 "갈래 방"(CODE-0 … CODE-9)에 들어가 있습니다.
// 학생은 그중 한 갈래에만 들어가므로 학생 기기끼리 서로 연결되는 일이 거의 없고(최대 몇 명),
// 모든 메시지는 선생님 기기와만 주고받습니다. 한 갈래에 학생이 많으면 선생님이 다른 갈래로 옮겨 줍니다.
import { joinRoom, getRelaySockets, defaultRelayUrls } from '../../vendor/trystero.js'
import { CFG, hashStr } from '../util.js'

const MAX_PER_SLOT = 4

function baseConfig() {
  const c = { appId: CFG.appId, identity: 'none' }
  if (CFG.turn?.length) c.turnConfig = CFG.turn
  if (CFG.relayUrls?.length) c.relayConfig = { urls: CFG.relayUrls }
  return c
}

export function relayStatus() {
  let sockets = {}
  try { sockets = getRelaySockets() || {} } catch {}
  const list = Object.entries(sockets).map(([url, ws]) => ({ url, state: ['연결 중', '연결됨', '닫는 중', '끊김'][ws?.readyState ?? 3] ?? '?', open: ws?.readyState === 1 }))
  return { total: list.length, open: list.filter((r) => r.open).length, list }
}

export const relayUrls = () => (CFG.relayUrls?.length ? CFG.relayUrls : defaultRelayUrls)

function newErrors() {
  return { peerConnectFailed: 0, relayFailed: 0, decryptFailed: 0, handshakeFailed: 0, peerError: 0, last: null }
}

function trackError(errors, e) {
  const map = { 'peer-connect-failed': 'peerConnectFailed', 'relay-failed': 'relayFailed', 'decrypt-failed': 'decryptFailed', 'handshake-failed': 'handshakeFailed', 'peer-error': 'peerError' }
  if (map[e.code]) errors[map[e.code]]++
  errors.last = { code: e.code, message: e.message, at: Date.now(), turnConfigured: e.turnConfigured }
  console.warn('[trystero]', e.code, e.message)
}

async function toBlob(data, metadata) {
  if (data instanceof Blob) return data
  return new Blob([data], { type: metadata?.type || 'application/octet-stream' })
}

export async function openHost(code, on) {
  const S = CFG.slots
  const slots = []
  const conns = new Map() // connId -> {slot, peerId}
  const errors = newErrors()
  const startedAt = Date.now()

  const countIn = (k) => [...conns.values()].filter((c) => c.slot === k).length
  const emptiest = () => {
    let best = 0
    for (let k = 1; k < S; k++) if (countIn(k) < countIn(best)) best = k
    return best
  }

  for (let k = 0; k < S; k++) {
    const room = joinRoom(baseConfig(), `${code}-${k}`)
    const msg = room.makeAction('m')
    const bin = room.makeAction('b')
    const ctl = room.makeAction('c')
    const slot = { room, msg, bin, ctl }
    slots.push(slot)
    room.onPeerJoin(({ peerId }) => ctl.send({ t: 'host' }, { target: peerId }).catch(() => {}))
    ctl.onMessage((d, { peerId }) => {
      if (d?.t !== 'client') return
      const id = `${k}/${peerId}`
      if (conns.has(id)) return
      if (countIn(k) >= MAX_PER_SLOT) {
        ctl.send({ t: 'move', slot: emptiest() }, { target: peerId }).catch(() => {})
        return
      }
      conns.set(id, { slot: k, peerId })
      ctl.send({ t: 'ok' }, { target: peerId }).catch(() => {})
      on.onJoin?.(id)
    })
    msg.onMessage((d, { peerId }) => {
      const id = `${k}/${peerId}`
      if (conns.has(id)) on.onMessage?.(id, d)
    })
    room.onPeerLeave(({ peerId }) => {
      const id = `${k}/${peerId}`
      if (conns.delete(id)) on.onLeave?.(id)
    })
    room.onError((e) => trackError(errors, e))
  }

  const get = (connId) => {
    const c = conns.get(connId)
    return c ? [slots[c.slot], c.peerId] : [null, null]
  }

  return {
    kind: 'trystero',
    send(connId, data) {
      const [s, peerId] = get(connId)
      if (s) s.msg.send(data, { target: peerId }).catch((e) => console.warn('send 실패', e))
    },
    async sendBinary(connId, blob, metadata, onProgress) {
      const [s, peerId] = get(connId)
      if (!s) return
      await s.bin.send(blob, { target: peerId, metadata, onProgress: onProgress && ((p) => onProgress(p)) })
    },
    kick(connId) {
      const [s, peerId] = get(connId)
      if (s) s.ctl.send({ t: 'bye' }, { target: peerId }).catch(() => {})
    },
    status() {
      return { kind: 'trystero', relays: relayStatus(), errors, conns: conns.size, startedAt }
    },
    async close() {
      await Promise.all(slots.map((s) => s.room.leave().catch(() => {})))
    }
  }
}

export async function openClient(code, clientId, on) {
  const S = CFG.slots
  const key = `gamtwo-slot:${code}:${clientId}`
  let slotNo = Number(sessionStorage.getItem(key) ?? hashStr(clientId) % S)
  let cur = null
  let hostPeer = null
  let connected = false
  let closed = false
  const errors = newErrors()
  const startedAt = Date.now()
  let hostSeenAt = 0

  function enter(k) {
    slotNo = k
    sessionStorage.setItem(key, String(k))
    const room = joinRoom(baseConfig(), `${code}-${k}`)
    const msg = room.makeAction('m')
    const bin = room.makeAction('b')
    const ctl = room.makeAction('c')
    const me = { room, msg, bin, ctl }
    cur = me
    ctl.onMessage(async (d, { peerId }) => {
      if (cur !== me) return
      if (d?.t === 'host') {
        hostPeer = peerId
        hostSeenAt = Date.now()
        ctl.send({ t: 'client' }, { target: peerId }).catch(() => {})
      } else if (peerId === hostPeer && d?.t === 'ok') {
        connected = true
        on.onHost?.()
      } else if (peerId === hostPeer && d?.t === 'move') {
        hostPeer = null
        connected = false
        cur = null
        await room.leave().catch(() => {})
        if (!closed) enter(d.slot)
      } else if (peerId === hostPeer && d?.t === 'bye') {
        on.onKicked?.()
      }
    })
    msg.onMessage((d, { peerId }) => {
      if (cur === me && peerId === hostPeer) on.onMessage?.(d)
    })
    bin.onReceiveProgress((p, { peerId, metadata }) => {
      if (cur === me && peerId === hostPeer) on.onProgress?.(p, metadata)
    })
    bin.onMessage(async (data, { peerId, metadata }) => {
      if (cur === me && peerId === hostPeer) on.onBinary?.(await toBlob(data, metadata), metadata)
    })
    room.onPeerLeave(({ peerId }) => {
      if (cur === me && peerId === hostPeer) {
        hostPeer = null
        if (connected) {
          connected = false
          on.onHostLost?.()
        }
      }
    })
    room.onError((e) => trackError(errors, e))
  }

  enter(slotNo)

  return {
    kind: 'trystero',
    send(data) {
      if (cur && hostPeer) cur.msg.send(data, { target: hostPeer }).catch((e) => console.warn('send 실패', e))
    },
    status() {
      return { kind: 'trystero', relays: relayStatus(), errors, connected, slot: slotNo, startedAt, hostSeenAt }
    },
    async close() {
      closed = true
      await cur?.room.leave().catch(() => {})
    }
  }
}
