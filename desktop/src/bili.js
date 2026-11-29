'use strict';
/**
 * bili.js —— B 站接口封装（Cookie 管理 / 扫码登录 / 收藏夹 / 视频信息）
 * 主进程专用，不暴露到渲染层。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const API = {
  nav: 'https://api.bilibili.com/x/web-interface/nav',
  qrGenerate: 'https://passport.bilibili.com/x/passport-login/web/qrcode/generate',
  qrPoll: 'https://passport.bilibili.com/x/passport-login/web/qrcode/poll',
  favFolders: 'https://api.bilibili.com/x/v3/fav/folder/created/list-all',
  favItems: 'https://api.bilibili.com/x/v3/fav/resource/list',
  favDetail: 'https://api.bilibili.com/x/v3/fav/folder/info',
  view: 'https://api.bilibili.com/x/web-interface/view',
  playurl: 'https://api.bilibili.com/x/player/playurl',
  playurlWbi: 'https://api.bilibili.com/x/player/wbi/playurl',
  seasonArchives: 'https://api.bilibili.com/x/polymer/web-space/seasons_archives_list',
};

// 不用 wbi 签名也能用，但被风控时需要它兜底
const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
  27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
  37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

const QN_NAME = {
  127: '8K', 126: '杜比视界', 125: 'HDR', 120: '4K', 116: '1080P60',
  112: '1080P+', 80: '1080P', 74: '720P60', 64: '720P',
  32: '480P', 16: '360P', 6: '240P',
};
const QN_HEIGHT = {
  127: 4320, 126: 2160, 125: 2160, 120: 2160, 116: 1080,
  112: 1080, 80: 1080, 74: 720, 64: 720, 32: 480, 16: 360, 6: 240,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class BiliClient {
  /**
   * @param {object} opts
   * @param {string} opts.cookiePath  cookies.json 路径
   * @param {(msg:string, level?:string)=>void} [opts.log]
   */
  constructor(opts = {}) {
    this.cookiePath = opts.cookiePath;
    this.jar = {};
    this.log = opts.log || (() => {});
    this.wbiKeys = null;      // { imgKey, subKey }
    this.wbiTime = 0;
    this._lastCall = 0;
    this.minInterval = 550;   // 两次接口调用最小间隔，防 412
    this.load();
  }

  // ---------------- Cookie 持久化 ----------------

  load() {
    try {
      if (this.cookiePath && fs.existsSync(this.cookiePath)) {
        this.jar = JSON.parse(fs.readFileSync(this.cookiePath, 'utf8')) || {};
      }
    } catch (e) {
      this.log('读取 Cookie 失败：' + e.message, 'warn');
      this.jar = {};
    }
  }

  save() {
    try {
      if (!this.cookiePath) return;
      fs.mkdirSync(path.dirname(this.cookiePath), { recursive: true });
      fs.writeFileSync(this.cookiePath, JSON.stringify(this.jar, null, 2), 'utf8');
    } catch (e) {
      this.log('保存 Cookie 失败：' + e.message, 'warn');
    }
  }

  setCookies(obj) {
    Object.assign(this.jar, obj);
    this.save();
  }

  clearCookies() {
    this.jar = {};
    this.save();
  }

  cookieHeader() {
    return Object.entries(this.jar)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  /** 从 Bilidown（Electron/Chromium 的 Cookies 库）导入登录态 */
  static readBilidownCookies() {
    const appdata = process.env.APPDATA || '';
    const db = path.join(appdata, 'bilidown', 'Cookies');
    if (!fs.existsSync(db)) return null;
    // 避免依赖 sqlite 模块：直接扫二进制里的 (name, value) 明文对。
    // Chromium 默认在 Windows 上加密存储，但 Bilidown 关闭了加密（value 列明文），
    // 这里同时兼容两种：明文直接取，加密的只能跳过。
    let Database;
    try {
      Database = require('better-sqlite3');
    } catch (_) {
      Database = null;
    }
    if (!Database) return BiliClient._scanCookieDb(db);
    try {
      const copy = path.join(require('os').tmpdir(), 'bilidown-ck-' + Date.now() + '.db');
      fs.copyFileSync(db, copy);
      const conn = new Database(copy, { readonly: true });
      const rows = conn
        .prepare("select name, value from cookies where host_key like '%bilibili.com'")
        .all();
      conn.close();
      fs.unlinkSync(copy);
      const jar = {};
      for (const r of rows) if (r.value) jar[r.name] = r.value;
      return jar.SESSDATA ? jar : null;
    } catch (e) {
      return BiliClient._scanCookieDb(db);
    }
  }

  /** 无 sqlite 时的兜底：在数据库文件里按 SQLite 记录格式捞 bilibili cookie */
  static _scanCookieDb(dbPath) {
    try {
      const buf = fs.readFileSync(dbPath);
      const want = ['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid'];
      const jar = {};
      for (const name of want) {
        const key = Buffer.from(name, 'utf8');
        let idx = buf.indexOf(key);
        while (idx >= 0) {
          // 记录里 name 后面紧跟 value 字符串，取一段可打印可见字符
          const tail = buf.slice(idx + key.length, idx + key.length + 420);
          const m = tail.toString('latin1').match(/^[\x20-\x7e]+/);
          if (m) {
            const cand = m[0].replace(/\0+$/, '');
            if (cand.length > 2 && !jar[name]) jar[name] = cand;
          }
          idx = buf.indexOf(key, idx + 1);
        }
      }
      return jar.SESSDATA ? jar : null;
    } catch (e) {
      return null;
    }
  }

  // ---------------- 底层请求 ----------------

  async _throttle() {
    const gap = Date.now() - this._lastCall;
    if (gap < this.minInterval) await sleep(this.minInterval - gap);
    this._lastCall = Date.now();
  }

  headers(extra = {}) {
    return {
      'User-Agent': UA,
      Referer: 'https://www.bilibili.com/',
      Origin: 'https://www.bilibili.com',
      'Accept-Language': 'zh-CN,zh;q=0.9',
      Cookie: this.cookieHeader(),
      ...extra,
    };
  }

  /**
   * GET JSON，带风控退避重试
   * @returns {Promise<any>}
   */
  async getJSON(url, params, referer, retry = 4) {
    const u = new URL(url);
    if (params) for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    let lastErr = null;
    for (let i = 0; i < retry; i++) {
      await this._throttle();
      try {
        const res = await fetch(u, {
          headers: this.headers({
            Accept: 'application/json, text/plain, */*',
            ...(referer ? { Referer: referer } : {}),
          }),
        });
        if (res.status === 412 || res.status === 429) {
          const wait = 30 * (i + 1);
          this.log(`触发风控(${res.status})，${wait} 秒后重试…`, 'warn');
          await sleep(wait * 1000);
          lastErr = new Error('HTTP ' + res.status);
          continue;
        }
        if (!res.ok) {
          lastErr = new Error('HTTP ' + res.status);
          await sleep(1500 * (i + 1));
          continue;
        }
        return await res.json();
      } catch (e) {
        lastErr = e;
        await sleep(1500 * (i + 1));
      }
    }
    throw lastErr || new Error('请求失败');
  }

  // ---------------- WBI 签名（兜底用） ----------------

  async _ensureWbi() {
    if (this.wbiKeys && Date.now() - this.wbiTime < 6 * 3600 * 1000) return this.wbiKeys;
    const d = await this.getJSON(API.nav);
    const img = (d?.data?.wbi_img?.img_url || '').split('/').pop().split('.')[0];
    const sub = (d?.data?.wbi_img?.sub_url || '').split('/').pop().split('.')[0];
    if (!img || !sub) return null;
    const raw = img + sub;
    const key = MIXIN_KEY_ENC_TAB.map((n) => raw[n] || '').join('').slice(0, 32);
    this.wbiKeys = key;
    this.wbiTime = Date.now();
    return key;
  }

  async _wbiSign(params) {
    const key = await this._ensureWbi();
    if (!key) return params;
    const wts = Math.round(Date.now() / 1000);
    const p = { ...params, wts };
    const query = Object.keys(p)
      .sort()
      .map((k) => {
        const v = String(p[k]).replace(/[!'()*]/g, '');
        return `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
      })
      .join('&');
    const w_rid = crypto.createHash('md5').update(query + key).digest('hex');
    return { ...p, w_rid };
  }

  // ---------------- 登录 ----------------

  async qrGenerate() {
    const d = await this.getJSON(API.qrGenerate);
    if (d.code !== 0) throw new Error(d.message || '生成二维码失败');
    return { url: d.data.url, key: d.data.qrcode_key };
  }

  /** @returns {{status:number, message:string}} status: 0 成功 / 86101 未扫码 / 86090 已扫码未确认 / 86038 已失效 */
  async qrPoll(key) {
    const d = await this.getJSON(API.qrPoll, { qrcode_key: key });
    if (d.code !== 0) throw new Error(d.message || '轮询失败');
    const { code, message, url } = d.data;
    if (code === 0 && url) {
      const u = new URL(url.startsWith('http') ? url : 'https://x/?' + url);
      const jar = {};
      for (const [k, v] of u.searchParams) {
        if (['SESSDATA', 'bili_jct', 'DedeUserID', 'DedeUserID__ckMd5', 'sid'].includes(k)) {
          jar[k] = v;
        }
      }
      if (jar.SESSDATA) {
        this.setCookies(jar);
        return { status: 0, message: '登录成功' };
      }
    }
    return { status: code, message };
  }

  async importFromBilidown() {
    const jar = BiliClient.readBilidownCookies();
    if (!jar) throw new Error('没读到 Bilidown 的登录信息，请确认 Bilidown 已登录 B 站');
    this.jar = jar;
    this.save();
    const info = await this.nav();
    if (!info) throw new Error('导入的登录态已失效，请在 Bilidown 里重新登录后再试');
    return info;
  }

  async nav() {
    const d = await this.getJSON(API.nav);
    if (d.code !== 0 || !d.data || !d.data.isLogin) return null;
    const x = d.data;
    return {
      mid: x.mid,
      uname: x.uname,
      face: x.face,
      vip: !!x.vipStatus,
      vipLabel: x.vip?.label?.text || '',
      level: x.level_info?.current_level ?? 0,
      money: x.money ?? 0,
    };
  }

  async logout() {
    this.clearCookies();
    this.wbiKeys = null;
  }

  // ---------------- 收藏夹 ----------------

  async favFolders(mid) {
    const d = await this.getJSON(API.favFolders, { up_mid: mid });
    if (d.code !== 0) throw new Error(d.message || '读取收藏夹失败');
    if (!d.data) return [];
    return (d.data.list || []).map((f) => ({
      id: f.id,
      title: f.title,
      count: f.media_count,
      attr: f.attr,
      cover: f.cover,
      isDefault: f.id === 0 || f.title === '默认收藏夹',
    }));
  }

  async favItems(mediaId, pn = 1, ps = 20) {
    const referer = `https://www.bilibili.com/medialist/detail/ml${mediaId}`;
    const d = await this.getJSON(
      API.favItems,
      {
        media_id: mediaId, pn, ps,
        platform: 'web', keyword: '', order: 'mtime', type: 0, tid: 0,
      },
      referer
    );
    if (d.code !== 0) throw new Error(d.message || '读取收藏夹内容失败');
    const data = d.data || {};
    const list = (data.medias || []).map((m) => ({
      bvid: m.bvid,
      title: m.title,
      cover: m.cover,
      duration: m.duration,
      type: m.type,
      upper: m.upper?.name || '',
      intro: (m.intro || '').slice(0, 200),
      attr: m.attr,
      pubtime: m.pubtime,
      cnt: m.cnt_info?.play,
    }));
    return { list, hasMore: !!data.has_more, total: data.info?.media_count ?? null };
  }

  // ---------------- 视频 ----------------

  /** 解析 BV 号 / 链接 */
  static parseBvid(input) {
    const s = String(input || '').trim();
    let m = s.match(/BV[0-9A-Za-z]{10}/);
    if (m) return m[0];
    m = s.match(/av(\d+)/i);
    if (m) return { aid: Number(m[1]) };
    return null;
  }

  async view(input) {
    const id = BiliClient.parseBvid(input);
    if (!id) throw new Error('链接里没找到 BV 号');
    const params = typeof id === 'string' ? { bvid: id } : { aid: id.aid };
    const referer = typeof id === 'string'
      ? `https://www.bilibili.com/video/${id}`
      : `https://www.bilibili.com/video/av${id.aid}`;
    const d = await this.getJSON(API.view, params, referer);
    if (d.code !== 0) throw new Error(d.message || '解析失败');
    const v = d.data;
    return {
      bvid: v.bvid,
      aid: v.aid,
      title: v.title,
      cover: v.pic,
      desc: (v.desc || '').slice(0, 300),
      duration: v.duration,
      upper: v.owner?.name || '',
      pubdate: v.pubdate,
      pages: (v.pages || []).map((p) => ({
        cid: p.cid,
        page: p.page,
        part: p.part,
        duration: p.duration,
      })),
      season: BiliClient.normalizeSeason(v.ugc_season),
    };
  }

  /**
   * 把 view 接口里的 ugc_season 整理成前端好用的结构
   * @returns {null|{id,title,cover,intro,epCount,sections:[{title,episodes:[...]}]}}
   */
  static normalizeSeason(season) {
    if (!season || !Array.isArray(season.sections) || !season.sections.length) return null;
    const sectionCount = season.sections.length;
    const sections = season.sections.map((sec, si) => ({
      title: sec.title || '正片',
      index: si + 1,
      total: sectionCount,
      episodes: (sec.episodes || []).map((ep, i) => {
        const page = ep.page || {};
        const arc = ep.arc || {};
        return {
          index: i + 1,
          bvid: ep.bvid,
          aid: ep.aid,
          cid: ep.cid || page.cid,
          title: ep.title || page.part || ep.bvid,
          cover: BiliClient.httpsImg(arc.pic || season.cover),
          duration: arc.duration || page.duration || 0,
          upper: arc.author || '',
          // 这一集内部可能包含多个分 P（B 站里就是"第N节课"那种）
          pageCount: (ep.pages || []).length || 1,
          pages: (ep.pages || []).length > 1
            ? ep.pages.map((p) => ({
                cid: p.cid, page: p.page, part: p.part, duration: p.duration,
              }))
            : null,
        };
      }),
    }));
    const epCount = sections.reduce((n, s) => n + s.episodes.length, 0);
    return {
      id: season.id,
      title: season.title || '',
      cover: BiliClient.httpsImg(season.cover),
      intro: (season.intro || '').slice(0, 200),
      mid: season.mid,
      epCount: season.ep_count || epCount,
      sectionCount,
      isPaySeason: !!season.is_pay_season,
      sections,
    };
  }

  /** B 站图片转 https（渲染层 CSP 允许 https） */
  static httpsImg(url) {
    if (!url) return '';
    let u = String(url).trim();
    if (u.startsWith('//')) u = 'https:' + u;
    u = u.replace(/^http:\/\//i, 'https://');
    return u.replace('archive.biliimg.com', 'i0.hdslb.com');
  }

  /**
   * 合集追更用：直接按 season_id 拉取全部稿件（超过 view 接口返回上限时用）
   * @returns {Promise<Array<{bvid,title,cover,duration}>>}
   */
  async seasonArchives(mid, seasonId) {
    const all = [];
    let pageNum = 1;
    let total = Infinity;
    while (all.length < total && pageNum <= 50) {
      const d = await this.getJSON(API.seasonArchives, {
        mid, season_id: seasonId, page_num: pageNum, page_size: 30,
      }, `https://space.bilibili.com/${mid}/channel/collectiondetail?sid=${seasonId}`);
      if (d.code !== 0) throw new Error(d.message || '读取合集失败');
      const data = d.data || {};
      total = data.page?.total ?? 0;
      const list = data.archives || [];
      if (!list.length) break;
      for (const a of list) {
        all.push({
          bvid: a.bvid,
          title: a.title,
          cover: BiliClient.httpsImg(a.pic),
          duration: a.duration,
        });
      }
      pageNum += 1;
    }
    return all;
  }

  /** 取播放地址；先走普通接口，失败再用 wbi 签名兜底 */
  async playurl(bvid, cid, qn) {
    const params = {
      bvid, cid, qn,
      fnval: 4048, fnver: 0, fourk: 1,
      platform: 'pc',
    };
    const referer = `https://www.bilibili.com/video/${bvid}`;
    let d = await this.getJSON(API.playurl, params, referer);
    if (d.code !== 0) {
      const signed = await this._wbiSign(params).catch(() => null);
      if (signed) {
        d = await this.getJSON(API.playurlWbi, signed, referer);
      }
    }
    if (d.code !== 0) throw new Error(d.message || '取播放地址失败');
    const dash = d.data?.dash;
    if (!dash) throw new Error('该视频没有 DASH 流（可能是番剧 / 付费内容）');
    return { video: dash.video || [], audio: dash.audio || [] };
  }

  /**
   * 批量查视频元信息：收藏夹接口不返回合集信息（season 恒为 null），
   * 也不返回分 P 数量，只能逐个查 view。
   *
   * 返回每个 BV 的：
   *   - pageCount      这一条视频本身有几个分 P（多 P 视频）
   *   - season*        所属合集 / 分区 / 在其中的位置（不属于合集时全为 null）
   *
   * @param {string[]} bvids
   * @param {(done:number,total:number)=>void} [onProgress]
   */
  async seasonMap(bvids, onProgress, concurrency = 3) {
    const out = {};
    const queue = bvids.slice();
    let done = 0;

    const worker = async () => {
      while (queue.length) {
        const bv = queue.shift();
        try {
          const v = await this.view(bv);
          const pageCount = (v.pages || []).length || 1;
          const meta = {
            pageCount,
            upper: v.upper,
            title: v.title,
            seasonId: null,
            seasonTitle: null,
            epCount: 0,
            epIndex: 0,
            sectionTitle: '',
            sectionIndex: 0,
            sectionTotal: 0,
            sectionEpCount: 0,
            sectionEpIndex: 0,
          };

          if (v.season) {
            // 找到这个 BV 在合集中的位置：分区内序号 + 全局序号
            let global = 0;
            const total = v.season.sections.length;
            for (let si = 0; si < total; si++) {
              const sec = v.season.sections[si];
              let local = 0;
              for (const ep of sec.episodes) {
                global++;
                local++;
                if (!meta.epIndex && ep.bvid === v.bvid) {
                  meta.seasonId = v.season.id;
                  meta.seasonTitle = v.season.title;
                  meta.epCount = v.season.epCount;
                  meta.epIndex = global;
                  meta.sectionTitle = sec.title;
                  meta.sectionIndex = si + 1;
                  meta.sectionTotal = total;
                  meta.sectionEpCount = sec.episodes.length;
                  meta.sectionEpIndex = local;
                }
              }
            }
            // 兜底：没匹配上（episodes 里没有这个 bvid）也记住属于该合集
            if (!meta.seasonId) {
              meta.seasonId = v.season.id;
              meta.seasonTitle = v.season.title;
              meta.epCount = v.season.epCount;
              meta.sectionTotal = total;
            }
          }

          out[bv] = meta;
        } catch (_) {
          // 单个失败不影响整体
        }
        done++;
        if (onProgress && (done % 5 === 0 || done === bvids.length)) {
          onProgress(done, bvids.length);
        }
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, bvids.length || 1) }, worker);
    await Promise.all(workers);
    return out;
  }

  /**
   * 一个合集里的全部集数（含每集的 cid / 标题 / 时长），用于「下载整个合集」
   * @param {string} bvid 合集里任意一集的 BV 号
   */
  async seasonEpisodes(bvid) {
    const v = await this.view(bvid);
    if (!v.season) return null;
    const eps = [];
    let global = 0;
    for (let si = 0; si < v.season.sections.length; si++) {
      const sec = v.season.sections[si];
      let local = 0;
      for (const ep of sec.episodes) {
        global++;
        local++;
        eps.push({
          ...ep,
          epIndex: global,              // 全局序号
          section: sec.title,
          sectionIndex: si + 1,
          sectionTotal: v.season.sections.length,
          sectionEpIndex: local,
          sectionEpCount: sec.episodes.length,
          upper: v.upper,
        });
      }
    }
    return {
      id: v.season.id,
      title: v.season.title,
      epCount: v.season.epCount,
      sectionCount: v.season.sections.length,
      upper: v.upper,
      episodes: eps,
    };
  }

  /**
   * 取弹幕 XML 原文。
   * dm/list.so 返回 deflate 压缩的 XML，这里直接解压成字符串。
   * 拿不到就返回 null（不抛错，弹幕属于附加产物）。
   */
  async danmakuXml(cid) {
    const url = `https://api.bilibili.com/x/v1/dm/list.so?oid=${cid}`;
    const res = await fetch(url, {
      headers: this.headers({ Referer: 'https://www.bilibili.com/' }),
    });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    // 前两字节是 zlib/deflate 头就解压，否则当作明文
    let text;
    try {
      text = zlib.inflateRawSync(buf).toString('utf8');
    } catch (_) {
      try { text = zlib.inflateSync(buf).toString('utf8'); }
      catch (__) { text = buf.toString('utf8'); }
    }
    return text && text.includes('<d ') ? text : null;
  }

  /** 在可用流里挑最好的（不超过 maxQn 对应的分辨率） */
  static pickStreams(videos, audios, maxQn) {
    if (!videos.length) return { video: null, audio: null };
    const cap = QN_HEIGHT[maxQn] || 1080;
    const ok = videos.filter((v) => (v.height || 0) <= cap);
    const pool = ok.length ? ok : videos;
    const rank = (v) => [v.height || 0, v.width || 0, v.id || 0, v.bandwidth || 0];
    let best = pool[0];
    for (const v of pool) {
      const a = rank(v), b = rank(best);
      for (let i = 0; i < a.length; i++) {
        if (a[i] > b[i]) { best = v; break; }
        if (a[i] < b[i]) break;
      }
    }
    // 同分辨率优先 AVC，兼容性最好
    const sameRes = pool.filter((v) => v.height === best.height && v.width === best.width);
    const avc = sameRes.filter((v) => v.codecid === 7);
    const video = (avc.length ? avc : sameRes).reduce(
      (a, b) => ((b.bandwidth || 0) > (a.bandwidth || 0) ? b : a)
    );
    const audio = audios.length
      ? audios.reduce((a, b) => ((b.bandwidth || 0) > (a.bandwidth || 0) ? b : a))
      : null;
    return { video, audio };
  }
}

module.exports = { BiliClient, QN_NAME, QN_HEIGHT, UA };
