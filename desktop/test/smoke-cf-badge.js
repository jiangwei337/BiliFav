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
    const cb = t42.querySelector('input');
    cb.checked = true; cb.dispatchEvent(new Event('change'));
    await wait(500);

    document.querySelector('#btn-fav-go').click();
    await wait(12000);
    log('进入确认页');

    const heads = [...document.querySelectorAll('.cf-group-head')];
    heads.forEach((h, i) => {
      log(`组${i + 1}头部: ` + h.textContent.replace(/\s+/g, ' ').trim().slice(0, 90));
    });

    const allRows = [...document.querySelectorAll('.cf-row')];
    const doneRows = allRows.filter((r) => r.classList.contains('cf-done'));
    log('总行=' + allRows.length + ' 已下载行=' + doneRows.length);
    doneRows.slice(0, 8).forEach((r) => log('  [已下载] ' + r.textContent.replace(/\s+/g, ' ').trim()));
    log('底部统计: ' + document.querySelector('#cf-count').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
