// 전송 계층 선택. 게임 코드는 이 파일의 openHost/openClient 만 사용합니다.
//
// 모든 전송 계층이 지켜야 할 약속:
//   openHost(code, {onJoin(connId), onLeave(connId), onMessage(connId, obj)})
//     → { send(connId, obj), sendBinary(connId, blob, metadata, onProgress), kick(connId), status(), close() }
//   openClient(code, clientId, {onHost(), onHostLost(), onMessage(obj), onBinary(blob, metadata), onProgress(p, metadata), onKicked()})
//     → { send(obj), status(), close() }
//
// Cloudflare Durable Object 중계를 붙일 때는 js/transport/relay.js 를 같은 모양으로 만들고
// 아래 loaders 에 추가한 뒤 config.js 의 transport 를 'relay' 로 바꾸면 됩니다.
import { CFG } from '../util.js'

const loaders = {
  trystero: () => import('./trystero.js'),
  local: () => import('./local.js')
}

export async function loadTransport() {
  const load = loaders[CFG.transport] || loaders.trystero
  return load()
}

export async function openHost(code, handlers) {
  return (await loadTransport()).openHost(code, handlers)
}

export async function openClient(code, clientId, handlers) {
  return (await loadTransport()).openClient(code, clientId, handlers)
}
