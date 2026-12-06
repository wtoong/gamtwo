// 전체 흐름 시험: 선생님 1 + 학생 3 이 한 판을 끝까지 합니다. (Playwright 필요)
//   npx http-server -p 8080 . &   그리고   node tools/e2e.mjs
//   실제 WebRTC 로 시험하려면 로컬 nostr 중계를 띄우고 transport=local 대신 relay=ws://localhost:7777 을 쓰세요.
import { chromium } from 'playwright'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 1180, height: 820 } })
const errs = []
const W = 1600, H = 1000
const host = await ctx.newPage()
host.on('pageerror', e => errs.push('host pageerror: ' + e.message))
host.on('console', m => m.type() === 'error' && errs.push('host: ' + m.text()))
await host.goto('http://localhost:8080/?host=1&transport=local')
await host.waitForTimeout(800)
if (await host.$('text=새로 시작')) { await host.click('text=새로 시작'); await host.waitForTimeout(500) }
await host.click('text=방 만들기')
await host.waitForTimeout(800)
const code = (await host.textContent('.code')).trim()
const names = ['하늘', '바다', '산']
const studs = []
for (const name of names) {
  const p = await ctx.newPage()
  p.on('pageerror', e => errs.push(name + ' pageerror: ' + e.message))
  p.on('console', m => m.type() === 'error' && errs.push(name + ': ' + m.text()))
  await p.goto(`http://localhost:8080/?r=${code}&transport=local`)
  await p.fill('input >> nth=1', name)
  await p.click('text=들어가기')
  studs.push(p)
}
await host.waitForTimeout(2000)
await host.click('text=숨바꼭질 시작')
await host.waitForTimeout(1500)
// 각 학생: 자리 고르고 칠하기
const spots = [[0.3, 0.8], [0.6, 0.85], [0.8, 0.75]]
const world = []
for (let i = 0; i < studs.length; i++) {
  const p = studs[i]
  const box = await p.locator('.vp-canvas').boundingBox()
  const s = Math.min(box.width / W, box.height / H)
  const ox = (box.width - W * s) / 2, oy = (box.height - H * s) / 2
  const wx = spots[i][0] * W, wy = spots[i][1] * H
  await p.mouse.click(box.x + ox + wx * s, box.y + oy + wy * s)
  world.push([wx, wy])
  await p.waitForTimeout(200)
  await p.click('button:has-text("여기 숨기")')
  await p.waitForTimeout(500)
  // 스포이드로 배경 색 집기 (캐릭터 왼쪽 바깥)
  const b2 = await p.locator('.vp-canvas').boundingBox()
  await p.click('button:has-text("스포이드")')
  await p.mouse.click(b2.x + 60, b2.y + b2.height / 2)
  // 칠하기
  const cx = b2.x + b2.width / 2, cy = b2.y + b2.height / 2
  await p.mouse.move(cx - 60, cy - 80); await p.mouse.down()
  for (let k = 0; k < 12; k++) await p.mouse.move(cx - 60 + k * 10, cy - 80 + k * 14, { steps: 2 })
  await p.mouse.up()
  await p.click('button:has-text("점묘")')
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 40, cy + 40, { steps: 6 }); await p.mouse.up()
  if (i === 0) await p.screenshot({ path: '/tmp/shots/4-paint.png' })
  await p.waitForTimeout(300)
}
await host.screenshot({ path: '/tmp/shots/5-host-hide.png' })
for (const p of studs) await p.click('button:has-text("다 숨었어요")')
await host.waitForTimeout(7000)
await host.screenshot({ path: '/tmp/shots/6-host-seek.png' })
// 학생0 이 학생1 찾기: 먼저 헛짚기
const p0 = studs[0]
const box = await p0.locator('.vp-canvas').boundingBox()
const s = Math.min(box.width / W, box.height / H)
const ox = (box.width - W * s) / 2, oy = (box.height - H * s) / 2
await p0.mouse.click(box.x + ox + 0.1 * W * s, box.y + oy + 0.1 * H * s)
await p0.waitForTimeout(400)
await p0.screenshot({ path: '/tmp/shots/7-miss.png' })
await p0.waitForTimeout(2500)
await p0.mouse.click(box.x + ox + world[1][0] * s, box.y + oy + world[1][1] * s)
await p0.waitForTimeout(800)
await p0.screenshot({ path: '/tmp/shots/8-hit.png' })
await studs[1].screenshot({ path: '/tmp/shots/9-found-student.png' })
await host.click('text=끝내고 정답 보기')
await host.waitForTimeout(1500)
await host.screenshot({ path: '/tmp/shots/10-host-result.png' })
await studs[2].screenshot({ path: '/tmp/shots/11-student-result.png' })
// 새로고침 재접속 시험
await studs[2].reload()
await studs[2].waitForTimeout(2500)
await studs[2].screenshot({ path: '/tmp/shots/12-student-reload.png' })
await host.reload()
await host.waitForTimeout(1000)
await host.screenshot({ path: '/tmp/shots/13-host-reload.png' })
await host.click('text=이어하기')
await host.waitForTimeout(3500)
await host.screenshot({ path: '/tmp/shots/14-host-resumed.png' })
console.log(errs.join('\n') || 'no errors')
await b.close()
