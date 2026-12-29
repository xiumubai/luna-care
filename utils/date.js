const DAY_MS = 86400000

function pad(n) {
  return String(n).padStart(2, '0')
}

function fmtDateKey(y, m, d) {
  return `${y}-${pad(m)}-${pad(d)}`
}

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return { y, m, d }
}

function keyToTs(key) {
  const { y, m, d } = parseKey(key)
  return Date.UTC(y, m - 1, d)
}

function tsToKey(ts) {
  const dt = new Date(ts)
  return fmtDateKey(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

function addDays(key, n) {
  return tsToKey(keyToTs(key) + n * DAY_MS)
}

function diffDays(a, b) {
  return Math.round((keyToTs(a) - keyToTs(b)) / DAY_MS)
}

function todayKey() {
  const now = new Date()
  return fmtDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

// 周一为 0
function firstWeekday(y, m) {
  return (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
}

function monthKey(key) {
  return key.slice(0, 7)
}

function shortDate(key) {
  const { m, d } = parseKey(key)
  return `${pad(m)}/${pad(d)}`
}

function cnDate(key) {
  const { m, d } = parseKey(key)
  return `${m}月${d}日`
}

function greeting(now) {
  const h = (now instanceof Date ? now : new Date()).getHours()
  if (h >= 5 && h < 11) return '早安，'
  if (h >= 11 && h < 14) return '午安，'
  if (h >= 14 && h < 18) return '下午好，'
  if (h >= 18 && h < 22) return '晚上好，'
  return '晚安，'
}

module.exports = {
  DAY_MS, pad, fmtDateKey, parseKey, keyToTs, tsToKey, addDays, diffDays,
  todayKey, daysInMonth, firstWeekday, monthKey, shortDate, cnDate, greeting
}
