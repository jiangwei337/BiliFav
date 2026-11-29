(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 直接切到确认页（不联网），验证「自定义下载」按钮和弹窗
    document.querySelector('[data-view="fav"]').click();
    await wait(300);
    // 手工造几条假数据，让确认页有内容
    window.__mk = true;
    const rows = [];
    const groups = [];
    for (let i = 1; i <= 3; i++) {
      rows.push({
        bvid: 'BV1test' + i, cid: 100 + i, title: '测试视频 ' + i,
        cover: '', upper: 'UP主', duration: 600, page: 0,
      });
    }
    groups.push({ title: '测试收藏夹 · 测试分组', sub: '视频选集 · 3 集', rows, defaultOn: new Set(rows.map((r) => r.bvid + ':' + r.cid)) });

    // 这些是模块内变量，拿不到，所以改成从界面驱动：
    // 直接造 DOM + 绑定 —— 不现实。改为点按钮看弹窗本身。
    document.querySelector('#btn-fav-go') && 0;

    // 切到确认页：先让页面处于确认视图
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-confirm'));
    await wait(400);

    const btn = document.querySelector('#btn-cf-custom');
    log('按钮文案=' + btn.textContent.replace(/\s+/g, ' ').trim());
    log('按钮宽=' + Math.round(btn.getBoundingClientRect().width) + ' 高=' + Math.round(btn.getBoundingClientRect().height));

    btn.click();
    await wait(500);
    log('弹窗 hidden=' + document.querySelector('#modal-custom').hidden);
    const box = document.querySelector('.modal-box.custom-box');
    const r = box.getBoundingClientRect();
    log('弹窗尺寸=' + Math.round(r.width) + 'x' + Math.round(r.height));
    log('视频=' + document.querySelector('#oc-video').checked
      + ' 音频=' + document.querySelector('#oc-audio').checked
      + ' 弹幕=' + document.querySelector('#oc-danmaku').checked
      + ' xml=' + document.querySelector('#oc-xml').checked
      + ' 格式=' + [...document.querySelectorAll('input[name=ocfmt]')].find((x) => x.checked).value);
    log('提示=' + document.querySelector('#oc-note').textContent);

    // 取消视频 -> 提示变成「只输出音频」
    const v = document.querySelector('#oc-video');
    v.checked = false; v.dispatchEvent(new Event('change'));
    await wait(250);
    log('取消视频后提示=' + document.querySelector('#oc-note').textContent);
    log('  提示=' + document.querySelector('#oc-note').textContent);

    const a = document.querySelector('#oc-audio');
    a.checked = true; a.dispatchEvent(new Event('change'));
    await wait(250);
    log('勾音频后提示=' + document.querySelector('#oc-note').textContent);

    // 确定
    document.querySelector('#btn-oc-ok').click();
    await wait(400);
    log('确定后弹窗 hidden=' + document.querySelector('#modal-custom').hidden);
    const b2 = document.querySelector('#btn-cf-custom');
    log('按钮文案=' + b2.textContent.replace(/\s+/g, ' ').trim() + ' 高亮=' + b2.classList.contains('modified'));

    // 再打开，点「恢复设置页默认」
    b2.click();
    await wait(300);
    document.querySelector('#btn-oc-reset').click();
    await wait(300);
    log('恢复后按钮=' + document.querySelector('#btn-cf-custom').textContent.replace(/\s+/g, ' ').trim()
      + ' 高亮=' + document.querySelector('#btn-cf-custom').classList.contains('modified'));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
