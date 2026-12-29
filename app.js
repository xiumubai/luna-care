const config = require('./config/index')

App({
  onLaunch() {
    if (config.dataSource === 'cache') {
      require('./services/cache-adapter').ensureInit()
    }
  },
  globalData: {}
})
