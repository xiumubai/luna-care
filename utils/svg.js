const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function base64(str) {
  let out = ''
  for (let i = 0; i < str.length; i += 3) {
    const a = str.charCodeAt(i)
    const b = str.charCodeAt(i + 1)
    const c = str.charCodeAt(i + 2)
    const n = (a << 16) | ((b || 0) << 8) | (c || 0)
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] +
      (i + 1 < str.length ? B64[(n >> 6) & 63] : '=') +
      (i + 2 < str.length ? B64[n & 63] : '=')
  }
  return out
}

function uri(svg) {
  return 'data:image/svg+xml;base64,' + base64(svg)
}

const THEMES = {
  day: { ink: '#352827', ink2: '#8B7573', ink3: '#B6A3A0', soft: '#F9EFEA', dot: '#FFFFFF' },
  night: { ink: '#FAF0F2', ink2: '#B39FA8', ink3: '#7A6972', soft: 'rgba(255,224,232,0.1)', dot: '#211B2B' }
}

function theme(night) {
  return night ? THEMES.night : THEMES.day
}

function halo(day, phase, night) {
  const t = theme(night)
  const r = 90, cx = 111, cy = 111, circ = 2 * Math.PI * r
  const seg = (startDay, days, color) => {
    const len = (days / 28) * circ - 6
    const rot = -90 + (startDay / 28) * 360
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(${rot.toFixed(1)} ${cx} ${cy})"/>`
  }
  const dot = day > 0
    ? (() => {
        const ang = (-90 + ((day - 1) / 28) * 360) * Math.PI / 180
        const dx = cx + r * Math.cos(ang), dy = cy + r * Math.sin(ang)
        const dotColor = phase === 'period' ? '#E57A98' : (phase === 'ovul' ? '#F0A373' : '#68A889')
        return `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="10" fill="${t.dot}" stroke="${dotColor}" stroke-width="3.5"/>`
      })()
    : ''
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="222" height="222" viewBox="0 0 222 222">` +
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${t.soft}" stroke-width="11"/>` +
    seg(0, 5, '#E57A98') + seg(5.3, 3.7, '#68A889') + seg(9.3, 9.5, '#F0A373') + seg(19.1, 8.6, '#68A889') +
    dot +
    `</svg>`)
}

const faceCache = {}
function face(score, night) {
  const s = Math.round(score)
  const key = s + (night ? 'n' : 'd')
  if (faceCache[key]) return faceCache[key]
  const t = theme(night)
  const cy = (24 + (s / 100) * 16).toFixed(1)
  const blush = (0.12 + (s / 100) * 0.55).toFixed(2)
  faceCache[key] = uri(`<svg xmlns="http://www.w3.org/2000/svg" width="52" height="52" viewBox="0 0 52 52">` +
    `<circle cx="26" cy="26" r="23" fill="#E57A98" fill-opacity="0.16" stroke="#E57A98" stroke-width="1.8"/>` +
    `<circle cx="15" cy="29" r="3.6" fill="#E57A98" opacity="${blush}"/>` +
    `<circle cx="37" cy="29" r="3.6" fill="#E57A98" opacity="${blush}"/>` +
    `<circle cx="19" cy="22" r="2.2" fill="${t.ink}"/><circle cx="33" cy="22" r="2.2" fill="${t.ink}"/>` +
    `<path d="M18 32 Q26 ${cy} 34 32" fill="none" stroke="${t.ink}" stroke-width="2.3" stroke-linecap="round"/>` +
    `</svg>`)
  return faceCache[key]
}

const ICONS = {
  today: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="4"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  trend: '<polyline points="3 17 9 11 13 15 21 7"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
}

function icon(name, color, width) {
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${width || 1.9}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`)
}

function iconSet(night) {
  const t = theme(night)
  const set = {}
  ;['today', 'calendar', 'trend'].forEach(n => {
    set[n] = icon(n, t.ink3)
    set[n + 'On'] = icon(n, '#E57A98')
  })
  set.edit = icon('edit', t.ink2, 2.2)
  set.theme = icon(night ? 'sun' : 'moon', t.ink, 2.2)
  return set
}

const BANDS = {
  period: { col: '#E57A98', op: 0.16, label: '经期（易轻微储水）', hint: '经期微涨无需焦虑', hintCol: 'var(--rose)' },
  ovul: { col: '#F0A373', op: 0.13, label: '排卵/易孕期', hint: '代谢活跃阶段', hintCol: 'var(--peach)' },
  safe: { col: '#68A889', op: 0.11, label: '安全期', hint: '曲线温柔平稳', hintCol: 'var(--sage)' },
  none: { col: '#9E8CE8', op: 0.1, label: '未标记周期', hint: '记录经期后展示周期色带', hintCol: 'var(--ink-2)' }
}

function weightChart(series, idx, width, night) {
  const W = Math.max(200, Math.round(width || 320))
  const H = 96
  const pad = 16
  const span = W - pad * 2
  const ws = series.map(x => x.w)
  const min = Math.min.apply(null, ws) - 0.4
  const max = Math.max.apply(null, ws) + 0.4
  const n = series.length
  const step = n > 1 ? span / (n - 1) : 0
  const pts = series.map((x, i) => [n > 1 ? pad + i * step : W / 2, 80 - ((x.w - min) / (max - min)) * 62])
  const pathD = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  const bw = n > 1 ? step : 40
  const bands = series.map((x, i) => {
    const bm = BANDS[x.phase] || BANDS.safe
    const x0 = Math.max(0, pts[i][0] - bw / 2)
    const x1 = Math.min(W, pts[i][0] + bw / 2)
    return `<rect x="${x0.toFixed(1)}" y="8" width="${(x1 - x0).toFixed(1)}" height="78" rx="6" fill="${bm.col}" fill-opacity="${bm.op}"/>`
  }).join('')
  const cur = pts[idx]
  const bm = BANDS[series[idx].phase] || BANDS.safe
  const t = theme(night)
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E57A98" stop-opacity="0.26"/><stop offset="100%" stop-color="#E57A98" stop-opacity="0"/></linearGradient></defs>` +
    bands +
    (n > 1 ? `<path d="${pathD} L${pts[n - 1][0]} 86 L${pts[0][0]} 86 Z" fill="url(#g)"/>` +
      `<path d="${pathD}" fill="none" stroke="#E57A98" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
    `<line x1="${cur[0]}" y1="8" x2="${cur[0]}" y2="86" stroke="${bm.col}" stroke-dasharray="3 3" stroke-opacity="0.75"/>` +
    `<circle cx="${cur[0]}" cy="${cur[1]}" r="5.5" fill="${t.dot}" stroke="${bm.col}" stroke-width="3"/>` +
    `</svg>`)
}

module.exports = { halo, face, iconSet, weightChart, BANDS }
