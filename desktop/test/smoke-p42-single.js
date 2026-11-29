(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="single"]').click();
    await wait(700);
    document.querySelector('#single-input').value = 'BV1zE411q72a';
    document.querySelector('#btn-parse').click();
    await wait(6000);

    log('hint=' + document.querySelector('#single-hint').textContent);
    log('seasonHidden=' + document.querySelector('#sc-season').hidden);
    log('pageCount=' + document.querySelector('#sc-page-count').textContent);
    log('rows=' + document.querySelectorAll('#sc-page-list .page-row').length);
    log('checked=' + document.querySelectorAll('#sc-page-list input:checked').length);

    // 滚动到分P列表中间，好截图
    const list = document.querySelector('#sc-page-list');
    list.scrollTop = 0;
    const card = document.querySelector('#single-card');
    card.scrollIntoView({ block: 'start' });
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
