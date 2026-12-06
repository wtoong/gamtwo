// 사용법: node tools/render-scenes.mjs  (Playwright + Chromium 필요)
// tools/scenes.js 로 그림을 그려 scenes/<id>.jpg, scenes/<id>-thumb.jpg 로 저장합니다.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const src = await readFile(path.join(root, 'tools/scenes.js'), 'utf8')
const W = 1600, H = 1000
const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent('<html><body></body></html>')
const ids = ['palace', 'hanok', 'chaekgado', 'sipjangsaeng']
for (const id of ids) {
  const out = await page.evaluate(async ({ src, id, W, H }) => {
    const mod = await import('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(src))))
    const c = document.createElement('canvas'); c.width = W; c.height = H
    mod.drawScene(c.getContext('2d'), id, W, H)
    const t = document.createElement('canvas'); t.width = 320; t.height = 200
    t.getContext('2d').drawImage(c, 0, 0, 320, 200)
    return [c.toDataURL('image/jpeg', 0.86), t.toDataURL('image/jpeg', 0.8)]
  }, { src, id, W, H })
  await writeFile(path.join(root, `scenes/${id}.jpg`), Buffer.from(out[0].split(',')[1], 'base64'))
  await writeFile(path.join(root, `scenes/${id}-thumb.jpg`), Buffer.from(out[1].split(',')[1], 'base64'))
  console.log('wrote', id)
}
await browser.close()
