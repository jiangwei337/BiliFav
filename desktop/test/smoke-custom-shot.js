(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-confirm'));
    await wait(300);
    // 让底栏有个像样的「已选 4/17 集」
    document.querySelector('#cf-count').textContent = '已选 4/17 集';
    document.querySelector('#cf-outdir').value = 'H:\\1\\硬件';
    // 故意把自定义设成「视频 + M4A + 弹幕」，看按钮高亮效果
    document.querySelector('#btn-cf-custom').click();
    await wait(400);
    document.querySelector('#oc-audio').checked = true;
    document.querySelector('#oc-audio').dispatchEvent(new Event('change'));
    document.querySelector('#oc-danmaku').checked = true;
    document.querySelector('#oc-danmaku').dispatchEvent(new Event('change'));
    await wait(200);
    log('弹窗已打开，提示=' + document.querySelector('#oc-note').textContent);
    document.querySelector('#btn-oc-ok').click();
    await wait(300);
    log('按钮=' + document.querySelector('#btn-cf-custom').textContent.replace(/\s+/g, ' ').trim());
    // 再开一次，保持弹窗打开状态截图
    document.querySelector('#btn-cf-custom').click();
    await wait(600);
    const r = document.querySelector('.modal-box.custom-box').getBoundingClientRect();
    log('弹窗 ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' @' + Math.round(r.left) + ',' + Math.round(r.top));
    const btn = document.querySelector('#btn-cf-custom').getBoundingClientRect();
    log('确认页按钮 x=' + Math.round(btn.left) + ' y=' + Math.round(btn.top) + ' w=' + Math.round(btn.width));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
