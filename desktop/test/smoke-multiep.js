(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    // 用户的例子：合集 2 集，每集各 9P / 8P
    document.querySelector('[data-view="single"]').click();
    await wait(600);
    document.querySelector('#single-input').value = 'BV1V4DWBSEwG';
    document.querySelector('#btn-parse').click();
    await wait(7000);

    log('标题=' + document.querySelector('#sc-title').textContent.slice(0, 30));
    log('合集=' + document.querySelector('#sc-season-title').textContent);
    log('合集统计=' + document.querySelector('#sc-season-count').textContent);
    log('选集行数=' + document.querySelectorAll('#sc-season-list .season-ep').length);

    // 初始：只勾第1集 → 分P面板应只有 9 行
    log('--- 初始（只勾第1集）---');
    log('分P面板 hidden=' + document.querySelector('#sc-pages').hidden);
    log('分P计数=' + document.querySelector('#sc-page-count').textContent);
    log('分P提示=' + (document.querySelector('#sc-page-hint') || {}).textContent);
    log('分组标题=' + [...document.querySelectorAll('#sc-page-list .pg-group')].map((e) => e.textContent.trim().slice(0, 40)).join(' | '));
    log('行数=' + document.querySelectorAll('#sc-page-list .page-row').length);

    // 勾上第2集
    document.querySelector('#btn-season-expand').click();
    await wait(500);
    const eps = [...document.querySelectorAll('#sc-season-list input')];
    log('选集 checkbox 数=' + eps.length);
    eps[1].checked = true; eps[1].dispatchEvent(new Event('change'));
    await wait(1200);

    log('--- 勾上第2集后 ---');
    log('分P计数=' + document.querySelector('#sc-page-count').textContent);
    log('分P提示=' + (document.querySelector('#sc-page-hint') || {}).textContent);
    const gs = [...document.querySelectorAll('#sc-page-list .pg-group')];
    log('分组数=' + gs.length);
    gs.forEach((g) => log('   组: ' + g.textContent.replace(/\s+/g, ' ').trim()));
    log('总行数=' + document.querySelectorAll('#sc-page-list .page-row').length);
    log('已勾选行=' + document.querySelectorAll('#sc-page-list input:checked').length);

    // 取消第2集，应回到 9 行
    eps[1].checked = false; eps[1].dispatchEvent(new Event('change'));
    await wait(1000);
    log('--- 取消第2集 ---');
    log('分P计数=' + document.querySelector('#sc-page-count').textContent);
    log('行数=' + document.querySelectorAll('#sc-page-list .page-row').length);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
