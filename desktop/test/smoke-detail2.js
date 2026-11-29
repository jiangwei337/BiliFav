(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('#modal-detail').hidden = true;

    // 直接用数据构造：拿一个有名字合集的视频
    const parsed = await window.api.parse('BV1tcnn6REjo');
    log('parse ok=' + parsed.ok + ' season=' + (parsed.data?.season?.title || 'null'));
    if (parsed.data?.season) {
      const s = parsed.data.season;
      log('合集: ' + s.title + ' / ' + s.epCount + ' 集 / ' + s.sections.length + ' 分区');
      log('每集 P 数: ' + s.sections[0].episodes.map((e) => e.pageCount).join(','));
    }

    // 再打开一次 42P 的弹窗（模拟真实流程）
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="fav"]').click();
    await wait(4500);
    const pick = [...document.querySelectorAll('.fav-folder')].find((e) => e.textContent.includes('硬件'));
    pick.click();
    await wait(2500);
    for (let i = 0; i < 90; i++) {
      await wait(1000);
      if (document.querySelectorAll('.fv-tag.season').length > 0) break;
    }

    // 找一个「有名字合集」的行点开
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const named = rows.find((r) => r.textContent.includes('BV1tcnn6REjo'));
    if (named) {
      log('打开有名字合集的详情…');
      named.querySelector('.fv-detail').click();
      await wait(4000);
      const head = document.querySelector('.detail-head');
      log('头部: ' + (head ? head.textContent.replace(/\s+/g, ' ').trim() : '无'));
      log('行数=' + document.querySelectorAll('#detail-body .detail-row').length);
      const rows2 = [...document.querySelectorAll('#detail-body .detail-row')].slice(0, 3)
        .map((r) => r.textContent.replace(/\s+/g, ' ').trim());
      rows2.forEach((t) => log('  ' + t));
    } else {
      log('没找到 BV1tcnn6REjo');
    }
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
