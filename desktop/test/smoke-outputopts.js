(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const info = await window.api.info();
    log('version=' + info.data.version);
    log('config keys=' + Object.keys(info.data.config).join(','));
    log('有水印字段=' + ('watermark' in info.data.config));

    document.querySelector('[data-view="settings"]').click();
    await wait(1200);
    log('设置页还有 #set-watermark=' + !!document.querySelector('#set-watermark'));
    log('视频勾选=' + document.querySelector('#set-want-video').checked);
    log('音频勾选=' + document.querySelector('#set-want-audio').checked);
    log('弹幕勾选=' + document.querySelector('#set-want-danmaku').checked);
    log('xml勾选=' + document.querySelector('#set-want-xml').checked);
    log('音频格式=' + [...document.querySelectorAll('input[name=audiofmt]')].find((r) => r.checked).value);

    // 改一遍设置，确认能写进配置
    document.querySelector('#set-want-audio').checked = true;
    document.querySelector('#set-want-audio').dispatchEvent(new Event('change'));
    const mp3 = [...document.querySelectorAll('input[name=audiofmt]')].find((r) => r.value === 'mp3');
    mp3.checked = true; mp3.dispatchEvent(new Event('change'));
    await wait(900);
    let c = (await window.api.info()).data.config;
    log('写入后: wantAudio=' + c.wantAudio + ' audioFormat=' + c.audioFormat);

    // 复原
    document.querySelector('#set-want-audio').checked = false;
    document.querySelector('#set-want-audio').dispatchEvent(new Event('change'));
    const m4a = [...document.querySelectorAll('input[name=audiofmt]')].find((r) => r.value === 'm4a');
    m4a.checked = true; m4a.dispatchEvent(new Event('change'));
    await wait(900);
    c = (await window.api.info()).data.config;
    log('复位后: wantAudio=' + c.wantAudio + ' audioFormat=' + c.audioFormat);
    log('产物速览=' + document.querySelector('#guide-live') ? 'OK' : '');
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
