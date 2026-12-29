const MAX_MOOD_TAGS = 3
const DEFAULT_SCORE = 72

function getMoodWord(score) {
  if (score < 25) return '有点委屈低落'
  if (score < 50) return '轻度敏感疲惫'
  if (score < 78) return '松弛平静'
  return '开心明媚'
}

function getMoodColor(score) {
  if (score < 45) return '#E57A98'
  if (score < 75) return '#F0A373'
  return '#68A889'
}

function wordToScore(word) {
  if (!word) return DEFAULT_SCORE
  if (word.includes('低落') || word.includes('委屈')) return 18
  if (word.includes('累') || word.includes('敏感') || word.includes('疲惫')) return 40
  if (word.includes('开心') || word.includes('元气') || word.includes('明媚')) return 88
  return 70
}

function scoreOf(rec) {
  if (!rec) return DEFAULT_SCORE
  if (typeof rec.score === 'number') return rec.score
  return wordToScore(rec.mood)
}

const SPECTRUM = [
  { key: 'happy', label: '明媚开心', color: '#68A889' },
  { key: 'calm', label: '平静松弛', color: '#F0A373' },
  { key: 'tired', label: '困倦想躺', color: '#9E8CE8' },
  { key: 'sensitive', label: '敏感委屈', color: '#E57A98' },
  { key: 'other', label: '其他', color: '#CBD5E1' }
]

function spectrumKey(rec) {
  const score = scoreOf(rec)
  const tags = rec.tags || []
  if (score >= 78) return 'happy'
  if (score >= 50) return tags.includes('有点犯困') ? 'tired' : 'calm'
  if (score >= 25 && (tags.includes('有点犯困') || String(rec.mood).includes('累'))) return 'tired'
  return 'sensitive'
}

function buildSpectrum(records) {
  const list = records.filter(r => r && r.mood)
  const counts = {}
  list.forEach(r => {
    const k = spectrumKey(r)
    counts[k] = (counts[k] || 0) + 1
  })
  const total = list.length
  const items = SPECTRUM.map(s => {
    const count = counts[s.key] || 0
    const raw = total ? (count / total) * 100 : 0
    return Object.assign({}, s, { count, pct: Math.floor(raw), rest: raw - Math.floor(raw) })
  }).filter(s => s.count > 0)
  let left = total ? 100 - items.reduce((a, s) => a + s.pct, 0) : 0
  items.slice().sort((a, b) => b.rest - a.rest).forEach(s => {
    if (left > 0) { s.pct++; left-- }
    delete s.rest
  })
  return { total, items }
}

module.exports = {
  MAX_MOOD_TAGS, DEFAULT_SCORE, getMoodWord, getMoodColor, wordToScore, scoreOf, buildSpectrum
}
