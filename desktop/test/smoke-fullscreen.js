(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown(); await wait(2500);
    }
    document.querySelector('[data-view="single"]').click();
    await wait(500);
    document.querySelector('#single-input').value = 'BV1tcnn6REjo';
    document.querySelector('#btn-parse').click();
    await wait(6000);
    const card = document.querySelector('#single-card');
    const r = card.getBoundingClientRect();
    log('card高=' + Math.round(r.height) + ' 视口高=' + window.innerHeight + ' 底部=' + Math.round(r.bottom));
    log('底部空隙=' + Math.round(window.innerHeight - r.bottom));
    log('video-card flex=' + getComputedStyle(card).flex);
    const list = document.querySelector('#sc-page-list');
    log('分P面板 hidden=' + document.querySelector('#sc-pages').hidden);
    log('合集框 hidden=' + document.querySelector('#sc-season').hidden);
    log('下整个合集 checked=' + document.querySelector('#sc-season-all').checked);
  } catch (e) { log('ERR ' + (e.stack || e.message)); }
  return 'done';
})()
