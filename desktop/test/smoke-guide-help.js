(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 先到设置页，逐个点卡片上的「?」看是否落到对应小节
    document.querySelector('[data-view="settings"]').click();
    await wait(900);
    const helps = [...document.querySelectorAll('.card-help')];
    log('设置页 ? 按钮=' + helps.length + ' 个 → ' + helps.map((b) => b.dataset.help).join(','));

    for (const b of helps) {
      const target = b.dataset.help;
      b.click();
      await wait(1100);
      const el = document.getElementById(target);
      const nav = document.querySelector('.guide-nav');
      const ok = el && el.getBoundingClientRect().top >= nav.getBoundingClientRect().bottom - 4;
      const r = el ? el.getBoundingClientRect() : null;
      log(`  ? ${target} → 可见顶部=${r ? Math.round(r.top) : '?'} 导航底=${Math.round(nav.getBoundingClientRect().bottom)} ${ok ? '✓' : '✗'}`);
      // 回到设置页继续下一个
      document.querySelector('[data-view="settings"]').click();
      await wait(400);
    }

    // 右上角总按钮
    document.getElementById('btn-settings-help').click();
    await wait(1100);
    const g7 = document.getElementById('gs-7');
    log('总按钮 → gs-7 top=' + Math.round(g7.getBoundingClientRect().top));

    // 回到引导页顶，截个图
    document.querySelector('[data-view="guide"]').click();
    await wait(700);
    document.querySelector('.main').scrollTop = 0;
    await wait(500);
    log('已回到顶部 scrollTop=' + document.querySelector('.main').scrollTop);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
