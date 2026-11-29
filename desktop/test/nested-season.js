'use strict';
// 校验嵌套合集（大合集含多个小合集）+ 多P 的识别
const { BiliClient } = require('../src/bili');
const path = require('path');
const os = require('os');
const fs = require('fs');

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nest2-'));
  const c = new BiliClient({ cookiePath: path.join(tmp, 'c.json') });
  await c.importFromBilidown();

  const cases = ['BV1hjLw6PEoP', 'BV1V4DWBSEwG', 'BV1ckXDBGEsL'];
  const map = await c.seasonMap(cases);

  console.log('=== seasonMap（含分区信息）===');
  for (const bv of cases) {
    const m = map[bv];
    if (!m) { console.log(bv, '-> 不属于合集'); continue; }
    console.log(`${bv}`);
    console.log(`   大合集: ${m.seasonTitle}`);
    console.log(`   分区  : [${m.sectionIndex}/${m.sectionTotal}] "${m.sectionTitle}"`);
    console.log(`   位置  : 全集第 ${m.epIndex}/${m.epCount}，本分区第 ${m.sectionEpIndex}/${m.sectionEpCount}`);
    console.log(`   该集分P数: ${m.pageCount}`);
  }

  console.log('\n=== seasonEpisodes（展开整个合集）===');
  const s = await c.seasonEpisodes('BV1hjLw6PEoP');
  console.log(`${s.title} | 声明 ${s.epCount} 集 | 分区数 ${s.sectionCount} | 实取 ${s.episodes.length}`);
  s.episodes.forEach((e) => {
    console.log(`   #${e.epIndex} [分区${e.sectionIndex}: ${e.section} 第${e.sectionEpIndex}/${e.sectionEpCount}] ${e.bvid} pages=${e.pageCount} ${e.title.slice(0, 28)}`);
  });
})();
