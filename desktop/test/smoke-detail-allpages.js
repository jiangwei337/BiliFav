(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 不依赖收藏夹接口（那个要走网络+登录），直接构造一条记录再打开详情弹窗。
    // app.js 是普通 script，顶层的 function / const 都在同一个 realm 里，
    // 所以这里能直接拿到 state 和 openFavDetail。
    state.favVideos = [{
      bvid: 'BV1V4DWBSEwG',
      title: 'PCB设计 教学| 立创EDA|stm32F103C8T6最小系统板',
      upper: 'SHOWER电子',
      duration: 9000,
      type: 2,
      cover: '',
    }];
    state.favSeasonMap = {};

    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-fav'));
    await wait(300);

    await openFavDetail(0);
    await wait(1500);

    const body = document.querySelector('#detail-body');
    const head = body.querySelector('.detail-head');
    log('弹窗可见=' + !document.querySelector('#modal-detail').hidden);
    log('头部=' + head.textContent.replace(/\s+/g, ' ').trim());
    log('集行数=' + body.querySelectorAll('.detail-row.d-ep').length);
    log('分P行数=' + body.querySelectorAll('.detail-row.d-sub').length);
    log('子列表数=' + body.querySelectorAll('.d-sub-list').length);

    [...body.querySelectorAll('.d-ep-group')].forEach((g, i) => {
      const epRow = g.querySelector('.detail-row.d-ep');
      const subs = g.querySelectorAll('.detail-row.d-sub');
      const title = epRow.querySelector('.d-title').textContent.slice(0, 30);
      const badge = (epRow.querySelector('.d-ok') || {}).textContent || '无';
      const hasCaret = !!g.querySelector('.d-caret:not(.d-caret-none)');
      log(`  集${i + 1} "${title}" 分P=${subs.length} 徽标=${badge} 可折叠=${hasCaret}`);
      if (subs.length) {
        const names = [...subs].slice(0, 2).map((s) => s.querySelector('.d-title').textContent.slice(0, 20));
        log(`      前两个: ${names.join(' / ')}`);
      }
    });

    // 试试折叠
    const firstEp = body.querySelector('.detail-row.d-ep');
    const firstSub = body.querySelector('.d-sub-list');
    const h1 = firstSub.getBoundingClientRect().height;
    firstEp.click();
    await wait(400);
    const h2 = firstSub.getBoundingClientRect().height;
    log('点集行折叠: 高度 ' + Math.round(h1) + ' → ' + Math.round(h2) + (h2 === 0 ? ' ✓' : ' ✗'));
    firstEp.click();
    await wait(400);
    log('再点展开: 高度 ' + Math.round(firstSub.getBoundingClientRect().height));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
