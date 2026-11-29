'use strict';
/**
 * 端到端：一个真实视频 + 「自定义下载」四种组合
 *   1) 视频 + M4A + 弹幕           （全都要）
 *   2) 只要音频（MP3）
 *   3) 只要弹幕（不下视频分片，验证 needVideoFile=false 真的没下）
 *   4) 只要视频（走 -c copy 直通，最快）
 *
 * 用 360P 省流量。跑完打印每个组合产出了哪些文件、大小、耗时。
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { BiliClient } = require('../src/bili');
const { DownloadManager } = require('../src/downloader');

const FFMPEG = process.env.FFMPEG || 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\BiliFav\\resources\\app\\bin\\ffmpeg.exe';
const BV = process.env.BV || 'BV1tcnn6REjo';
const COOKIES = path.join(process.env.APPDATA || '', 'BiliFav', 'cookies.json');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-custom-'));

function* walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

async function runCase(label, opts, expectExts) {
  const out = path.join(TMP, label.replace(/[^\w]+/g, '_'));
  fs.mkdirSync(out, { recursive: true });
  const client = new BiliClient({ cookiePath: COOKIES });
  // 全局设置故意全关，全部靠 task.opts 覆盖 —— 这样才能验证「自定义」真的生效
  const mgr = new DownloadManager({
    client,
    ffmpegPath: FFMPEG,
    concurrency: 1,
    maxQn: 16,
    wantVideo: false,
    wantAudio: false,
    wantDanmaku: false,
    wantXml: false,
  });
  mgr.on('log', (m, l) => { if (l === 'error' || l === 'warn') console.log(`    [${l}] ${m}`); });

  const v = await client.view(BV);
  const t0 = Date.now();
  mgr.addTask({
    bvid: v.bvid, title: v.title, cover: v.cover,
    duration: v.pages[0].duration, cid: v.pages[0].cid,
    outDir: out,
    opts,
  });

  await new Promise((resolve) => {
    const iv = setInterval(() => {
      const s = mgr.stats();
      if (s.total && s.done + s.failed + s.skipped + s.canceled >= s.total) { clearInterval(iv); resolve(); }
    }, 400);
    setTimeout(() => { clearInterval(iv); resolve(); }, 300000);
  });

  const files = [...walk(out)];
  const exts = files.map((f) => path.extname(f).toLowerCase()).sort();
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const st = mgr.stats();
  const size = files.reduce((a, f) => a + fs.statSync(f).size, 0);

  const missing = expectExts.filter((e) => !exts.includes(e));
  const extra = exts.filter((e) => !expectExts.includes(e));
  const ok = st.failed === 0 && !missing.length && !extra.length;
  console.log(`${ok ? '✓' : '✗'} ${label}  ${secs}s  ${(size / 1024 / 1024).toFixed(2)}MB  files=[${exts.join(' ')}]`);
  if (missing.length) console.log(`    缺少: ${missing.join(', ')}`);
  if (extra.length) console.log(`    多余: ${extra.join(', ')}`);
  if (st.failed) console.log(`    失败任务: ${st.failed}`);
  return ok;
}

(async () => {
  console.log('输出目录：' + TMP);
  console.log('ffmpeg  ：' + FFMPEG + ' ' + (fs.existsSync(FFMPEG) ? '存在' : '缺失'));
  console.log('Cookie  ：' + COOKIES + ' ' + (fs.existsSync(COOKIES) ? '存在' : '缺失'));
  console.log('');

  const results = [];
  results.push(await runCase('全都要-视频+M4A+弹幕',
    { wantVideo: true, wantAudio: true, audioFormat: 'm4a', wantDanmaku: true },
    ['.mp4', '.m4a', '.ass']));

  results.push(await runCase('只要MP3音频',
    { wantVideo: false, wantAudio: true, audioFormat: 'mp3' },
    ['.mp3']));

  results.push(await runCase('只要弹幕ASS',
    { wantVideo: false, wantDanmaku: true },
    ['.ass']));

  results.push(await runCase('只要视频',
    { wantVideo: true },
    ['.mp4']));

  console.log(`\n结果：${results.filter(Boolean).length}/${results.length} 通过`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
