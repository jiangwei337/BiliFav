(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 保证已登录
    if (document.querySelector('#user-name').textContent === '未登录') {
      const r = await window.api.importBilidown();
      log('import=' + r.ok);
      await wait(3000);
      await window.api.setConfig({ maxPages: 1 });   // 多P只下第一P，省流量
      location.reload();
      return 'reloaded';
    }
    log('user=' + document.querySelector('#user-name').textContent);

    document.querySelector('[data-view="fav"]').click();
    await wait(5000);
    const folders = [...document.querySelectorAll('.fav-folder')];
    const target = folders.find((e) => e.textContent.includes('嵌入式入门课')) || folders[2];
    target.click();
    await wait(6000);

    const boxes = [...document.querySelectorAll('#fav-videos .fav-video input')];
    log('videos=' + boxes.length);
    boxes.slice(0, 2).forEach((cb) => { cb.checked = true; cb.dispatchEvent(new Event('change')); });
    log('sel=' + document.querySelector('#fav-sel-count').textContent);

    // 改保存目录 + 清晰度
    await window.api.setConfig({ outDir: 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_fav', maxQn: 16, maxPages: 1 });
    document.querySelector('#btn-fav-download').click();
    log('clicked download');

    // 等任务跑完
    for (let i = 0; i < 150; i++) {
      await wait(1000);
      const tasks = [...document.querySelectorAll('.task')];
      const done = tasks.filter((t) => t.className.includes('done')).length;
      const failed = tasks.filter((t) => t.className.includes('failed')).length;
      if (tasks.length && done + failed >= tasks.length) {
        log('finished done=' + done + ' failed=' + failed);
        break;
      }
      if (i % 10 === 0) log('progress ' + document.querySelector('#queue-summary').textContent);
    }
    log('final=' + document.querySelector('#queue-summary').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
