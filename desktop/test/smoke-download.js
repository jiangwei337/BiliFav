(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 直接走 IPC 造一个真实下载任务（最短的那个视频，480P 省流量）
    const r = await window.api.parse('BV1Bb7QzKE8S');
    if (!r.ok) { log('parse fail ' + r.error); return 'x'; }
    await window.api.setConfig({ maxQn: 32 });
    const start = await window.api.start({
      outDir: 'G:\\Study\\Develop\\AI\\Tests\\008_Bili\\desktop\\_out_test',
      items: [{ bvid: r.data.bvid, title: r.data.title, cover: r.data.cover,
                duration: r.data.duration, pages: r.data.pages }],
    });
    log('start=' + JSON.stringify(start));

    document.querySelector('[data-view="queue"]').click();
    for (let i = 0; i < 60; i++) {
      await wait(1000);
      const summary = document.querySelector('#queue-summary').textContent;
      if (i % 5 === 0) log('summary=' + summary);
      const rows = [...document.querySelectorAll('.task')];
      if (rows.some((x) => x.className.includes('done') || x.className.includes('failed'))) break;
    }
    const rows = [...document.querySelectorAll('.task')];
    log('tasks=' + rows.length + ' class=' + (rows[0] && rows[0].className));
    log('final=' + document.querySelector('#queue-summary').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
