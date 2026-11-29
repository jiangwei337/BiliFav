'use strict';
// 纯 Node 环境下验证核心模块（不启动 Electron）
const path = require('path');
const os = require('os');
const fs = require('fs');
const { BiliClient } = require('../src/bili');
const { DownloadManager } = require('../src/downloader');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bilifav-test-'));
  const client = new BiliClient({
    cookiePath: path.join(tmp, 'cookies.json'),
    log: (m, l) => console.log(`[${l || 'info'}] ${m}`),
  });

  console.log('--- 1) 从 Bilidown 导入登录态 ---');
  const info = await client.importFromBilidown();
  console.log('登录成功:', info.uname, 'mid=', info.mid, 'vip=', info.vip);

  console.log('\n--- 2) 收藏夹列表 ---');
  const folders = await client.favFolders(info.mid);
  console.log('收藏夹数量:', folders.length);
  console.log('前 5 个:', folders.slice(0, 5).map((f) => `${f.title}(${f.count})`).join(' | '));

  console.log('\n--- 3) 读取一个收藏夹的前 3 条 ---');
  const target = folders.find((f) => f.title === '嵌入式入门课') || folders[0];
  const page1 = await client.favItems(target.id, 1, 20);
  console.log(`「${target.title}」总数=${page1.total} 本页=${page1.list.length} hasMore=${page1.hasMore}`);
  console.log(page1.list.slice(0, 3).map((v) => `  ${v.bvid} ${v.title.slice(0, 24)}`).join('\n'));

  console.log('\n--- 4) 解析视频 + 播放地址 ---');
  const v = await client.view(page1.list[0].bvid);
  console.log('标题:', v.title, '分P数:', v.pages.length);
  const pu = await client.playurl(v.bvid, v.pages[0].cid, 80);
  const picked = BiliClient.pickStreams(pu.video, pu.audio, 80);
  console.log(`流数 视频=${pu.video.length} 音频=${pu.audio.length}`);
  console.log(`选中 ${picked.video.id} ${picked.video.height}p ${picked.video.codecs} 音频=${picked.audio?.id}`);
  console.log('URL 前缀:', String(picked.video.baseUrl).slice(0, 80));

  console.log('\n--- 5) 下载一个小视频并合并 ---');
  const ffmpeg = 'D:\\APP\\bilidown\\resources\\bin\\ffmpeg.exe';
  const outDir = path.join(tmp, 'out');
  const mgr = new DownloadManager({
    client, ffmpegPath: ffmpeg, concurrency: 1, maxQn: 32,
  });
  mgr.on('log', (m, l) => console.log(`  [${l || 'info'}] ${m}`));
  let last = 0;
  mgr.on('task-update', (t) => {
    if (Date.now() - last > 900 || t.status === 'done') {
      last = Date.now();
      console.log(`  task#${t.id} ${t.status} ${t.percent}% ${t.size}/${t.total}`);
    }
  });

  // 找一个最短的视频
  const shortOne = page1.list.reduce((a, b) => (a.duration <= b.duration ? a : b));
  const sv = await client.view(shortOne.bvid);
  mgr.addTask({
    bvid: sv.bvid, title: sv.title, cover: sv.cover,
    duration: sv.pages[0].duration, cid: sv.pages[0].cid,
    outDir,
  });

  await new Promise((resolve) => {
    const t = setInterval(() => {
      const s = mgr.stats();
      if (s.total && s.done + s.failed + s.skipped + s.canceled >= s.total) {
        clearInterval(t);
        resolve();
      }
    }, 500);
    setTimeout(() => { clearInterval(t); resolve(); }, 180000);
  });

  const files = fs.readdirSync(outDir).filter((f) => f.endsWith('.mp4'));
  console.log('\n输出文件:', files);
  for (const f of files) {
    const p = path.join(outDir, f);
    console.log('  ', f, (fs.statSync(p).size / 1024 / 1024).toFixed(2) + 'MB');
  }
  console.log('\n临时目录:', tmp);
})().catch((e) => {
  console.error('测试失败:', e);
  process.exit(1);
});
