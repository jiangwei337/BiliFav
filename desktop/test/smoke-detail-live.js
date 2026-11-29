(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="fav"]').click();

    // 等收藏夹列表真的出来
    for (let i = 0; i < 40; i++) {
      await wait(500);
      if (document.querySelectorAll('.fav-folder').length > 2) break;
    }
    const names = [...document.querySelectorAll('.fav-folder')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
    log('收藏夹数=' + names.length);
    log('列表=' + names.slice(0, 6).join(' | '));

    const pick = [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes('硬件'));
    if (!pick) { log('✗ 没找到硬件'); return 'done'; }
    pick.click();

    // 等视频列表 + 合集标签
    for (let i = 0; i < 120; i++) {
      await wait(1000);
      if (document.querySelectorAll('#fav-videos .fav-video').length > 3) break;
    }
    log('视频数=' + document.querySelectorAll('#fav-videos .fav-video').length);

    for (let i = 0; i < 60; i++) {
      await wait(1000);
      if (document.querySelectorAll('.fv-tag.season').length > 0) break;
    }
    log('合集标签数=' + document.querySelectorAll('.fv-tag.season').length);

    const row = [...document.querySelectorAll('#fav-videos .fav-video')]
      .find((r) => r.textContent.includes('BV1V4DWBSEwG'));
    if (!row) { log('✗ 列表里没有 BV1V4DWBSEwG'); return 'done'; }
    row.querySelector('.fv-detail').click();
    await wait(6000);

    const body = document.querySelector('#detail-body');
    log('弹窗可见=' + !document.querySelector('#modal-detail').hidden);
    log('集行=' + body.querySelectorAll('.detail-row.d-ep').length
      + ' 分P行=' + body.querySelectorAll('.detail-row.d-sub').length);
    [...body.querySelectorAll('.d-ep-group')].forEach((g, i) => {
      const t = g.querySelector('.d-title').textContent.slice(0, 22);
      log(`  集${i + 1} "${t}" P=${g.querySelectorAll('.detail-row.d-sub').length}`);
    });
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
