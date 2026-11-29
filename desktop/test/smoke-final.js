(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (kw) => [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes(kw));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(3000);
    }
    document.querySelector('[data-view="fav"]').click();
    await wait(5000);
    pick('硬件').click();

    // 等合集识别完成（提示条消失）
    for (let i = 0; i < 60; i++) {
      await wait(1000);
      if (document.querySelector('#fav-season-hint').hidden) break;
    }
    log('enrichDone');

    // 滚到已下载那一条
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const target = rows.find((r) => r.querySelector('.fv-tag.done'));
    if (target) {
      target.scrollIntoView({ block: 'center' });
      await wait(600);
      const tags = [...target.querySelectorAll('.fv-tag')].map((t) => t.textContent.trim());
      log('downloadedRowTags=' + JSON.stringify(tags));
    }

    // 统计面板高度，确认没有大片留白
    const panel = document.querySelector('.fav-detail');
    const list = document.querySelector('#fav-videos');
    const actions = document.querySelector('.fav-actions');
    log(`panel=${Math.round(panel.getBoundingClientRect().height)} list=${Math.round(list.getBoundingClientRect().height)} actionsBottom=${Math.round(actions.getBoundingClientRect().bottom)} winH=${window.innerHeight}`);
    log('gapAtBottom=' + Math.round(window.innerHeight - actions.getBoundingClientRect().bottom));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
