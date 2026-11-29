'use strict';
// 验证新的目录规划与「已下载索引」逻辑（不联网）
const path = require('path');
const os = require('os');
const fs = require('fs');
const { DownloadManager, groupFolderName } = require('../src/downloader');
const { DownloadIndex } = require('../src/downloads');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-'));

const mgr = new DownloadManager({
  client: {},
  ffmpegPath: 'ffmpeg',
  concurrency: 1,
  maxQn: 16,
});

const OUT = path.join(tmp, 'OUT');
const cases = [
  { label: '① 单视频', t: { bvid: 'BV1Bb7QzKE8S', title: '破记录作品，双臂魔方机器人', upper: '某某UP', outDir: OUT, kind: 'single' } },
  { label: '② 收藏夹·单个视频', t: { bvid: 'BV1Bb7QzKE8S', title: '破记录作品，双臂魔方机器人', upper: '某某UP', outDir: OUT, folder: '嵌入式入门课', kind: 'fav' } },
  { label: '③ 收藏夹·合集里的某一集', t: { bvid: 'BV135Kh6dERa', title: '第二讲：Coding Agent', upper: '清华科协', outDir: OUT, folder: '嵌入式入门课', collection: '2026 暑期技能培训', epIndex: 2, kind: 'fav' } },
  { label: '④ 直接下整个合集', t: { bvid: 'BV135Kh6dERa', title: '第二讲：Coding Agent', upper: '清华科协', outDir: OUT, collection: '2026 暑期技能培训', epIndex: 2, kind: 'season' } },
  { label: '⑤ 多P视频', t: { bvid: 'BV1At421h7Ui', title: '零基础入门PCB设计', upper: 'Expert电子实验室', outDir: OUT, folder: '嵌入式入门课', page: 3, part: 'PCB技术发展历程', kind: 'fav' } },
  {
    label: '⑥ 大合集套小合集（分区）',
    t: {
      bvid: 'BV1hjLw6PEoP', title: 'PCB焊接教学', upper: 'SHOWER电子', outDir: OUT, folder: '硬件',
      collection: 'PCB快速入门和PCB调试焊接', sectionTitle: 'PCB焊接', sectionTotal: 2,
      sectionEpIndex: 2, epIndex: 4, kind: 'fav',
    },
  },
];

console.log('=== 目录与文件名规划 ===\n');
for (const c of cases) {
  const p = mgr.planPath(c.t);
  console.log(c.label);
  console.log('   目录: ' + p.dir.replace(tmp, '<保存目录>'));
  // planPath 现在直接给各产物的完整路径（mp4/m4a/mp3/ass/xml），没有统一的 .file
  console.log('   文件: ' + path.basename(p.mp4));
  console.log();
}

console.log('=== groupFolderName 边界 ===');
const g = [
  ['PPT从入门到精通', '某某设计师'],
  ['【教程】PCB设计', 'Expert电子实验室'],
  ['同一个名字', '同一个名字'],       // 作者已包含在标题里
  ['', '某UP'],                        // 没标题
  ['超长'.repeat(50), 'UP'],           // 超长截断
];
for (const [title, upper] of g) {
  console.log(`  title=${JSON.stringify(title.slice(0, 20))} upper=${upper}  ->  ${groupFolderName(upper, title)}`);
}

console.log('\n=== 已下载索引 ===\n');
const idxFile = path.join(tmp, 'downloads.json');
const idx = new DownloadIndex({ file: idxFile });
const fakeFile = path.join(OUT, '嵌入式入门课', '某某UP - 破记录作品', 'BV1Bb7QzKE8S 破记录作品.mp4');
fs.mkdirSync(path.dirname(fakeFile), { recursive: true });
fs.writeFileSync(fakeFile, Buffer.alloc(2048));

idx.record('BV1Bb7QzKE8S', fakeFile, { title: '破记录作品', upper: '某某UP' });
console.log('记录一次后:', JSON.stringify(idx.query(['BV1Bb7QzKE8S', 'BV1xxx']), null, 0));

// 重复记录同一文件，不应重复计数
idx.record('BV1Bb7QzKE8S', fakeFile, {});
console.log('重复记录后 count:', idx.get('BV1Bb7QzKE8S').count);

// 换个目录再下一份，应该 count=2
const fake2 = path.join(OUT, '另一处', 'BV1Bb7QzKE8S x.mp4');
fs.mkdirSync(path.dirname(fake2), { recursive: true });
fs.writeFileSync(fake2, Buffer.alloc(1024));
idx.record('BV1Bb7QzKE8S', fake2, {});
console.log('第二份后 count:', idx.get('BV1Bb7QzKE8S').count);

// 删除文件后扫描，应自动剔除
fs.unlinkSync(fake2);
console.log('\n扫描目录…');
idx.scan(OUT).then((r) => {
  console.log('扫描结果:', JSON.stringify(r));
  console.log('扫描后 count:', (idx.get('BV1Bb7QzKE8S') || {}).count);
  console.log('索引文件存在:', fs.existsSync(idxFile));
  console.log('\n重新加载索引…');
  const idx2 = new DownloadIndex({ file: idxFile });
  console.log('持久化正常:', JSON.stringify(idx2.stats()));
  console.log('\n临时目录:', tmp);
});
