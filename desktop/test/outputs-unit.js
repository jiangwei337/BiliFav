'use strict';
/**
 * resolveOutputs() 单测：
 *   - 没自定义时完全跟随 DownloadManager 的全局设置
 *   - 有 task.opts 时逐项覆盖，没写的项仍跟随全局
 *   - 只出弹幕时 needVideoFile=false（不能为弹幕下一整段视频）
 *   - 视频永远是无损直通，产物里不再有任何「水印」概念
 */
const assert = require('assert');
const { resolveOutputs } = require('../src/downloader');

const base = {
  wantVideo: true, wantAudio: false, audioFormat: 'm4a',
  wantDanmaku: false, wantXml: false,
};

let pass = 0;
function t(name, taskOpts, expected) {
  const got = resolveOutputs({ opts: taskOpts }, base);
  for (const [k, v] of Object.entries(expected)) {
    assert.deepStrictEqual(got[k], v, `${name}: ${k} 期望 ${JSON.stringify(v)}，实得 ${JSON.stringify(got[k])}`);
  }
  pass++;
  console.log('  ✓ ' + name);
}

console.log('resolveOutputs 测试');
t('无自定义 → 跟随全局', null, {
  wantVideo: true, wantAudio: false, audioFormat: 'm4a',
  wantDanmaku: false, wantXml: false,
  needVideoFile: true, needDanmaku: false,
});

t('{} 空对象也跟随全局', {}, { wantVideo: true, wantAudio: false });

t('只覆盖音频', { wantAudio: true }, {
  wantVideo: true, wantAudio: true, audioFormat: 'm4a',
});

t('只出音频（关视频）', { wantVideo: false, wantAudio: true }, {
  wantVideo: false, wantAudio: true, needVideoFile: false,
});

t('MP3 格式', { wantAudio: true, audioFormat: 'mp3' }, { audioFormat: 'mp3' });
t('非法格式回落 m4a', { wantAudio: true, audioFormat: 'ogg' }, { audioFormat: 'm4a' });

t('只出弹幕 → 不下视频分片', { wantVideo: false, wantDanmaku: true }, {
  wantVideo: false, wantDanmaku: true, needVideoFile: false, needDanmaku: true,
});

t('只出 xml', { wantVideo: false, wantXml: true }, {
  needVideoFile: false, needDanmaku: true,
});

// 水印功能已经整个删掉了：产物里不该再有这个字段
const got = resolveOutputs({}, base);
assert.ok(!('watermark' in got), '不该再有 watermark 字段');
assert.ok(!('applyWatermark' in got), '不该再有 applyWatermark 字段');
pass++;
console.log('  ✓ 产物里没有 watermark / applyWatermark 字段');
console.log(`\n全部通过（${pass} 项）`);
