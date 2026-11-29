(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('[data-view="settings"]').click();
    await wait(2500);
    log('outdir=' + document.querySelector('#set-outdir').value);
    log('concurrency=' + document.querySelector('#set-concurrency').value);
    log('quality=' + document.querySelector('#set-quality').value);
    log('maxpages=' + document.querySelector('#set-maxpages').value);
    log('ffmpeg=' + document.querySelector('#set-ffmpeg').value);
    log('userdata=' + document.querySelector('#set-userdata').textContent);
    log('account=' + document.querySelector('#set-account').textContent);
    log('logs=' + document.querySelectorAll('#log-box .l').length);

    // 试一下改并发
    const sl = document.querySelector('#set-concurrency');
    sl.value = '4';
    sl.dispatchEvent(new Event('input'));
    await wait(500);
    const st = await window.api.info();
    log('config.concurrency=' + st.data.config.concurrency);
    log('label=' + document.querySelector('#set-concurrency-val').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
