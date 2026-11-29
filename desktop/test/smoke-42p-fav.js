(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="fav"]').click();
    await wait(4500);
    const pick = [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes('硬件'));
    pick.click();
    await wait(2500);

    // 等合集/多P 识别跑完（出现标签）
    for (let i = 0; i < 90; i++) {
      await wait(1000);
      if (document.querySelectorAll('.fv-tag.season, .fv-tag.multi').length > 0) break;
    }
    log('tagsReady');

    // 找 42P 那一条
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const target = rows.find((r) => r.textContent.includes('BV1zE411q72a'));
    if (!target) { log('未找到 BV1zE411q72a（可能不在本收藏夹第一页）'); return 'x'; }

    target.scrollIntoView({ block: 'center' });
    await wait(600);
    log('=== 目标行 ===');
    log('标题: ' + target.querySelector('.fv-title').textContent.trim().slice(0, 36));
    const tags = [...target.querySelectorAll('.fv-tag')];
    log('标签数=' + tags.length);
    tags.forEach((t) => log('   [' + t.className + '] ' + t.textContent.trim()));

    // 检查 duration 显示
    log('meta: ' + target.querySelector('.fv-meta').textContent.replace(/\s+/g, ' ').trim());
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
