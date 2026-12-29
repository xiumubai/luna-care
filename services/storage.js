const config = require('../config/index')

const PREFIX = config.storagePrefix + ':'

function fullKey(key) {
  return PREFIX + key
}

function unwrap(raw) {
  if (!raw || typeof raw !== 'object' || raw.__luna !== 1) return undefined
  return raw.value
}

function read(key, fallback) {
  const k = fullKey(key)
  let value
  try { value = unwrap(wx.getStorageSync(k)) } catch (e) { value = undefined }
  if (value !== undefined) return value
  try { value = unwrap(wx.getStorageSync(k + ':bak')) } catch (e) { value = undefined }
  if (value !== undefined) {
    try { wx.setStorageSync(k, { __luna: 1, value, at: Date.now() }) } catch (e) {}
    return value
  }
  return fallback
}

function write(key, value) {
  const k = fullKey(key)
  const payload = { __luna: 1, value, at: Date.now() }
  wx.setStorageSync(k, payload)
  try { wx.setStorageSync(k + ':bak', payload) } catch (e) {}
  return value
}

function has(key) {
  return read(key, undefined) !== undefined
}

module.exports = { read, write, has }
