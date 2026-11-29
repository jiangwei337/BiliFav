(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 1) 当前登录态来自哪里
    const info = await window.api.info();
    log('ffmpeg=' + (info.data.ffmpeg || '未找到'));
    log('userData=' + info.data.userData);

    const st = await window.api.authStatus();
    log('登录状态=' + (st.ok && st.data ? st.data.uname : '未登录'));
    log('cookies 来源文件=' + info.data.userData + '\\cookies.json');

    // 2) Bilidown 不在跑，导入按钮还能用吗？
    log('--- 试探 importBilidown（Bilidown 未运行）---');
    const imp = await window.api.importBilidown();
    log('import ok=' + imp.ok + ' ' + (imp.ok ? imp.data.uname : imp.error));

    // 3) 拉一个视频，取播放地址（完全靠 B 站接口，不经 Bilidown）
    const p = await window.api.parse('BV1tcnn6REjo');
    log('parse ok=' + p.ok + ' title=' + (p.data ? p.data.title.slice(0, 24) : ''));

    const pu = await window.api.playurl({
      bvid: p.data.bvid, cid: p.data.pages[0].cid, qn: 16,
    });
    log('playurl ok=' + pu.ok + ' 流数=' + (pu.ok ? pu.data.list.length : pu.error));
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
