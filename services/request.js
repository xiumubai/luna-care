const config = require('../config/index')
const cacheAdapter = require('./cache-adapter')

function buildQuery(query) {
  const parts = Object.keys(query || {})
    .filter(k => query[k] !== undefined && query[k] !== null && query[k] !== '')
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(query[k])}`)
  return parts.length ? '?' + parts.join('&') : ''
}

function remoteRequest({ method, url, query, data }) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync(config.storagePrefix + ':token')
    wx.request({
      url: config.baseURL + config.apiPrefix + url + buildQuery(query),
      method,
      data: data || {},
      timeout: config.timeout,
      header: Object.assign({ 'content-type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
      success(res) {
        const body = res.data || {}
        if (res.statusCode >= 200 && res.statusCode < 300 && (body.code === undefined || body.code === 0)) {
          resolve(body.data !== undefined ? body.data : body)
        } else {
          const err = new Error(body.message || '请求失败')
          err.code = body.code || res.statusCode
          reject(err)
        }
      },
      fail(e) {
        reject(new Error(e.errMsg || '网络异常'))
      }
    })
  })
}

function cacheRequest(options) {
  return new Promise((resolve, reject) => {
    try {
      resolve(cacheAdapter.handle(options))
    } catch (err) {
      reject(err)
    }
  })
}

function request(options) {
  const opts = Object.assign({ method: 'GET' }, options)
  return config.dataSource === 'remote' ? remoteRequest(opts) : cacheRequest(opts)
}

module.exports = { request }
