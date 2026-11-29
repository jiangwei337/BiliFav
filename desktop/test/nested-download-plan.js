'use strict';
// 用真实数据验证「大合集里每集又是多P」的完整下载规划
const { BiliClient } = require('../src/bili');
const { DownloadManager } = require('../src/downloader');
const path = require('path');
const os = require('os');
const fs = require('fs');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nest3-'));
  const c = new BiliClient({ cookiePath: path.join(tmp, 'c.json') });
  await c.importFromBilidown();

  const s = await c.seasonEpisodes('BV1hjLw6PEoP');
  console.log(`合集《${s.title}》  声明 ${s.epCount} 集  分区数 ${s.sectionCount}`);
  s.episodes.forEach((e) => {
    console.log(`  #${e.epIndex} ${e.bvid} pages=${e.pageCount} | ${e.title.slice(0, 30)}`);
  });

  const mgr = new DownloadManager({ client: c, ffmpegPath: 'ffmpeg', maxQn: 16 });
  const OUT = path.join(tmp, 'OUT');
  console.log('\n模拟「连合集一起下」会生成的文件（前 12 个）：');
  let n = 0;
  for (const e of s.episodes) {
    const pages = e.pages || [{ cid: e.cid, duration: e.duration, page: 0, part: '' }];
    for (const p of pages) {
      const t = {
        bvid: e.bvid, title: e.title, upper: s.upper || 'SHOWER电子',
        outDir: OUT, folder: '硬件',
        collection: s.title,
        epIndex: e.epIndex,
        sectionTitle: e.section,
        sectionTotal: s.sectionCount,
        sectionEpIndex: e.sectionEpIndex,
        page: pages.length > 1 ? p.page : 0,
        part: pages.length > 1 ? p.part : '',
        kind: 'fav',
      };
      const plan = mgr.planPath(t);
      n++;
      if (n <= 12) {
        console.log('  ' + plan.dir.replace(tmp, '<保存>') + '\\' + path.basename(plan.mp4).slice(0, 62));
      }
    }
  }
  console.log(`\n总计会生成 ${n} 个 mp4（${s.epCount} 集 × 各自的分 P）`);
})();
