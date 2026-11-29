(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('#single-input').value = 'BV1CFK26nErF';
    document.querySelector('#btn-parse').click();
    await wait(7000);

    log('title=' + document.querySelector('#sc-title').textContent.slice(0, 26));
    const box = document.querySelector('#sc-season');
    log('seasonHidden=' + box.hidden);
    log('seasonTitle=' + document.querySelector('#sc-season-title').textContent);
    log('seasonCount=' + document.querySelector('#sc-season-count').textContent);
    log('defaultChecked=' + document.querySelectorAll('#sc-season-list input:checked').length);
    log('totalEps=' + document.querySelectorAll('#sc-season-list input').length);

    // 展开 + 全选
    document.querySelector('#btn-season-expand').click();
    await wait(700);
    const all = document.querySelector('#sc-season-all');
    all.checked = true;
    all.dispatchEvent(new Event('change'));
    await wait(900);
    log('afterSelectAll checked=' + document.querySelectorAll('#sc-season-list input:checked').length);
    log('expandLabel=' + document.querySelector('#btn-season-expand').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
