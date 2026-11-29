(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="guide"]').click();
    await wait(1000);
    const g = document.querySelector('.guide');
    log('引导页高=' + Math.round(g.getBoundingClientRect().height) + ' 视口=' + window.innerHeight);
    log('导航高度=' + getComputedStyle(document.documentElement).getPropertyValue('--gnav-h'));
    const items = [...document.querySelectorAll('.gn-item')];
    log('导航项=' + items.length + ' → ' + items.map((b) => b.dataset.goto).join(','));
    for (const s of document.querySelectorAll('.guide-step, .guide-tips')) {
      const h3 = s.querySelector('h3');
      log('  ' + s.id + ' "' + (h3 ? h3.textContent.replace(/\s+/g, ' ').trim().slice(0, 30) : '?') + '" h=' + Math.round(s.getBoundingClientRect().height));
    }

    // 验证每个导航项都能找到目标
    const missing = items.map((b) => b.dataset.goto).filter((id) => !document.getElementById(id));
    log('找不到的目标=' + (missing.length ? missing.join(',') : '（无）'));

    // 验证二级锚点
    const anchors = ['gs-7-dl', 'gs-7-out', 'gs-7-index', 'gs-7-account', 'gs-7-env'];
    log('二级锚点=' + anchors.map((a) => a + (document.getElementById(a) ? '✓' : '✗')).join(' '));

    // 点最后一个导航项，看会不会被 sticky 导航挡住
    items[items.length - 1].click();
    await wait(1400);
    const tgt = document.getElementById('gs-11');
    const nav = document.querySelector('.guide-nav');
    const tr = tgt.getBoundingClientRect();
    const nr = nav.getBoundingClientRect();
    log('跳到 gs-11 后：标题 top=' + Math.round(tr.top) + ' 导航 bottom=' + Math.round(nr.bottom)
      + ' → ' + (tr.top >= nr.bottom - 2 ? '✓ 没被挡' : '✗ 被挡了'));
    log('scrollTop=' + Math.round(document.querySelector('.main').scrollTop));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
