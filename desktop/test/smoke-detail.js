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

    // 找到带「查看」按钮的行有多少
    const btns = [...document.querySelectorAll('.fv-detail')];
    log('查看按钮数=' + btns.length);

    // 找 42P 那行点开
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const target = rows.find((r) => r.textContent.includes('BV1zE411q72a'));
    if (!target) { log('没找到 42P 行'); return 'x'; }
    const btn = target.querySelector('.fv-detail');
    log('目标行有查看按钮: ' + !!btn);
    btn.click();
    await wait(5000);

    log('弹窗显示=' + !document.querySelector('#modal-detail').hidden);
    log('弹窗标题=' + document.querySelector('#detail-title').textContent.slice(0, 40));
    log('弹窗副标题=' + document.querySelector('#detail-sub').textContent);
    const head = document.querySelector('.detail-head');
    log('头部: ' + (head ? head.textContent.replace(/\s+/g, ' ').trim() : '无'));
    log('行数=' + document.querySelectorAll('#detail-body .detail-row').length);
    const first3 = [...document.querySelectorAll('#detail-body .detail-row')].slice(0, 3).map((r) => r.textContent.replace(/\s+/g, ' ').trim());
    first3.forEach((t) => log('  ' + t));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
