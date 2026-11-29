(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (document.querySelector('#user-name').textContent === '未登录') {
      await window.api.importBilidown();
      await wait(2500);
    }
    document.querySelector('[data-view="single"]').click();
    await wait(600);
    document.querySelector('#single-input').value = 'BV1V4DWBSEwG';
    document.querySelector('#btn-parse').click();
    await wait(7000);

    // 展开选集，勾第二集
    document.querySelector('#btn-season-expand').click();
    await wait(500);
    const eps = [...document.querySelectorAll('#sc-season-list input')];
    eps[1].checked = true; eps[1].dispatchEvent(new Event('change'));
    await wait(900);
    log('蓝色按钮文案=' + document.querySelector('#btn-season-expand').textContent
        + ' | class=' + document.querySelector('#btn-season-expand').className);

    const list = document.querySelector('#sc-page-list');
    log('分P行数=' + document.querySelectorAll('#sc-page-list .page-row').length);

    // 滚到中间
    list.scrollTop = 200;
    await wait(400);
    const before = list.scrollTop;
    log('滚动前 scrollTop=' + before);

    // 点一个靠下的复选框（P4 in second group）
    const boxes = [...document.querySelectorAll('#sc-page-list input')];
    const target = boxes[boxes.length - 5];   // 倒数第5个
    target.click();
    await wait(900);
    const after = list.scrollTop;
    log('点击后 scrollTop=' + after + ' | 保持=' + (Math.abs(after - before) < 30));
    log('该行勾选状态=' + target.checked);

    // 再点一次取消
    target.click();
    await wait(900);
    log('再点后 scrollTop=' + list.scrollTop + ' | 保持=' + (Math.abs(list.scrollTop - after) < 30));

    // 检查行是 div 还是 label（能否拖选文本）
    const row = document.querySelector('#sc-page-list .page-row');
    log('行标签=' + row.tagName + ' | 可选中=' + getComputedStyle(row.querySelector('.p-title')).userSelect);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
