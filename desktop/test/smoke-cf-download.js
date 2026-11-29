(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    await window.api.setConfig({
      outDir: 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_cf',
      maxQn: 16, maxPages: 0, groupByVideo: true,
    });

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

    document.querySelector('#fav-outdir').value = 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_cf';
    document.querySelector('#btn-fav-go').click();
    await wait(12000);
    log('进入确认页, 分组=' + document.querySelectorAll('.cf-group').length);

    // 取消组内全选，只勾 P12（4:47 那个，最省流量）
    const g0 = document.querySelectorAll('.cf-group')[0];
    const all = g0.querySelector('input[data-gall]');
    all.checked = false; all.dispatchEvent(new Event('change'));
    await wait(600);
    log('取消全选后已选=' + document.querySelector('#cf-count').textContent);

    const g0rows = [...g0.querySelectorAll('input[data-r]')];
    log('组内行数=' + g0rows.length);
    // 找 P12
    let target = null;
    g0rows.forEach((c) => {
      const row = c.closest('.cf-row');
      if (row && row.textContent.trim().startsWith('P12')) target = c;
    });
    log('找到 P12: ' + !!target);
    target.checked = true; target.dispatchEvent(new Event('change'));
    await wait(600);
    log('勾选 P12 后=' + document.querySelector('#cf-count').textContent);

    // 设为 360P 再下
    const q = document.querySelector('#cf-quality');
    q.value = '16'; q.dispatchEvent(new Event('change'));
    document.querySelector('#cf-outdir').value = 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_cf';

    document.querySelector('#btn-cf-download').click();
    await wait(3000);
    log('队列=' + document.querySelector('#queue-summary').textContent);

    for (let i = 0; i < 180; i++) {
      await wait(1000);
      const tasks = [...document.querySelectorAll('.task')];
      const done = tasks.filter((t) => t.className.includes('done')).length;
      const bad = tasks.filter((t) => /failed|skipped/.test(t.className)).length;
      if (tasks.length && done + bad >= tasks.length) { log('完成 ok=' + done + ' bad=' + bad); break; }
      if (i % 20 === 0) log('tick ' + document.querySelector('#queue-summary').textContent);
    }
    const titles = [...document.querySelectorAll('.t-title')].map((e) => e.textContent.trim());
    titles.forEach((t) => log('任务: ' + t));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
