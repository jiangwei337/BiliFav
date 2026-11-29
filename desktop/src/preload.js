'use strict';
/**
 * preload.js —— 只暴露一层薄薄的 API，渲染层拿不到 require
 */
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  // 基础
  info: () => invoke('app:info'),
  setConfig: (patch) => invoke('app:config', patch),
  pickDir: () => invoke('app:pickDir'),
  openPath: (p) => invoke('app:openPath', p),
  showInFolder: (p) => invoke('app:showInFolder', p),
  readClipboard: () => invoke('app:readClipboard'),

  // 版权声明
  acceptNotice: () => invoke('app:acceptNotice'),
  quit: () => invoke('app:quit'),

  // 登录
  authStatus: () => invoke('auth:status'),
  qrGenerate: () => invoke('auth:qrGenerate'),
  qrPoll: (key) => invoke('auth:qrPoll', key),
  openLogin: () => invoke('auth:openLogin'),
  importBilidown: () => invoke('auth:importBilidown'),
  logout: () => invoke('auth:logout'),

  // 收藏夹
  favFolders: () => invoke('fav:folders'),
  favItems: (p) => invoke('fav:items', p),
  favAllItems: (p) => invoke('fav:allItems', p),

  // 视频
  parse: (input) => invoke('video:parse', input),
  playurl: (p) => invoke('video:playurl', p),

  // 合集
  seasonArchives: (p) => invoke('season:archives', p),
  seasonMap: (bvids) => invoke('season:map', bvids),
  seasonEpisodes: (bvid) => invoke('season:episodes', bvid),

  // 已下载索引
  indexQuery: (bvids) => invoke('index:query', bvids),
  indexStats: () => invoke('index:stats'),
  indexSeason: (seasonId) => invoke('index:season', seasonId),
  indexScan: () => invoke('index:scan'),
  indexClear: () => invoke('index:clear'),
  indexForget: (p) => invoke('index:forget', p),
  openIndexFile: (p) => invoke('index:open', p),

  // 下载
  start: (payload) => invoke('dl:start', payload),
  pause: () => invoke('dl:pause'),
  resume: () => invoke('dl:resume'),
  stop: () => invoke('dl:stop'),
  clear: () => invoke('dl:clear'),
  retry: () => invoke('dl:retry'),
  stats: () => invoke('dl:stats'),
  setConcurrency: (n) => invoke('dl:concurrency', n),

  // 事件
  onTask: (cb) => ipcRenderer.on('dl:task', (_e, t) => cb(t)),
  onDone: (cb) => ipcRenderer.on('dl:done', (_e, s) => cb(s)),
  onLog: (cb) => ipcRenderer.on('app:log', (_e, m, l) => cb(m, l)),
  onFavProgress: (cb) => ipcRenderer.on('fav:progress', (_e, p) => cb(p)),
  onIndexChanged: (cb) => ipcRenderer.on('index:changed', (_e, p) => cb(p)),
  onIndexProgress: (cb) => ipcRenderer.on('index:progress', (_e, p) => cb(p)),
  onSeasonProgress: (cb) => ipcRenderer.on('season:progress', (_e, p) => cb(p)),
});
