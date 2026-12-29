const storage = require('./storage')
const { createSeed } = require('./seed')
const date = require('../utils/date')
const mood = require('../utils/mood')
const cycleUtil = require('../utils/cycle')

const FLOW_NONE = '无经期'

function clone(v) {
  return v === undefined ? v : JSON.parse(JSON.stringify(v))
}

function fail(code, message) {
  const err = new Error(message)
  err.code = code
  throw err
}

const SCHEMA_VERSION = 2
const DEMO_SEED_OVERRIDES = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10']

function migrateV1ToV2() {
  // 清理旧版原型示例数据，保留用户自行修改的昵称、设置、标签和已保存记录
  const cycle = storage.read('cycle')
  if (cycle) {
    const userAnchors = (cycle.userAnchors || []).slice()
    const overrides = Object.assign({}, cycle.overrides || {})
    if (userAnchors.indexOf('2026-12-06') < 0) {
      DEMO_SEED_OVERRIDES.forEach(k => { delete overrides[k] })
    }
    const anchors = (cycle.anchors || []).filter(a => userAnchors.indexOf(a) >= 0)
    storage.write('cycle', {
      length: cycle.length || 28,
      periodLength: cycle.periodLength || 5,
      anchors,
      userAnchors,
      recordedFrom: '',
      overrides
    })
  }

  const history = storage.read('cycleHistory', {})
  const nextHistory = {}
  Object.keys(history).forEach(y => {
    const kept = (history[y] || []).filter(item => !!item.start)
    if (kept.length) nextHistory[y] = kept
  })
  storage.write('cycleHistory', nextHistory)

  const months = storage.read('recordMonths', [])
  const nextMonths = []
  months.forEach(mk => {
    const bucket = storage.read('records:' + mk, {})
    const kept = {}
    Object.keys(bucket).forEach(k => {
      if (bucket[k] && bucket[k].updatedAt) kept[k] = bucket[k]
    })
    storage.write('records:' + mk, kept)
    if (Object.keys(kept).length) nextMonths.push(mk)
  })
  storage.write('recordMonths', nextMonths)
}

function ensureInit() {
  const meta = storage.read('meta')
  if (meta) {
    if ((meta.version || 1) < SCHEMA_VERSION) {
      migrateV1ToV2()
      storage.write('meta', Object.assign({}, meta, { version: SCHEMA_VERSION, migratedAt: Date.now() }))
    }
    return
  }
  const seed = createSeed()
  storage.write('profile', seed.profile)
  storage.write('settings', seed.settings)
  storage.write('cycle', seed.cycle)
  storage.write('tags', seed.tags)
  storage.write('cycleHistory', seed.cycleHistory)
  const buckets = {}
  Object.keys(seed.records).forEach(k => {
    const mk = date.monthKey(k)
    buckets[mk] = buckets[mk] || {}
    buckets[mk][k] = seed.records[k]
  })
  Object.keys(buckets).forEach(mk => storage.write('records:' + mk, buckets[mk]))
  storage.write('recordMonths', Object.keys(buckets).sort())
  storage.write('meta', { version: SCHEMA_VERSION, createdAt: Date.now() })
}

function getRecord(key) {
  const bucket = storage.read('records:' + date.monthKey(key), {})
  return bucket[key] || null
}

function putRecord(key, rec) {
  const mk = date.monthKey(key)
  const bucket = storage.read('records:' + mk, {})
  rec.date = key
  rec.updatedAt = Date.now()
  bucket[key] = rec
  storage.write('records:' + mk, bucket)
  const months = storage.read('recordMonths', [])
  if (months.indexOf(mk) < 0) {
    months.push(mk)
    months.sort()
    storage.write('recordMonths', months)
  }
  return rec
}

function allRecords() {
  const out = {}
  storage.read('recordMonths', []).forEach(mk => {
    Object.assign(out, storage.read('records:' + mk, {}))
  })
  return out
}

function emptyRecord(key) {
  return { date: key, mood: '', score: null, color: '', weight: null, flow: '', tags: [], note: '', moodSaved: false }
}

function checkDate(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key || '')) fail(400, '日期格式不正确')
}

function listRecords(query) {
  const all = allRecords()
  const from = query && query.from
  const to = query && query.to
  const out = {}
  Object.keys(all).sort().forEach(k => {
    if (from && k < from) return
    if (to && k > to) return
    out[k] = all[k]
  })
  return out
}

function saveMood(key, body) {
  checkDate(key)
  const score = Math.max(0, Math.min(100, Math.round(Number(body.score))))
  if (isNaN(score)) fail(400, '心情温度不正确')
  const tags = (body.tags || []).slice(0, mood.MAX_MOOD_TAGS)
  const rec = getRecord(key) || emptyRecord(key)
  rec.score = score
  rec.mood = mood.getMoodWord(score)
  rec.color = mood.getMoodColor(score)
  rec.tags = tags
  rec.note = String(body.note || '').trim()
  rec.moodSaved = true
  return putRecord(key, rec)
}

function saveWeight(key, body) {
  checkDate(key)
  const weight = Math.round(Number(body.weight) * 10) / 10
  if (isNaN(weight) || weight < 25 || weight > 200) fail(400, '体重需在 25–200kg 之间')
  const rec = getRecord(key) || emptyRecord(key)
  rec.weight = weight
  if (body.flow !== undefined) rec.flow = body.flow && body.flow !== FLOW_NONE ? body.flow : ''
  return putRecord(key, rec)
}

function weightTrend(query) {
  const today = (query && query.today) || date.todayKey()
  const limit = (query && query.limit) || 9
  const cycle = storage.read('cycle')
  const all = allRecords()
  return Object.keys(all)
    .filter(k => k <= today && all[k].weight)
    .sort()
    .slice(-limit)
    .map(k => {
      let phase = cycleUtil.getDayPhase(cycle, k, today)
      if (phase === 'predicted') phase = 'period'
      return { date: k, d: date.shortDate(k), w: all[k].weight, phase }
    })
}

function moodSpectrum(query) {
  const today = (query && query.today) || date.todayKey()
  const mk = (query && query.month) || date.monthKey(today)
  const bucket = storage.read('records:' + mk, {})
  return mood.buildSpectrum(Object.keys(bucket).map(k => bucket[k]))
}

function addTag(body) {
  const text = String((body && body.text) || '').trim().slice(0, 10)
  if (!text) fail(400, '请输入标签名称')
  const tags = storage.read('tags', [])
  const existed = tags.some(t => t.text === text)
  if (!existed) {
    tags.push({ text, isDefault: false })
    storage.write('tags', tags)
  }
  return { tags, existed, text }
}

function deleteTag(text) {
  const tags = storage.read('tags', [])
  const item = tags.find(t => t.text === text)
  if (!item) fail(404, '标签不存在')
  if (item.isDefault) fail(403, '默认标签不可删除')
  const next = tags.filter(t => t.text !== text)
  storage.write('tags', next)
  return next
}

function setPeriod(key, body) {
  checkDate(key)
  const today = body.today || date.todayKey()
  const prev = storage.read('cycle')
  const next = cycleUtil.applyPeriod(prev, key, !!body.isPeriod, today)
  storage.write('cycle', next)
  const history = syncHistory(prev, next, key, today)
  return { cycle: next, cycleHistory: history }
}

// 用户新增或调整经期时，同步到年度周期档案
function syncHistory(prev, next, key, today) {
  const history = storage.read('cycleHistory', {})
  const removed = (prev.userAnchors || []).filter(a => (next.userAnchors || []).indexOf(a) < 0)
  removed.forEach(a => removeUserEntry(history, a))

  const touched = new Set(next.userAnchors || [])
  const cluster = cycleUtil.clusterOf(next, key, today) ||
    cycleUtil.clusterOf(next, date.addDays(key, -1), today) ||
    cycleUtil.clusterOf(next, date.addDays(key, 1), today)

  touched.forEach(a => upsertUserEntry(history, next, a, today))

  if (cluster && !touched.has(cluster.start)) {
    updateSeedEntry(history, cluster)
  }
  storage.write('cycleHistory', history)
  return history
}

function findEntry(history, start) {
  const years = Object.keys(history)
  for (let i = 0; i < years.length; i++) {
    const list = history[years[i]]
    const idx = list.findIndex(e => e.start === start)
    if (idx >= 0) return { year: years[i], idx, entry: list[idx] }
  }
  return null
}

function removeUserEntry(history, start) {
  const found = findEntry(history, start)
  if (!found) return
  const list = history[found.year]
  if (found.entry.replaced) list[found.idx] = found.entry.replaced
  else list.splice(found.idx, 1)
  if (!list.length) delete history[found.year]
  if (found.entry.prevRef) {
    const ref = found.entry.prevRef
    const pl = history[ref.year] || []
    const p = pl.find(e => e.m === ref.m)
    if (p) p.len = ref.len
  }
}

function upsertUserEntry(history, cycle, start, today) {
  const cluster = cycleUtil.clusterOf(cycle, start, today)
  if (!cluster) return
  const { y, m } = date.parseKey(start)
  const list = history[y] || (history[y] = [])
  const prevAnchor = cycle.anchors.filter(a => a < start).pop()
  const nextAnchor = cycle.anchors.filter(a => a > start)[0]
  let entry = list.find(e => e.start === start)
  if (!entry) {
    const idx = list.findIndex(e => e.m === m)
    // 同月已有档案时保留原档案
    if (idx >= 0) return
    entry = { m, len: cycle.length, pLen: cluster.len, date: '', note: '新记录的一轮经期，记得照顾好自己。', start }
    list.push(entry)
    list.sort((a, b) => a.m - b.m)
    if (prevAnchor) {
      const p = date.parseKey(prevAnchor)
      const prevEntry = (history[p.y] || []).find(e => e.m === p.m)
      if (prevEntry && prevEntry !== entry) {
        entry.prevRef = { year: p.y, m: p.m, len: prevEntry.len }
        prevEntry.len = date.diffDays(start, prevAnchor)
      }
    }
  }
  entry.pLen = cluster.len
  entry.date = cycleUtil.rangeText(cluster.start, cluster.end)
  entry.len = nextAnchor ? date.diffDays(nextAnchor, start) : cycle.length
}

function updateSeedEntry(history, cluster) {
  const { y } = date.parseKey(cluster.start)
  const list = history[y] || []
  const head = date.shortDate(cluster.start)
  const entry = list.find(e => !e.start && String(e.date).split('–')[0] === head)
  if (entry) {
    entry.pLen = cluster.len
    entry.date = cycleUtil.rangeText(cluster.start, cluster.end)
  }
}

function cycleHistory(query) {
  const history = storage.read('cycleHistory', {})
  const years = Object.keys(history).map(Number).sort((a, b) => a - b)
  if (query && query.year) return { years, list: history[query.year] || [] }
  return { years, history }
}

function bootstrap(query) {
  const today = (query && query.today) || date.todayKey()
  return {
    profile: storage.read('profile'),
    settings: storage.read('settings'),
    cycle: storage.read('cycle'),
    tags: storage.read('tags', []),
    records: listRecords(),
    cycleHistory: storage.read('cycleHistory', {}),
    weightTrend: weightTrend({ today }),
    moodSpectrum: moodSpectrum({ today })
  }
}

function updateProfile(body) {
  const cur = storage.read('profile', {})
  const next = Object.assign({}, cur, body)
  if (body && body.nickname !== undefined) {
    const nickname = String(body.nickname || '').trim().slice(0, 12)
    if (!nickname) fail(400, '请输入昵称')
    next.nickname = nickname
  }
  return storage.write('profile', next)
}

const routes = [
  ['GET', /^\/bootstrap$/, (m, q) => bootstrap(q)],
  ['GET', /^\/profile$/, () => storage.read('profile')],
  ['PUT', /^\/profile$/, (m, q, b) => updateProfile(b)],
  ['GET', /^\/settings$/, () => storage.read('settings')],
  ['PUT', /^\/settings$/, (m, q, b) => storage.write('settings', Object.assign(storage.read('settings', {}), b))],
  ['GET', /^\/records$/, (m, q) => listRecords(q)],
  ['GET', /^\/records\/([\d-]+)$/, m => getRecord(m[1])],
  ['PUT', /^\/records\/([\d-]+)\/mood$/, (m, q, b) => saveMood(m[1], b)],
  ['PUT', /^\/records\/([\d-]+)\/weight$/, (m, q, b) => saveWeight(m[1], b)],
  ['GET', /^\/cycle$/, () => storage.read('cycle')],
  ['PUT', /^\/cycle\/periods\/([\d-]+)$/, (m, q, b) => setPeriod(m[1], b)],
  ['GET', /^\/cycle\/history$/, (m, q) => cycleHistory(q)],
  ['GET', /^\/tags$/, () => storage.read('tags', [])],
  ['POST', /^\/tags$/, (m, q, b) => addTag(b)],
  ['DELETE', /^\/tags\/(.+)$/, m => deleteTag(decodeURIComponent(m[1]))],
  ['GET', /^\/trends\/weight$/, (m, q) => weightTrend(q)],
  ['GET', /^\/trends\/mood$/, (m, q) => moodSpectrum(q)]
]

function handle({ method, url, query, data }) {
  ensureInit()
  for (let i = 0; i < routes.length; i++) {
    const [m, re, fn] = routes[i]
    if (m !== method) continue
    const match = re.exec(url)
    if (match) return clone(fn(match, query || {}, clone(data || {})))
  }
  return fail(404, `接口不存在：${method} ${url}`)
}

module.exports = { handle, ensureInit }
