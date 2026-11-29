(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // confirm 页没有导航项（只能从收藏夹「去下载」进），所以只测有导航的 5 个
    for (const v of ['guide', 'single', 'fav', 'queue', 'settings']) {
      document.querySelector(`[data-view="${v}"]`).click();
      await wait(700);
      const el = document.querySelector('#view-' + v);
      log(`${v}: active=${el.classList.contains('active')} 高=${Math.round(el.getBoundingClientRect().height)}`);
    }
    // 引导页里的关键元素都在
    document.querySelector('[data-view="guide"]').click();
    await wait(600);
    const need = ['#guide-live', '.guide-nav', '#gs-1', '#gs-2', '#gs-3', '#gs-4', '#gs-5', '#gs-6', '#gs-7', '#gs-8',
      '#btn-guide-login', '#btn-guide-import', '#guide-outdir', '#guide-quality', '#guide-no-show',
      '#btn-guide-go-single', '#btn-guide-go-fav'];
    const miss = need.filter((s) => !document.querySelector(s));
    log('缺失元素=' + (miss.length ? miss.join(',') : '无'));
    log('对照表总行数=' + document.querySelectorAll('.sr-row').length);
    log('gudie 高度=' + Math.round(document.querySelector('.guide').getBoundingClientRect().height));
  } catch (e) { log('ERR ' + (e.stack || e.message)); }
  return 'done';
})()
