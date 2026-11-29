(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (kw) => [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes(kw));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(3000);
    }

    // 用短视频少花流量：打开「嵌入式入门课」
    document.querySelector('[data-view="fav"]').click();
    await wait(5000);
    pick('嵌入式入门课').click();
    await wait(9000);

    await window.api.setConfig({
      outDir: 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_v2',
      maxQn: 16, maxPages: 1, groupByVideo: true,
    });
    document.querySelector('#fav-outdir').value = 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_v2';

    // 勾选第 3 个（STM32，单P 短）
    const boxes = [...document.querySelectorAll('#fav-videos .fav-video input')];
    boxes[2].checked = true; boxes[2].dispatchEvent(new Event('change'));
    await wait(400);

    document.querySelector('#btn-fav-download').click();
    await wait(3000);
    log('queue=' + document.querySelector('#queue-summary').textContent);

    for (let i = 0; i < 150; i++) {
      await wait(1000);
      const tasks = [...document.querySelectorAll('.task')];
      const done = tasks.filter((t) => t.className.includes('done')).length;
      const bad = tasks.filter((t) => /failed|skipped/.test(t.className)).length;
      if (tasks.length && done + bad >= tasks.length) { log('finished ok=' + done + ' bad=' + bad); break; }
      if (i % 25 === 0) log('tick ' + document.querySelector('#queue-summary').textContent);
    }

    // 回到收藏夹看标记是否已更新
    document.querySelector('[data-view="fav"]').click();
    await wait(2500);
    const done = [...document.querySelectorAll('.fv-tag.done')];
    log('doneTagsAfterDownload=' + done.length);
    done.forEach((t) => log('  ' + t.textContent.trim()));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
