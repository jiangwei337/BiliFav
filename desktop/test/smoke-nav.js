(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    // 单视频页仍然独立可用
    document.querySelector('[data-view="single"]').click();
    await wait(700);
    document.querySelector('#single-input').value = 'BV1tcnn6REjo';
    document.querySelector('#btn-parse').click();
    await wait(6000);

    log('单视频页 card hidden=' + document.querySelector('#single-card').hidden);
    log('合集框 hidden=' + document.querySelector('#sc-season').hidden);
    log('合集约集数=' + document.querySelector('#sc-season-count').textContent);
    log('开始下载按钮存在=' + !!document.querySelector('#btn-sc-download'));

    // 收藏夹页只剩一个「去下载」
    document.querySelector('[data-view="fav"]').click();
    await wait(1200);
    const go = document.querySelector('#btn-fav-go');
    log('去下载按钮=' + (go ? go.textContent.trim() : '无'));
    log('旧的 btn-fav-download 存在=' + !!document.querySelector('#btn-fav-download'));
    log('旧的 btn-fav-season-all 存在=' + !!document.querySelector('#btn-fav-season-all'));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
