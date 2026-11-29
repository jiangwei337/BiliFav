(async () => {
  const log = (m) => console.log('SMOKEJS ' + m);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // 1) 全新安装（无 cookies.json）时的登录状态
    const st = await window.api.authStatus();
    log('loginState=' + (st.ok && st.data ? st.data.uname : '未登录'));

    // 2) 收藏夹接口在未登录下应该失败或为空
    const f = await window.api.favFolders(3546709145684431);
    log('favFolders ok=' + f.ok + ' len=' + (f.ok && f.data ? f.data.length : 'n/a'));

    // 3) UI 上显示什么
    log('uiUser=' + document.querySelector('#user-name').textContent);
    log('uiFavBox=' + document.querySelector('#fav-folders').textContent.trim().slice(0, 30));

    // 4) 未登录时点"解析"应提示
    document.querySelector('#single-input').value = 'BV1Bb7QzKE8S';
    document.querySelector('#btn-parse').click();
    await wait(4000);
    log('parseResult=' + (document.querySelector('#single-card').hidden ? '未显示卡片' : '显示了卡片'));
    log('toast=' + document.querySelector('#toast').textContent);
  } catch (e) {
    log('ERR ' + (e.stack || e.message));
  }
  return 'done';
})()
