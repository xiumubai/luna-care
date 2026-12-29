// 首次启动时写入缓存的空初始结构（不包含预设示例记录，由用户自行维护）
const SEED = {
  profile: {
    nickname: '小满'
  },
  settings: {
    night: false
  },
  cycle: {
    length: 28,
    periodLength: 5,
    anchors: [],
    userAnchors: [],
    recordedFrom: '',
    overrides: {}
  },
  tags: [
    { text: '小腹微胀', isDefault: true },
    { text: '想吃甜食', isDefault: true },
    { text: '睡得很好', isDefault: true },
    { text: '皮肤透亮', isDefault: true },
    { text: '轻度水肿', isDefault: true },
    { text: '精力充沛', isDefault: true },
    { text: '有点犯困', isDefault: true }
  ],
  records: {},
  cycleHistory: {}
}

function createSeed() {
  return JSON.parse(JSON.stringify(SEED))
}

module.exports = { createSeed }
