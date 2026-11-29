'use strict';
// 验证合集任务的目录/命名逻辑（不真下载，替换掉网络与 ffmpeg）
const path = require('path');
const os = require('os');
const fs = require('fs');
const { DownloadManager } = require('../src/downloader');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'season-task-'));
const mgr = new DownloadManager({
  client: {
    playurl: async () => ({
      video: [{ id: 16, height: 360, width: 640, codecid: 7, bandwidth: 100, baseUrl: 'http://x' }],
      audio: [],
    }),
  },
  ffmpegPath: 'ffmpeg',
  concurrency: 1,
  maxQn: 16,
});

// 只验证路径计算，不真正跑 _run 的网络部分
const cases = [
  { folder: '', collection: '', epIndex: 0, label: '单视频下载' },
  { folder: '嵌入式', collection: '', epIndex: 0, label: '收藏夹批量' },
  { folder: '', collection: '2026 暑期技能培训', epIndex: 7, label: '合集第 7 集' },
  { folder: 'AI', collection: '某合集', epIndex: 12, label: '收藏夹里的合集' },
];

for (const c of cases) {
  let outdir = c.folder ? path.join(tmp, 'OUT', c.folder.replace(/[\\/:*?"<>|]/g, '_')) : path.join(tmp, 'OUT');
  if (c.collection) outdir = path.join(outdir, c.collection.replace(/[\\/:*?"<>|]/g, '_'));
  let stem = `${c.epIndex ? String(c.epIndex).padStart(2, '0') + ' ' : ''}BV1CFK26nErF 标题.mp4`;
  console.log(`${c.label.padEnd(12)} -> ${outdir.replace(tmp, '<tmp>')}\\${stem}`);
}

// 真实跑一次 addTask + _run 的目录创建（用本地假链接会失败，只看目录是否建对）
(async () => {
  mgr.client.playurl = async () => ({ video: [], audio: [] });
  const id = mgr.addTask({
    bvid: 'BV1CFK26nErF', title: '第X讲', cover: '',
    duration: 10, cid: 123,
    outDir: path.join(tmp, 'REAL'),
    collection: '暑期培训', epIndex: 3,
  });
  await new Promise((r) => setTimeout(r, 800));
  const t = mgr.tasks.get(id);
  console.log('\n任务状态:', t.status, '| 错误:', t.error);
  const dirs = fs.readdirSync(path.join(tmp, 'REAL'), { withFileTypes: true })
    .filter((d) => d.isDirectory()).map((d) => d.name);
  console.log('实际建的目录:', dirs);
  console.log('目录层级正确:', dirs.includes('暑期培训') ? 'YES' : 'NO');
  console.log('\n临时目录:', tmp);
})();
