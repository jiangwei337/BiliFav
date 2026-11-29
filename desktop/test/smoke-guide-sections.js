(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="guide"]').click();
    await wait(900);
    // 滚到 gs-8（输出结构）
    document.getElementById('gs-8').scrollIntoView();
    await wait(700);
    log('gs-8 已就位 top=' + Math.round(document.getElementById('gs-8').getBoundingClientRect().top));
    // 检查那句原本被 markdown 星号包住的文案是否正常
    const txt = [...document.querySelectorAll('#gs-10 .sr-desc')].map((d) => d.textContent.replace(/\s+/g, ' ').trim());
    log('gs-10 最后一条=' + txt[txt.length - 1]);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
