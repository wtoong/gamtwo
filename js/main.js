import { h, mount, CFG } from './util.js'

const q = new URLSearchParams(location.search)

function landing() {
  const keep = CFG.transport !== 'trystero' ? `&transport=${CFG.transport}` : ''
  mount(h('div.page.center',
    h('div.card.landing',
      h('h1', '👹 도깨비감투 숨바꼭질'),
      h('p', '그림 속에 내 도깨비를 덧칠해 숨기고, 친구들의 도깨비를 찾아요.'),
      h('div.row.wrap',
        h('a.btn.big.primary', { href: `?host=1${keep}` }, '🧑‍🏫 선생님: 방 만들기'),
        h('a.btn.big', { href: `?r=${keep}` }, '🧒 학생: 방 들어가기')),
      CFG.transport === 'local' && h('p.muted', '시험 모드: 같은 브라우저의 탭끼리만 연결돼요.'))))
}

async function main() {
  if (q.has('host')) {
    const { startHost } = await import('./host.js')
    startHost()
  } else if (q.has('r')) {
    const { startClient } = await import('./client.js')
    startClient((q.get('r') || '').toUpperCase())
  } else landing()
}

main().catch((e) => {
  console.error(e)
  mount(h('div.page.center', h('div.card', h('h2', '앗, 문제가 생겼어요'), h('pre', String(e?.stack || e)), h('button', { onclick: () => location.reload() }, '새로고침'))))
})
