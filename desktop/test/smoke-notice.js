(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 先看约定状态
    const info1 = await window.api.info();
    log('notice.version=' + info1.data.notice.version + ' accepted=' + info1.data.notice.accepted);

    const modal = document.querySelector('#modal-notice');
    const ack = document.querySelector('#notice-ack');
    const ok = document.querySelector('#btn-notice-ok');
    log('弹窗可见=' + !modal.hidden);
    log('同意按钮 disabled=' + ok.disabled + '（没勾时应该是 true）');
    log('条款条数=' + document.querySelectorAll('#modal-notice .notice-list li').length);

    // 量一下弹窗尺寸
    const box = modal.querySelector('.notice-box');
    const r = box.getBoundingClientRect();
    log('弹窗尺寸=' + Math.round(r.width) + 'x' + Math.round(r.height)
      + ' @' + Math.round(r.left) + ',' + Math.round(r.top));
    const list = modal.querySelector('.notice-list');
    log('条款区可滚动=' + (list.scrollHeight > list.clientHeight)
      + ' (' + list.scrollHeight + ' vs ' + list.clientHeight + ')');

    // 不勾就点同意 → 应该没反应
    ok.click();
    await wait(300);
    log('没勾就点同意后 弹窗仍可见=' + !modal.hidden);

    // Esc 也关不掉
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(200);
    log('按 Esc 后 弹窗仍可见=' + !modal.hidden);

    // 勾上 → 同意按钮应该可用
    ack.checked = true;
    ack.dispatchEvent(new Event('change'));
    await wait(200);
    log('勾选后 同意按钮 disabled=' + ok.disabled);

    // 真正点同意
    ok.click();
    await wait(700);
    log('同意后 弹窗可见=' + !modal.hidden);
    const info2 = await window.api.info();
    log('同意后 notice.accepted=' + info2.data.notice.accepted);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
