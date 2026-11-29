(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const modal = document.querySelector('#modal-notice');
    const now = await window.api.info();
    log('启动时 accepted=' + now.data.notice.accepted + ' 弹窗可见=' + !modal.hidden);

    // 先同意掉首次弹窗
    if (!modal.hidden) {
      const ack = document.querySelector('#notice-ack');
      ack.checked = true; ack.dispatchEvent(new Event('change'));
      document.querySelector('#btn-notice-ok').click();
      await wait(600);
      log('同意后 弹窗可见=' + !modal.hidden);
    }

    // 去设置页，点「查看完整版权声明」
    document.querySelector('[data-view="settings"]').click();
    await wait(800);
    log('设置页有关于卡片=' + !!document.querySelector('#set-about')
      + ' 文案=' + document.querySelector('#set-about').textContent);
    document.querySelector('#btn-show-notice').click();
    await wait(500);
    log('点「查看」后 弹窗可见=' + !modal.hidden);
    log('  勾选区 hidden=' + document.querySelector('#notice-ack').closest('.notice-ack').hidden);
    log('  退出按钮 hidden=' + document.querySelector('#btn-notice-quit').hidden);
    log('  主按钮文案=' + document.querySelector('#btn-notice-ok').textContent
      + ' disabled=' + document.querySelector('#btn-notice-ok').disabled);

    // Esc 应该能关掉这个只读模式
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait(300);
    log('Esc 后 弹窗可见=' + !modal.hidden);
    log('  恢复：勾选区 hidden=' + document.querySelector('#notice-ack').closest('.notice-ack').hidden
      + ' 主按钮=' + document.querySelector('#btn-notice-ok').textContent);

    // 再开一次，用「关闭」按钮关
    document.querySelector('#btn-show-notice').click();
    await wait(400);
    document.querySelector('#btn-notice-ok').click();
    await wait(300);
    log('点关闭后 弹窗可见=' + !modal.hidden);
    const after = await window.api.info();
    log('accepted 仍为=' + after.data.notice.accepted);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
