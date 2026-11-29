'use strict';
/**
 * downloader.js —— 下载引擎
 *  · 负责：分配任务、流式下载 DASH 分片、调 ffmpeg 合并、断点续传、并发控制
 *  · 与 UI 解耦，通过事件回调上报进度
 */

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');

const QN_NAME = {
  127: '8K', 126: '杜比视界', 125: 'HDR', 120: '4K', 116: '1080P60',
  112: '1080P+', 80: '1080P', 74: '720P60', 64: '720P',
  32: '480P', 16: '360P', 6: '240P',
};

function sanitize(name, maxlen = 90) {
  let s = String(name || '')
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (s.length > maxlen) s = s.slice(0, maxlen).replace(/[.\s]+$/, '');
  return s || 'untitled';
}

/**
 * 拼「作者 - 标题」这类分组文件夹名。
 * 用于收藏夹里每个视频/每个合集各自一个子文件夹。
 */
function groupFolderName(upper, title, maxlen = 60) {
  const t = String(title || '').trim() ? sanitize(title, maxlen) : '';
  const u = upper ? sanitize(upper, 24) : '';
  if (!t) return u || 'untitled';
  if (!u) return t;
  // 作者名已经在标题里出现就不重复
  if (t.includes(u)) return t;
  return sanitize(`${u} - ${t}`, maxlen);
}


function humanSize(n) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let x = Number(n) || 0;
  while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; }
  return (i === 0 ? Math.round(x) : x.toFixed(1)) + u[i];
}

/**
 * 流式下载单个文件，支持 .part 断点续传
 * @param {object} ctx { client, signal }
 */
async function downloadFile(ctx, url, dest, referer, onProgress) {
  const { client } = ctx;
  const part = dest + '.part';
  let have = 0;
  try { have = (await fsp.stat(part)).size; } catch (_) {}

  const headers = client.headers({ Referer: referer });
  if (have > 0) headers.Range = `bytes=${have}-`;

  const res = await fetch(url, { headers, signal: ctx.signal });
  if (res.status === 416) {
    await fsp.rename(part, dest);
    return;
  }
  if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);

  let start = have;
  if (have > 0 && res.status !== 206) start = 0; // 服务端不支持续传
  const total = Number(res.headers.get('content-length') || 0) + start;

  const fh = await fsp.open(part, start > 0 ? 'a' : 'w');
  let got = start;
  try {
    for await (const chunk of res.body) {
      await fh.write(chunk);
      got += chunk.length;
      if (onProgress) onProgress(got, total);
    }
  } finally {
    await fh.close();
  }
  await fsp.rename(part, dest);
}

/**
 * 调 ffmpeg 无损封装（可选：只出音频）
 *
 * 视频默认走 `-c copy` 直通，不重新编码 —— 快、无损、文件小。
 *
 * 曾经这里有个「叠加 B站水印」的分支（右下角小电视图标），已经删掉了：
 * 那个图标是 B站网页播放器暂停时才出现的界面元素，本来就不属于成片。
 * 下载出来的视频里只会保留 UP 主自己烧在画面里的水印（通常在右上角）。
 */
function mergeWithFfmpeg(ffmpegPath, videoPath, audioPath, outPath, signal, opts = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-hide_banner', '-loglevel', 'error', '-y'];

    // ---- 只出音频 ----
    if (opts.audioOnly) {
      if (!audioPath) return reject(new Error('这条视频没有音频流'));
      args.push('-i', audioPath);
      if (opts.audioFormat === 'mp3') {
        args.push('-c:a', 'libmp3lame', '-q:a', '2');
      } else {
        args.push('-c:a', 'copy');     // m4a 直接搬 AAC，不重新编码
      }
      args.push('-vn', outPath);
      run();
      return;
    }

    args.push('-i', videoPath);
    if (audioPath) args.push('-i', audioPath);

    // 视频 + 音频无损直通（不重新编码）
    args.push('-c', 'copy', '-map', '0:v:0');
    if (audioPath) args.push('-map', '1:a:0');

    args.push('-movflags', '+faststart', outPath);

    function run() {
      const p = spawn(ffmpegPath, args, { windowsHide: true, signal });
      let err = '';
      p.stderr.on('data', (d) => { err += d.toString(); });
      p.on('error', (e) => reject(e));
      p.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error('ffmpeg 处理失败：' + (err.trim().slice(0, 300) || 'exit ' + code)));
      });
    }

    run();
  });
}

// ---------------------------------------------------------------- 弹幕

/** 弹幕 XML -> ASS 字幕（可在 PotPlayer / VLC / 剪映 里直接叠加）*/
function danmakuToAss(items, width, height) {
  const fs = Math.max(18, Math.round(height / 26));       // 字号随分辨率走
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const ts = (sec) => {
    const s = Math.max(0, sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const ss = Math.floor(s % 60);
    const cs = Math.round((s - Math.floor(s)) * 100);
    return `${h}:${pad(m)}:${pad(ss)}.${pad(cs)}`;
  };
  // B站颜色是十进制 RGB，ASS 要 &HBBGGRR&
  const colorOf = (dec) => {
    const n = Number(dec) || 16777215;
    return '&H' + [(n % 256), (Math.floor(n / 256) % 256), Math.floor(n / 65536) % 256]
      .map((x) => pad(x.toString(16).toUpperCase())).join('') + '&';
  };
  const esc = (t) => String(t)
    .replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')')
    .replace(/\r?\n/g, '\\N');

  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: DM,Microsoft YaHei,${fs},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,1,7,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const lines = [];
  // 同屏轨道分配，避免全挤在一行
  let tracks = 0;
  const trackFreeAt = [];
  const nextTrack = (from) => {
    for (let i = 0; i < trackFreeAt.length; i++) {
      if (trackFreeAt[i] <= from) return i;
    }
    trackFreeAt.push(0);
    return trackFreeAt.length - 1;
  };

  for (const d of items) {
    const t = d.time;
    const txt = esc(d.text);
    const col = colorOf(d.color);
    const tags = `\\c${col}`;

    if (d.mode === 4) {
      // 底部
      lines.push(`Dialogue: 0,${ts(t)},${ts(t + 4)},DM,,0,0,0,,{\\an2\\pos(${Math.round(width / 2)},${height - fs * 2})${tags}}${txt}`);
      continue;
    }
    if (d.mode === 5) {
      // 顶部
      const tr = nextTrack(t);
      const y = fs + tr * (fs + 6);
      if (y > height * 0.6) continue;   // 超出上半屏就丢，别糊满屏
      lines.push(`Dialogue: 0,${ts(t)},${ts(t + 4)},DM,,0,0,0,,{\\an8\\pos(${Math.round(width / 2)},${y})${tags}}${txt}`);
      continue;
    }
    // 滚动
    const estW = Math.max(40, d.text.length * fs * 0.62);
    const dur = 9;
    const tr = nextTrack(t);
    const y = fs + tr * (fs + 6);
    if (y > height - fs * 2) continue;
    lines.push(
      `Dialogue: 0,${ts(t)},${ts(t + dur)},DM,,0,0,0,,` +
      `{\\an7\\move(${width + 10},${y},${-Math.round(estW) - 10},${y})${tags}}${txt}`
    );
    trackFreeAt[tr] = t + dur;
  }

  return head + lines.join('\n') + '\n';
}

/** 解析 B站弹幕 XML */
function parseDanmakuXml(xml) {
  const out = [];
  const re = /<d\s+p="([^"]*)"[^>]*>([\s\S]*?)<\/d>/g;
  let m;
  while ((m = re.exec(xml))) {
    const f = m[1].split(',');
    const text = m[2]
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
    out.push({
      time: Number(f[0]) || 0,
      mode: Number(f[1]) || 1,
      size: Number(f[2]) || 25,
      color: Number(f[3]) || 16777215,
      text,
    });
  }
  return out;
}

/**
 * 解析一个任务最终要下什么。
 * 「自定义下载」给出的 task.opts 优先，缺项才回落到 DownloadManager 上的全局设置。
 * 抽成纯函数是为了能单测（不联网、不碰磁盘）。
 */
function resolveOutputs(task, mgr) {
  const o = (task && task.opts) || {};
  const pick = (k, def) => (k in o ? o[k] : def);
  const wantVideo = !!pick('wantVideo', mgr.wantVideo);
  const wantAudio = !!pick('wantAudio', mgr.wantAudio);
  const audioFormat = pick('audioFormat', mgr.audioFormat) === 'mp3' ? 'mp3' : 'm4a';
  const wantDanmaku = !!pick('wantDanmaku', mgr.wantDanmaku);
  const wantXml = !!pick('wantXml', mgr.wantXml);
  return {
    wantVideo, wantAudio, audioFormat, wantDanmaku, wantXml,
    // 分片下载需求
    needVideoFile: wantVideo,
    needDanmaku: wantDanmaku || wantXml,
  };
}

/**
 * 下载管理器
 * 事件：
 *   'task-update' (task)   任务状态/进度变化
 *   'log'         (msg, level)
 *   'queue-done'  ()
 */
class DownloadManager extends EventEmitter {
  constructor(opts) {
    super();
    this.client = opts.client;
    this.ffmpegPath = opts.ffmpegPath;
    this.concurrency = opts.concurrency || 2;
    this.maxQn = opts.maxQn || 80;
    this.overwrite = !!opts.overwrite;
    this.maxPages = opts.maxPages || 0;
    this.index = opts.index || null;        // DownloadIndex，用于标记已下载
    this.groupByVideo = opts.groupByVideo !== false; // 每个视频/合集建子文件夹

    // ---- 输出选项 ----
    this.wantVideo = opts.wantVideo !== false;     // 是否出视频
    this.wantAudio = !!opts.wantAudio;             // 是否另存音频
    this.audioFormat = opts.audioFormat || 'm4a';  // m4a | mp3
    this.wantDanmaku = !!opts.wantDanmaku;         // 是否存弹幕 .ass
    this.wantXml = !!opts.wantXml;                 // 是否存原始弹幕 .xml

    this.tasks = new Map();     // id -> task
    this.queue = [];            // 等待中的 task id
    this.running = new Set();
    this.seq = 0;
    this.paused = false;
    this.abort = new AbortController();
    this.stopped = false;
  }

  // ---------------- 任务管理 ----------------

  addTask(t) {
    const id = ++this.seq;
    const task = {
      id,
      bvid: t.bvid,
      title: t.title,
      cover: t.cover,
      duration: t.duration,
      upper: t.upper || '',
      part: t.part || '',        // 多 P 时是分 P 标题
      page: t.page || 0,
      cid: t.cid,
      outDir: t.outDir,
      folder: t.folder || '',    // 收藏夹名
      collection: t.collection || '', // 合集名
      epIndex: t.epIndex || 0,   // 在合集里的序号，用于文件名排序
      sectionTitle: t.sectionTitle || '',   // 大合集里的小合集（分区）
      sectionTotal: t.sectionTotal || 0,
      sectionEpIndex: t.sectionEpIndex || 0,
      pageTotal: t.pageTotal || 0,          // 这条视频一共几个分 P
      kind: t.kind || 'single',  // single | fav | season
      // 这一条任务专属的输出开关（来自确认页「自定义下载」）。
      // 为空就跟随 DownloadManager 上的全局设置。
      opts: t.opts || null,
      status: 'queued',          // queued downloading merging done skipped failed canceled
      percent: 0,
      speed: 0,
      size: 0,
      total: 0,
      file: '',
      error: '',
      qn: 0,
      height: 0,
    };
    this.tasks.set(id, task);
    this.queue.push(id);
    this.emit('task-update', task);
    this._pump();
    return id;
  }

  /**
   * 计算任务最终的目录与文件名
   *
   * 规则（三级）：
   *   单视频          <out>                                    BV号 标题.mp4
   *   收藏夹里的视频   <out>\<收藏夹>\<作者 - 标题>\            BV号 标题.mp4
   *   收藏夹里的合集   <out>\<收藏夹>\<作者 - 合集名>\          01 BV号 标题.mp4
   *   直接下整个合集   <out>\<作者 - 合集名>\                  01 BV号 标题.mp4
   */
  planPath(task) {
    const parts = [task.outDir];

    if (task.folder) parts.push(sanitize(task.folder));

    // 收藏夹批量 / 合集批量：每个视频或合集单独一个子文件夹
    // （设置里可以关掉，关掉后直接平铺在收藏夹目录下）
    const wantGroup = this.groupByVideo && (
      task.collection || task.kind === 'fav' || task.kind === 'season'
    );

    let groupName = '';
    if (wantGroup) {
      if (task.collection) {
        groupName = groupFolderName(task.upper, task.collection);
        // 大合集里还有小合集（分区）时，再套一层「分区名」，
        // 避免不同分区的同名集数混在一起
        if (task.sectionTitle && task.sectionTotal > 1) {
          groupName = path.join(groupName, sanitize(task.sectionTitle));
        }
      } else {
        groupName = groupFolderName(task.upper, task.title);
      }
    }

    if (groupName) parts.push(groupName);

    let stem = sanitize(`${task.bvid} ${task.title}`);
    if (task.page) stem = `${stem} - P${task.page} ${sanitize(task.part || '')}`;
    // 分区内序号 > 全局序号 > 无
    const no = task.sectionEpIndex || task.epIndex;
    if (no) stem = `${String(no).padStart(2, '0')} ${stem}`;

    return {
      dir: path.join(...parts),
      stem,
      mp4: path.join(...parts, `${stem}.mp4`),
      m4a: path.join(...parts, `${stem}.m4a`),
      mp3: path.join(...parts, `${stem}.mp3`),
      ass: path.join(...parts, `${stem}.ass`),
      xml: path.join(...parts, `${stem}.xml`),
    };
  }

  /** 从收藏夹批量建任务（自动展开多 P） */
  async addFavTasks(items, outDir, opts = {}) {
    const created = [];
    for (const it of items) {
      if (this.stopped) break;
      try {
        const v = await this.client.view(it.bvid);
        const multi = v.pages.length > 1;
        const pages = this.maxPages ? v.pages.slice(0, this.maxPages) : v.pages;
        for (const p of pages) {
          created.push(
            this.addTask({
              bvid: v.bvid,
              title: v.title,
              cover: v.cover,
              duration: p.duration,
              cid: p.cid,
              page: multi ? p.page : 0,
              part: multi ? p.part : '',
              outDir,
              folder: opts.folder,
            })
          );
        }
      } catch (e) {
        this.emit('log', `解析 ${it.bvid} 失败：${e.message}`, 'error');
      }
    }
    return created;
  }

  setConcurrency(n) {
    this.concurrency = Math.max(1, Math.min(8, n | 0 || 1));
    this._pump();
  }

  pause() { this.paused = true; }

  resume() { this.paused = false; this._pump(); }

  async stopAll() {
    this.stopped = true;
    this.abort.abort();
    this.queue = [];
    for (const t of this.tasks.values()) {
      if (t.status === 'queued') {
        t.status = 'canceled';
        this.emit('task-update', t);
      }
    }
  }

  clearFinished() {
    for (const [id, t] of this.tasks) {
      if (['done', 'skipped', 'failed', 'canceled'].includes(t.status)) {
        this.tasks.delete(id);
      }
    }
    this.emit('queue-done');
  }

  retryFailed() {
    this.stopped = false;
    this.abort = new AbortController();
    for (const t of this.tasks.values()) {
      if (t.status === 'failed') {
        t.status = 'queued';
        t.error = '';
        t.percent = 0;
        this.queue.push(t.id);
        this.emit('task-update', t);
      }
    }
    this._pump();
  }

  stats() {
    const all = [...this.tasks.values()];
    const by = (s) => all.filter((t) => t.status === s).length;
    return {
      total: all.length,
      queued: by('queued'),
      downloading: by('downloading'),
      merging: by('merging'),
      done: by('done'),
      skipped: by('skipped'),
      failed: by('failed'),
      canceled: by('canceled'),
      bytes: all.reduce((a, t) => a + (t.size || 0), 0),
      speed: all.reduce((a, t) => a + (t.status === 'downloading' ? t.speed : 0), 0),
    };
  }

  // ---------------- 调度 ----------------

  _pump() {
    if (this.paused || this.stopped) return;
    while (this.running.size < this.concurrency && this.queue.length) {
      const id = this.queue.shift();
      const task = this.tasks.get(id);
      if (!task || task.status !== 'queued') continue;
      this.running.add(id);
      this._run(task)
        .catch((e) => {
          if (this.stopped || e.name === 'AbortError') {
            task.status = 'canceled';
          } else {
            task.status = 'failed';
            task.error = e.message || String(e);
            this.emit('log', `失败 ${task.bvid}：${task.error}`, 'error');
          }
          this.emit('task-update', task);
        })
        .finally(() => {
          this.running.delete(id);
          if (!this.running.size && !this.queue.length) this.emit('queue-done');
          this._pump();
        });
    }
    if (!this.running.size && !this.queue.length) this.emit('queue-done');
  }

  async _run(task) {
    const plan = this.planPath(task);
    const outdir = plan.dir;
    const outFile = plan.mp4;
    await fsp.mkdir(outdir, { recursive: true });

    // 任务级选项优先（「自定义下载」只作用于这一批）
    const cfg = resolveOutputs(task, this);
    const { wantVideo: doVideo, wantAudio: doAudio, audioFormat,
      wantDanmaku: doAss, wantXml: doXml } = cfg;

    // 判重文件：视频 > 音频 > 弹幕
    const primaryFile = doVideo ? outFile
      : (doAudio ? (audioFormat === 'mp3' ? plan.mp3 : plan.m4a)
        : (doAss ? plan.ass : plan.xml));

    if (!this.overwrite) {
      try {
        const st = await fsp.stat(primaryFile);
        if (st.size > 1024) {
          task.status = 'skipped';
          task.percent = 100;
          task.file = primaryFile;
          task.size = st.size;
          this.emit('task-update', task);
          // 跳过也算"已下载"，写进索引
          if (this.index) {
            this.index.record(task.bvid, primaryFile, {
              title: task.title, upper: task.upper, group: task.collection || task.folder,
              page: task.page || 1, pageTotal: task.pageTotal || 0,
              seasonId: task.seasonId, seasonEpCount: task.seasonEpCount, seasonTitle: task.seasonTitle,
            });
            this.emit('index-changed', { bvid: task.bvid });
          }
          return;
        }
      } catch (_) {}
    }

    task.status = 'downloading';
    task.percent = 0;
    task.speed = 0;
    this.emit('task-update', task);

    const referer = `https://www.bilibili.com/video/${task.bvid}`;
    const { video, audio } = await this.client.playurl(task.bvid, task.cid, this.maxQn);
    const picked = require('./bili').BiliClient.pickStreams(video, audio, this.maxQn);
    if (!picked.video && doVideo) throw new Error('没有可用的视频流');
    if (!picked.audio && (doAudio || doVideo)) {
      throw new Error(doVideo ? '这条视频没有音频流，无法合成 mp4' : '这条视频没有音频流');
    }

    if (picked.video) {
      task.qn = picked.video.id;
      task.height = picked.video.height;
    }

    // 只出弹幕时，分片一个都不用下
    const needVideoFile = doVideo;
    const needAudioFile = !!picked.audio && (doVideo || doAudio);

    const tmpdir = path.join(outdir, '.tmp');
    await fsp.mkdir(tmpdir, { recursive: true });
    const vpath = needVideoFile ? path.join(tmpdir, `${task.bvid}_${task.cid}_v.m4s`) : null;
    const apath = needAudioFile ? path.join(tmpdir, `${task.bvid}_${task.cid}_a.m4s`) : null;

    const ctx = { client: this.client, signal: this.abort.signal };

    let lastTick = Date.now();
    let lastBytes = 0;
    let vTotal = 0;
    let vSize = 0;
    const hasAudio = !!apath;

    if (vpath && picked.video) {
      await downloadFile(ctx, picked.video.baseUrl, vpath, referer, (got, total) => {
        const now = Date.now();
        if (now - lastTick > 400) {
          task.speed = Math.round(((got - lastBytes) * 1000) / (now - lastTick));
          lastBytes = got;
          lastTick = now;
        }
        vSize = got;
        vTotal = total || vTotal;
        task.size = got;
        task.total = vTotal;
        // 有音频时视频占 0~80%，音频占 80~99%
        task.percent = hasAudio
          ? (vTotal ? Math.min(80, Math.round((got / vTotal) * 80)) : 0)
          : (vTotal ? Math.min(99, Math.round((got / vTotal) * 99)) : 0);
        this.emit('task-update', task);
      });
    }

    let aSize = 0;
    let aTotal = 0;
    if (apath) {
      await downloadFile(ctx, picked.audio.baseUrl, apath, referer, (got, total) => {
        const now = Date.now();
        if (now - lastTick > 400) {
          task.speed = Math.round(((got - lastBytes) * 1000) / (now - lastTick));
          lastBytes = got;
          lastTick = now;
        }
        aSize = got;
        aTotal = total || aTotal;
        task.size = vSize + got;
        task.total = vTotal + aTotal;
        task.percent = aTotal
          ? (needVideoFile ? 80 + Math.min(19, Math.round((got / aTotal) * 19)) : Math.min(99, Math.round((got / aTotal) * 99)))
          : 80;
        this.emit('task-update', task);
      });
    }
    task.size = vSize + aSize;
    task.total = vTotal + aTotal || task.size;

    task.status = 'merging';
    task.percent = 99;
    this.emit('task-update', task);

    // ---- 视频（无损直通，不重新编码、不叠加任何东西）----
    if (doVideo) {
      await mergeWithFfmpeg(this.ffmpegPath, vpath, apath, outFile, this.abort.signal, {});
    }

    // ---- 音频 ----
    if (doAudio && apath) {
      const aOut = audioFormat === 'mp3' ? plan.mp3 : plan.m4a;
      await mergeWithFfmpeg(this.ffmpegPath, null, apath, aOut, this.abort.signal, {
        audioOnly: true,
        audioFormat,
      });
    }

    // ---- 弹幕 ----
    if (doAss || doXml) {
      try {
        const xml = await this.client.danmakuXml(task.cid);
        if (xml) {
          if (doXml) await fsp.writeFile(plan.xml, xml, 'utf8');
          if (doAss) {
            const items = parseDanmakuXml(xml);
            const w = picked.video ? picked.video.width : 1920;
            const h = picked.video ? picked.video.height : 1080;
            await fsp.writeFile(plan.ass, danmakuToAss(items, w, h), 'utf8');
          }
        }
      } catch (e) {
        this.emit('log', `${task.bvid} 弹幕获取失败：${e.message}`, 'warn');
      }
    }

    if (vpath) await fsp.unlink(vpath).catch(() => {});
    if (apath) await fsp.unlink(apath).catch(() => {});
    try { await fsp.rmdir(tmpdir); } catch (_) {}

    const st = await fsp.stat(primaryFile);
    task.file = primaryFile;
    task.size = st.size;
    task.total = st.size;
    task.percent = 100;
    task.status = 'done';
    task.speed = 0;
    this.emit('task-update', task);

    // 写入「已下载」索引
    if (this.index) {
      this.index.record(task.bvid, primaryFile, {
        title: task.title, upper: task.upper, group: task.collection || task.folder,
        page: task.page || 1, pageTotal: task.pageTotal || 0,
        seasonId: task.seasonId, seasonEpCount: task.seasonEpCount, seasonTitle: task.seasonTitle,
      });
      this.emit('index-changed', {
        bvid: task.bvid,
        seasonId: task.seasonId || null,
        seasonDownloaded: task.seasonId ? this.index.seasonDownloaded(task.seasonId) : 0,
      });
    }
    const extra = [];
    if (doAudio) extra.push(audioFormat === 'mp3' ? 'MP3' : 'M4A');
    if (doAss) extra.push('弹幕');
    this.emit('log',
      `完成 ${path.basename(primaryFile)}  [${QN_NAME[task.qn] || task.qn} ${task.height}p]` +
      (extra.length ? ' + ' + extra.join(' + ') : ''), 'ok');
  }
}

module.exports = {
  DownloadManager, mergeWithFfmpeg, sanitize, groupFolderName, humanSize, QN_NAME,
  parseDanmakuXml, danmakuToAss, resolveOutputs,
};
