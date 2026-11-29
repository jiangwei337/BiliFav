'use strict';
/* BiliFav 渲染层逻辑 */

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const state = {
  info: null,
  config: {},
  user: null,
  folders: [],
  currentFolder: null,
  favVideos: [],
  favSelected: new Set(),
  favSeasonMap: {},      // bvid -> {seasonId, seasonTitle, epCount, epIndex, ...}
  favSeasonDownloaded: {}, // seasonId -> 已下载集数
  favDownloaded: {},     // bvid -> {count, pages, pageTotal, lastAt}
  parsed: null,          // 单视频解析结果
  selectedPages: new Set(),
  pageSel: new Set(),    // 分P面板里勾选的行 key = `${bvid}:${cid}`
  season: null,          // 所属合集
  seasonSel: new Set(),  // 勾选的合集集数
  tasks: new Map(),
  indexStats: null,

  // ---- 下载确认页 ----
  cf: {
    items: [],           // [{bvid,title,cover,upper,duration,pages,pageCount,collection,seasonId,...}]
    sel: new Set(),      // 勾选的行 key = `${bvid}:${cid}`
    groups: [],          // 确认页分组
    downloaded: {},      // bvid -> {count, pages, pageTotal}  用于标「已下载」
    folder: '',          // 收藏夹名（决定子目录）
    from: 'fav',         // 返回时回到哪一页
    outDir: '',
    quality: 80,
    custom: null,        // 「自定义下载」这次要用的产物开关；null = 跟随设置页
  },

  // 版权声明弹窗的只读模式（从设置页点开看的，不是首次启动那种）
  noticeReadOnly: false,
};

const QN_OPTIONS = [
  { v: 127, t: '8K（需大会员）' },
  { v: 120, t: '4K（需大会员）' },
  { v: 112, t: '1080P 高码率（需大会员）' },
  { v: 80, t: '1080P' },
  { v: 64, t: '720P' },
  { v: 32, t: '480P' },
  { v: 16, t: '360P' },
];

// ---------------------------------------------------------------- 工具

function toast(msg, kind = '') {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'toast ' + kind;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

function fmtBytes(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, x = Number(n) || 0;
  while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; }
  return (i === 0 ? Math.round(x) : x.toFixed(1)) + u[i];
}

function fmtDuration(sec) {
  sec = Math.round(Number(sec) || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function img(url) {
  // B 站接口返回的封面常是 http://，统一换成 https 并带上缩略图后缀
  if (!url) return '';
  let u = String(url).replace(/^http:\/\//i, 'https://');
  if (!u) return '';
  if (!/@\d+w/.test(u) && /\.(jpg|png|jpeg|webp)$/i.test(u)) u += '@160w_100h_1c.webp';
  return u;
}

function log(msg, level = '') {
  const box = $('#log-box');
  if (!box) return;
  const line = document.createElement('div');
  line.className = 'l ' + level;
  const ts = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  line.textContent = `[${ts}] ${msg}`;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
  while (box.children.length > 400) box.removeChild(box.firstChild);
}

function fillQuality(sel, value) {
  sel.innerHTML = QN_OPTIONS.map((o) => `<option value="${o.v}">${o.t}</option>`).join('');
  sel.value = String(value || 80);
}

// ---------------------------------------------------------------- 视图切换

function switchView(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  if (name === 'fav' && state.user && !state.folders.length) loadFolders();
  if (name === 'guide') refreshGuide();
}

// ---------------------------------------------------------------- 新手引导

const QN_LABEL = (v) => {
  const o = QN_OPTIONS.find((x) => x.v === Number(v));
  return o ? o.t.replace(/（.*?）/, '') : String(v || '');
};

/** 把产物组合说成一句人话，比如「视频 + M4A + 弹幕」 */
function describeOutputs(c) {
  const bits = [];
  if (c.wantVideo !== false) bits.push('视频');
  if (c.wantAudio) bits.push(c.audioFormat === 'mp3' ? 'MP3' : 'M4A');
  if (c.wantDanmaku) bits.push('弹幕');
  if (c.wantXml) bits.push('弹幕xml');
  return bits.length ? bits.join(' + ') : '（什么都没选）';
}

/** 刷新引导页上的动态状态（是否已登录、当前目录、清晰度、产物） */
function refreshGuide() {
  const tag = $('#gs-login-tag');
  if (tag) {
    if (state.user) {
      tag.textContent = `已完成 · ${state.user.uname}`;
      tag.classList.add('ok');
    } else {
      tag.textContent = '未完成';
      tag.classList.remove('ok');
    }
  }
  const out = $('#guide-outdir');
  if (out) out.value = state.config.outDir || '';
  const q = $('#guide-quality');
  if (q) q.value = String(state.config.maxQn || 80);
  const noShow = $('#guide-no-show');
  if (noShow) noShow.checked = state.config.skipGuide === true;

  // 当前设置速览
  const live = $('#guide-live');
  if (live) {
    const c = state.config || {};
    const chips = [
      state.user
        ? `<span class="lv-chip ok">已登录 · ${escapeHtml(state.user.uname)}</span>`
        : '<span class="lv-chip">未登录</span>',
      `<span class="lv-chip">保存到 <b>${escapeHtml(c.outDir || '—')}</b></span>`,
      `<span class="lv-chip">清晰度 <b>${QN_LABEL(c.maxQn)}</b></span>`,
      `<span class="lv-chip">并发 <b>${c.concurrency || 2}</b></span>`,
      `<span class="lv-chip">产物 <b>${escapeHtml(describeOutputs(c))}</b></span>`,
    ];
    live.innerHTML = chips.join('');
  }

  // 设置页底部的用户数据目录（引导页里也有一份引用）
  const ud = $('#set-userdata-guide');
  if (ud && state.info) ud.textContent = state.info.userData || '%APPDATA%\\BiliFav';
  const gud = $('#gs-userdata');
  if (gud && state.info) gud.textContent = state.info.userData || '%APPDATA%\\BiliFav';
  // 引导页里引用的版本号，别写死在 HTML 里（打包后版本会变）
  const gv = $('#gs-version');
  if (gv && state.info) gv.textContent = 'v' + state.info.version;
}

/**
 * 跳到新手引导的某个段落并高亮一下。
 * 设置页每张卡片的「?」、以及设置页右上角的按钮都走这里。
 * 目标既可以是整个步骤（gs-7），也可以是步骤里的二级小标题（gs-7-out）。
 */
function openGuideAt(id) {
  switchView('guide');
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (!el) return;
    // 设置页的 #gs-userdata 之类可能还没回填，这里不依赖内容
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.remove('gs-flash');
    void el.offsetWidth;          // 重置动画
    el.classList.add('gs-flash');
    setTimeout(() => el.classList.remove('gs-flash'), 1600);
  });
}

/** 引导页顶部目录：点一下平滑滚到对应段落 */
function initGuideNav() {
  $$('.gn-item').forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(b.dataset.goto);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.remove('gs-flash');
      void el.offsetWidth;
      el.classList.add('gs-flash');
      setTimeout(() => el.classList.remove('gs-flash'), 1600);
    };
  });

  // 导航条会换行，高度不固定；把真实高度写进 CSS 变量，
  // 这样 scroll-margin-top 永远刚好避开它，标题不会被挡住。
  const nav = $('.guide-nav');
  const syncNavHeight = () => {
    if (!nav) return;
    document.documentElement.style.setProperty('--gnav-h', Math.round(nav.offsetHeight) + 'px');
  };
  syncNavHeight();
  window.addEventListener('resize', syncNavHeight);
  // 引导页第一次显示时高度才有意义（display:none 时 offsetHeight=0）
  const obs = new MutationObserver(syncNavHeight);
  const guideView = $('#view-guide');
  if (guideView) obs.observe(guideView, { attributes: true, attributeFilter: ['class'] });
}

// ---------------------------------------------------------------- 版权声明

/**
 * 首次启动弹版权声明：勾了「我已阅读」才能点「同意并继续」，
 * 不点同意就走不下去（遮罩、Esc 都关不掉）。
 * 同意后写进 config.json 的 noticeAccepted，以后不再弹；
 * 声明的措辞改了（NOTICE_VERSION 变化）会重新弹一次。
 */
function showNotice() {
  const modal = $('#modal-notice');
  const ack = $('#notice-ack');
  const ok = $('#btn-notice-ok');

  ack.checked = false;
  ok.disabled = true;
  modal.hidden = false;

  ack.onchange = () => { ok.disabled = !ack.checked; };

  ok.onclick = async () => {
    if (!ack.checked) return;
    await window.api.acceptNotice();
    modal.hidden = true;
  };

  $('#btn-notice-quit').onclick = () => window.api.quit();
}

/**
 * 从设置页「查看完整版权声明」打开：这时用户早就同意过了，
 * 所以不需要再勾一次，按钮直接变成「关闭」，Esc / 点遮罩也能关。
 */
function showNoticeReadOnly() {
  const modal = $('#modal-notice');
  const ack = $('#notice-ack');
  const ok = $('#btn-notice-ok');

  state.noticeReadOnly = true;
  ack.checked = true;
  ack.closest('.notice-ack').hidden = true;
  $('#btn-notice-quit').hidden = true;
  ok.disabled = false;
  ok.textContent = '关闭';
  modal.hidden = false;

  ack.onchange = null;
  ok.onclick = closeNoticeReadOnly;
}

function closeNoticeReadOnly() {
  const modal = $('#modal-notice');
  const ack = $('#notice-ack');
  const ok = $('#btn-notice-ok');
  modal.hidden = true;
  // 还原成首次启动的样子，免得下次真弹的时候状态错乱
  state.noticeReadOnly = false;
  ack.closest('.notice-ack').hidden = false;
  $('#btn-notice-quit').hidden = false;
  ok.textContent = '同意并继续';
  ok.disabled = true;
  ack.checked = false;
}

// ---------------------------------------------------------------- 启动

async function boot() {
  const r = await window.api.info();
  if (!r.ok) { toast('初始化失败', 'err'); return; }
  state.info = r.data;
  state.config = r.data.config;

  // 没同意过版权声明就先弹窗，把界面挡在后面 —— 这一步在别的初始化之前
  if (!r.data.notice || !r.data.notice.accepted) showNotice();

  $('#version').textContent = 'v' + r.data.version;
  $('#set-ffmpeg').value = r.data.ffmpeg || '未找到（无法合并 mp4！）';
  $('#set-userdata').textContent = r.data.userData;
  const about = $('#set-about');
  if (about) about.textContent = `BiliFav v${r.data.version} · 免费软件，禁止付费分发`;

  // 设置项回填
  $('#set-outdir').value = state.config.outDir;
  $('#sc-outdir').value = state.config.outDir;
  $('#fav-outdir').value = state.config.outDir;
  $('#set-concurrency').value = state.config.concurrency;
  $('#set-concurrency-val').textContent = state.config.concurrency;
  $('#set-maxpages').value = state.config.maxPages;
  $('#set-overwrite').checked = !!state.config.overwrite;
  $('#set-groupvideo').checked = state.config.groupByVideo !== false;

  // 下载内容
  $('#set-want-video').checked = state.config.wantVideo !== false;
  $('#set-want-audio').checked = !!state.config.wantAudio;
  $('#set-want-danmaku').checked = !!state.config.wantDanmaku;
  $('#set-want-xml').checked = !!state.config.wantXml;
  $$('input[name=audiofmt]').forEach((r) => {
    r.checked = r.value === (state.config.audioFormat || 'm4a');
  });

  fillQuality($('#set-quality'), state.config.maxQn);
  fillQuality($('#sc-quality'), state.config.maxQn);
  fillQuality($('#fav-quality'), state.config.maxQn);
  fillQuality($('#cf-quality'), state.config.maxQn);
  fillQuality($('#guide-quality'), state.config.maxQn);

  bindEvents();
  await refreshUser();
  await refreshIndexStats();

  // 首次启动落到新手引导；用户在引导页勾过「不再自动显示」就直接进单视频
  const firstRun = state.config.skipGuide !== true && !state.user;
  switchView(firstRun ? 'guide' : 'single');
  refreshGuide();
}

async function refreshUser() {
  const r = await window.api.authStatus();
  const u = r.ok ? r.data : null;
  state.user = u;
  if (u) {
    $('#user-name').textContent = u.uname;
    $('#user-sub').textContent = `${u.vip ? u.vipLabel || '大会员' : '普通用户'} · Lv${u.level}`;
    if (u.face) {
      const f = $('#user-face');
      f.src = u.face;
      f.hidden = false;
    }
    $('#set-account').textContent = `${u.uname}（mid ${u.mid}）${u.vip ? ' · 大会员' : ''}`;
    $('#fav-folders').innerHTML = '<div class="empty">正在读取收藏夹…</div>';
    loadFolders();
  } else {
    $('#user-name').textContent = '未登录';
    $('#user-sub').textContent = '点击登录 B 站';
    $('#user-face').hidden = true;
    $('#set-account').textContent = '未登录';
    $('#fav-folders').innerHTML = '<div class="empty">登录后显示收藏夹</div>';
    state.folders = [];
  }
}

// ---------------------------------------------------------------- 登录

async function doLogin() {
  $('#modal-login').hidden = false;
  const r = await window.api.openLogin();
  $('#modal-login').hidden = true;
  if (r.ok) {
    toast('登录成功：' + r.data.uname, 'ok');
    await refreshUser();
  } else if (r.error && !/取消/.test(r.error)) {
    toast(r.error, 'err');
  }
}

async function importBilidown() {
  const r = await window.api.importBilidown();
  if (r.ok) {
    toast('已从 Bilidown 导入：' + r.data.uname, 'ok');
    await refreshUser();
  } else {
    toast(r.error, 'err');
  }
}

// ---------------------------------------------------------------- 收藏夹

async function loadFolders() {
  if (!state.user) return;
  const r = await window.api.favFolders();
  if (!r.ok) {
    $('#fav-folders').innerHTML = `<div class="empty">${r.error}</div>`;
    return;
  }
  state.folders = r.data;
  renderFolders();
}

function renderFolders() {
  const box = $('#fav-folders');
  if (!state.folders.length) {
    box.innerHTML = '<div class="empty">没有收藏夹</div>';
    return;
  }
  box.innerHTML = state.folders
    .map(
      (f) => `<div class="fav-folder" data-id="${f.id}" title="${f.title}">
        <span class="f-title">${f.title}</span>
        <span class="f-count">${f.count}</span>
      </div>`
    )
    .join('');
  box.querySelectorAll('.fav-folder').forEach((el) => {
    el.onclick = () => openFolder(Number(el.dataset.id));
  });
}

async function openFolder(id) {
  const f = state.folders.find((x) => x.id === id);
  if (!f) return;
  state.currentFolder = f;
  state.favSelected.clear();
  $$('.fav-folder').forEach((el) => el.classList.toggle('active', Number(el.dataset.id) === id));

  $('#fav-title').textContent = `${f.title}（${f.count}）`;
  $('#fav-videos').innerHTML = '<div class="empty">正在读取…</div>';
  $('#fav-check-all').checked = false;
  updateSelCount();

  const r = await window.api.favAllItems({ mediaId: id, maxCount: 5000 });
  if (!r.ok) {
    $('#fav-videos').innerHTML = `<div class="empty">${r.error}</div>`;
    return;
  }
  state.favVideos = r.data.list;

  // 先渲染一版（还没标记），随后异步补「已下载」和「合集」信息
  renderFavVideos();

  // 1) 已下载标记（本地索引，很快）
  await refreshFavDownloaded();

  // 2) 合集归属（要逐个查接口，慢一些，后台跑）
  enrichFavSeasons();
}

/** 查一遍当前收藏夹里哪些视频已经下载过 */
async function refreshFavDownloaded() {
  const bvids = state.favVideos.map((v) => v.bvid).filter(Boolean);
  if (!bvids.length) return;
  const r = await window.api.indexQuery(bvids);
  if (r.ok) {
    state.favDownloaded = r.data || {};
    await refreshSeasonCounts();
    renderFavVideos();
  }
}

/** 后台补充合集信息（收藏夹接口不返回 season，只能逐个查） */
let _seasonEnrichToken = 0;
async function enrichFavSeasons() {
  const token = ++_seasonEnrichToken;
  const bvids = state.favVideos.map((v) => v.bvid).filter(Boolean);
  if (!bvids.length) return;

  // 已经查过的不重复查
  const todo = bvids.filter((b) => !(b in state.favSeasonMap));
  if (!todo.length) return;

  const bar = $('#fav-season-hint');
  if (bar) bar.hidden = false;

  const r = await window.api.seasonMap(todo);
  if (token !== _seasonEnrichToken) return;   // 用户已经切走了

  if (r.ok) {
    Object.assign(state.favSeasonMap, r.data || {});
    // 没查到的也记成 null，避免下次重复查
    for (const b of todo) if (!(b in state.favSeasonMap)) state.favSeasonMap[b] = null;
    await refreshSeasonCounts();
    renderFavVideos();
  }
  if (bar) bar.hidden = true;
}

function renderFavVideos() {
  const box = $('#fav-videos');
  if (!state.favVideos.length) {
    box.innerHTML = '<div class="empty">这个收藏夹是空的</div>';
    return;
  }
  box.innerHTML = state.favVideos
    .map((v, i) => {
      const dl = state.favDownloaded[v.bvid];
      const season = state.favSeasonMap[v.bvid];
      const tags = [];

      if (season && season.seasonTitle) {
        // 有名字的合集：合集 XX · 第 1/2 分合集 · 第 3/8 集
        const nested = season.sectionTotal > 1 && season.sectionTitle &&
          season.sectionTitle !== '正片';
        let text = `合集 ${escapeHtml(season.seasonTitle)}`;
        if (nested) {
          text += ` · 第 ${season.sectionIndex}/${season.sectionTotal} 分合集「${escapeHtml(season.sectionTitle)}」`;
          text += ` · 第 ${season.sectionEpIndex}/${season.sectionEpCount} 集`;
        } else {
          text += ` · 第 ${season.epIndex}/${season.epCount} 集`;
        }
        if (season.pageCount > 1) text += ` · 内含 ${season.pageCount} P`;
        tags.push(`<span class="fv-tag season" title="所属合集：${escapeHtml(season.seasonTitle)}（共 ${season.epCount} 集）">${text}</span>`);
      } else if (season && season.pageCount > 1) {
        // 没有单独命名、直接把多个视频扔在同一个 BV 下 —— B 站显示为「视频选集」。
        // 本质上和合集一样是"一个容器装多个视频"，所以用同样的粉色标签、同样的句式。
        const n = season.pageCount;
        tags.push(
          `<span class="fv-tag season" title="这个视频没有单独的合集名，B 站把它显示为「视频选集」：同一个 BV 下挂了 ${n} 集，这里是第 1/${n} 集起的整部。点下载会把 ${n} 集全部展开。">合集 视频选集 · 第 1/${n} 集</span>`
        );
      }

      if (dl) {
        // 合集里的视频：显示「已下载 3/13 集」
        // 多 P 视频：显示「已下载 3/3 集」（分 P 在 B 站 UI 里也是「集」）
        // 普通视频：显示「已下载」（多于一份时带次数）
        const knownPages = season && season.pageCount > 1 ? season.pageCount : 0;
        const pageTotal = dl.pageTotal || knownPages || 0;
        const pageDone = (dl.pages && dl.pages.length) || 0;

        let text;
        let tip;
        if (season && season.seasonId) {
          const got = seasonDownCount(season.seasonId);
          text = `✓ 已下载 ${got}/${season.epCount} 集`;
          tip = `这个合集共 ${season.epCount} 集，本地已有 ${got} 集` +
            (got < season.epCount ? `，还差 ${season.epCount - got} 集` : '，已下全');
        } else if (pageTotal > 1) {
          const got = Math.min(pageDone || dl.count, pageTotal);
          text = `✓ 已下载 ${got}/${pageTotal} 集`;
          tip = `这个视频选集共 ${pageTotal} 个分 P，本地已有 ${got} 个`;
        } else {
          text = `✓ 已下载${dl.count > 1 ? ` ×${dl.count}` : ''}`;
          tip = `已下载 ${dl.count} 份`;
        }
        tags.push(`<span class="fv-tag done" title="${escapeHtml(tip)}">${text}</span>`);
      }

      // 右侧「查看」按钮：点开看结构（分合集 / 每集几个 P / 单视频就是 1 集）
      const detailBtn = `<button class="btn ghost xs fv-detail" data-i="${i}" title="查看结构：分合集、每集的分P数量">查看</button>`;

      return `<div class="fav-video${dl ? ' is-downloaded' : ''}" data-i="${i}">
        <input type="checkbox" data-i="${i}" ${state.favSelected.has(i) ? 'checked' : ''} />
        <img class="fv-cover" src="${img(v.cover)}" loading="lazy" alt="" />
        <div class="fv-body">
          <div class="fv-title">${escapeHtml(v.title)}</div>
          <div class="fv-meta">
            <span>${escapeHtml(v.upper)}</span>
            <span>${fmtDuration(v.duration)}</span>
            <span>${v.bvid}</span>
            ${v.type !== 2 ? '<span style="color:var(--yellow)">非视频</span>' : ''}
          </div>
          ${tags.length ? `<div class="fv-tags">${tags.join('')}</div>` : ''}
        </div>
        <div class="fv-right">${detailBtn}</div>
      </div>`;
    })
    .join('');

  box.querySelectorAll('.fav-video').forEach((el) => {
    el.onclick = (e) => {
      const i = Number(el.dataset.i);
      if (e.target.tagName === 'INPUT') return;
      if (e.target.classList.contains('fv-tag')) return;
      if (e.target.classList.contains('fv-detail')) return;   // 按钮自己处理
      const cb = el.querySelector('input');
      cb.checked = !cb.checked;
      toggleFav(i, cb.checked);
    };
    const cb = el.querySelector('input');
    cb.onchange = () => toggleFav(Number(el.dataset.i), cb.checked);
  });

  box.querySelectorAll('.fv-detail').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      openFavDetail(Number(btn.dataset.i));
    };
  });

  updateSelCount();
}

function toggleFav(i, on) {
  if (on) state.favSelected.add(i);
  else state.favSelected.delete(i);
  updateSelCount();
  $('#fav-check-all').checked = state.favSelected.size === state.favVideos.length;
}

function updateSelCount() {
  $('#fav-sel-count').textContent = `已选 ${state.favSelected.size}`;
}

// ---------------------------------------------------------------- 结构详情弹窗

/**
 * 计算「下载状态」用的徽标
 * @param {object|null} ent  indexQuery 返回的单条 {count, pages, pageTotal}
 * @param {number} pageNo     该行对应的分 P 号（0/null 表示按整条视频算）
 * @returns {string} HTML（没下过就返回空串）
 */
function dlBadge(ent, pageNo) {
  if (!ent || !(ent.count > 0)) return '';
  if (pageNo) {
    // 多 P 视频：只有这一 P 确实在已下载列表里才算
    const got = (ent.pages || []).includes(pageNo);
    if (!got) return '';
    return `<span class="d-ok" title="这一集已下载">✓ 已下载</span>`;
  }
  return `<span class="d-ok" title="整条已下载">✓ 已下载</span>`;
}

/** 统计一组行里已下载了几个 */
function countDone(ents, rows) {
  let n = 0;
  for (const r of rows) {
    const ent = ents[r.bvid];
    if (!ent) continue;
    if (r.page) { if ((ent.pages || []).includes(r.page)) n++; }
    else if (ent.count > 0) n++;
  }
  return n;
}

/**
 * 打开收藏夹里某一行的「结构详情」：
 *  - 视频选集（同 BV 多 P）：直接列出 42 个分 P
 *  - 有名字的合集：列出分合集 + 每个合集条目下挂几个 P
 *
 * 每行右侧会标出「已下载」，头部给出「已下载 N/M」总览。
 */
async function openFavDetail(i) {
  const v = state.favVideos[i];
  if (!v) return;
  const season = state.favSeasonMap[v.bvid];

  $('#detail-title').textContent = v.title;
  $('#detail-sub').textContent = `${v.upper} · ${v.bvid}`;
  $('#detail-body').innerHTML = '<div class="empty"><span class="spin"></span> 正在读取结构…</div>';
  $('#modal-detail').hidden = false;

  try {
    const parsed = await window.api.parse(v.bvid);
    if (!parsed.ok) {
      $('#detail-body').innerHTML = `<div class="empty">${escapeHtml(parsed.error)}</div>`;
      return;
    }
    const d = parsed.data;

    // ---- 先把这批视频的下载状态一次性查出来 ----
    const bvSet = new Set([d.bvid]);
    if (d.season) {
      for (const sec of d.season.sections) for (const ep of sec.episodes) bvSet.add(ep.bvid);
    }
    const q = await window.api.indexQuery([...bvSet]);
    const ents = (q.ok && q.data) ? q.data : {};

    // A. 视频选集（没有合集，只是同一个 BV 下多个分 P）
    if (!d.season && d.pages.length > 1) {
      const total = d.pages.length;
      const totalSec = d.pages.reduce((n, p) => n + (p.duration || 0), 0);
      const ent = ents[d.bvid];
      const rows = d.pages.map((p) => ({ bvid: d.bvid, page: p.page }));
      const doneN = countDone(ents, rows);

      let html = `<div class="detail-head">
        <span class="tag">视频选集</span>
        <b>共 ${total} 集</b>
        <span class="muted">合计时长 ${fmtDuration(totalSec)}</span>
        ${doneN ? `<span class="d-sum">已下载 ${doneN}/${total} 集</span>` : ''}
        <span class="muted">（同一个 BV 下的 ${total} 个分 P，没有单独的合集名）</span>
      </div>
      <div class="detail-list">`;
      for (const p of d.pages) {
        const ok = dlBadge(ent, p.page);
        html += `<div class="detail-row${ok ? ' d-done' : ''}">
          <span class="d-idx">P${p.page}</span>
          <span class="d-title">${escapeHtml(p.part)}</span>
          ${ok}
          <span class="d-dur">${fmtDuration(p.duration)}</span>
        </div>`;
      }
      html += '</div>';
      $('#detail-body').innerHTML = html;
      return;
    }

    // B. 有名字的合集：列出分合集 + 每一集，**每集的全部 P 都挂在自己下面**
    if (d.season) {
      const s = d.season;
      const allEps = s.sections.flatMap((x) => x.episodes);
      const totalPages = allEps.reduce((n, e) => n + (e.pageCount || 1), 0);
      const doneN = allEps.filter((ep) => ents[ep.bvid] && ents[ep.bvid].count > 0).length;

      let html = `<div class="detail-head">
        <span class="tag">合集</span>
        <b>${escapeHtml(s.title)}</b>
        <span class="muted">共 ${s.epCount} 集</span>
        ${totalPages > allEps.length ? `<span class="muted">· 合计 ${totalPages} 个视频</span>` : ''}
        ${s.sections.length > 1 ? `<span class="muted">· ${s.sections.length} 个分合集</span>` : ''}
        ${doneN ? `<span class="d-sum">已下载 ${doneN}/${allEps.length} 集</span>` : ''}
      </div>`;

      let global = 0;
      s.sections.forEach((sec, si) => {
        const secPages = sec.episodes.reduce((n, e) => n + (e.pageCount || 1), 0);
        const secDone = sec.episodes.filter((ep) => ents[ep.bvid] && ents[ep.bvid].count > 0).length;
        if (s.sections.length > 1) {
          html += `<div class="detail-sec">第 ${si + 1}/${s.sections.length} 分合集「${escapeHtml(sec.title)}」
            · ${sec.episodes.length} 集${secPages > sec.episodes.length ? ` · 含 ${secPages} 个视频` : ''}
            ${secDone ? `<span class="d-sum-sm">已下 ${secDone}/${sec.episodes.length}</span>` : ''}</div>`;
        }
        html += '<div class="detail-list">';
        sec.episodes.forEach((ep, ei) => {
          global++;
          const idx = s.sections.length > 1 ? `${si + 1}-${ei + 1}` : String(global);
          const isCur = ep.bvid === d.bvid;
          const cur = isCur ? ' d-cur' : '';
          // 这一集有多少个分 P；只有 1 个就不展开了
          const hasPages = !!(ep.pages && ep.pages.length > 1);
          const pTag = ep.pageCount > 1
            ? `<span class="d-pages">${ep.pageCount} P</span>`
            : '';
          // 这一集自身的下载状态：整集下完才算「已下载」；只下了几个 P 就写 2/9
          const ent = ents[ep.bvid];
          let epBadge = '';
          if (ent && ent.count > 0) {
            const donePages = (ent.pages || []).length;
            if (hasPages && donePages && donePages < ep.pageCount) {
              epBadge = `<span class="d-ok d-part" title="这一集的 ${ep.pageCount} 个分 P 里已下 ${donePages} 个">✓ ${donePages}/${ep.pageCount}</span>`;
            } else {
              epBadge = `<span class="d-ok" title="这一集已下载">✓ 已下载</span>`;
            }
          }
          const caret = hasPages
            ? `<span class="d-caret" title="展开 / 收起这一集的分 P"></span>`
            : '<span class="d-caret d-caret-none"></span>';
          html += `<div class="d-ep-group${isCur ? ' d-cur-group' : ''}">
            <div class="detail-row d-ep${cur}" data-ep="${escapeHtml(ep.bvid)}">
              ${caret}
              <span class="d-idx">${idx}</span>
              <span class="d-title">${escapeHtml(ep.title)}</span>
              ${pTag}
              ${epBadge}
              <span class="d-dur">${fmtDuration(ep.duration)}</span>
              <span class="d-bv">${ep.bvid}</span>
            </div>`;

          // 这一集的全部 P —— 不管是不是当前这一集，都列出来
          if (hasPages) {
            const pRows = ep.pages.map((p) => ({ bvid: ep.bvid, page: p.page }));
            const pDone = countDone(ents, pRows);
            html += `<div class="d-sub-list${isCur ? ' is-cur' : ''}">
              <div class="d-sub-head">这一集下的 ${ep.pageCount} 个分 P
                ${pDone ? `<span class="d-sum-sm">已下 ${pDone}/${ep.pageCount}</span>` : ''}
              </div>`;
            for (const p of ep.pages) {
              const ok = dlBadge(ent, p.page);
              html += `<div class="detail-row d-sub${ok ? ' d-done' : ''}">
                <span class="d-idx">P${p.page}</span>
                <span class="d-title">${escapeHtml(p.part || '')}</span>
                ${ok}
                <span class="d-dur">${fmtDuration(p.duration)}</span>
              </div>`;
            }
            html += '</div>';
          }
          html += '</div>';
        });
        html += '</div>';
      });

      $('#detail-body').innerHTML = html;

      // 点集标题行 = 展开 / 收起它下面的分 P
      $('#detail-body').querySelectorAll('.detail-row.d-ep').forEach((row) => {
        row.onclick = () => {
          const group = row.closest('.d-ep-group');
          if (!group) return;
          const sub = group.querySelector('.d-sub-list');
          if (!sub) return;
          const hidden = sub.classList.toggle('collapsed');
          row.classList.toggle('collapsed', hidden);
        };
      });
      return;
    }

    // C. 普通单视频
    const ent = ents[d.bvid];
    const ok = dlBadge(ent, 0);
    $('#detail-body').innerHTML = `<div class="detail-head">
      <span class="tag plain">单视频</span>
      <b>这条视频就是 1 集</b>
      <span class="muted">时长 ${fmtDuration(d.duration)}</span>
      ${ok ? '<span class="d-sum">已下载</span>' : ''}
      <span class="muted">（既不属于合集，也没有分 P）</span>
    </div>`;
  } catch (e) {
    $('#detail-body').innerHTML = `<div class="empty">读取失败：${escapeHtml(e.message)}</div>`;
  }
}

function closeFavDetail() {
  $('#modal-detail').hidden = true;
}

/** 某个合集本地已下载了几集（用于「已下载 3/13 集」） */
function seasonDownCount(seasonId) {
  if (!seasonId) return 0;
  return state.favSeasonDownloaded[seasonId] || 0;
}

/** 重新统计当前收藏夹里出现过的合集，各自下载了几集 */
async function refreshSeasonCounts() {
  const ids = new Set();
  for (const v of state.favVideos) {
    const s = state.favSeasonMap[v.bvid];
    if (s && s.seasonId) ids.add(s.seasonId);
  }
  if (!ids.size) { state.favSeasonDownloaded = {}; return; }

  state.favSeasonDownloaded = {};
  for (const id of ids) {
    const r = await window.api.indexSeason(id);
    if (r.ok) state.favSeasonDownloaded[id] = r.data || 0;
  }
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------- 单视频

async function parseSingle() {
  const input = $('#single-input').value.trim();
  if (!input) { toast('先粘贴一个链接', 'err'); return; }
  const btn = $('#btn-parse');
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span> 解析中';
  try {
    const r = await window.api.parse(input);
    if (!r.ok) { toast(r.error, 'err'); return; }
    state.parsed = r.data;
    state.selectedPages = new Set(r.data.pages.map((_, i) => i));
    renderParsed();
  } finally {
    btn.disabled = false;
    btn.textContent = '解析';
  }
}

function renderParsed() {
  const v = state.parsed;
  if (!v) return;
  const card = $('#single-card');
  card.hidden = false;
  $('#sc-cover').src = img(v.cover);
  $('#sc-title').textContent = v.title;
  $('#sc-upper').textContent = v.upper;
  $('#sc-duration').textContent = fmtDuration(v.duration);
  $('#sc-bvid').textContent = v.bvid;
  $('#sc-desc').textContent = v.desc || '';

  // ---- 合集 ----
  const season = v.season;
  state.season = season;
  state.seasonSel = new Set();
  state.pageSel = new Set();
  state.pageScroll = 0;
  const seasonBox = $('#sc-season');
  if (season && season.epCount) {
    seasonBox.hidden = false;
    $('#sc-season-title').textContent = season.title;
    let cnt = `共 ${season.epCount} 集`;
    if (season.sections.length > 1) cnt += ` · ${season.sections.length} 个分合集`;
    // 合计分 P 数（合集里很多"集"其实是多 P 视频）
    const totalPages = flatEpisodes().reduce((n, e) => n + (e.pageCount || 1), 0);
    if (totalPages > season.epCount) cnt += ` · 合计 ${totalPages} 个视频`;
    $('#sc-season-count').textContent = cnt;
    // 默认只勾中当前这一集
    state.seasonSel.add(epKey({ bvid: v.bvid, cid: v.pages[0] && v.pages[0].cid }));
    // 同步分P勾选：当前这一集的分P默认全选
    syncPageSelWithSeason();
    renderSeasonList();
    $('#sc-season-list').hidden = true;
    $('#btn-season-expand').textContent = '展开选集';
    $('#btn-season-expand').classList.remove('open');
    // 「下整个合集」只在真的全勾了时才打勾
    $('#sc-season-all').checked =
      state.seasonSel.size === countSeasonEpisodes() && countSeasonEpisodes() > 0;
  } else {
    seasonBox.hidden = true;
    $('#sc-season-list').innerHTML = '';
    // 没有合集时：多P 视频默认全部不勾，由用户自己挑
    // 单P 视频没得选，直接勾上（否则看着像没选中，但又确实会下载）
    if (v.pages.length === 1 && v.pages[0]) {
      state.pageSel.add(`${v.bvid}:${v.pages[0].cid}`);
    }
  }

  renderPagePanel();

  $('#single-hint').textContent = season
    ? `这是合集《${season.title}》里的一集。勾选上方的「集」，下面会列出这些集各自的全部视频，可以逐个挑。`
    : v.pages.length > 1
      ? `这个视频没有单独的合集名，B 站把它显示为「视频选集」：同一个 BV 下挂了 ${v.pages.length} 集。可勾选要下的集数。`
      : '解析成功，选择清晰度后开始下载。';
}

/**
 * 渲染「分 P」面板。
 *  - 合集模式：勾了哪几集，就把这几集各自的分 P 全部列出来（每集一个分组）
 *  - 普通模式：列出这条视频自己的分 P
 */
function renderPagePanel() {
  const v = state.parsed;
  if (!v) return;
  const box = $('#sc-pages');
  const list = $('#sc-page-list');
  const hint = $('#sc-page-hint');

  // 收集要显示的行：[{ key, epTitle, epIdx, page, part, duration, bvid }]
  const groups = [];
  const season = state.season;

  if (season && season.epCount && state.seasonSel.size) {
    const eps = flatEpisodes().filter((e) => state.seasonSel.has(epKey(e)));
    for (const ep of eps) {
      const pages = (ep.pages && ep.pages.length)
        ? ep.pages
        : [{ cid: ep.cid, page: 0, part: '', duration: ep.duration }];
      groups.push({
        title: `第 ${ep.epIndex}/${season.epCount} 集 · ${ep.title}`,
        ep,
        pages,
      });
    }
  } else if (v.pages.length > 1) {
    groups.push({
      title: '',
      ep: { bvid: v.bvid, title: v.title, duration: v.duration, epIndex: 0 },
      pages: v.pages.map((p) => ({ cid: p.cid, page: p.page, part: p.part, duration: p.duration })),
    });
  } else if (v.pages.length === 1) {
    groups.push({
      title: '',
      ep: { bvid: v.bvid, title: v.title, duration: v.duration, epIndex: 0 },
      pages: [{ cid: v.pages[0].cid, page: 0, part: '', duration: v.duration }],
    });
  }

  const totalRows = groups.reduce((n, g) => n + g.pages.length, 0);
  // 只有一行且没有分组标题时，没必要展示这个面板
  const pointless = totalRows <= 1 && !groups[0]?.title;
  if (!groups.length || pointless) {
    box.hidden = true;
    list.innerHTML = '';
    if (hint) hint.textContent = '';
    return;
  }

  box.hidden = false;
  // 只有一行时不必显示分组标题（分组标题的信息在合集框里已经有了）
  const multiGroup = totalRows > 1 && (groups.length > 1 || !!groups[0].title);
  let html = '';
  for (const g of groups) {
    if (multiGroup && g.title) {
      html += `<div class="pg-group">${escapeHtml(g.title)}
        <span class="pg-gcount">${g.pages.length} 个视频</span></div>`;
    }
    const showP = g.pages.length > 1;
    for (const p of g.pages) {
      const key = `${g.ep.bvid}:${p.cid}`;
      const on = state.pageSel.has(key);
      // 用 div 而不是 label：点文字不会误触发勾选，才能正常拖选复制
      html += `<div class="page-row">
        <input type="checkbox" data-key="${key}" ${on ? 'checked' : ''} />
        ${showP && p.page ? `<span class="p-index">P${p.page}</span>` : ''}
        <span class="p-title">${escapeHtml(showP && p.page ? (p.part || '') : (p.part || g.ep.title))}</span>
        <span class="p-dur">${fmtDuration(p.duration)}</span>
      </div>`;
    }
  }
  list.innerHTML = html;

  // 重渲染后恢复滚动位置，否则点一下就往回跳到顶部
  const keepTop = state.pageScroll || 0;
  list.scrollTop = keepTop;

  const selCount = groups.reduce(
    (n, g) => n + g.pages.filter((p) => state.pageSel.has(`${g.ep.bvid}:${p.cid}`)).length, 0);
  $('#sc-page-count').textContent = totalRows;
  if (hint) {
    if (selCount === 0) {
      // 默认一个都没勾，提醒用户去选
      hint.innerHTML = `<span class="pg-warn">还没选具体视频 —— 勾选右侧复选框，或点「全选」</span>`;
    } else {
      hint.textContent = multiGroup
        ? `（${groups.length} 个条目，已勾 ${selCount}/${totalRows} 个视频）`
        : `（已勾 ${selCount}/${totalRows}）`;
    }
  }

  // 记录滚动位置：勾选/取消勾选时不跳
  if (!list.dataset.scrollBound) {
    list.dataset.scrollBound = '1';
    list.addEventListener('scroll', () => { state.pageScroll = list.scrollTop; }, { passive: true });
  }

  list.querySelectorAll('input').forEach((cb) => {
    cb.onchange = () => {
      const k = cb.dataset.key;
      if (cb.checked) state.pageSel.add(k); else state.pageSel.delete(k);
      state.pageScroll = list.scrollTop;   // 记下来，重渲染后还原
      renderPagePanel();
    };
  });
}

/** 把 pages 数量转成 B 站的说法 */
function kindLabel(pageCount, hasSeason) {
  if (hasSeason) return '合集';
  if (pageCount > 1) return '视频选集';
  return '单视频';
}

/** 渲染合集选集列表 */
function renderSeasonList() {
  const season = state.season;
  const box = $('#sc-season-list');
  if (!season) { box.innerHTML = ''; return; }

  let html = '';
  let flatIdx = 0;
  const multiSection = season.sections.length > 1;
  for (let si = 0; si < season.sections.length; si++) {
    const sec = season.sections[si];
    if (multiSection) {
      html += `<div class="season-section">第 ${si + 1}/${season.sections.length} 分合集「${escapeHtml(sec.title)}」 · ${sec.episodes.length} 集</div>`;
    }
    let local = 0;
    for (const ep of sec.episodes) {
      local++;
      const key = epKey(ep);
      const checked = state.seasonSel.has(key) ? 'checked' : '';
      const idxLabel = multiSection ? `${si + 1}-${local}` : String(local);
      const pTag = ep.pageCount > 1 ? ` <span class="p-pages">${ep.pageCount}P</span>` : '';
      html += `<label class="page-row season-ep">
        <input type="checkbox" data-key="${key}" data-idx="${flatIdx}" ${checked} />
        <span class="p-index">${idxLabel}</span>
        <span class="p-title">${escapeHtml(ep.title)}${pTag}</span>
        <span class="p-dur">${fmtDuration(ep.duration)}</span>
      </label>`;
      flatIdx++;
    }
  }
  box.innerHTML = html;
  box.querySelectorAll('input').forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) state.seasonSel.add(cb.dataset.key);
      else state.seasonSel.delete(cb.dataset.key);
      const total = countSeasonEpisodes();
      $('#sc-season-all').checked = state.seasonSel.size === total && total > 0;
      // 选集变化后，下面的「分 P」面板要跟着刷新（列出新勾选那几集的分P）
      syncPageSelWithSeason();
      renderPagePanel();
    };
  });
}

/**
 * 让 pageSel 跟 seasonSel 对齐。
 *
 * 勾选策略（按用户要求：多P 默认不勾，避免一解析就全选几十个视频）：
 *  - 一集只有 1 个分P  → 自动勾上（没得选，不勾反而容易忘）
 *  - 一集有多个分P     → 默认一个都不勾，由用户自己挑
 *  - 取消勾选的集      → 它下面的分P 从 pageSel 里移除
 */
function syncPageSelWithSeason() {
  const season = state.season;
  if (!season) return;
  const validKeys = new Set();

  for (const ep of flatEpisodes()) {
    if (!state.seasonSel.has(epKey(ep))) continue;
    const pages = (ep.pages && ep.pages.length)
      ? ep.pages
      : [{ cid: ep.cid, page: 0, duration: ep.duration }];
    const single = pages.length === 1;
    for (const p of pages) {
      const k = `${ep.bvid}:${p.cid}`;
      validKeys.add(k);
      if (single && !state.pageSel.has(k)) state.pageSel.add(k);
    }
  }
  // 丢掉不属于任何已选集的 key
  for (const k of [...state.pageSel]) {
    if (!validKeys.has(k)) state.pageSel.delete(k);
  }
}

function countSeasonEpisodes() {
  if (!state.season) return 0;
  return state.season.sections.reduce((n, s) => n + s.episodes.length, 0);
}

/** 合集里一集的唯一键（同一 BV 也可能有多个 cid） */
function epKey(ep) {
  return `${ep.bvid}:${ep.cid || ''}`;
}

/** 把合集展开成扁平的 episode 数组 */
function flatEpisodes() {
  if (!state.season) return [];
  const out = [];
  let idx = 0;
  const total = state.season.sections.length;
  for (let si = 0; si < state.season.sections.length; si++) {
    const sec = state.season.sections[si];
    let local = 0;
    for (const ep of sec.episodes) {
      idx++;
      local++;
      out.push({
        ...ep,
        epIndex: idx,
        section: sec.title,
        sectionIndex: si + 1,
        sectionTotal: total,
        sectionEpIndex: local,
        sectionEpCount: sec.episodes.length,
      });
    }
  }
  return out;
}

async function downloadSingle() {
  const v = state.parsed;
  if (!v) return;

  const season = state.season;
  const hasSeason = !!(season && season.epCount);
  const secTotal = season ? season.sections.length : 0;
  const collection = hasSeason ? season.title : '';
  const seasonMeta = {
    collection,
    seasonId: hasSeason ? season.id : null,
    seasonEpCount: hasSeason ? season.epCount : 0,
    seasonTitle: collection,
    sectionTotal: secTotal,
  };

  // 以「分 P 面板里实际勾选的行」为准，这样无论合集还是普通视频都一致
  const picked = [];
  const pushRow = (bvid, pageObj, ep) => {
    picked.push({
      bvid,
      title: ep.title || v.title,
      cover: ep.cover || v.cover,
      upper: ep.upper || v.upper,
      duration: pageObj.duration,
      cid: pageObj.cid,
      page: pageObj.page || 0,
      part: pageObj.part || '',
      epIndex: ep.epIndex || 0,
      sectionTitle: ep.section || '',
      sectionEpIndex: ep.sectionEpIndex || 0,
      pageCount: ep.pageCount || 1,
    });
  };

  if (hasSeason) {
    for (const ep of flatEpisodes()) {
      if (!state.seasonSel.has(epKey(ep))) continue;
      const pages = (ep.pages && ep.pages.length)
        ? ep.pages
        : [{ cid: ep.cid, page: 0, part: '', duration: ep.duration }];
      for (const p of pages) {
        if (!state.pageSel.has(`${ep.bvid}:${p.cid}`)) continue;
        pushRow(ep.bvid, p, ep);
      }
    }
  } else if (v.pages.length > 1) {
    for (const p of v.pages) {
      if (!state.pageSel.has(`${v.bvid}:${p.cid}`)) continue;
      pushRow(v.bvid, p, { title: v.title, cover: v.cover, upper: v.upper, pageCount: v.pages.length });
    }
  } else if (v.pages.length === 1) {
    pushRow(v.bvid, { cid: v.pages[0].cid, page: 0, duration: v.duration }, {
      title: v.title, cover: v.cover, upper: v.upper, pageCount: 1,
    });
  }

  if (!picked.length) {
    toast(hasSeason ? '至少勾选一个视频' : '至少勾选一个分 P', 'err');
    return;
  }

  // 按「一条视频」聚合：同一个 bvid 且同一集的多 P 合并成一条，保持文件命名正常
  const byKey = new Map();
  for (const r of picked) {
    const k = `${r.bvid}#${r.epIndex}`;
    let it = byKey.get(k);
    if (!it) {
      it = {
        bvid: r.bvid,
        title: r.title,
        cover: r.cover,
        upper: r.upper,
        duration: r.title ? 0 : r.duration,
        pages: [],
        pageCount: r.pageCount,
        folder: '',
        collection: seasonMeta.collection,
        seasonId: seasonMeta.seasonId,
        seasonEpCount: seasonMeta.seasonEpCount,
        seasonTitle: seasonMeta.seasonTitle,
        epIndex: r.epIndex,
        sectionTitle: r.sectionTitle,
        sectionTotal: seasonMeta.sectionTotal,
        sectionEpIndex: r.sectionEpIndex,
        kind: hasSeason ? 'season' : 'single',
      };
      byKey.set(k, it);
    }
    it.pages.push({ cid: r.cid, page: r.page, part: r.part, duration: r.duration });
    if (r.pageCount > 1) it.pageCount = r.pageCount;
  }

  const items = [...byKey.values()].map((it) => {
    it.duration = it.pages.reduce((n, p) => n + (p.duration || 0), 0) || it.duration;
    // 单 P 且没有分P号时，把 pages 压成一条，避免文件名带 "- P0 "
    if (it.pages.length === 1 && !it.pages[0].page) {
      it.pages = [{ cid: it.pages[0].cid, duration: it.pages[0].duration }];
    }
    return it;
  });

  const qn = Number($('#sc-quality').value);
  await window.api.setConfig({ maxQn: qn });
  state.config.maxQn = qn;

  const r = await window.api.start({
    outDir: $('#sc-outdir').value,
    items,
  });
  if (r.ok) {
    toast(`已加入队列：${r.data.count} 个任务`, 'ok');
    switchView('queue');
  } else {
    toast(r.error, 'err');
  }
}

// ---------------------------------------------------------------- 下载队列

function renderTask(t) {
  state.tasks.set(t.id, t);
  const list = $('#task-list');
  let el = list.querySelector(`[data-tid="${t.id}"]`);
  if (!el) {
    if (list.querySelector('.empty')) list.innerHTML = '';
    el = document.createElement('div');
    el.className = 'task';
    el.dataset.tid = t.id;
    el.innerHTML = `
      <img class="t-cover" alt="" />
      <div class="t-body">
        <div class="t-title"></div>
        <div class="t-sub"><span class="t-size"></span><span class="t-speed"></span><span class="t-file"></span></div>
        <div class="progress"><i></i></div>
      </div>
      <div class="t-state"></div>`;
    list.appendChild(el);
    el.onclick = async () => {
      const task = state.tasks.get(t.id);
      if (task && task.file) window.api.showInFolder(task.file);
    };
  }
  el.className = 'task ' + t.status;
  el.querySelector('.t-cover').src = img(t.cover);
  el.querySelector('.t-title').textContent =
    (t.folder ? `[${t.folder}] ` : '') +
    (t.page ? `${t.bvid} ${t.title} - P${t.page} ${t.part}` : `${t.bvid} ${t.title}`);
  el.querySelector('.t-size').textContent = t.total ? `${fmtBytes(t.size)} / ${fmtBytes(t.total)}` : '';
  el.querySelector('.t-speed').textContent =
    t.status === 'downloading' && t.speed ? `${fmtBytes(t.speed)}/s` : '';
  el.querySelector('.t-file').textContent = t.status === 'done' ? '点击打开所在文件夹' : (t.error || '');
  el.querySelector('.progress > i').style.width = (t.percent || 0) + '%';

  const st = el.querySelector('.t-state');
  const map = {
    queued: ['排队中', ''],
    downloading: [`${t.percent || 0}%`, 'run'],
    merging: ['合并中…', 'run'],
    done: ['完成', 'ok'],
    skipped: ['已存在', ''],
    failed: ['失败', 'err'],
    canceled: ['已取消', ''],
  };
  const [txt, cls] = map[t.status] || [t.status, ''];
  st.textContent = txt;
  st.className = 't-state ' + cls;

  updateQueueBadge();
}

function updateQueueBadge() {
  const pending = [...state.tasks.values()].filter(
    (t) => ['queued', 'downloading', 'merging'].includes(t.status)
  ).length;
  const b = $('#queue-badge');
  b.hidden = pending === 0;
  b.textContent = pending;

  const s = [...state.tasks.values()];
  const done = s.filter((t) => t.status === 'done').length;
  const failed = s.filter((t) => t.status === 'failed').length;
  const skipped = s.filter((t) => t.status === 'skipped').length;
  const run = s.filter((t) => t.status === 'downloading').length;
  const speed = s.reduce((a, t) => a + (t.status === 'downloading' ? t.speed || 0 : 0), 0);
  $('#queue-summary').textContent = s.length
    ? `共 ${s.length} 个 · 下载中 ${run} · 完成 ${done} · 跳过 ${skipped} · 失败 ${failed}` +
      (speed ? ` · ${fmtBytes(speed)}/s` : '')
    : '暂无任务';
}

// ---------------------------------------------------------------- 事件绑定

function bindEvents() {
  $$('.nav-item').forEach((b) => (b.onclick = () => switchView(b.dataset.view)));

  // 登录
  $('#user-box').onclick = () => (state.user ? switchView('settings') : doLogin());
  $('#btn-login-web').onclick = doLogin;
  $('#btn-import-bd').onclick = importBilidown;
  $('#btn-logout').onclick = async () => {
    await window.api.logout();
    toast('已退出登录');
    await refreshUser();
  };
  $('#btn-login-cancel').onclick = () => ($('#modal-login').hidden = true);

  // 结构详情弹窗
  $('#btn-detail-close').onclick = closeFavDetail;
  $('#modal-detail').onclick = (e) => {
    if (e.target.id === 'modal-detail') closeFavDetail();
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // 首次启动的版权声明不许用 Esc 关掉，必须显式点按钮；
    // 但从设置页点开「查看」的那种可以直接关。
    if (!$('#modal-notice').hidden) {
      if (state.noticeReadOnly) closeNoticeReadOnly();
      return;
    }
    if (!$('#modal-custom').hidden) { closeCustom(); return; }
    if (!$('#modal-detail').hidden) closeFavDetail();
  });

  // 目录
  $('#btn-open-dir').onclick = () => window.api.openPath(state.config.outDir);
  const pick = async (target) => {
    const r = await window.api.pickDir();
    if (r.ok && r.data) {
      state.config.outDir = r.data;
      await window.api.setConfig({ outDir: r.data });
      ['#set-outdir', '#sc-outdir', '#fav-outdir', '#cf-outdir', '#guide-outdir']
        .forEach((s) => { const el = $(s); if (el) el.value = r.data; });
    }
  };
  $('#btn-set-dir').onclick = () => pick();
  $('#btn-sc-dir').onclick = () => pick();
  $('#btn-fav-dir').onclick = () => pick();

  // ---- 新手引导 ----
  $('#btn-guide-login').onclick = async () => { await doLogin(); refreshGuide(); };
  $('#btn-guide-import').onclick = async () => { await importBilidown(); refreshGuide(); };
  $('#btn-guide-dir').onclick = () => pick();
  $('#guide-quality').onchange = async (e) => {
    const qn = Number(e.target.value);
    await window.api.setConfig({ maxQn: qn });
    state.config.maxQn = qn;
    // 其它页面的清晰度选择跟着同步
    ['#set-quality', '#sc-quality', '#fav-quality', '#cf-quality'].forEach((s) => {
      const el = $(s);
      if (el) el.value = String(qn);
    });
  };
  $('#btn-guide-go-single').onclick = () => switchView('single');
  $('#btn-guide-go-fav').onclick = () => switchView('fav');
  initGuideNav();

  // 设置页：标题上的「?」和右上角按钮都跳到引导页对应段落
  $$('.card-help').forEach((b) => {
    b.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openGuideAt(b.dataset.help || 'gs-7');
    };
  });
  $('#btn-settings-help').onclick = () => openGuideAt('gs-7');
  $('#btn-show-notice').onclick = () => showNoticeReadOnly();
  $('#guide-no-show').onchange = async (e) => {
    await window.api.setConfig({ skipGuide: e.target.checked });
    state.config.skipGuide = e.target.checked;
    toast(e.target.checked ? '以后启动直接进入单视频页' : '以后启动会先显示新手引导');
  };

  // 单视频
  $('#btn-paste').onclick = async () => {
    const t = await window.api.readClipboard();
    if (t) { $('#single-input').value = t.trim(); }
  };
  $('#btn-parse').onclick = parseSingle;
  $('#single-input').onkeydown = (e) => { if (e.key === 'Enter') parseSingle(); };
  $('#btn-sc-download').onclick = downloadSingle;
  $('#btn-toggle-pages').onclick = () => {
    const v = state.parsed;
    if (!v) return;
    const boxes = [...$('#sc-page-list').querySelectorAll('input')];
    if (!boxes.length) return;
    const allOn = boxes.every((cb) => cb.checked);
    state.pageSel.clear();
    if (!allOn) for (const cb of boxes) state.pageSel.add(cb.dataset.key);
    renderPagePanel();
  };

  // 合集
  $('#btn-season-expand').onclick = () => {
    const list = $('#sc-season-list');
    const btn = $('#btn-season-expand');
    list.hidden = !list.hidden;
    btn.textContent = list.hidden ? '展开选集' : '收起选集';
    btn.classList.toggle('open', !list.hidden);
  };
  $('#sc-season-all').onchange = (e) => {
    const on = e.target.checked;
    if (on) {
      state.seasonSel = new Set(flatEpisodes().map((ep) => epKey(ep)));
    } else {
      // 取消全选时保留当前这一集
      state.seasonSel = new Set();
      const v = state.parsed;
      if (v) state.seasonSel.add(epKey({ bvid: v.bvid, cid: v.pages[0] && v.pages[0].cid }));
    }
    renderSeasonList();
    syncPageSelWithSeason();
    renderPagePanel();
    if (on) {
      $('#sc-season-list').hidden = false;
      $('#btn-season-expand').textContent = '收起选集';
      $('#btn-season-expand').classList.add('open');
    }
  };

  // 收藏夹
  $('#btn-reload-fav').onclick = loadFolders;
  $('#fav-check-all').onchange = (e) => {
    if (e.target.checked) state.favSelected = new Set(state.favVideos.map((_, i) => i));
    else state.favSelected.clear();
    $('#fav-videos').querySelectorAll('input').forEach((cb) => {
      cb.checked = e.target.checked;
    });
    updateSelCount();
  };
  // 去下载：把所有勾选的条目带到确认页
  $('#btn-fav-go').onclick = async () => {
    if (!state.favSelected.size) { toast('先勾选视频', 'err'); return; }
    const picked = [...state.favSelected]
      .map((i) => state.favVideos[i])
      .filter((v) => v && v.type === 2);
    if (!picked.length) { toast('选中的里没有可下载的视频', 'err'); return; }
    await gotoConfirm(picked);
  };

  // 确认页
  $('#btn-cf-back').onclick = () => switchView('fav');
  $('#btn-cf-download').onclick = confirmDownload;
  $('#btn-cf-dir').onclick = () => pick();
  $('#cf-quality').onchange = (e) => {
    state.cf.quality = Number(e.target.value);
  };

  // 「自定义下载」弹窗
  $('#btn-cf-custom').onclick = openCustom;
  $('#btn-oc-cancel').onclick = closeCustom;
  $('#btn-oc-ok').onclick = applyCustom;
  $('#btn-oc-reset').onclick = () => {
    // 恢复设置页默认 = 直接清掉自定义
    state.cf.custom = null;
    refreshCustomLabel();
    closeCustom();
    toast('已恢复为设置页的默认内容', 'ok');
  };
  $('#modal-custom').onclick = (e) => {
    if (e.target.id === 'modal-custom') closeCustom();
  };
  ['#oc-video', '#oc-audio', '#oc-danmaku', '#oc-xml']
    .forEach((s) => { const el = $(s); if (el) el.onchange = syncCustomUi; });
  $$('input[name=ocfmt]').forEach((r) => { r.onchange = syncCustomUi; });

  // 只看没下过的
  $('#fav-hide-done').onchange = (e) => {
    const hide = e.target.checked;
    $('#fav-videos').querySelectorAll('.fav-video').forEach((el) => {
      const i = Number(el.dataset.i);
      const dl = state.favDownloaded[state.favVideos[i]?.bvid];
      el.style.display = hide && dl ? 'none' : '';
    });
  };

  // 队列
  $('#btn-q-pause').onclick = () => { window.api.pause(); toast('已暂停（进行中的任务会继续完成）'); };
  $('#btn-q-resume').onclick = () => { window.api.resume(); toast('已继续'); };
  $('#btn-q-retry').onclick = () => { window.api.retry(); toast('失败任务已重新排队'); };
  $('#btn-q-stop').onclick = async () => { await window.api.stop(); toast('已取消全部队列'); };
  $('#btn-q-clear').onclick = async () => {
    await window.api.clear();
    state.tasks.clear();
    $('#task-list').innerHTML = '<div class="empty">还没有下载任务</div>';
    updateQueueBadge();
  };

  // 设置
  $('#set-concurrency').oninput = (e) => {
    $('#set-concurrency-val').textContent = e.target.value;
    window.api.setConcurrency(Number(e.target.value));
    state.config.concurrency = Number(e.target.value);
  };
  $('#set-quality').onchange = (e) => {
    window.api.setConfig({ maxQn: Number(e.target.value) });
    state.config.maxQn = Number(e.target.value);
  };
  $('#set-maxpages').onchange = (e) => {
    const n = Math.max(0, Number(e.target.value) || 0);
    e.target.value = n;
    window.api.setConfig({ maxPages: n });
    state.config.maxPages = n;
  };
  $('#set-overwrite').onchange = (e) => {
    window.api.setConfig({ overwrite: e.target.checked });
    state.config.overwrite = e.target.checked;
  };
  $('#set-groupvideo').onchange = (e) => {
    window.api.setConfig({ groupByVideo: e.target.checked });
    state.config.groupByVideo = e.target.checked;
  };

  // ---- 下载内容 ----
  $('#set-want-video').onchange = (e) => {
    window.api.setConfig({ wantVideo: e.target.checked });
    state.config.wantVideo = e.target.checked;
  };
  $('#set-want-audio').onchange = (e) => {
    window.api.setConfig({ wantAudio: e.target.checked });
    state.config.wantAudio = e.target.checked;
  };
  $$('input[name=audiofmt]').forEach((r) => {
    r.onchange = () => {
      if (!r.checked) return;
      window.api.setConfig({ audioFormat: r.value });
      state.config.audioFormat = r.value;
    };
  });
  $('#set-want-danmaku').onchange = (e) => {
    window.api.setConfig({ wantDanmaku: e.target.checked });
    state.config.wantDanmaku = e.target.checked;
  };
  $('#set-want-xml').onchange = (e) => {
    window.api.setConfig({ wantXml: e.target.checked });
    state.config.wantXml = e.target.checked;
  };
  $('#btn-index-scan').onclick = async () => {
    const btn = $('#btn-index-scan');
    btn.disabled = true;
    btn.textContent = '扫描中…';
    try {
      const r = await window.api.indexScan();
      if (r.ok) {
        toast(`扫描完成：${r.data.videos} 个视频，${r.data.files} 个文件`, 'ok');
        await refreshIndexStats();
        await refreshFavDownloaded();
      } else {
        toast(r.error, 'err');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '扫描下载目录';
    }
  };
  $('#btn-index-clear').onclick = async () => {
    if (!confirm('只清空「已下载」记录，不会删除任何视频文件。继续吗？')) return;
    await window.api.indexClear();
    state.favDownloaded = {};
    state.favSeasonDownloaded = {};
    renderFavVideos();
    await refreshIndexStats();
    toast('已清空下载记录');
  };

  // 主进程事件
  window.api.onTask(renderTask);
  window.api.onLog((m, l) => log(m, l));
  window.api.onDone(() => updateQueueBadge());
  window.api.onFavProgress((p) => {
    if (state.currentFolder) {
      $('#fav-videos').innerHTML = `<div class="empty">已读取 ${p.count} / ${p.total ?? '?'} …</div>`;
    }
  });
  window.api.onSeasonProgress((p) => {
    const bar = $('#fav-season-hint');
    if (bar && !bar.hidden) {
      bar.innerHTML = `<span class="spin"></span> 正在识别合集… ${p.done}/${p.total}`;
    }
  });
  window.api.onIndexProgress((p) => {
    const btn = $('#btn-index-scan');
    if (btn && btn.disabled) btn.textContent = `扫描中… ${p.files} 个`;
  });
  // 下载完成后自动刷新「已下载」标记
  window.api.onIndexChanged(async (p) => {
    if (!p || !p.bvid) return;
    // 重新拉这条的详细状态（含分 P）
    const r = await window.api.indexQuery([p.bvid]);
    if (r.ok && r.data[p.bvid]) state.favDownloaded[p.bvid] = r.data[p.bvid];
    else state.favDownloaded[p.bvid] = { count: p.count || 1, pages: [1], pageTotal: 1 };
    if (p.seasonId) {
      const s = await window.api.indexSeason(p.seasonId);
      if (s.ok) state.favSeasonDownloaded[p.seasonId] = s.data || 0;
    }
    if (state.currentFolder && state.favVideos.some((v) => v.bvid === p.bvid)) {
      renderFavVideos();
    }
  });
}

/** 刷新设置页的索引统计 */
async function refreshIndexStats() {
  const r = await window.api.indexStats();
  const el = $('#set-index-stats');
  if (!el) return;
  if (!r.ok) { el.textContent = '读取失败'; return; }
  const s = r.data;
  state.indexStats = s;
  if (!s.videos) {
    el.textContent = '还没有记录。下载完成的文件会自动记入。';
  } else {
    const when = s.scannedAt
      ? new Date(s.scannedAt).toLocaleString('zh-CN', { hour12: false })
      : '—';
    el.textContent = `已记录 ${s.videos} 个视频 / ${s.files} 个文件` +
      (s.bytes ? ` / ${fmtBytes(s.bytes)}` : '') + ` · 上次扫描 ${when}`;
  }
}

const CW_KEY = (r) => `${r.bvid}:${r.cid || ''}`;

/**
 * 把收藏夹里勾选的视频 + 它们所属的合集，展开成「确认页」的行。
 * 规则：
 *  - 普通单视频      → 1 行
 *  - 视频选集（多P） → 每 P 一行，归组
 *  - 有名字的合集    → 整个合集所有集都摊开（每集的多 P 再摊开），归组
 */
async function buildConfirmItems(picked) {
  const folder = state.currentFolder ? state.currentFolder.title : '';
  const groups = [];
  const seenSeason = new Set();

  for (const v of picked) {
    const r = await window.api.parse(v.bvid);
    if (!r.ok) { log(`解析 ${v.bvid} 失败：${r.error}`, 'error'); continue; }
    const d = r.data;
    const meta = state.favSeasonMap[v.bvid];

    // ① 属于有名字的合集 → 整个合集摊开
    if (meta && meta.seasonId && !seenSeason.has(meta.seasonId)) {
      seenSeason.add(meta.seasonId);
      const ep = await window.api.seasonEpisodes(v.bvid);
      if (ep.ok && ep.data) {
        const s = ep.data;
        const rows = [];
        let global = 0;
        for (const e of s.episodes) {
          global++;
          const pages = e.pages && e.pages.length
            ? e.pages
            : [{ cid: e.cid, page: 0, part: '', duration: e.duration }];
          for (const p of pages) {
            rows.push({
              bvid: e.bvid,
              cid: p.cid,
              page: pages.length > 1 ? p.page : 0,
              part: pages.length > 1 ? p.part : '',
              title: e.title,
              upper: s.upper || d.upper,
              cover: e.cover || d.cover,
              duration: p.duration || e.duration,
              collection: s.title,
              seasonId: s.id,
              seasonEpCount: s.epCount,
              seasonTitle: s.title,
              epIndex: global,
              sectionTitle: e.section,
              sectionTotal: s.sectionCount,
              sectionEpIndex: e.sectionEpIndex,
              srcPageCount: pages.length,   // 这一集一共几个分 P（给「已下载 N/M」用）
              folder,
              kind: 'fav',
            });
          }
        }
        // 默认只勾当前点的那一集
        const cur = rows.filter((r2) => r2.bvid === d.bvid).map(CW_KEY);
        groups.push({
          title: `合集 ${s.title}`,
          sub: `共 ${s.epCount} 集${s.sectionCount > 1 ? ` · ${s.sectionCount} 个分合集` : ''}` +
               ` · 合计 ${rows.length} 个视频`,
          rows,
          defaultOn: new Set(cur.length ? cur : rows.map(CW_KEY)),
        });
        continue;
      }
    }

    // ② 已经在这个合集里处理过（同一合集被多次勾选）
    if (meta && meta.seasonId && seenSeason.has(meta.seasonId)) continue;

    // ③ 视频选集（一个 BV 多个分 P，没有合集名）
    if (d.pages.length > 1) {
      const rows = d.pages.map((p) => ({
        bvid: d.bvid,
        cid: p.cid,
        page: p.page,
        part: p.part,
        title: d.title,
        upper: d.upper,
        cover: d.cover,
        duration: p.duration,
        collection: '',
        seasonId: null,
        seasonEpCount: 0,
        seasonTitle: '',
        epIndex: 0,
        sectionTitle: '',
        sectionTotal: 0,
        sectionEpIndex: 0,
        srcPageCount: d.pages.length,
        folder,
        kind: 'fav',
      }));
      groups.push({
        title: `视频选集 ${d.title}`,
        sub: `共 ${d.pages.length} 集（同一个 BV 下的分 P）`,
        rows,
        defaultOn: new Set(rows.map(CW_KEY)),
      });
      continue;
    }

    // ④ 普通单视频
    const rows = [{
      bvid: d.bvid,
      cid: d.pages[0] ? d.pages[0].cid : d.cid,
      page: 0,
      part: '',
      title: d.title,
      upper: d.upper,
      cover: d.cover,
      duration: d.duration,
      collection: '',
      seasonId: null,
      seasonEpCount: 0,
      seasonTitle: '',
      epIndex: 0,
      sectionTitle: '',
      sectionTotal: 0,
      sectionEpIndex: 0,
      srcPageCount: 1,
      folder,
      kind: 'fav',
    }];
    groups.push({
      title: d.title,
      sub: `单视频 · ${fmtDuration(d.duration)}`,
      rows,
      defaultOn: new Set(rows.map(CW_KEY)),
    });
  }

  return groups;
}

/** 进入下载确认页 */
async function gotoConfirm(picked) {
  if (!picked || !picked.length) { toast('先勾选视频', 'err'); return; }

  $('#cf-body').innerHTML = '<div class="empty"><span class="spin"></span> 正在解析结构…</div>';
  $('#cf-title').textContent = '确认下载';
  $('#cf-sub').textContent = '正在读取合集 / 分 P 结构…';
  switchView('confirm');

  const groups = await buildConfirmItems(picked);
  if (!groups.length) {
    $('#cf-body').innerHTML = '<div class="empty">全部解析失败</div>';
    return;
  }

  state.cf.groups = groups;
  state.cf.sel = new Set();
  for (const g of groups) for (const k of g.defaultOn) state.cf.sel.add(k);
  state.cf.folder = state.currentFolder ? state.currentFolder.title : '';
  state.cf.outDir = $('#fav-outdir').value;
  state.cf.quality = Number($('#fav-quality').value);
  state.cf.custom = null;      // 每次进确认页都回到「跟随设置页」
  refreshCustomLabel();

  // 查一遍这些视频的下载状态，好在确认页里标「已下载」
  try {
    const bvids = [...new Set(groups.flatMap((g) => g.rows.map((r) => r.bvid)))];
    const q = await window.api.indexQuery(bvids);
    state.cf.downloaded = (q.ok && q.data) ? q.data : {};
  } catch (_) {
    state.cf.downloaded = {};
  }

  $('#cf-quality').value = String(state.cf.quality);
  $('#cf-outdir').value = state.cf.outDir;
  $('#cf-title').textContent = `确认下载 · ${state.cf.folder || '单视频'}`;

  const totalRows = groups.reduce((n, g) => n + g.rows.length, 0);
  $('#cf-sub').textContent = `${groups.length} 个条目，共 ${totalRows} 个视频，勾选后开始下载`;
  renderConfirm();
}

function renderConfirm() {
  const groups = state.cf.groups || [];
  const box = $('#cf-body');
  if (!groups.length) { box.innerHTML = '<div class="empty">没有内容</div>'; return; }
  const ents = state.cf.downloaded || {};

  box.innerHTML = groups.map((g, gi) => {
    const onCount = g.rows.filter((r) => state.cf.sel.has(CW_KEY(r))).length;
    const allOn = onCount === g.rows.length && g.rows.length > 0;
    // 同一组里所有行标题都一样时（视频选集），不用每行重复写标题
    const sameTitle = g.rows.every((r) => r.title === g.rows[0].title);
    const doneN = countDone(ents, g.rows);

    const rows = g.rows.map((r, ri) => {
      const k = CW_KEY(r);
      const on = state.cf.sel.has(k);
      const pTxt = r.page ? `P${r.page} ${escapeHtml(r.part || '')}` : escapeHtml(r.title);
      const idx = r.epIndex
        ? (r.sectionTotal > 1 ? `${r.sectionEpIndex}/${r.sectionEpCount}` : `${r.epIndex}/${r.seasonEpCount}`)
        : '';
      const srcTxt = (!sameTitle && r.page) ? escapeHtml(r.title) : '';
      // 已下载标记：跟「查看」弹窗同一套判定
      const ok = dlBadge(ents[r.bvid], r.page);
      // 用 div 而不是 label：点文字不会误触发勾选，方便拖选复制
      return `<div class="cf-row${on ? ' on' : ''}${ok ? ' cf-done' : ''}" data-g="${gi}" data-r="${ri}">
        <input type="checkbox" data-g="${gi}" data-r="${ri}" ${on ? 'checked' : ''} />
        ${idx ? `<span class="cf-idx">${idx}</span>` : ''}
        <span class="cf-name">${pTxt}</span>
        ${srcTxt ? `<span class="cf-src">${srcTxt}</span>` : ''}
        ${ok}
        <span class="cf-dur">${fmtDuration(r.duration)}</span>
      </div>`;
    }).join('');

    return `<div class="cf-group">
      <div class="cf-group-head">
        <label class="chk"><input type="checkbox" data-gall="${gi}" ${allOn ? 'checked' : ''} /> 全选</label>
        <b>${escapeHtml(g.title)}</b>
        <span class="muted">${escapeHtml(g.sub)}</span>
        <span class="cf-ghead-right">
          ${doneN ? `<span class="d-sum">已下载 ${doneN}/${g.rows.length} 集</span>` : ''}
          <span class="cf-gcount">${onCount}/${g.rows.length}</span>
        </span>
      </div>
      <div class="cf-rows">${rows}</div>
    </div>`;
  }).join('');

  // 单行复选框
  box.querySelectorAll('input[data-r]').forEach((cb) => {
    const gi = Number(cb.dataset.g);
    const ri = Number(cb.dataset.r);
    cb.onchange = (e) => {
      e.stopPropagation();
      const r = groups[gi].rows[ri];
      const k = CW_KEY(r);
      if (cb.checked) state.cf.sel.add(k); else state.cf.sel.delete(k);
      syncConfirmState();
    };
    // 点整行也能勾（但点文字拖选时不触发，交给浏览器）
    const row = cb.closest('.cf-row');
    if (row) {
      row.addEventListener('click', (e) => {
        if (e.target.tagName === 'INPUT') return;
        // 有文字被选中时说明用户在拖选，不要顺手勾选
        const s = window.getSelection();
        if (s && s.toString().length) return;
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change'));
      });
    }
  });

  // 组头「全选」：以复选框自身的新状态为准
  box.querySelectorAll('input[data-gall]').forEach((cb) => {
    cb.onchange = (e) => {
      e.stopPropagation();
      const g = groups[Number(cb.dataset.gall)];
      const on = cb.checked;          // 用户点完之后的状态
      for (const r of g.rows) {
        const k = CW_KEY(r);
        if (on) state.cf.sel.add(k); else state.cf.sel.delete(k);
      }
      syncConfirmState();
    };
  });

  syncConfirmState();
}

/**
 * 只更新勾选状态、行高亮、计数，不重建 DOM。
 * 这样勾选/取消时滚动位置不会跳回顶部。
 */
function syncConfirmState() {
  const groups = state.cf.groups || [];
  const box = $('#cf-body');
  const ents = state.cf.downloaded || {};

  box.querySelectorAll('.cf-group').forEach((gEl, gi) => {
    const g = groups[gi];
    if (!g) return;
    let onCount = 0;
    gEl.querySelectorAll('.cf-row').forEach((rowEl, ri) => {
      const r = g.rows[ri];
      if (!r) return;
      const on = state.cf.sel.has(CW_KEY(r));
      if (on) onCount++;
      rowEl.classList.toggle('on', on);
      const cb = rowEl.querySelector('input[data-r]');
      if (cb && cb.checked !== on) cb.checked = on;
    });
    const gall = gEl.querySelector('input[data-gall]');
    if (gall) gall.checked = onCount === g.rows.length && g.rows.length > 0;
    const cnt = gEl.querySelector('.cf-gcount');
    if (cnt) cnt.textContent = `${onCount}/${g.rows.length}`;
  });

  updateCfCount();
}

function updateCfCount() {
  const n = state.cf.sel.size;
  const total = (state.cf.groups || []).reduce((a, g) => a + g.rows.length, 0);
  const ents = state.cf.downloaded || {};
  let doneAll = 0;
  for (const g of state.cf.groups || []) doneAll += countDone(ents, g.rows);

  $('#cf-count').textContent = `已选 ${n}/${total} 集` +
    (doneAll ? `　其中已下载 ${doneAll} 集` : '');
  $('#btn-cf-download').disabled = n === 0;
}

/**
 * 「自定义下载」——确认页右下角的按钮。
 *
 * 打开时用设置页的当前值做初值；点确定后只写进 state.cf.custom，
 * 随这次 api.start() 传给主进程，落在每个任务的 opts 上。
 * 设置页的全局配置一个字节都不动。
 */
function openCustom() {
  // 已经自定义过就把上次的选择带出来，否则用设置页的默认值
  const c = state.cf.custom || state.config || {};
  $('#oc-video').checked = c.wantVideo !== false;
  $('#oc-audio').checked = !!c.wantAudio;
  $('#oc-danmaku').checked = !!c.wantDanmaku;
  $('#oc-xml').checked = !!c.wantXml;
  const fmt = c.audioFormat === 'mp3' ? 'mp3' : 'm4a';
  $$('input[name=ocfmt]').forEach((r) => { r.checked = r.value === fmt; });
  syncCustomUi();
  $('#modal-custom').hidden = false;
}

function closeCustom() {
  $('#modal-custom').hidden = true;
}

/** 勾选联动：不选视频时提示会变成「只出音频」；没选音频就禁用格式单选 */
function syncCustomUi() {
  const video = $('#oc-video').checked;
  const audio = $('#oc-audio').checked;
  const ass = $('#oc-danmaku').checked;
  const xml = $('#oc-xml').checked;

  $$('input[name=ocfmt]').forEach((r) => { r.disabled = !audio; });

  const notes = [];
  if (!video && !audio && !ass && !xml) notes.push('⚠ 什么都没勾，将无法下载。');
  else if (!video && !audio) notes.push('⚠ 没勾视频也没勾音频，只会输出弹幕文件。');
  else if (!video) notes.push('只输出音频' + (ass || xml ? '和弹幕' : '') + '，不生成 mp4。');
  $('#oc-note').textContent = notes.filter(Boolean).join(' ');
}

/** 把当前自定义状态回写到按钮上，让用户一眼看到「这次和默认不一样」 */
function refreshCustomLabel() {
  const c = state.cf.custom;
  const btn = $('#btn-cf-custom');
  const label = $('#cf-custom-label');
  if (!c) {
    label.textContent = '自定义下载';
    btn.classList.remove('modified');
    btn.title = '逐项选择这次要下载什么：视频 / 音频 / 弹幕';
    return;
  }
  const bits = [];
  bits.push(c.wantVideo === false ? '不存视频' : '视频');
  if (c.wantAudio) bits.push(c.audioFormat === 'mp3' ? 'MP3' : 'M4A');
  if (c.wantDanmaku) bits.push('弹幕');
  if (c.wantXml) bits.push('XML');
  label.textContent = bits.join(' + ');
  btn.classList.add('modified');
  btn.title = '这次下载会按你自定义的内容输出；点一下可以修改';
}

/** 弹窗点「确定」：把开关收集起来 —— 和设置页完全相同就不必存 */
function applyCustom() {
  const c = state.config || {};
  const wantVideo = $('#oc-video').checked;
  const wantAudio = $('#oc-audio').checked;
  const wantDanmaku = $('#oc-danmaku').checked;
  const wantXml = $('#oc-xml').checked;
  const audioFormat = ($$('input[name=ocfmt]').find((r) => r.checked) || {}).value || 'm4a';

  if (!wantVideo && !wantAudio && !wantDanmaku && !wantXml) {
    toast('至少勾选一项要下载的内容', 'err');
    return;
  }

  const same = wantVideo === (c.wantVideo !== false)
    && wantAudio === !!c.wantAudio
    && wantDanmaku === !!c.wantDanmaku
    && wantXml === !!c.wantXml
    && (!wantAudio || audioFormat === (c.audioFormat || 'm4a'));

  state.cf.custom = same ? null : {
    wantVideo, wantAudio, wantDanmaku, wantXml, audioFormat,
  };
  refreshCustomLabel();
  closeCustom();
  toast(same ? '这次按设置页的默认内容下载' : `已自定义：${$('#cf-custom-label').textContent}`, 'ok');
}

/** 确认页点「开始下载」 */
async function confirmDownload() {
  if (!state.cf.sel.size) { toast('至少勾选一集', 'err'); return; }
  const items = [];
  for (const g of state.cf.groups || []) {
    for (const r of g.rows) {
      if (!state.cf.sel.has(CW_KEY(r))) continue;
      items.push({
        bvid: r.bvid,
        title: r.title,
        cover: r.cover,
        upper: r.upper,
        duration: r.duration,
        cid: r.cid,
        pages: r.page
          ? [{ cid: r.cid, page: r.page, part: r.part, duration: r.duration }]
          : [{ cid: r.cid, duration: r.duration }],
        pageCount: 1,
        // 这条视频（这一集）原本一共几个分 P；确认页已按 P 拆行，所以用它算「已下载 N/M」
        srcPageCount: r.srcPageCount || 1,
        folder: r.folder,
        collection: r.collection,
        epIndex: r.epIndex,
        sectionTitle: r.sectionTitle,
        sectionTotal: r.sectionTotal,
        sectionEpIndex: r.sectionEpIndex,
        seasonId: r.seasonId,
        seasonEpCount: r.seasonEpCount,
        seasonTitle: r.seasonTitle,
        kind: r.kind,
      });
    }
  }
  if (!items.length) { toast('没有勾选任何集', 'err'); return; }

  const qn = Number($('#cf-quality').value);
  await window.api.setConfig({ maxQn: qn });

  const r = await window.api.start({
    outDir: $('#cf-outdir').value,
    items,
    // 只有用户点过「自定义下载」才传，否则完全走设置页
    options: state.cf.custom || undefined,
  });
  if (r.ok) {
    toast(`已加入队列：${r.data.count} 个任务`, 'ok');
    switchView('queue');
  } else {
    toast(r.error, 'err');
  }
}

boot();
