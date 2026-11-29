'use strict';
/**
 * build-portable.js —— 生成免安装绿色版
 *
 * 做法：把 node_modules/electron/dist 复制一份，改名成 BiliFav.exe，
 *       再把自己的代码塞进 resources/app，就是标准的便携版 Electron 应用。
 *
 * 只产出一个版本 ..\BiliFav\。
 *
 * （以前出过两个版本：带水印的发布版 + 无水印的自用版。
 *   后来「叠加水印」这个功能整个删掉了 —— 那个右下角小电视图标
 *   其实是 B站网页播放器暂停时才出现的 UI，不该进成片。所以现在只有一个版本。）
 *
 * 用法：
 *   node build-portable.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');
const APP_NAME = 'BiliFav';
const OUT_NAME = 'BiliFav';
const DESC = 'B站视频 / 收藏夹 / 合集批量下载器';

function rmrf(p) {
  if (!fs.existsSync(p)) return;
  try {
    fs.rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 400 });
  } catch (e) {
    // 某些文件（如 default_app.asar）可能被杀软/索引占用，
    // 这里只警告不中断：后面的 copyDir 会直接覆盖同名文件。
    console.warn(`清理 ${path.basename(p)} 时部分文件被占用，将直接覆盖：${e.message.split('\n')[0]}`);
  }
}

function copyDir(src, dest, filter) {
  // 源目录不存在就跳过：bin/ 里的 ffmpeg 不进仓库（58MB），
  // 干净克隆下来是没有 desktop/bin 的，不该因此构建失败。
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (filter && !filter(s, ent)) continue;
    if (ent.isDirectory()) copyDir(s, d, filter);
    else {
      try {
        fs.copyFileSync(s, d);
      } catch (e) {
        // 目标被占用：先删再拷，仍失败就跳过（多数是被杀软锁住的旧文件）
        try { fs.unlinkSync(d); } catch (_) {}
        try { fs.copyFileSync(s, d); } catch (_) {
          console.warn(`跳过 ${path.relative(dest, d)}（${e.code || e.message}）`);
        }
      }
    }
  }
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('找不到 electron/dist，请先 npm install');
    process.exit(1);
  }

  // ffmpeg 不进仓库（58MB）。缺了不阻止构建，但要明确告诉用户产物里没有它。
  const hasFfmpeg = fs.existsSync(path.join(ROOT, 'bin', 'ffmpeg.exe'));
  if (!hasFfmpeg) {
    console.warn('\n⚠ desktop/bin/ffmpeg.exe 不存在。');
    console.warn('  打出来的包将不含 ffmpeg，用户机器上也没有的话就无法合并 mp4。');
    console.warn('  要带上它，把任意 ffmpeg.exe 放到 desktop/bin/ 再重新构建。\n');
  }

  buildPortable();
}

function buildPortable() {
  const OUT = path.join(ROOT, '..', OUT_NAME);

  console.log(`\n=== 构建 → ${OUT} ===`);
  console.log('清理输出目录…');
  rmrf(OUT);
  fs.mkdirSync(OUT, { recursive: true });

  console.log('复制 Electron 运行时…');
  copyDir(DIST, OUT, (src, ent) => {
    // 去掉调试符号等大文件
    if (ent.isFile() && /\.(pdb|map)$/i.test(ent.name)) return false;
    return true;
  });

  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8').replace(/^\uFEFF/, '')
  );

  // 改主程序名
  const exeSrc = path.join(OUT, 'electron.exe');
  const exeDst = path.join(OUT, `${APP_NAME}.exe`);
  if (fs.existsSync(exeSrc)) fs.renameSync(exeSrc, exeDst);

  // 换 exe 图标与版本信息（rcedit 是可选依赖，没有就跳过）
  try {
    const ico = path.join(ROOT, 'assets', 'icon.ico');
    const rceditExe = path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
    if (fs.existsSync(rceditExe) && fs.existsSync(ico)) {
      console.log('写入 exe 图标与版本信息…');
      const { execFileSync } = require('child_process');
      execFileSync(rceditExe, [
        exeDst,
        '--set-icon', ico,
        '--set-file-version', pkg.version + '.0',
        '--set-product-version', pkg.version + '.0',
        '--set-version-string', 'ProductName', APP_NAME,
        '--set-version-string', 'FileDescription', DESC,
        '--set-version-string', 'CompanyName', 'BiliFav',
        '--set-version-string', 'LegalCopyright', 'MIT',
      ], { stdio: 'ignore' });
    }
  } catch (e) {
    console.warn('跳过图标替换：' + e.message);
  }

  // 应用代码目录
  const appDir = path.join(OUT, 'resources', 'app');
  fs.mkdirSync(appDir, { recursive: true });
  copyDir(path.join(ROOT, 'src'), path.join(appDir, 'src'));
  copyDir(path.join(ROOT, 'renderer'), path.join(appDir, 'renderer'));
  copyDir(path.join(ROOT, 'assets'), path.join(appDir, 'assets'));
  copyDir(path.join(ROOT, 'bin'), path.join(appDir, 'bin'));

  const outPkg = {
    name: 'bilifav',
    productName: APP_NAME,
    version: pkg.version,
    description: DESC,
    main: 'src/main.js',
    author: pkg.author,
    license: pkg.license,
  };
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify(outPkg, null, 2), 'utf8');

  // 同时把图标留在外面，方便手动替换
  fs.writeFileSync(
    path.join(OUT, '启动说明.txt'),
    [
      'BiliFav —— B站视频 / 收藏夹 / 合集 批量下载器（免安装版）',
      '',
      '1. 双击 BiliFav.exe 启动。',
      '',
      '2. 首次使用先登录：',
      '   左侧「设置」→ 点「登录 B 站」，在弹出的官方页面扫码或输密码。',
      '   （电脑上装了 Bilidown 且已登录，也可以点「从 Bilidown 导入登录态」省去扫码。）',
      '',
      '3. 单视频：粘贴链接 / BV 号 / av 号 → 解析 → 选清晰度 → 开始下载。',
      '   多 P 视频会列出所有分 P，可勾选。',
      '   属于合集（系列）的视频会显示「合集」区块，点「展开选集」可整部下或只挑几集。',
      '',
      '4. 收藏夹批量：左侧选收藏夹 → 勾选视频 → 去下载 → 确认页勾集 → 开始下载。',
      '',
      '5. 下载队列：实时进度、速度；可暂停 / 继续 / 重试失败 / 取消 / 清空。',
      '   点任务行可直接打开文件所在文件夹。',
      '',
      '6. 下载内容（设置页「下载内容」卡片）可选：',
      '   视频 mp4 / 另存音频 m4a 或 mp3 / 另存弹幕 ass / 另存弹幕 xml。',
      '   视频一律无损直通，画面里只有 UP 主自己烧进去的水印。',
      '',
      '关于版权：',
      '  本软件只提供视频解析，不提供任何资源上传、存储到服务器的功能。',
      '  解析到的内容版权归原作者所有，仅可用于学习交流，未经授权禁止其他用途。',
      '  软件免费纯净，禁止以任何付费方式分发。',
      '  因使用本软件产生的版权问题，软件作者概不负责。',
      '',
      '数据位置：%APPDATA%\\BiliFav',
      '  ├── cookies.json   ← 你的登录态，别外传',
      '  └── config.json    ← 保存目录、并发数等设置',
      '整个文件夹删掉即可完全重置。',
      '',
      '默认下载目录：%USERPROFILE%\\Downloads\\BiliFav',
      '',
      '更详细的说明见同目录的「使用说明.md」。',
      '',
    ].join('\r\n'),
    'utf8'
  );

  // 顺便把 README 和截图也带进产物
  try {
    const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
    fs.writeFileSync(
      path.join(OUT, '使用说明.md'),
      readme.replace(/\(docs\/([^)]+)\)/g, '(docs-$1)'),
      'utf8'
    );
    for (const shot of ['season.png', 'guide.png', 'notice.png', 'detail-allpages.png']) {
      const src = path.join(ROOT, 'docs', shot);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, 'docs-' + shot));
    }
  } catch (e) {
    console.warn('跳过附带说明文档：' + e.message);
  }

  // 统计体积
  let total = 0;
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else total += fs.statSync(p).size;
    }
  })(OUT);

  console.log(`完成：${OUT}`);
  console.log(`体积：${(total / 1024 / 1024).toFixed(1)} MB`);
  console.log(`启动：${path.join(OUT, APP_NAME + '.exe')}`);
}

main();
