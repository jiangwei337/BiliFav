(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const modal = document.querySelector('#modal-notice');
    const box = modal.querySelector('.notice-box');
    const r = box.getBoundingClientRect();
    log('弹窗可见=' + !modal.hidden);
    log('尺寸=' + Math.round(r.width) + 'x' + Math.round(r.height)
      + ' @' + Math.round(r.left) + ',' + Math.round(r.top));
    log('视口=' + window.innerWidth + 'x' + window.innerHeight);
    // 保持弹窗打开，供截图
    await wait(300);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
