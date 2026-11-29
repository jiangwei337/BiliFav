(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    await window.api.setConfig({ outDir: 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_season', maxQn: 16 });
    document.querySelector('#sc-outdir').value = 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_season';

    document.querySelector('#single-input').value = 'BV1CFK26nErF';
    document.querySelector('#btn-parse').click();
    await wait(7000);

    log('season=' + document.querySelector('#sc-season-title').textContent);
    log('eps=' + document.querySelectorAll('#sc-season-list input').length);
    log('checked=' + document.querySelectorAll('#sc-season-list input:checked').length);

    // 只勾第 2、3 集（取消第 1 集）
    const boxes = [...document.querySelectorAll('#sc-season-list input')];
    boxes[0].checked = false; boxes[0].dispatchEvent(new Event('change'));
    boxes[1].checked = true; boxes[1].dispatchEvent(new Event('change'));
    boxes[2].checked = true; boxes[2].dispatchEvent(new Event('change'));
    await wait(500);
    log('nowChecked=' + document.querySelectorAll('#sc-season-list input:checked').length);

    document.querySelector('#btn-sc-download').click();
    await wait(2000);
    log('queue=' + document.querySelector('#queue-summary').textContent);

    for (let i = 0; i < 240; i++) {
      await wait(1000);
      const tasks = [...document.querySelectorAll('.task')];
      const done = tasks.filter((t) => t.className.includes('done')).length;
      const bad = tasks.filter((t) => /failed|skipped/.test(t.className)).length;
      if (tasks.length && done + bad >= tasks.length) { log('finished ok=' + done + ' bad=' + bad); break; }
      if (i % 20 === 0) log('tick ' + document.querySelector('#queue-summary').textContent);
    }
    log('final=' + document.querySelector('#queue-summary').textContent);
    const titles = [...document.querySelectorAll('.t-title')].map((e) => e.textContent);
    titles.forEach((t) => console.log('SMOKEJS file: ' + t));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
