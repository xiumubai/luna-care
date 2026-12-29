const api = require('../../services/api')
const date = require('../../utils/date')
const mood = require('../../utils/mood')
const cycleUtil = require('../../utils/cycle')
const svg = require('../../utils/svg')

const RULER_MIN = 30
const RULER_MAX = 120
const FLOW_OPTIONS = ['无经期', '少量 · 护垫', '适中 · 舒缓', '偏多 · 多喝温水']
const PETAL_COLORS = ['#E57A98', '#F6B8C8', '#F0A373', '#C4B5FD', '#FDE2E4']

function clampWeight(v) {
  return Math.max(25, Math.min(200, Math.round(v * 10) / 10))
}

function rulerLeft(v) {
  const pct = Math.max(0, Math.min(1, (v - RULER_MIN) / (RULER_MAX - RULER_MIN)))
  return (pct * 92 + 4).toFixed(2)
}

Page({
  data: {
    ready: false,
    topPad: 88,
    night: false,
    icons: {},
    tab: 0,
    tabs: [
      { key: 'today', label: '今日' },
      { key: 'calendar', label: '月历' },
      { key: 'trend', label: '趋势' }
    ],
    nickname: '',
    greeting: date.greeting(),
    todayLabel: '',

    cycle: {},
    haloSrc: '',
    legendPhase: 'safe',
    whisper: '',
    legends: [
      { key: 'period', label: '经期', color: '#E57A98' },
      { key: 'safe', label: '安全期', color: '#68A889' },
      { key: 'ovul', label: '排卵/易孕期', color: '#F0A373' }
    ],
    petals: [],

    homeMood: {},
    homeWeight: {},

    weekdays: ['一', '二', '三', '四', '五', '六', '日'],
    calYear: 2026,
    calMonth: 12,
    calDays: [],
    detail: { tags: [] },

    history: {},
    cycleView: 'chart',
    weightChart: {},
    spectrum: { total: 0, items: [] },

    sheetOn: false,
    weightOpen: false,
    weightOffset: 0,
    weightDragging: false,
    weightInput: '',
    rulerLeft: 24,
    rulerTicks: Array.from({ length: 37 }, (_, i) => ({ i, major: i % 5 === 0 })),
    flowOptions: FLOW_OPTIONS,
    draftFlow: FLOW_OPTIONS[0],

    moodOpen: false,
    moodOffset: 0,
    moodDragging: false,
    moodTitle: '',
    draftScore: 72,
    sliderValue: 72,
    draftWord: '',
    draftFace: '',
    draftTags: [],
    tagCount: 0,
    addTagOpen: false,
    customTag: '',
    draftNote: '',

    nameOpen: false,
    nameOffset: 0,
    nameDragging: false,
    nameKeyboard: 0,
    draftName: '',

    toast: '',
    toastShow: false
  },

  onLoad() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null
    this.winW = info.windowWidth
    this.winH = info.windowHeight
    const topPad = menu && menu.bottom ? menu.bottom + 8 : (info.statusBarHeight || 20) + 48
    this.setData({ topPad, toastTop: topPad })
    // 页面左右留白 + 卡片内边距
    this.chartW = this.winW - (this.winW / 750) * (36 + 32) * 2

    this.today = date.todayKey()
    const t = date.parseKey(this.today)
    this.calYear = t.y
    this.calMonth = t.m
    this.selectedKey = this.today
    this.load()
  },

  onShow() {
    this.syncClock()
    clearInterval(this.clockTimer)
    this.clockTimer = setInterval(() => this.syncClock(), 60000)
  },

  onHide() {
    clearInterval(this.clockTimer)
  },

  onUnload() {
    clearInterval(this.clockTimer)
    clearTimeout(this.toastTimer)
    clearTimeout(this.petalTimer)
  },

  syncClock() {
    const greet = date.greeting()
    if (greet !== this.data.greeting) this.setData({ greeting: greet })
    const now = date.todayKey()
    if (this.store && now !== this.today) {
      this.today = now
      const t = date.parseKey(now)
      this.calYear = t.y
      this.calMonth = t.m
      this.selectedKey = now
      this.load()
    }
  },

  async load() {
    try {
      this.store = await api.getBootstrap(this.today)
    } catch (e) {
      this.showToast(e.message || '数据加载失败')
      return
    }
    const night = !!(this.store.settings && this.store.settings.night)
    this.applyNavColor(night)
    this.wIdx = this.store.weightTrend.length - 1
    this.initHistoryState()
    this.setData({
      ready: true,
      night,
      icons: svg.iconSet(night),
      nickname: (this.store.profile && this.store.profile.nickname) || '',
      greeting: date.greeting(),
      todayLabel: date.cnDate(this.today)
    })
    this.renderAll()
  },

  renderAll() {
    this.renderHome()
    this.renderCalendar()
    this.renderHistory()
    this.renderWeightChart()
    this.renderSpectrum()
  },

  async run(promise) {
    try {
      return await promise
    } catch (e) {
      this.showToast(e.message || '保存失败，请重试')
      return null
    }
  },

  /* ---------- 主题与切页 ---------- */
  applyNavColor(night) {
    wx.setNavigationBarColor({
      frontColor: night ? '#ffffff' : '#000000',
      backgroundColor: night ? '#16121D' : '#FDF8F5'
    })
    if (wx.setBackgroundColor) {
      const bg = night ? '#16121D' : '#FDF8F5'
      wx.setBackgroundColor({ backgroundColor: bg, backgroundColorTop: bg, backgroundColorBottom: bg })
    }
  },

  async toggleNight() {
    const night = !this.data.night
    this.applyNavColor(night)
    this.setData({ night, icons: svg.iconSet(night) })
    this.renderHome(true)
    this.renderWeightChart()
    const settings = await this.run(api.updateSettings({ night }))
    if (settings) this.store.settings = settings
  },

  switchTab(e) {
    const tab = Number(e.currentTarget.dataset.idx)
    if (tab !== this.data.tab) this.setData({ tab })
  },

  /* ---------- 今日 ---------- */
  renderHome(keepLegend) {
    const night = this.data.night
    const c = cycleUtil.describeToday(this.store.cycle, this.today)
    const legendPhase = keepLegend ? this.data.legendPhase : c.phase
    const rec = this.store.records[this.today]
    const hasMood = !!(rec && rec.mood)
    const score = hasMood ? mood.scoreOf(rec) : mood.DEFAULT_SCORE
    const tagStr = rec && rec.tags && rec.tags.length ? rec.tags.map(t => '#' + t).join(' ') : ''

    const series = this.store.weightTrend
    const last = series[series.length - 1]
    const prev = series[series.length - 2]
    let badge = ''
    if (last && prev) {
      const diff = (last.w - prev.w).toFixed(1)
      badge = Number(diff) > 0 ? `+${diff} kg · 正常波动` : `${diff} kg · 很稳定`
    } else if (last) {
      badge = '首次记录'
    }

    this.setData({
      cycle: c,
      haloSrc: svg.halo(c.day, c.phase, night),
      legendPhase,
      whisper: cycleUtil.PHASE_TIPS[legendPhase],
      homeMood: {
        face: svg.face(score, night),
        title: hasMood ? rec.mood : '尚未记录',
        sub: rec && rec.note ? `“${rec.note}”` : (tagStr || '点击记录心情、标签与文字小记'),
        btn: rec && rec.moodSaved ? '已记 ✎' : '记心情 ↗'
      },
      homeWeight: {
        value: last ? last.w.toFixed(1) + ' kg' : '-- kg',
        badge: badge || '待记录'
      }
    })
  },

  showPhaseInfo(e) {
    const phase = e.currentTarget.dataset.phase
    this.setData({ legendPhase: phase, whisper: cycleUtil.PHASE_TIPS[phase] })
  },

  async togglePeriodToday() {
    const next = !this.data.cycle.isPeriod
    const ok = await this.savePeriod(this.today, next)
    if (!ok) return
    if (next) {
      this.burstPetals()
      this.showToast(`已记录今天为经期第 ${this.data.cycle.day} 天，多喝温水哦`)
    } else {
      this.showToast('已记录本次经期结束，进入安全恢复期')
    }
  },

  async savePeriod(key, isPeriod) {
    const res = await this.run(api.setPeriod(key, isPeriod, this.today))
    if (!res) return false
    this.store.cycle = res.cycle
    this.store.cycleHistory = res.cycleHistory
    const trend = await this.run(api.getWeightTrend(this.today))
    if (trend) this.store.weightTrend = trend
    this.renderHome()
    this.renderCalendar()
    this.renderHistory()
    this.renderWeightChart()
    return true
  },

  burstPetals() {
    const petals = Array.from({ length: 16 }, (_, i) => {
      const ang = (Math.PI * 2 * i) / 16
      const dist = 84 + Math.random() * 68
      return {
        i,
        style: `background:${PETAL_COLORS[i % PETAL_COLORS.length]};--px:${(Math.cos(ang) * dist).toFixed(0)}rpx;--py:${(Math.sin(ang) * dist).toFixed(0)}rpx;`
      }
    })
    this.setData({ petals })
    clearTimeout(this.petalTimer)
    this.petalTimer = setTimeout(() => this.setData({ petals: [] }), 820)
  },

  /* ---------- 心情 ---------- */
  openTodayMood() {
    this.openMoodSheet(this.today)
  },

  openSelectedMood() {
    this.openMoodSheet(this.selectedKey)
  },

  openMoodSheet(key) {
    const rec = this.store.records[key]
    const isToday = key === this.today
    this.moodKey = key
    this.moodDrag = null
    this.moodScrollTop = 0
    this.skipMoodDrag = false
    this.draftScore = rec && rec.mood ? mood.scoreOf(rec) : mood.DEFAULT_SCORE
    this.selectedTags = ((rec && rec.tags) || []).slice(0, mood.MAX_MOOD_TAGS)
    this.noteValue = (rec && rec.note) || ''
    this.setData({
      sliderValue: this.draftScore,
      moodOpen: true,
      moodOffset: 0,
      moodDragging: false,
      sheetOn: true,
      moodTitle: isToday ? '记录今日心情' : `记录 ${date.cnDate(key)} 心情`,
      draftNote: (rec && rec.note) || '',
      addTagOpen: false,
      customTag: ''
    })
    this.syncMoodFace()
    this.renderTags()
  },

  closeMoodSheet() {
    this.moodDrag = null
    this.setData({ moodOpen: false, moodOffset: 0, moodDragging: false, sheetOn: false, addTagOpen: false, sliderValue: this.draftScore })
  },

  markNoMoodDrag() {
    this.skipMoodDrag = true
  },

  onMoodScroll(e) {
    this.moodScrollTop = (e.detail && e.detail.scrollTop) || 0
  },

  onMoodHeadStart(e) {
    if (!this.data.moodOpen || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    this.moodDrag = { mode: 'head', x: t.clientX, y: t.clientY, cur: 0, moved: false, at: Date.now() }
  },

  onMoodHeadMove(e) {
    if (!this.moodDrag || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    const dx = t.clientX - this.moodDrag.x
    const dy = t.clientY - this.moodDrag.y
    if (!this.moodDrag.moved) {
      if (Math.abs(dy) < 6) return
      if (Math.abs(dx) > Math.abs(dy)) {
        this.moodDrag = null
        return
      }
      this.moodDrag.moved = true
    }
    this.moodDrag.cur = Math.max(0, dy)
    this.setData({ moodDragging: true, moodOffset: this.moodDrag.cur })
  },

  onMoodBodyStart(e) {
    if (this.skipMoodDrag) {
      this.skipMoodDrag = false
      this.moodDrag = null
      return
    }
    if (!this.data.moodOpen || (this.moodScrollTop || 0) > 2 || !e.touches || !e.touches.length) {
      this.moodDrag = null
      return
    }
    const t = e.touches[0]
    this.moodDrag = { mode: 'body', x: t.clientX, y: t.clientY, cur: 0, moved: false, at: Date.now() }
  },

  onMoodBodyMove(e) {
    if (!this.moodDrag || this.moodDrag.mode !== 'body' || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    const dx = t.clientX - this.moodDrag.x
    const dy = t.clientY - this.moodDrag.y
    if (!this.moodDrag.moved) {
      if ((this.moodScrollTop || 0) > 2 || dy < -4) {
        this.moodDrag = null
        return
      }
      if (dy <= 8) return
      if (dy < Math.abs(dx) * 1.4) {
        this.moodDrag = null
        return
      }
      this.moodDrag.moved = true
    }
    this.moodDrag.cur = Math.max(0, dy - 8)
    this.setData({ moodDragging: true, moodOffset: this.moodDrag.cur })
  },

  onMoodDragEnd() {
    if (!this.moodDrag) return
    const d = this.moodDrag
    this.moodDrag = null
    if (!d.moved) return
    const dt = Date.now() - d.at
    if (d.cur > 90 || (d.cur > 45 && dt < 280)) {
      this.closeMoodSheet()
      return
    }
    this.setData({ moodDragging: false, moodOffset: 0 })
  },

  syncMoodFace() {
    this.setData({
      draftScore: this.draftScore,
      draftWord: mood.getMoodWord(this.draftScore),
      draftFace: svg.face(this.draftScore, this.data.night)
    })
  },

  onMoodSlide(e) {
    this.draftScore = Number(e.detail.value)
    this.syncMoodFace()
  },

  renderTags() {
    const pool = this.store.tags.slice()
    // 已从标签池删除、但仍保留在当天记录里的标签
    this.selectedTags.forEach(t => {
      if (!pool.some(p => p.text === t)) pool.push({ text: t, isDefault: true })
    })
    const full = this.selectedTags.length >= mood.MAX_MOOD_TAGS
    this.setData({
      tagCount: this.selectedTags.length,
      draftTags: pool.map(t => {
        const active = this.selectedTags.indexOf(t.text) >= 0
        return { text: t.text, isDefault: t.isDefault, active, dim: !active && full }
      })
    })
  },

  toggleTag(e) {
    const text = e.currentTarget.dataset.text
    const idx = this.selectedTags.indexOf(text)
    if (idx >= 0) this.selectedTags.splice(idx, 1)
    else if (this.selectedTags.length >= mood.MAX_MOOD_TAGS) {
      this.showToast(`最多选择 ${mood.MAX_MOOD_TAGS} 个状态标签哦`)
      return
    } else this.selectedTags.push(text)
    this.renderTags()
  },

  openAddTag() {
    this.setData({ addTagOpen: true, customTag: '' })
  },

  closeAddTag() {
    this.setData({ addTagOpen: false, customTag: '' })
  },

  onCustomTagInput(e) {
    this.setData({ customTag: e.detail.value })
  },

  async confirmAddTag() {
    const val = (this.data.customTag || '').trim()
    if (!val) {
      this.showToast('请输入标签名称')
      return
    }
    const res = await this.run(api.addTag(val))
    if (!res) return
    this.store.tags = res.tags
    const text = res.text
    const chosen = this.selectedTags.indexOf(text) >= 0
    const full = this.selectedTags.length >= mood.MAX_MOOD_TAGS
    if (res.existed) {
      if (!chosen && full) this.showToast(`标签已存在，且已选满 ${mood.MAX_MOOD_TAGS} 个`)
      else {
        if (!chosen) this.selectedTags.push(text)
        this.showToast('该标签已存在，已为你选中')
      }
    } else if (!full) {
      this.selectedTags.push(text)
      this.showToast(`已添加并选中「${text}」`)
    } else {
      this.showToast(`已添加「${text}」（当前已选满 ${mood.MAX_MOOD_TAGS} 个）`)
    }
    this.renderTags()
    this.closeAddTag()
  },

  async deleteTag(e) {
    const text = e.currentTarget.dataset.text
    const tags = await this.run(api.deleteTag(text))
    if (!tags) return
    this.store.tags = tags
    this.selectedTags = this.selectedTags.filter(t => t !== text)
    this.renderTags()
    this.showToast(`已删除自定义标签「${text}」`)
  },

  onNoteInput(e) {
    this.noteValue = e.detail.value
    this.setData({ draftNote: e.detail.value })
  },

  async submitMood() {
    if (this.saving) return
    this.saving = true
    const key = this.moodKey
    const note = this.noteValue !== undefined ? this.noteValue : this.data.draftNote
    const rec = await this.run(api.saveMood(key, {
      score: this.draftScore,
      tags: this.selectedTags.slice(),
      note: (note || '').trim()
    }))
    this.saving = false
    if (!rec) return
    this.store.records[key] = rec
    const spectrum = await this.run(api.getMoodSpectrum(this.today))
    if (spectrum) this.store.moodSpectrum = spectrum
    this.renderHome(true)
    this.renderCalendar()
    this.renderSpectrum()
    this.closeMoodSheet()
    this.showToast(key === this.today ? '今日心情已保存，可在月历中查看 ✓' : '该日心情已保存 ✓')
  },

  /* ---------- 月历 ---------- */
  yearBounds() {
    const y = date.parseKey(this.today).y
    return { min: Math.min(2023, y - 3), max: Math.max(2028, y + 2) }
  },

  moveCal(y, m) {
    this.calYear = y
    this.calMonth = m
    const d = Math.min(date.parseKey(this.selectedKey).d || 1, date.daysInMonth(y, m))
    this.selectedKey = date.fmtDateKey(y, m, d)
    this.renderCalendar()
  },

  shiftCalMonth(e) {
    const delta = Number(e.currentTarget.dataset.delta)
    let y = this.calYear
    let m = this.calMonth + delta
    if (m < 1) { m = 12; y-- }
    if (m > 12) { m = 1; y++ }
    const b = this.yearBounds()
    if (y < b.min || y > b.max) return
    this.moveCal(y, m)
  },

  shiftCalYear(e) {
    const b = this.yearBounds()
    const y = Math.max(b.min, Math.min(b.max, this.calYear + Number(e.currentTarget.dataset.delta)))
    this.moveCal(y, this.calMonth)
  },

  jumpCalToday() {
    const t = date.parseKey(this.today)
    this.calYear = t.y
    this.calMonth = t.m
    this.selectedKey = this.today
    this.renderCalendar()
    this.showToast(`已回到今天 · ${t.y}年${t.m}月${t.d}日`)
  },

  selectDay(e) {
    const key = e.currentTarget.dataset.key
    if (!key) return
    this.selectedKey = key
    this.renderCalendar()
  },

  renderCalendar() {
    const y = this.calYear
    const m = this.calMonth
    const cycle = this.store.cycle
    const days = []
    const lead = date.firstWeekday(y, m)
    for (let i = 0; i < lead; i++) days.push({ id: 'e' + i, cls: 'empty' })
    const total = date.daysInMonth(y, m)
    for (let d = 1; d <= total; d++) {
      const key = date.fmtDateKey(y, m, d)
      const phase = cycleUtil.getDayPhase(cycle, key, this.today)
      const isToday = key === this.today
      const selected = key === this.selectedKey
      const rec = this.store.records[key]
      let cls = phase
      if (isToday) cls += ' is-today'
      if (selected) cls += phase === 'period' ? ' selected selected-period' : ' selected selected-plain'
      const dot = rec ? (rec.color || '#68A889') : ''
      days.push({
        id: key,
        key,
        cls,
        label: isToday ? '今' : String(d),
        ind: selected ? '' : (dot ? `background:${dot};opacity:1` : 'opacity:0')
      })
    }
    this.setData({ calYear: y, calMonth: m, calDays: days, detail: this.buildDetail(this.selectedKey) })
  },

  buildDetail(key) {
    const phase = cycleUtil.getDayPhase(this.store.cycle, key, this.today)
    const rec = this.store.records[key] || {}
    const isP = phase === 'period'
    const name = cycleUtil.PHASE_NAME[phase]
    return {
      date: date.cnDate(key),
      phase,
      phaseName: name,
      isPeriod: isP,
      mood: rec.mood || '未记录',
      moodColor: rec.mood ? rec.color : 'var(--ink-3)',
      weight: rec.weight ? Number(rec.weight).toFixed(1) + ' kg' : '--',
      phaseColor: cycleUtil.PHASE_COLOR[phase],
      thirdLabel: isP ? '经量' : '阶段',
      thirdValue: isP ? (rec.flow ? rec.flow.split('·')[0].trim() : '经期中') : name,
      note: rec.note || '',
      tags: rec.tags || []
    }
  },

  async toggleCalPeriod() {
    const key = this.selectedKey
    const wasPeriod = this.data.detail.isPeriod
    const ok = await this.savePeriod(key, !wasPeriod)
    if (!ok) return
    const { y, m, d } = date.parseKey(key)
    this.showToast(`已${wasPeriod ? '取消' : '标记'} ${y}年${m}月${d}日 经期`)
  },

  /* ---------- 趋势 ---------- */
  historyYears() {
    return Object.keys(this.store.cycleHistory || {}).map(Number).sort((a, b) => a - b)
  },

  initHistoryState() {
    const years = this.historyYears()
    const cur = date.parseKey(this.today).y
    this.activeYear = years.indexOf(cur) >= 0 ? cur : years[years.length - 1]
    this.activeMonth = this.lastMonthOf(this.activeYear)
  },

  lastMonthOf(year) {
    const list = (this.store.cycleHistory || {})[year] || []
    return list.length ? list[list.length - 1].m : 12
  },

  stepYear(e) {
    const years = this.historyYears()
    const idx = years.indexOf(this.activeYear) + Number(e.currentTarget.dataset.delta)
    if (idx < 0 || idx >= years.length) return
    this.activeYear = years[idx]
    this.activeMonth = this.lastMonthOf(this.activeYear)
    this.renderHistory()
    this.showToast(`已切换至 ${this.activeYear} 年周期档案`)
  },

  setCycleView(e) {
    this.setData({ cycleView: e.currentTarget.dataset.mode })
  },

  selectCycle(e) {
    const m = Number(e.currentTarget.dataset.m)
    const list = this.store.cycleHistory[this.activeYear] || []
    if (!list.some(c => c.m === m)) return
    this.activeMonth = m
    this.renderHistory()
  },

  renderHistory() {
    const years = this.historyYears()
    if (!years.length) {
      this.setData({ history: { empty: true, tip: '暂无记录' } })
      return
    }
    if (years.indexOf(this.activeYear) < 0) this.initHistoryState()
    const list = this.store.cycleHistory[this.activeYear]
    if (!list.some(c => c.m === this.activeMonth)) this.activeMonth = this.lastMonthOf(this.activeYear)
    const lens = list.map(c => c.len)
    const sum = arr => arr.reduce((a, b) => a + b, 0)
    const abnormal = list.filter(c => c.len < 26 || c.len > 30).length
    const byMonth = {}
    list.forEach(c => { byMonth[c.m] = c })

    const cols = []
    for (let m = 1; m <= 12; m++) {
      const c = byMonth[m]
      if (!c) {
        cols.push({ m, none: true })
        continue
      }
      const h = Math.max(24, Math.min(96, Math.round(((c.len - 18) / 18) * 96)))
      cols.push(Object.assign({
        m, len: c.len, h: h * 2,
        cls: (m === this.activeMonth ? 'selected ' : '') + (c.len < 26 || c.len > 30 ? 'abnormal' : '')
      }, cycleUtil.calcSegs(c)))
    }
    const rows = list.slice().reverse().map(c => Object.assign({
      m: c.m, len: c.len, w: Math.min(100, Math.round((c.len / 36) * 100)), active: c.m === this.activeMonth
    }, cycleUtil.calcSegs(c)))
    const cur = byMonth[this.activeMonth]
    const sg = cycleUtil.calcSegs(cur)

    this.setData({
      history: {
        year: this.activeYear,
        noPrev: this.activeYear === years[0],
        noNext: this.activeYear === years[years.length - 1],
        tip: abnormal === 0 ? '全年非常规律 ✦' : `偶有 ${abnormal} 次偏长波动`,
        avgCycle: (sum(lens) / list.length).toFixed(1) + '天',
        avgPeriod: (sum(list.map(c => c.pLen)) / list.length).toFixed(1) + '天',
        range: `${Math.min.apply(null, lens)}–${Math.max.apply(null, lens)}天`,
        cols,
        rows,
        noteTitle: `${this.activeYear}年 ${cur.m}月 · 周期 ${cur.len}天`,
        noteMeta: `（经期 ${cur.pLen}天 · 排卵 ${sg.ovulDays}天 · 安全期 ${sg.safeTotal}天）`,
        noteBody: `${cur.date} · ${cur.note}`
      }
    })
  },

  renderWeightChart() {
    const series = this.store.weightTrend
    if (!series.length) {
      this.setData({ weightChart: { empty: true, value: '-- kg', date: '粉色区间为经期易储水期', hint: '记录体重后查看趋势', hintCol: 'var(--ink-3)' } })
      return
    }
    this.wIdx = Math.max(0, Math.min(series.length - 1, this.wIdx))
    const item = series[this.wIdx]
    const bm = svg.BANDS[item.phase] || svg.BANDS.safe
    this.setData({
      weightChart: {
        src: svg.weightChart(series, this.wIdx, this.chartW, this.data.night),
        value: item.w.toFixed(1) + ' kg',
        date: `${item.d} · ${bm.label}`,
        hint: bm.hint,
        hintCol: bm.hintCol
      }
    })
  },

  measure(selector, cb) {
    wx.createSelectorQuery().in(this).select(selector).boundingClientRect(rect => {
      if (rect) cb(rect)
    }).exec()
  },

  onChartStart(e) {
    const x = e.touches[0].clientX
    this.measure('#wChart', rect => {
      this.chartRect = rect
      this.scrubChart(x)
    })
  },

  onChartMove(e) {
    if (this.chartRect) this.scrubChart(e.touches[0].clientX)
  },

  scrubChart(x) {
    const n = this.store.weightTrend.length
    if (!n) return
    const r = this.chartRect
    const ratio = (x - r.left) / r.width
    const idx = Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1))))
    if (idx !== this.wIdx) {
      this.wIdx = idx
      this.renderWeightChart()
    }
  },

  renderSpectrum() {
    this.setData({ spectrum: this.store.moodSpectrum || { total: 0, items: [] } })
  },

  /* ---------- 体重抽屉 ---------- */
  openWeightSheet() {
    const rec = this.store.records[this.today]
    const series = this.store.weightTrend
    const last = series[series.length - 1]
    this.drag = null
    this.skipWeightDrag = false
    this.draftWeight = (rec && rec.weight) || (last && last.w) || 50
    const flow = rec && rec.flow && FLOW_OPTIONS.indexOf(rec.flow) >= 0 ? rec.flow : FLOW_OPTIONS[0]
    this.syncDraftWeight()
    this.sheetRest = this.computeRestOffset()
    this.setData({ weightOpen: true, sheetOn: true, draftFlow: flow, weightOffset: this.sheetRest, weightDragging: false })
    this.measure('#weightBody', rect => {
      // 保证保存按钮在默认展开位置可见
      const sheetH = this.winH * 0.74
      const rest = Math.max(0, Math.min(150, sheetH - rect.height - 24))
      this.sheetRest = rest
      if (this.data.weightOpen && !this.data.weightDragging) this.setData({ weightOffset: rest })
    })
  },

  computeRestOffset() {
    if (this.sheetRest !== undefined) return this.sheetRest
    const scale = this.winW / 375
    return Math.max(0, Math.min(150, this.winH * 0.74 - 470 * scale))
  },

  closeWeightSheet() {
    this.drag = null
    this.setData({ weightOpen: false, sheetOn: false, weightDragging: false })
  },

  markNoWeightDrag() {
    this.skipWeightDrag = true
  },

  syncDraftWeight(updateInput) {
    this.draftWeight = clampWeight(this.draftWeight)
    const patch = { rulerLeft: rulerLeft(this.draftWeight) }
    if (updateInput !== false) patch.weightInput = this.draftWeight.toFixed(1)
    this.setData(patch)
  },

  stepWeight(e) {
    this.draftWeight += Number(e.currentTarget.dataset.delta)
    this.syncDraftWeight()
  },

  onWeightInput(e) {
    const raw = e.detail.value
    const n = parseFloat(raw)
    this.setData({ weightInput: raw })
    if (isNaN(n)) return
    this.draftWeight = clampWeight(n)
    this.syncDraftWeight(false)
  },

  onWeightBlur() {
    this.syncDraftWeight()
  },

  onRulerStart(e) {
    this.skipWeightDrag = true
    this.drag = null
    const x = e.touches[0].clientX
    this.rulerX = x
    this.rulerRect = null
    this.measure('#wRuler', rect => {
      this.rulerRect = rect
      this.moveRuler(this.rulerX)
    })
  },

  onRulerMove(e) {
    this.rulerX = e.touches[0].clientX
    if (this.rulerRect) this.moveRuler(this.rulerX)
  },

  moveRuler(x) {
    const r = this.rulerRect
    const pct = Math.max(0, Math.min(1, (x - r.left) / r.width))
    this.draftWeight = RULER_MIN + pct * (RULER_MAX - RULER_MIN)
    this.syncDraftWeight()
  },

  pickFlow(e) {
    this.setData({ draftFlow: e.currentTarget.dataset.flow })
  },

  onSheetStart(e) {
    if (this.skipWeightDrag) {
      this.skipWeightDrag = false
      this.drag = null
      return
    }
    if (!this.data.weightOpen || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    this.drag = { x: t.clientX, y: t.clientY, base: this.data.weightOffset, cur: this.data.weightOffset, moved: false, at: Date.now() }
  },

  onSheetMove(e) {
    if (!this.drag || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    const dx = t.clientX - this.drag.x
    const dy = t.clientY - this.drag.y
    if (!this.drag.moved) {
      if (Math.abs(dy) < 6) return
      if (Math.abs(dx) > Math.abs(dy)) {
        this.drag = null
        return
      }
      this.drag.moved = true
    }
    this.drag.cur = Math.max(0, this.drag.base + dy)
    this.setData({ weightDragging: true, weightOffset: this.drag.cur })
  },

  onSheetEnd() {
    if (!this.drag) return
    const d = this.drag
    this.drag = null
    if (!d.moved) return
    const c = d.cur
    const dy = c - d.base
    const dt = Date.now() - d.at
    const rest = this.sheetRest || 0
    if (c > rest + 90 || (c > rest && dy > 45 && dt < 280)) {
      this.closeWeightSheet()
      return
    }
    this.setData({ weightDragging: false, weightOffset: c < rest / 2 + (rest ? 5 : 0) ? 0 : rest })
  },

  async saveWeight() {
    if (this.saving) return
    this.saving = true
    const weight = clampWeight(this.draftWeight)
    const flow = this.data.draftFlow
    const rec = await this.run(api.saveWeight(this.today, { weight, flow }))
    this.saving = false
    if (!rec) return
    this.store.records[this.today] = rec
    const trend = await this.run(api.getWeightTrend(this.today))
    if (trend) this.store.weightTrend = trend
    this.wIdx = this.store.weightTrend.length - 1
    this.renderHome(true)
    this.renderCalendar()
    this.renderWeightChart()
    this.closeWeightSheet()
    this.showToast(`已记录今日体重 ${weight.toFixed(1)} kg（${flow}）`)
  },

  /* ---------- 昵称抽屉 ---------- */
  openNameSheet() {
    this.nameDrag = null
    this.skipNameDrag = false
    this.nameValue = this.data.nickname || ''
    this.setData({
      nameOpen: true,
      nameOffset: 0,
      nameDragging: false,
      nameKeyboard: 0,
      sheetOn: true,
      draftName: this.nameValue
    })
  },

  closeNameSheet() {
    this.nameDrag = null
    this.setData({ nameOpen: false, nameOffset: 0, nameDragging: false, nameKeyboard: 0, sheetOn: false })
  },

  onNameKeyboard(e) {
    const h = (e.detail && e.detail.height) || 0
    if (h !== this.data.nameKeyboard) this.setData({ nameKeyboard: h })
  },

  onNameBlur(e) {
    this.onNameInput(e)
    if (this.data.nameKeyboard) this.setData({ nameKeyboard: 0 })
  },

  markNoNameDrag() {
    this.skipNameDrag = true
  },

  onNameSheetStart(e) {
    if (this.skipNameDrag) {
      this.skipNameDrag = false
      this.nameDrag = null
      return
    }
    if (!this.data.nameOpen || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    this.nameDrag = { x: t.clientX, y: t.clientY, cur: 0, moved: false, at: Date.now() }
  },

  onNameSheetMove(e) {
    if (!this.nameDrag || !e.touches || !e.touches.length) return
    const t = e.touches[0]
    const dx = t.clientX - this.nameDrag.x
    const dy = t.clientY - this.nameDrag.y
    if (!this.nameDrag.moved) {
      if (Math.abs(dy) < 6) return
      if (Math.abs(dx) > Math.abs(dy)) {
        this.nameDrag = null
        return
      }
      this.nameDrag.moved = true
    }
    this.nameDrag.cur = Math.max(0, dy)
    this.setData({ nameDragging: true, nameOffset: this.nameDrag.cur })
  },

  onNameSheetEnd() {
    if (!this.nameDrag) return
    const d = this.nameDrag
    this.nameDrag = null
    if (!d.moved) return
    const dt = Date.now() - d.at
    if (d.cur > 80 || (d.cur > 40 && dt < 280)) {
      this.closeNameSheet()
      return
    }
    this.setData({ nameDragging: false, nameOffset: 0 })
  },

  onNameInput(e) {
    const val = (e.detail && e.detail.value !== undefined) ? String(e.detail.value) : ''
    this.nameValue = val
    if (val !== this.data.draftName) this.setData({ draftName: val })
  },

  clearDraftName() {
    this.nameValue = ''
    this.setData({ draftName: '' })
  },

  async saveNickname() {
    if (this.saving) return
    const raw = this.nameValue !== undefined ? this.nameValue : this.data.draftName
    const nickname = String(raw || '').trim().slice(0, 12)
    if (!nickname) {
      this.showToast('请输入昵称哦')
      return
    }
    this.saving = true
    const profile = await this.run(api.updateProfile({ nickname }))
    this.saving = false
    if (!profile) return
    this.store.profile = profile
    this.setData({ nickname: profile.nickname })
    this.closeNameSheet()
    this.showToast(`已更新昵称为「${profile.nickname}」 ✓`)
  },

  /* ---------- 提示 ---------- */
  showToast(msg) {
    this.setData({ toast: msg, toastShow: true })
    clearTimeout(this.toastTimer)
    this.toastTimer = setTimeout(() => this.setData({ toastShow: false }), 2200)
  },

  noop() {}
})
