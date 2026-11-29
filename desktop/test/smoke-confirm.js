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
    log('合集标签就绪');

    // 勾 3 个：一个视频选集(42P)、一个命名合集、一个普通视频
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const pickRow = (bv) => rows.find((r) => r.textContent.includes(bv));
    const targets = ['BV1zE411q72a', 'BV1tcnn6REjo'];
    for (const bv of targets) {
      const r = pickRow(bv);
      if (!r) { log('没找到 ' + bv); continue; }
      const cb = r.querySelector('input');
      cb.checked = true;
      cb.dispatchEvent(new Event('change'));
    }
    await wait(600);
    log('已选 ' + document.querySelector('#fav-sel-count').textContent);

    // 点「去下载」
    document.querySelector('#btn-fav-go').click();
    await wait(12000);

    log('当前视图=' + (document.querySelector('#view-confirm').classList.contains('active') ? 'confirm' : '其它'));
    log('标题=' + document.querySelector('#cf-title').textContent);
    log('副标题=' + document.querySelector('#cf-sub').textContent);
    log('分组数=' + document.querySelectorAll('.cf-group').length);
    log('总行数=' + document.querySelectorAll('.cf-row').length);
    log('已选=' + document.querySelector('#cf-count').textContent);

    // 每个分组的标题
    [...document.querySelectorAll('.cf-group')].forEach((g, i) => {
      const head = g.querySelector('.cf-group-head');
      log(`  组${i + 1}: ` + head.textContent.replace(/\s+/g, ' ').trim().slice(0, 70)
        + ` | 行数=${g.querySelectorAll('.cf-row').length}`
        + ` | 勾=${g.querySelectorAll('input[data-r]:checked').length}`);
    });
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
