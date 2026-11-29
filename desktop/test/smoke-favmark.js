(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pick = (kw) => [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes(kw));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(3000);
    }

    // 1) 扫描下载目录（走真实按钮）
    document.querySelector('[data-view="settings"]').click();
    await wait(1000);
    document.querySelector('#btn-index-scan').click();
    await wait(4000);
    log('stats=' + document.querySelector('#set-index-stats').textContent);

    // 2) 打开「硬件」收藏夹
    document.querySelector('[data-view="fav"]').click();
    await wait(5000);
    const target = pick('硬件');
    log('target=' + (target ? target.querySelector('.f-title').textContent : 'NOT FOUND'));
    target.click();
    await wait(14000);

    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const done = [...document.querySelectorAll('.fv-tag.done')];
    const season = [...document.querySelectorAll('.fv-tag.season')];
    log(`rows=${rows.length} doneTags=${done.length} seasonTags=${season.length}`);
    done.slice(0, 5).forEach((t) => log('  [已下载] ' + t.textContent.trim()));
    season.slice(0, 3).forEach((t) => log('  [合集] ' + t.textContent.trim().slice(0, 46)));

    // 3) 隐藏已下载
    const hide = document.querySelector('#fav-hide-done');
    hide.checked = true; hide.dispatchEvent(new Event('change'));
    await wait(700);
    const visible = rows.filter((e) => e.style.display !== 'none');
    log('afterHide visible=' + visible.length + '/' + rows.length);
    hide.checked = false; hide.dispatchEvent(new Event('change'));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
