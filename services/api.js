const { request } = require('./request')

// 页面只依赖这一层接口，底层由缓存或服务器实现
module.exports = {
  getBootstrap: today => request({ url: '/bootstrap', query: { today } }),

  getProfile: () => request({ url: '/profile' }),
  updateProfile: data => request({ method: 'PUT', url: '/profile', data }),

  getSettings: () => request({ url: '/settings' }),
  updateSettings: data => request({ method: 'PUT', url: '/settings', data }),

  listRecords: query => request({ url: '/records', query }),
  getRecord: date => request({ url: `/records/${date}` }),
  saveMood: (date, data) => request({ method: 'PUT', url: `/records/${date}/mood`, data }),
  saveWeight: (date, data) => request({ method: 'PUT', url: `/records/${date}/weight`, data }),

  getCycle: () => request({ url: '/cycle' }),
  setPeriod: (date, isPeriod, today) => request({ method: 'PUT', url: `/cycle/periods/${date}`, data: { isPeriod, today } }),
  getCycleHistory: year => request({ url: '/cycle/history', query: { year } }),

  listTags: () => request({ url: '/tags' }),
  addTag: text => request({ method: 'POST', url: '/tags', data: { text } }),
  deleteTag: text => request({ method: 'DELETE', url: `/tags/${encodeURIComponent(text)}` }),

  getWeightTrend: today => request({ url: '/trends/weight', query: { today } }),
  getMoodSpectrum: today => request({ url: '/trends/mood', query: { today } })
}
