'use strict';
/**
 * downloads.js —— 已下载索引
 *
 * 作用：记住哪些 BV 号已经下过、下过几次、文件在哪，
 *       让收藏夹列表能标出「已下载」，避免重复下载。
 *
 * 索引存在 %APPDATA%\BiliFav\downloads.json
 * 结构：{ bvids: { <bvid>: { count, files[], lastAt, title, upper } }, scannedAt }
 */

const fs = require('fs');
const path = require('path');
const fsp = require('fs/promises');

const BV_RE = /BV[0-9A-Za-z]{10}/;

class DownloadIndex {
  constructor(opts = {}) {
    this.file = opts.file;
    this.log = opts.log || (() => {});
    this.data = { bvids: {}, scannedAt: 0, bytes: 0 };
    this.dirty = false;
    this.load();
  }

  load() {
    try {
      if (this.file && fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (raw && typeof raw === 'object' && raw.bvids) this.data = raw;
      }
    } catch (e) {
      this.log('读取下载索引失败：' + e.message, 'warn');
    }
  }

  save() {
    if (!this.file || !this.dirty) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
      this.dirty = false;
    } catch (e) {
      this.log('保存下载索引失败：' + e.message, 'warn');
    }
  }

  /** 记录一次下载完成 */
  record(bvid, filePath, meta = {}) {
    if (!bvid) return;
    const ent = this.data.bvids[bvid] || { count: 0, files: [], pages: [], lastAt: 0 };
    if (!Array.isArray(ent.pages)) ent.pages = [];

    // 同一个文件重复下载不重复计数（覆盖下载）
    if (!ent.files.includes(filePath)) {
      ent.files.push(filePath);
    }
    // 记录已下载的分 P 序号，用来算「已下载 3/8 集」
    const pageNo = Number(meta.page) || 1;
    if (!ent.pages.includes(pageNo)) ent.pages.push(pageNo);
    ent.pages.sort((a, b) => a - b);

    ent.count = ent.files.length;
    ent.lastAt = Date.now();
    if (meta.title) ent.title = meta.title;
    if (meta.upper) ent.upper = meta.upper;
    if (meta.group) ent.group = meta.group;
    // 这条视频一共有几个分 P，用于「3/8」
    if (meta.pageTotal) ent.pageTotal = Number(meta.pageTotal);
    else if (!ent.pageTotal) ent.pageTotal = Math.max(...ent.pages);
    // 所属合集，用于统计「这个合集下了几集」
    if (meta.seasonId) ent.seasonId = Number(meta.seasonId);
    if (meta.seasonEpCount) ent.seasonEpCount = Number(meta.seasonEpCount);
    if (meta.seasonTitle) ent.seasonTitle = meta.seasonTitle;

    this.data.bvids[bvid] = ent;
    this.dirty = true;
    this.save();
  }

  /** 撤销一条记录（文件被删或手动清空时） */
  forget(bvid, filePath) {
    const ent = this.data.bvids[bvid];
    if (!ent) return;
    if (filePath) {
      ent.files = ent.files.filter((f) => f !== filePath);
      ent.count = ent.files.length;
      if (!ent.count) delete this.data.bvids[bvid];
    } else {
      delete this.data.bvids[bvid];
    }
    this.dirty = true;
    this.save();
  }

  /** 某个合集已经下载了几集（按不同 BV 计） */
  seasonDownloaded(seasonId) {
    if (!seasonId) return 0;
    const sid = Number(seasonId);
    let n = 0;
    for (const e of Object.values(this.data.bvids)) {
      if (Number(e.seasonId) === sid && (e.count || 0) > 0) n++;
    }
    return n;
  }

  /** 批量：{ seasonId: 已下载集数 } */
  seasonCounts(seasonIds) {
    const out = {};
    for (const id of seasonIds || []) {
      if (id) out[id] = this.seasonDownloaded(id);
    }
    return out;
  }

  /** 查询单个 */
  get(bvid) {
    const e = this.data.bvids[bvid];
    if (!e) return null;
    return {
      count: e.count || e.files.length,
      pages: (e.pages || []).slice(),
      pageTotal: e.pageTotal || (e.pages || []).length,
      seasonId: e.seasonId || null,
      seasonEpCount: e.seasonEpCount || 0,
      lastAt: e.lastAt,
      files: e.files.slice(),
    };
  }

  /** 批量查询，返回 { bvid: {count, pages, pageTotal, ...} } */
  query(bvids) {
    const out = {};
    for (const b of bvids) {
      const e = this.data.bvids[b];
      if (e) {
        out[b] = {
          count: e.count || e.files.length,
          pages: (e.pages || []).slice(),
          pageTotal: e.pageTotal || (e.pages || []).length,
          seasonId: e.seasonId || null,
          seasonEpCount: e.seasonEpCount || 0,
          lastAt: e.lastAt,
        };
      }
    }
    return out;
  }

  stats() {
    const all = Object.values(this.data.bvids);
    return {
      videos: all.length,
      files: all.reduce((n, e) => n + (e.count || e.files.length), 0),
      bytes: this.data.bytes || 0,
      scannedAt: this.data.scannedAt || 0,
    };
  }

  /**
   * 扫描下载目录，把磁盘上已存在的 mp4 补进索引。
   * 用于「索引丢了 / 手动拷进来的文件」也能被认出来。
   * @param {string} root
   * @param {(n:number)=>void} [onProgress]
   */
  async scan(root, onProgress) {
    const found = new Map();
    let files = 0;
    let bytes = 0;

    const walk = async (dir, depth) => {
      if (depth > 6) return;
      let ents;
      try {
        ents = await fsp.readdir(dir, { withFileTypes: true });
      } catch (_) {
        return;
      }
      for (const ent of ents) {
        const p = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name === '.tmp' || ent.name.startsWith('.')) continue;
          await walk(p, depth + 1);
          continue;
        }
        if (!/\.(mp4|mkv|flv|webm)$/i.test(ent.name)) continue;
        const m = ent.name.match(BV_RE);
        if (!m) continue;
        const bvid = m[0];
        let size = 0;
        try { size = (await fsp.stat(p)).size; } catch (_) {}
        files++;
        bytes += size;
        if (!found.has(bvid)) found.set(bvid, []);
        found.get(bvid).push(p);
        if (onProgress && files % 50 === 0) onProgress(files);
      }
    };

    await walk(root, 0);

    // 合并进索引：磁盘为准
    for (const [bvid, list] of found) {
      const ent = this.data.bvids[bvid] || { count: 0, files: [], pages: [], lastAt: 0 };
      if (!Array.isArray(ent.pages)) ent.pages = [];
      for (const f of list) {
        if (!ent.files.includes(f)) ent.files.push(f);
        // 从文件名里恢复分 P 号： "... - P3 标题.mp4"
        const m = path.basename(f).match(/\s-\sP(\d+)\s/);
        if (m) {
          const n = Number(m[1]);
          if (!ent.pages.includes(n)) ent.pages.push(n);
        } else if (!ent.pages.includes(1)) {
          ent.pages.push(1);          // 单 P 视频
        }
      }
      ent.pages.sort((a, b) => a - b);
      ent.count = ent.files.length;
      if (!ent.pageTotal) ent.pageTotal = Math.max(...ent.pages) || ent.count;
      if (!ent.lastAt) ent.lastAt = Date.now();
      this.data.bvids[bvid] = ent;
    }
    // 索引里有、磁盘上已不存在的，剔除
    for (const [bvid, ent] of Object.entries(this.data.bvids)) {
      const alive = ent.files.filter((f) => fs.existsSync(f));
      if (alive.length !== ent.files.length) {
        ent.files = alive;
        ent.count = alive.length;
        if (!ent.count) {
          delete this.data.bvids[bvid];
          continue;
        }
        // 分 P 记录也要跟着收缩
        const keep = new Set([1]);
        for (const f of alive) {
          const m = path.basename(f).match(/\s-\sP(\d+)\s/);
          if (m) keep.add(Number(m[1]));
        }
        ent.pages = (ent.pages || []).filter((n) => keep.has(n));
        if (!ent.pages.length) ent.pages = [1];
      }
    }
    this.data.scannedAt = Date.now();
    this.data.bytes = bytes;
    this.dirty = true;
    this.save();

    return { videos: found.size, files, bytes, scannedAt: this.data.scannedAt };
  }

  /** 清空索引（不删文件） */
  clear() {
    this.data = { bvids: {}, scannedAt: 0, bytes: 0 };
    this.dirty = true;
    this.save();
  }
}

module.exports = { DownloadIndex, BV_RE };
