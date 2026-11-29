(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="guide"]').click();
    await wait(700);
    // 定位到「设置详解」，检查 sticky 目录是否还压在上面
    document.querySelector('.gn-item[data-goto="gs-7"]').click();
    await wait(1400);
    const nav = document.querySelector('.guide-nav').getBoundingClientRect();
    log('导航条 top=' + Math.round(nav.top) + ' 可见=' + (nav.top >= 0 && nav.top < 120));
    const s7 = document.querySelector('#gs-7').getBoundingClientRect();
    log('设置段 top=' + Math.round(s7.top) + '（应 ≈ 62，没被导航盖住）');
    log('设置段里的对照表行数=' + document.querySelectorAll('#gs-7 .sr-row').length);
    // 每张卡片的小标题
    [...document.querySelectorAll('#gs-7 .gs-sub')].forEach((p, i) => {
      log(`  ${i + 1}: ${p.textContent.replace(/\s+/g, ' ').trim()}`);
    });
    // 检查有没有横向溢出
    log('横向溢出=' + (document.querySelector('.main').scrollWidth > document.querySelector('.main').clientWidth));
  } catch (e) { log('ERR ' + (e.stack || e.message)); }
  return 'done';
})()
