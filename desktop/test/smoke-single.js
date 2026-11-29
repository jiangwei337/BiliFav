(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    document.querySelector('#single-input').value = 'https://www.bilibili.com/video/BV1At421h7Ui';
    document.querySelector('#btn-parse').click();
    await wait(7000);
    const title = document.querySelector('#sc-title').textContent;
    log('title=' + title.slice(0, 30));
    log('pages=' + document.querySelectorAll('#sc-page-list input').length);
    log('quality=' + document.querySelector('#sc-quality').value);
    log('outdir=' + document.querySelector('#sc-outdir').value);
    log('hint=' + document.querySelector('#single-hint').textContent);
  } catch (e) {
    log('ERR ' + e.message);
  }
  return 'done';
})()
