// 개발용 아주 작은 nostr 중계 서버 (시그널링만). 인터넷 없이 실제 WebRTC 흐름을 시험할 때 씁니다.
//   npm i ws && node tools/dev-relay.mjs   → 게임 주소에 ?relay=ws://localhost:7777 을 붙이세요.
import { WebSocketServer } from 'ws'
const wss = new WebSocketServer({ port: 7777 })
const subs = new Map() // ws -> Map(subId, filter)
const match = (f, ev) => {
  if (f.kinds && !f.kinds.includes(ev.kind)) return false
  if (f.since && ev.created_at < f.since) return false
  for (const k of Object.keys(f)) if (k.startsWith('#')) {
    const tag = k.slice(1)
    if (!ev.tags.some(t => t[0] === tag && f[k].includes(t[1]))) return false
  }
  return true
}
let n = 0
wss.on('connection', ws => {
  subs.set(ws, new Map())
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw) } catch { return }
    if (m[0] === 'REQ') { subs.get(ws).set(m[1], m[2]); ws.send(JSON.stringify(['EOSE', m[1]])) }
    else if (m[0] === 'CLOSE') subs.get(ws).delete(m[1])
    else if (m[0] === 'EVENT') {
      const ev = m[1]; n++
      ws.send(JSON.stringify(['OK', ev.id, true, '']))
      for (const [c, ss] of subs) for (const [id, f] of ss) if (match(f, ev)) c.send(JSON.stringify(['EVENT', id, ev]))
    }
  })
  ws.on('close', () => subs.delete(ws))
})
setInterval(() => console.log('events', n, 'conns', subs.size), 10000)
console.log('relay on 7777')
