const { diffDays, addDays, parseKey, shortDate } = require('./date')

const CYCLE_LEN = 28
const PERIOD_LEN = 5

const PHASE_TIPS = {
  period: '玫瑰粉 · 经期（第 1–5 天）：注意腹部保暖与补充温水，减少高强度运动，允许自己多休息。',
  safe: '鼠尾草绿 · 安全期（经后第 6–9 天 & 经前第 20–28 天）：受孕概率较低的相对安全阶段；经前几天可能易困或想吃甜食，记得放慢节奏早睡泡脚。（温馨提示：安全期受作息情绪影响，并非绝对避孕方式哦）',
  ovul: '蜜桃橙 · 排卵/易孕期（第 10–19 天，第 14 天左右为排卵日）：受孕概率较高，精力通常饱满透亮，备孕或避孕都请留意这一窗口期。'
}

const PHASE_NAME = { period: '经期', predicted: '预测经期', ovul: '排卵期', safe: '安全期', none: '未记录' }
const PHASE_COLOR = { period: 'var(--rose)', predicted: 'var(--rose)', ovul: 'var(--peach)', safe: 'var(--sage)', none: 'var(--ink-3)' }

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function anchorFor(cycle, key) {
  const anchors = cycle.anchors || []
  if (!anchors.length || key < anchors[0]) return null
  let found = anchors[0]
  for (let i = 0; i < anchors.length; i++) {
    if (anchors[i] <= key) found = anchors[i]
    else break
  }
  return found
}

function cycleOffset(cycle, key) {
  const anchor = anchorFor(cycle, key)
  if (!anchor) return -1
  const len = cycle.length || CYCLE_LEN
  const diff = diffDays(key, anchor)
  return ((diff % len) + len) % len
}

function isOvul(offset) {
  return offset >= 9 && offset <= 18
}

function getDayPhase(cycle, key, today) {
  const offset = cycleOffset(cycle, key)
  const overrides = cycle.overrides || {}
  const pLen = cycle.periodLength || PERIOD_LEN
  if (hasOwn(overrides, key)) {
    if (overrides[key]) return 'period'
    if (offset < 0) return 'none'
    return isOvul(offset) ? 'ovul' : 'safe'
  }
  if (offset < 0) return 'none'
  if (offset < pLen) {
    if (key > today) return 'predicted'
    // 已经由用户记录开启的周期之后，过去的日期只认用户实际标记
    const anchor = anchorFor(cycle, key)
    if (cycle.recordedFrom && key >= cycle.recordedFrom && diffDays(key, anchor) >= (cycle.length || CYCLE_LEN)) {
      return 'safe'
    }
    if (cycle.userAnchors && cycle.userAnchors.indexOf(anchor) >= 0) return 'safe'
    return 'period'
  }
  if (isOvul(offset)) return 'ovul'
  return 'safe'
}

function isPeriod(cycle, key, today) {
  return getDayPhase(cycle, key, today) === 'period'
}

function clusterOf(cycle, key, today) {
  if (!isPeriod(cycle, key, today)) return null
  let start = key
  let guard = 0
  while (guard++ < 20 && isPeriod(cycle, addDays(start, -1), today)) start = addDays(start, -1)
  let end = key
  guard = 0
  while (guard++ < 20 && isPeriod(cycle, addDays(end, 1), today)) end = addDays(end, 1)
  return { start, end, len: diffDays(end, start) + 1 }
}

// 修改某天经期标记，并维护周期起点
function applyPeriod(cycle, key, value, today) {
  const next = {
    length: cycle.length || CYCLE_LEN,
    periodLength: cycle.periodLength || PERIOD_LEN,
    anchors: (cycle.anchors || []).slice(),
    userAnchors: (cycle.userAnchors || []).slice(),
    recordedFrom: cycle.recordedFrom || '',
    overrides: Object.assign({}, cycle.overrides || {})
  }
  const before = clusterOf(next, key, today)
  next.overrides[key] = !!value

  if (value) {
    const cluster = clusterOf(next, key, today)
    const start = cluster.start
    const prev = next.anchors.filter(a => a < start).pop()
    const following = next.anchors.filter(a => a > start)[0]
    if (next.anchors.indexOf(start) < 0) {
      if (following && following <= cluster.end) {
        // 向前延长了已有周期
        replaceAnchor(next, following, start)
      } else if (!prev || diffDays(start, prev) >= 15) {
        if (!following || diffDays(following, start) >= 15) {
          next.anchors.push(start)
          next.userAnchors.push(start)
          next.anchors.sort()
          // 新周期的后续日期由用户逐日记录
          for (let i = 0; i < cluster.len; i++) next.overrides[addDays(start, i)] = true
        }
      }
    }
  } else if (before) {
    const idx = next.anchors.indexOf(key)
    if (idx >= 0) {
      const after = addDays(key, 1)
      if (after <= before.end && isPeriod(next, after, today)) {
        // 保留原周期其余日期
        for (let d = after; d <= before.end; d = addDays(d, 1)) next.overrides[d] = true
        replaceAnchor(next, key, after)
      } else {
        next.anchors.splice(idx, 1)
        next.userAnchors = next.userAnchors.filter(a => a !== key)
      }
    }
  }
  return next
}

function replaceAnchor(cycle, from, to) {
  cycle.anchors = cycle.anchors.map(a => (a === from ? to : a)).sort()
  cycle.userAnchors = cycle.userAnchors.map(a => (a === from ? to : a))
}

function describeToday(cycle, today) {
  const len = cycle.length || CYCLE_LEN
  const phase = getDayPhase(cycle, today, today)
  const anchor = anchorFor(cycle, today)
  if (phase === 'period') {
    const cluster = clusterOf(cycle, today, today)
    const day = diffDays(today, cluster.start) + 1
    return {
      isPeriod: true,
      phase: 'period',
      day,
      pill: `经期 · 第 ${day} 天`,
      pillBg: 'var(--rose-soft)',
      pillColor: 'var(--rose)',
      main: '好好照顾自己',
      sub: '已为你开启经期暖心守护模式',
      btn: '记录：大姨妈已经走了 ✓'
    }
  }
  if (!anchor) {
    return {
      isPeriod: false, phase: 'safe', day: 0, pill: '尚未记录经期',
      pillBg: 'var(--sage-soft)', pillColor: 'var(--sage)',
      main: '开启记录', sub: '记录一次经期后即可预测', btn: '记录：大姨妈今天来了'
    }
  }
  const offset = cycleOffset(cycle, today)
  const elapsed = diffDays(today, anchor)
  const remaining = offset === 0 ? 0 : len - offset
  const nextDate = addDays(today, remaining)
  const day = offset === 0 ? len : offset
  const ovul = phase === 'ovul'
  let name = '经前安全期'
  if (ovul) name = '排卵/易孕期'
  else if (offset > 0 && offset < 9) name = '经后安全期'
  return {
    isPeriod: false,
    phase: ovul ? 'ovul' : 'safe',
    day,
    pill: `${name} · 第 ${day} 天`,
    pillBg: ovul ? 'var(--peach-soft)' : 'var(--sage-soft)',
    pillColor: ovul ? 'var(--peach)' : 'var(--sage)',
    main: remaining === 0 ? '预计今天来访' : `距经期 ${remaining} 天`,
    sub: elapsed >= len && offset === 0
      ? `预计 ${cn(nextDate)} 来访 · 留意身体变化`
      : `预计 ${cn(nextDate)} 来访 · 周期很规律`,
    btn: '记录：大姨妈今天来了'
  }
}

function cn(key) {
  const { m, d } = parseKey(key)
  return `${m}月${d}日`
}

function calcSegs(c) {
  const ovulDays = Math.min(10, Math.max(0, c.len - c.pLen - 2))
  const safeTotal = Math.max(2, c.len - c.pLen - ovulDays)
  const safePre = Math.min(4, Math.floor(safeTotal * 0.35))
  const safePost = safeTotal - safePre
  const total = c.pLen + safeTotal + ovulDays
  const pct = v => ((v / total) * 100).toFixed(1)
  return {
    pPct: pct(c.pLen), s1Pct: pct(safePre), ovPct: pct(ovulDays), s2Pct: pct(safePost),
    safeTotal, ovulDays
  }
}

function rangeText(start, end) {
  return `${shortDate(start)}–${shortDate(end)}`
}

module.exports = {
  CYCLE_LEN, PERIOD_LEN, PHASE_TIPS, PHASE_NAME, PHASE_COLOR,
  anchorFor, cycleOffset, getDayPhase, isPeriod, clusterOf, applyPeriod,
  describeToday, calcSegs, rangeText
}
