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
    for (let i = 0; i < 90; i++) {
      await wait(1000);
      if (document.querySelectorAll('.fv-tag.season').length > 0) break;
    }
    const rows = [...document.querySelectorAll('#fav-videos .fav-video')];
    const t42 = rows.find((r) => r.textContent.includes('BV1zE411q72a'));
    const cb = t42.querySelector('input');
    cb.checked = true; cb.dispatchEvent(new Event('change'));
    await wait(500);
    document.querySelector('#btn-fav-go').click();
    await wait(12000);
    log('进入确认页, 行数=' + document.querySelectorAll('.cf-row').length);

    const body = document.querySelector('#cf-body');
    log('cf-body 高=' + Math.round(body.getBoundingClientRect().height)
      + ' scrollH=' + body.scrollHeight);
    log('cf-rows 是否还有自己的滚动=' + (() => {
      const r = document.querySelector('.cf-rows');
      return getComputedStyle(r).overflowY + ' maxH=' + getComputedStyle(r).maxHeight;
    })());

    // 滚到中段
    body.scrollTop = 260;
    await wait(400);
    const before = body.scrollTop;
    log('滚动前=' + before);

    // 点第 20 行的复选框
    const boxes = [...document.querySelectorAll('.cf-row input[data-r]')];
    const t = boxes[19];
    t.click();
    await wait(800);
    log('点击后=' + body.scrollTop + ' 保持=' + (Math.abs(body.scrollTop - before) < 30));
    log('该行 checked=' + t.checked);
    log('底部计数=' + document.querySelector('#cf-count').textContent);

    // 组全选
    const gall = document.querySelector('input[data-gall]');
    gall.checked = false; gall.dispatchEvent(new Event('change'));
    await wait(700);
    log('取消全选后=' + document.querySelector('#cf-count').textContent + ' scrollTop=' + body.scrollTop);
    gall.checked = true; gall.dispatchEvent(new Event('change'));
    await wait(700);
    log('再全选后=' + document.querySelector('#cf-count').textContent + ' scrollTop=' + body.scrollTop);

    // 行是 div 吗
    const r0 = document.querySelector('.cf-row');
    log('行标签=' + r0.tagName + ' 文字可选=' + getComputedStyle(r0.querySelector('.cf-name')).userSelect);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
