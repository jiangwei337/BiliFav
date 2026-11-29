(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 走真实 UI 流程：设置页点「从 Bilidown 导入登录态」
    document.querySelector('#btn-import-bd').click();
    await wait(9000);
    log('user=' + document.querySelector('#user-name').textContent);

    document.querySelector('[data-view="fav"]').click();
    await wait(5000);
    const folders = [...document.querySelectorAll('.fav-folder')];
    log('folders=' + folders.length);
    if (!folders.length) return 'no folders';

    const target = folders.find((e) => e.textContent.includes('嵌入式')) || folders[0];
    target.click();
    await wait(8000);
    const vids = document.querySelectorAll('#fav-videos .fav-video');
    log('videos=' + vids.length);
    const boxes = [...document.querySelectorAll('#fav-videos .fav-video input')];
    boxes.slice(0, 2).forEach((cb) => { cb.checked = true; cb.dispatchEvent(new Event('change')); });
    log('sel=' + document.querySelector('#fav-sel-count').textContent);
  } catch (e) {
    log('ERR ' + e.message);
  }
  return 'done';
})()
