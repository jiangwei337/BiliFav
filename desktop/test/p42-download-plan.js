'use strict';
// 验证 42P 视频从收藏夹下载时的文件规划
const { BiliClient } = require('../src/bili');
const { DownloadManager } = require('../src/downloader');
const path = require('path');
const os = require('os');
const fs = require('fs');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p42-'));
  const c = new BiliClient({ cookiePath: path.join(tmp, 'c.json') });
  await c.importFromBilidown();

  const v = await c.view('BV1zE411q72a');
  console.log(`《${v.title}》`);
  console.log(`分P数: ${v.pages.length}  属于合集: ${v.season ? v.season.title : '否'}`);

  const mgr = new DownloadManager({ client: c, ffmpegPath: 'ffmpeg', maxQn: 16 });
  const OUT = path.join(tmp, 'OUT');

  console.log('\n从收藏夹「硬件」下载这个视频，会生成：');
  let n = 0;
  for (const p of v.pages) {
    const plan = mgr.planPath({
      bvid: v.bvid, title: v.title, upper: v.upper,
      outDir: OUT, folder: '硬件',
      collection: '', kind: 'fav',
      page: p.page, part: p.part,
    });
    n++;
    if (n <= 3 || n >= v.pages.length) {
      console.log('  ' + plan.dir.replace(tmp, '<保存>') + '\\' + path.basename(plan.mp4));
    } else if (n === 4) {
      console.log(`  ...（中间省略 ${v.pages.length - 4} 个）`);
    }
  }
  console.log(`\n合计 ${n} 个文件，全部在同一个子文件夹里`);
})();
