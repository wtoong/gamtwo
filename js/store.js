// 아주 작은 IndexedDB key-value 저장소. 선생님 기기의 게임 상태 백업과 받은 그림 캐시에 씁니다.
const DB = 'gamtwo'
const STORE = 'kv'
let dbp

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  }
  return dbp
}

async function tx(mode, fn) {
  try {
    const d = await db()
    return await new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode)
      const r = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(r?.result)
      t.onerror = () => reject(t.error)
    })
  } catch (e) {
    console.warn('IndexedDB 사용 불가', e)
    return undefined
  }
}

export const idbGet = (key) => tx('readonly', (s) => s.get(key))
export const idbSet = (key, val) => tx('readwrite', (s) => s.put(val, key))
export const idbDel = (key) => tx('readwrite', (s) => s.delete(key))
