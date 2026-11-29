(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="settings"]').click();
    await wait(900);

    const grid = document.querySelector('.settings-grid');
    const gs = getComputedStyle(grid);
    log('grid columns=' + gs.gridTemplateColumns);
    log('viewport=' + window.innerWidth + 'x' + window.innerHeight);

    [...document.querySelectorAll('.card')].forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const h3 = c.querySelector('h3');
      log(`card${i} "${h3 ? h3.textContent : '?'}" w=${Math.round(r.width)} h=${Math.round(r.height)} x=${Math.round(r.left)} y=${Math.round(r.top)}`);
    });

    // 「下载内容」卡片里每个控件的可见尺寸
    const ids = ['#set-want-video', '#set-want-audio', '#set-want-danmaku', '#set-want-xml'];
    for (const s of ids) {
      const el = document.querySelector(s);
      const lab = el.closest('label');
      const cb = el.getBoundingClientRect();
      log(`  ${s} checkbox=${Math.round(cb.width)}x${Math.round(cb.height)} label_w=${Math.round(lab.getBoundingClientRect().width)}`);
    }
    const big = [...document.querySelectorAll('.oc-line')].map((e) => Math.round(e.getBoundingClientRect().height));
    log('oc-line 行高=' + JSON.stringify(big));

    log('页面总高=' + document.querySelector('#view-settings').getBoundingClientRect().height
      + '  main 可视高=' + window.innerHeight);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
