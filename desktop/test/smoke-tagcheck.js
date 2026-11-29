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

    // 等到真的出现合集标签（最多 90 秒）
    let seasonTags = 0;
    let waited = 0;
    for (let i = 0; i < 90; i++) {
      seasonTags = document.querySelectorAll('.fv-tag.season').length;
      if (seasonTags > 0) { waited = i; break; }
      await wait(1000);
    }
    log('等到 seasonTags=' + seasonTags + ' 用时约 ' + waited + ' 秒');

    const all = [...document.querySelectorAll('.fv-tag.season')].map((t) => t.textContent.trim());
    log('seasonTags=' + all.length);
    all.slice(0, 6).forEach((t) => log('  ' + t));

    const withP = [...document.querySelectorAll('.fv-tag.season')].filter((t) => /内含 \d+ P/.test(t.textContent));
    log('withInnerP=' + withP.length);

    const done = [...document.querySelectorAll('.fv-tag.done')].map((t) => t.textContent.trim());
    log('doneTags=' + done.length);
    done.forEach((t) => log('  ' + t));

    // 多 P 标签
    const multi = [...document.querySelectorAll('.fv-tag.multi')].map((t) => t.textContent.trim());
    log('multiTags=' + multi.length);
    multi.slice(0, 3).forEach((t) => log('  ' + t));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
