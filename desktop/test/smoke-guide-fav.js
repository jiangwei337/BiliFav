(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="guide"]').click();
    await wait(700);
    document.querySelector('.gn-item[data-goto="gs-4"]').click();
    await wait(1300);
    log('收藏夹段 top=' + Math.round(document.querySelector('#gs-4').getBoundingClientRect().top));
    log('  对照表行数=' + document.querySelectorAll('#gs-4 .sr-row').length);
    // 标签示例是否可见且不换行溢出
    [...document.querySelectorAll('#gs-4 .fv-tag')].forEach((t, i) => {
      const r = t.getBoundingClientRect();
      log(`  示例标签${i + 1}: w=${Math.round(r.width)} h=${Math.round(r.height)} 文本="${t.textContent.trim()}"`);
    });
  } catch (e) { log('ERR ' + (e.stack || e.message)); }
  return 'done';
})()
