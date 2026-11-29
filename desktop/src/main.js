'use strict';
/**
 * main.js —— Electron 主进程
 *  · 窗口、IPC、配置持久化
 *  · 所有网络与磁盘操作都在这里，渲染层只拿数据
 */

const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { BiliClient } = require('./bili');
const { DownloadManager } = require('./downloader');
const { DownloadIndex } = require('./downloads');

app.setName('BiliFav');

// ---------------------------------------------------------------- 配置

const userData = app.getPath('userData');
const CONFIG_FILE = path.join(userData, 'config.json');
const COOKIE_FILE = path.join(userData, 'cookies.json');
const INDEX_FILE = path.join(userData, 'downloads.json');

const defaults = {
  outDir: path.join(app.getPath('downloads'), 'BiliFav'),
  concurrency: 2,
  maxQn: 80,
  overwrite: false,
  maxPages: 0,
  groupByVideo: true,     // 收藏夹下载时每个视频/合集建子文件夹
  skipGuide: false,       // 启动时是否跳过新手引导

  // 版权声明：首次启动必须同意才让用。
  // 记版本号而不是 true，这样以后改了声明的措辞，老用户会被要求重新确认一次。
  noticeAccepted: '',     // 空 = 还没同意过；否则是同意时的版本号

  // ---- 输出内容 ----
  wantVideo: true,        // 下载视频
  wantAudio: false,       // 附带音频（m4a/mp3）
  audioFormat: 'm4a',     // m4a | mp3
  wantDanmaku: false,     // 附带弹幕（.ass）
  wantXml: false,         // 附带弹幕原始 xml

  theme: 'dark',
};

/**
 * 版权声明的版本号。
 * 改动声明的措辞时把它 +1，已经同意过的用户会重新弹一次。
 */
const NOTICE_VERSION = '1';

/**
 * 老版本留下的、现在已经没用的配置项。
 * 加载时直接丢掉，免得 config.json 里残留一堆 `watermark: true` 这种让人困惑的字段。
 *
 * 说明：2.2.0 之前有个「给视频叠 B站水印」的开关（右下角小电视图标）。
 * 那个图标其实是 B站网页播放器暂停时才出现的 UI，不该进成片，所以整个功能删掉了。
 */
const OBSOLETE_KEYS = ['watermark', 'watermarkSetByUser'];

let config = { ...defaults };
function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      // 注意：有些编辑器（包括 PowerShell 的 Set-Content -Encoding UTF8）
      // 会在文件开头写 BOM，而 JSON.parse 遇到 BOM 会直接抛错。
      // 不剥掉的话整个配置会被当成「不存在」退回默认值，把用户的设置悄悄冲掉。
      const raw = fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '');
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') config = { ...defaults, ...saved };
    }
  } catch (e) {
    // 配置坏了不要紧，但不能连带把文件覆盖成默认值：先备份一份再继续
    try {
      fs.copyFileSync(CONFIG_FILE, CONFIG_FILE + '.broken');
    } catch (_) {}
    try { console.warn('config.json 解析失败，已备份为 config.json.broken：' + e.message); } catch (_) {}
  }
  let dirty = false;
  for (const k of OBSOLETE_KEYS) {
    if (k in config) { delete config[k]; dirty = true; }
  }
  if (dirty) saveConfig();
  if (!fs.existsSync(config.outDir)) {
    try { fs.mkdirSync(config.outDir, { recursive: true }); } catch (_) {}
  }
}
function saveConfig() {
  try {
    fs.mkdirSync(userData, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
  } catch (_) {}
}

// ---------------------------------------------------------------- ffmpeg

function findFfmpeg() {
  const cands = [
    path.join(process.resourcesPath || '', 'bin', 'ffmpeg.exe'),
    path.join(__dirname, '..', 'bin', 'ffmpeg.exe'),
    path.join(path.dirname(process.execPath), 'bin', 'ffmpeg.exe'),
    'D:\\APP\\bilidown\\resources\\bin\\ffmpeg.exe',
    'C:\\Program Files\\Bilidown\\resources\\bin\\ffmpeg.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'bilidown', 'resources', 'bin', 'ffmpeg.exe'),
  ];
  for (const c of cands) {
    try { if (c && fs.existsSync(c)) return c; } catch (_) {}
  }
  // PATH 里找
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const p = path.join(dir, 'ffmpeg.exe');
    try { if (fs.existsSync(p)) return p; } catch (_) {}
  }
  return null;
}

// ---------------------------------------------------------------- 单实例

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });
  app.whenReady().then(bootstrap);
}

// ---------------------------------------------------------------- 运行时对象

let win = null;
let client = null;
let manager = null;
let index = null;

function sendToUI(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

function bootstrap() {
  loadConfig();
  Menu.setApplicationMenu(null);

  client = new BiliClient({
    cookiePath: COOKIE_FILE,
    log: (m, l) => sendToUI('app:log', m, l),
  });

  index = new DownloadIndex({
    file: INDEX_FILE,
    log: (m, l) => sendToUI('app:log', m, l),
  });

  // 自检时可以用 DSH_WIN_SIZE=WxH 指定窗口尺寸（验证全屏下的布局）
  const sizeEnv = String(process.env.DSH_WIN_SIZE || '').match(/^(\d+)x(\d+)$/);

  win = new BrowserWindow({
    width: sizeEnv ? Number(sizeEnv[1]) : 1180,
    height: sizeEnv ? Number(sizeEnv[2]) : 800,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#12141a',
    autoHideMenuBar: true,
    frame: true,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  ensureManager();
  registerIpc();

  // 自检模式：DSH_SMOKE=<png路径> 时加载完截图并退出，用于命令行验证 UI 没报错
  if (process.env.DSH_SMOKE) {
    const outPng = process.env.DSH_SMOKE;
    const dump = (tag, msg) => console.log(`SMOKE ${tag} ${msg}`);
    win.webContents.on('console-message', (_e, level, message, line, src) => {
      dump('console:' + level, `${message} (${src}:${line})`);
    });
    win.webContents.on('did-fail-load', (_e, code, desc, url) => {
      dump('fail-load', `${code} ${desc} ${url}`);
      app.exit(2);
    });
    win.webContents.once('did-finish-load', async () => {
      dump('loaded', 'ok');
      await new Promise((r) => setTimeout(r, Number(process.env.DSH_SMOKE_WAIT || 2500)));
      // 允许在烟测里预先执行一段脚本，用来切换视图 / 注入数据
      const jsFile = process.env.DSH_SMOKE_JS_FILE;
      const jsInline = process.env.DSH_SMOKE_JS;
      const script = jsFile ? fs.readFileSync(jsFile, 'utf8') : jsInline;
      if (script) {
        try {
          await win.webContents.executeJavaScript(script, true);
          await new Promise((r) => setTimeout(r, 2000));
        } catch (e) {
          dump('script-err', e.message);
        }
      }
      try {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(outPng, img.toPNG());
        dump('OK', 'screenshot=' + outPng);
      } catch (e) {
        dump('ERR', e.message);
      }
      app.exit(0);
    });
    setTimeout(() => { dump('TIMEOUT', 'forced exit'); app.exit(3); },
      Number(process.env.DSH_SMOKE_TIMEOUT || 60000)).unref?.();
  }

  win.once('ready-to-show', () => {
    win.show();
    if (process.env.DSH_SMOKE) console.log('SMOKE shown');
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html')).catch((e) => {
    console.log('SMOKE loadFile error ' + e.message);
  });

  // 外链走系统浏览器
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // 右键菜单：输入框给剪切/复制/粘贴/全选，普通文本给复制/全选
  win.webContents.on('context-menu', (_e, params) => {
    const items = [];
    const sel = (params.selectionText || '').trim();
    const hasSel = sel.length > 0;
    const flags = params.editFlags || {};

    if (params.isEditable) {
      // 只读输入框（保存路径之类）不给剪切/粘贴
      const readonly = flags.canPaste === false && flags.canCut === false;
      if (!readonly) {
        items.push({ label: '撤销', role: 'undo', enabled: flags.canUndo !== false });
        items.push({ type: 'separator' });
        items.push({ label: '剪切', role: 'cut', enabled: flags.canCut !== false && hasSel });
        items.push({ label: '复制', role: 'copy', enabled: flags.canCopy !== false && hasSel });
        items.push({ label: '粘贴', role: 'paste', enabled: flags.canPaste !== false });
        items.push({ label: '全选', role: 'selectAll', enabled: flags.canSelectAll !== false });
        if (hasSel) {
          items.push({ type: 'separator' });
          items.push({ label: '删除选中内容', role: 'delete', enabled: true });
        }
      } else {
        items.push({ label: '复制', role: 'copy', enabled: flags.canCopy !== false && hasSel });
        items.push({ label: '全选', role: 'selectAll', enabled: flags.canSelectAll !== false });
      }
    } else if (hasSel) {
      items.push({ label: '复制', role: 'copy', enabled: true });
      items.push({ type: 'separator' });
      items.push({ label: '全选', role: 'selectAll', enabled: true });
    } else {
      // 空白处右键：只给「全选」，避免弹出空菜单
      items.push({ label: '全选', role: 'selectAll', enabled: true });
    }

    Menu.buildFromTemplate(items).popup({ window: win });
  });

  // 打开时自动聚焦输入框，省一次点击
  win.webContents.once('did-finish-load', () => {
    if (process.env.DSH_SMOKE) return;   // 烟测时不抢焦点
    try { win.webContents.focus(); } catch (_) {}
  });
}

// ---------------------------------------------------------------- IPC

function registerIpc() {
  const ok = (data) => ({ ok: true, data });
  const err = (e) => ({ ok: false, error: e && e.message ? e.message : String(e) });

  // ---- 基础 ----
  ipcMain.handle('app:info', () =>
    ok({
      version: app.getVersion(),
      ffmpeg: findFfmpeg(),
      config,
      userData,
      platform: process.platform,
      // 版权声明：当前声明的版本号，以及用户是否已经同意过这个版本
      notice: {
        version: NOTICE_VERSION,
        accepted: config.noticeAccepted === NOTICE_VERSION,
      },
    })
  );

  // 用户点了「同意并继续」
  ipcMain.handle('app:acceptNotice', () => {
    config.noticeAccepted = NOTICE_VERSION;
    saveConfig();
    return ok({ version: NOTICE_VERSION });
  });

  // 用户点了「退出程序」
  ipcMain.handle('app:quit', () => {
    app.quit();
    return ok(true);
  });

  ipcMain.handle('app:config', (_e, patch) => {
    if (patch && typeof patch === 'object') {
      // 忽略已经没用的旧字段，免得又被写回 config.json
      const clean = { ...patch };
      for (const k of OBSOLETE_KEYS) delete clean[k];
      config = { ...config, ...clean };
      saveConfig();
      if (manager) {
        if ('concurrency' in clean) manager.setConcurrency(config.concurrency);
        if ('maxQn' in clean) manager.maxQn = config.maxQn;
        if ('overwrite' in clean) manager.overwrite = !!config.overwrite;
        if ('maxPages' in clean) manager.maxPages = config.maxPages;
        if ('groupByVideo' in clean) manager.groupByVideo = config.groupByVideo !== false;
        // 输出内容
        if ('wantVideo' in clean) manager.wantVideo = config.wantVideo !== false;
        if ('wantAudio' in clean) manager.wantAudio = !!config.wantAudio;
        if ('audioFormat' in clean) manager.audioFormat = config.audioFormat;
        if ('wantDanmaku' in clean) manager.wantDanmaku = !!config.wantDanmaku;
        if ('wantXml' in clean) manager.wantXml = !!config.wantXml;
      }
    }
    return ok(config);
  });

  ipcMain.handle('app:pickDir', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '选择保存位置',
      defaultPath: config.outDir,
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths.length) return ok(null);
    return ok(r.filePaths[0]);
  });

  ipcMain.handle('app:openPath', (_e, p) => {
    const target = p || config.outDir;
    try {
      fs.mkdirSync(target, { recursive: true });
      shell.openPath(target);
    } catch (_) {}
  });

  ipcMain.handle('app:showInFolder', (_e, p) => {
    try { shell.showItemInFolder(p); } catch (_) {}
  });

  ipcMain.handle('app:readClipboard', () => clipboard.readText());

  // ---- 登录 ----
  ipcMain.handle('auth:status', async () => {
    try {
      const info = await client.nav();
      return ok(info);
    } catch (e) {
      return err(e);
    }
  });

  ipcMain.handle('auth:qrGenerate', async () => {
    try { return ok(await client.qrGenerate()); } catch (e) { return err(e); }
  });

  ipcMain.handle('auth:qrPoll', async (_e, key) => {
    try { return ok(await client.qrPoll(key)); } catch (e) { return err(e); }
  });

  ipcMain.handle('auth:importBilidown', async () => {
    try { return ok(await client.importFromBilidown()); } catch (e) { return err(e); }
  });

  // 打开 B 站官方登录页，登录成功后把 cookie 抓回来
  ipcMain.handle('auth:openLogin', async () => {
    return new Promise((resolve) => {
      const loginWin = new BrowserWindow({
        width: 460,
        height: 640,
        parent: win,
        modal: false,
        autoHideMenuBar: true,
        title: '登录 B 站',
        backgroundColor: '#ffffff',
        webPreferences: {
          partition: 'persist:bili-login',
          nodeIntegration: false,
          contextIsolation: true,
        },
      });
      loginWin.setMenu(null);
      loginWin.loadURL('https://passport.bilibili.com/login');

      let finished = false;
      const WANT = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid'];

      const stop = (result) => {
        if (finished) return;
        finished = true;
        clearInterval(timer);
        try { if (!loginWin.isDestroyed()) loginWin.close(); } catch (_) {}
        resolve(result);
      };

      const timer = setInterval(async () => {
        if (loginWin.isDestroyed()) return stop(err(new Error('登录窗口已关闭')));
        try {
          const cookies = await loginWin.webContents.session.cookies.get({ domain: '.bilibili.com' });
          const jar = {};
          for (const c of cookies) if (WANT.includes(c.name)) jar[c.name] = c.value;
          if (jar.SESSDATA && jar.DedeUserID) {
            client.setCookies(jar);
            const info = await client.nav();
            if (info) {
              // 登录态同步给主窗口的 session，方便以后内嵌页面复用
              stop(ok(info));
            } else {
              client.clearCookies();
            }
          }
        } catch (_) {}
      }, 1200);

      loginWin.on('closed', () => {
        if (!finished) stop(err(new Error('已取消登录')));
      });
    });
  });

  ipcMain.handle('auth:logout', async () => {
    await client.logout();
    return ok(true);
  });

  // ---- 收藏夹 ----
  ipcMain.handle('fav:folders', async () => {
    try {
      // 一律用当前登录态自己的 mid，绝不允许传别人的 uid
      const me = await client.nav();
      if (!me) return err(new Error('未登录，请先登录 B 站'));
      return ok(await client.favFolders(me.mid));
    } catch (e) {
      return err(e);
    }
  });

  ipcMain.handle('fav:items', async (_e, { mediaId, pn, ps }) => {
    try { return ok(await client.favItems(mediaId, pn, ps)); } catch (e) { return err(e); }
  });

  ipcMain.handle('fav:allItems', async (_e, { mediaId, maxCount }) => {
    try {
      const all = [];
      let pn = 1;
      let hasMore = true;
      while (hasMore && all.length < (maxCount || 5000)) {
        const page = await client.favItems(mediaId, pn, 20);
        all.push(...page.list);
        hasMore = page.hasMore;
        pn++;
        if (pn > 300) break;
        sendToUI('fav:progress', { count: all.length, total: page.total });
      }
      return ok({ list: all, total: all.length });
    } catch (e) {
      return err(e);
    }
  });

  // ---- 视频解析 ----
  ipcMain.handle('video:parse', async (_e, input) => {
    try { return ok(await client.view(input)); } catch (e) { return err(e); }
  });

  ipcMain.handle('video:playurl', async (_e, { bvid, cid, qn }) => {
    try {
      const { video, audio } = await client.playurl(bvid, cid, qn);
      const list = video.map((v) => ({
        id: v.id,
        qn: v.id,
        name: ({ 127: '8K', 126: '杜比视界', 125: 'HDR', 120: '4K', 116: '1080P60',
          112: '1080P+', 80: '1080P', 74: '720P60', 64: '720P',
          32: '480P', 16: '360P', 6: '240P' })[v.id] || String(v.id),
        height: v.height,
        width: v.width,
        bandwidth: v.bandwidth,
        codecs: v.codecs,
        codecid: v.codecid,
      }));
      return ok({ list, hasAudio: audio.length > 0 });
    } catch (e) {
      return err(e);
    }
  });

  // ---- 合集 ----
  ipcMain.handle('season:archives', async (_e, { mid, seasonId }) => {
    try { return ok(await client.seasonArchives(mid, seasonId)); } catch (e) { return err(e); }
  });

  // 批量查「这些视频各自属于哪个合集」
  ipcMain.handle('season:map', async (_e, bvids) => {
    try {
      const map = await client.seasonMap(
        Array.isArray(bvids) ? bvids : [],
        (done, total) => sendToUI('season:progress', { done, total })
      );
      return ok(map);
    } catch (e) {
      return err(e);
    }
  });

  // 取某个合集的全部集数
  ipcMain.handle('season:episodes', async (_e, bvid) => {
    try { return ok(await client.seasonEpisodes(bvid)); } catch (e) { return err(e); }
  });

  // ---- 下载 ----
  ipcMain.handle('dl:start', async (_e, payload) => {
    try {
      if (!manager) return err(new Error('下载器未初始化'));
      const ids = [];
      const { outDir, items, options } = payload;

      // 「自定义下载」：这一次的产物开关可以覆盖全局设置。
      // 注意不能改 manager.wantVideo 这类全局字段——任务是排队后才执行的，
      // 改完再还原会导致后面的任务读不到。所以选项要挂在任务的 opts 上，
      // 由 _run() 优先使用。
      const opts = (options && typeof options === 'object') ? {
        wantVideo: 'wantVideo' in options ? options.wantVideo !== false : undefined,
        wantAudio: 'wantAudio' in options ? !!options.wantAudio : undefined,
        audioFormat: 'audioFormat' in options ? (options.audioFormat === 'mp3' ? 'mp3' : 'm4a') : undefined,
        wantDanmaku: 'wantDanmaku' in options ? !!options.wantDanmaku : undefined,
        wantXml: 'wantXml' in options ? !!options.wantXml : undefined,
      } : null;
      const clean = opts && Object.fromEntries(
        Object.entries(opts).filter(([, v]) => v !== undefined)
      );

      for (const it of items) {
        const pages = (it.pages || []).filter(Boolean);
        // 确认页会把多P拆成一行一个，这时 pages.length=1，但整条视频其实有 N 个 P。
        // srcPageCount 是"这条视频原本一共几个分 P"，用它算「已下载 N/M」才对。
        const pageTotal = it.srcPageCount || it.pageCount || pages.length || 1;
        const common = {
          bvid: it.bvid,
          title: it.title,
          cover: it.cover,
          upper: it.upper,
          outDir: outDir || config.outDir,
          folder: it.folder,
          collection: it.collection,
          epIndex: it.epIndex,
          sectionTitle: it.sectionTitle,
          sectionTotal: it.sectionTotal,
          sectionEpIndex: it.sectionEpIndex,
          pageTotal,
          kind: it.kind || 'single',
          seasonId: it.seasonId,
          seasonEpCount: it.seasonEpCount,
          seasonTitle: it.seasonTitle,
          // 这次任务专属的输出开关（来自「自定义下载」）。undefined 就跟随全局设置。
          opts: clean || undefined,
        };
        if (pages.length > 1) {
          const use = config.maxPages ? pages.slice(0, config.maxPages) : pages;
          for (const p of use) {
            ids.push(manager.addTask({
              ...common,
              duration: p.duration,
              cid: p.cid,
              page: use.length > 1 ? p.page : 0,
              part: use.length > 1 ? p.part : '',
            }));
          }
        } else {
          const p = pages[0] || { cid: it.cid, duration: it.duration };
          ids.push(manager.addTask({
            ...common,
            duration: p.duration,
            cid: p.cid,
            // 确认页已经把多P拆成了一行一个，这里要把 P 号和分P标题带上，
            // 否则文件名里会丢掉 "- P3 xxx"
            page: p.page || it.page || 0,
            part: p.part || it.part || '',
          }));
        }
      }
      return ok({ count: ids.length });
    } catch (e) {
      return err(e);
    }
  });

  // ---- 已下载索引 ----
  ipcMain.handle('index:query', (_e, bvids) => {
    try { return ok(index.query(Array.isArray(bvids) ? bvids : [])); } catch (e) { return err(e); }
  });

  ipcMain.handle('index:stats', () => {
    try { return ok(index.stats()); } catch (e) { return err(e); }
  });

  // 某个合集已下载几集
  ipcMain.handle('index:season', (_e, seasonId) => {
    try { return ok(index.seasonDownloaded(seasonId)); } catch (e) { return err(e); }
  });

  ipcMain.handle('index:scan', async () => {
    try {
      const r = await index.scan(config.outDir, (n) => sendToUI('index:progress', { files: n }));
      return ok(r);
    } catch (e) { return err(e); }
  });

  ipcMain.handle('index:clear', () => {
    try { index.clear(); return ok(true); } catch (e) { return err(e); }
  });

  ipcMain.handle('index:open', (_e, p) => {
    try { shell.showItemInFolder(p); return ok(true); } catch (e) { return err(e); }
  });

  ipcMain.handle('index:forget', (_e, { bvid, file }) => {
    try { index.forget(bvid, file); return ok(true); } catch (e) { return err(e); }
  });

  ipcMain.handle('dl:pause', () => { manager && manager.pause(); return ok(true); });
  ipcMain.handle('dl:resume', () => { manager && manager.resume(); return ok(true); });
  ipcMain.handle('dl:stop', async () => { manager && (await manager.stopAll()); return ok(true); });
  ipcMain.handle('dl:clear', () => { manager && manager.clearFinished(); return ok(true); });
  ipcMain.handle('dl:retry', () => { manager && manager.retryFailed(); return ok(true); });
  ipcMain.handle('dl:stats', () => ok(manager ? manager.stats() : {}));
  ipcMain.handle('dl:concurrency', (_e, n) => {
    config.concurrency = n;
    saveConfig();
    manager && manager.setConcurrency(n);
    return ok(n);
  });
}

// ---------------------------------------------------------------- 下载器初始化

function ensureManager() {
  if (manager) return manager;
  const ffmpeg = findFfmpeg();
  manager = new DownloadManager({
    client,
    ffmpegPath: ffmpeg,
    concurrency: config.concurrency,
    maxQn: config.maxQn,
    overwrite: config.overwrite,
    maxPages: config.maxPages,
    groupByVideo: config.groupByVideo !== false,
    // 输出内容
    wantVideo: config.wantVideo !== false,
    wantAudio: !!config.wantAudio,
    audioFormat: config.audioFormat || 'm4a',
    wantDanmaku: !!config.wantDanmaku,
    wantXml: !!config.wantXml,
    index,
  });
  manager.on('task-update', (t) => {
    sendToUI('dl:task', t);
    // 任务完成时把索引变化推给界面，让收藏夹里的「已下载」实时刷新
    if (t.status === 'done' || t.status === 'skipped') {
      sendToUI('index:changed', { bvid: t.bvid, count: (index.get(t.bvid) || {}).count || 0 });
    }
  });
  manager.on('log', (m, l) => sendToUI('app:log', m, l));
  manager.on('queue-done', () => sendToUI('dl:done', manager.stats()));
  return manager;
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  try { saveConfig(); } catch (_) {}
});
