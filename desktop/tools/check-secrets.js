'use strict';
/**
 * check-secrets.js —— 发布前自检：扫描整个仓库有没有把登录态/隐私一起打包
 *
 * 用法：node check-secrets.js
 * 退出码 0 = 干净，1 = 发现敏感内容
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'BiliFav', 'BiliFav-portable']);
const SKIP_EXT = new Set(['.exe', '.dll', '.pak', '.bin', '.dat', '.ttf', '.woff', '.ico', '.png', '.jpg', '.mp4', '.webp', '.m4s']);

// 高置信度的敏感特征
const RULES = [
  { name: 'SESSDATA 实值', re: /SESSDATA\s*[=:]\s*["']?[0-9a-f]{6,}%2C/, why: 'B 站登录 Cookie' },
  { name: 'bili_jct 实值', re: /bili_jct\s*[=:]\s*["']?[0-9a-f]{32}/, why: 'B 站 CSRF token' },
  { name: 'DedeUserID 实值', re: /DedeUserID\s*[=:]\s*["']?\d{10,}/, why: 'B 站 UID' },
  { name: 'cookie JSON 文件', re: /^(cookies|config)\.json$/i, isFilename: true, why: '可能是本机登录态' },
  { name: '私钥', re: /-----BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY-----/, why: '私钥泄露' },
  { name: 'GitHub token', re: /gh[pousr]_[A-Za-z0-9]{36,}/, why: 'GitHub 令牌' },
];

// 白名单：源码里正常出现的字段名
const ALLOW = [
  /return jar\.SESSDATA \? jar : null/,
  /\['SESSDATA', 'bili_jct', 'DedeUserID'/,
  /includes\(k\)/,
  /if \(jar\.SESSDATA/,
  /jar\.SESSDATA && jar\.DedeUserID/,
  /from cookies where host_key/i,
];

let issues = 0;
let scanned = 0;

function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    const rel = path.relative(ROOT, p);

    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walk(p);
      continue;
    }
    if (SKIP_EXT.has(path.extname(ent.name).toLowerCase())) continue;

    // 文件名规则
    for (const r of RULES) {
      if (r.isFilename && r.re.test(ent.name) && !rel.includes('test')) {
        console.log(`  [警告] ${rel} —— ${r.why}（${r.name}）`);
        issues++;
      }
    }

    let text;
    try {
      const st = fs.statSync(p);
      if (st.size > 3 * 1024 * 1024) continue;   // 跳过超大文件
      text = fs.readFileSync(p, 'utf8');
    } catch (_) {
      continue;
    }
    scanned++;

    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (ALLOW.some((a) => a.test(line))) return;
      for (const r of RULES) {
        if (r.isFilename) continue;
        if (r.re.test(line)) {
          console.log(`  [敏感] ${rel}:${i + 1} —— ${r.why}`);
          console.log(`         ${line.trim().slice(0, 110)}`);
          issues++;
        }
      }
    });
  }
}

console.log('扫描仓库中的敏感信息…\n');
walk(ROOT);

console.log(`\n已扫描 ${scanned} 个文本文件。`);
if (issues === 0) {
  console.log('通过：没有发现登录态、令牌或密钥。可以安全发布。');
  process.exit(0);
} else {
  console.log(`发现 ${issues} 处问题，请处理后再发布。`);
  process.exit(1);
}
