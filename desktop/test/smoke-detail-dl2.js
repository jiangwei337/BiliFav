(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="fav"]').click();
    await wait(4500);
    const pick = [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes('硬件'));
    pick.click();
    await wait(2500);
    for (let i = 0; i < 90; i++) {
      await wait(1000);
      if (document.querySelectorAll('.fv-tag.season').length > 0) break;
    }
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const t42 = rows.find((r) => r.textContent.includes('BV1zE411q72a'));
    t42.querySelector('.fv-detail').click();
    await wait(7000);

    // 滚到 P1 附近
    const body = document.querySelector('#detail-body');
    body.scrollTop = 0;
    await wait(500);

    log('头部徽标: ' + (document.querySelector('.detail-head .d-sum') || {}).textContent);
    log('已下载行数: ' + document.querySelectorAll('#detail-body .detail-row.d-done').length);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
