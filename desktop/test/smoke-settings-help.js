(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="settings"]').click();
    await wait(800);
    log('设置页 help 按钮=' + document.querySelectorAll('.card-help').length);
    log('右上角按钮=' + (document.querySelector('#btn-settings-help') ? '有' : '无'));

    // 点「账号」卡片上的 ? -> 应跳到 gs-1
    const btns = [...document.querySelectorAll('.card-help')];
    btns[3].click();
    await wait(1500);
    log('点了账号卡片的 ? → 当前视图=' + [...document.querySelectorAll('.view')].find((v) => v.classList.contains('active')).id);
    log('  gs-1 顶部=' + Math.round(document.querySelector('#gs-1').getBoundingClientRect().top));

    // 回设置页，点右上角按钮 -> gs-7
    document.querySelector('[data-view="settings"]').click();
    await wait(500);
    document.querySelector('#btn-settings-help').click();
    await wait(1600);
    log('点右上角按钮 → 视图=' + [...document.querySelectorAll('.view')].find((v) => v.classList.contains('active')).id);
    log('  gs-7 顶部=' + Math.round(document.querySelector('#gs-7').getBoundingClientRect().top));

    // 回设置页截图
    document.querySelector('[data-view="settings"]').click();
    await wait(600);
  } catch (e) { log('ERR ' + (e.stack || e.message)); }
  return 'done';
})()
