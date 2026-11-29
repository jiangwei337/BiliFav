#!/usr/bin/env python
# -*- coding: utf-8 -*-
r"""
bili_fav_dl.py —— B站收藏夹批量下载工具

原理：直接调用 B 站网页端 API（登录态复用本机 Bilidown 的 Cookie），
      取 DASH 音视频流 -> 分片下载 -> ffmpeg 无损合并成 mp4。
      不依赖 Bilidown 界面，可全自动批量跑。

常用命令
--------
  # 1) 列出所有收藏夹（带 id / 数量）
  python bili_fav_dl.py list

  # 2) 下载某个收藏夹（按名字模糊匹配）
  python bili_fav_dl.py download --folder "AI" --out "D:\BiliFav\AI"

  # 3) 下载某个收藏夹（按 id，最稳）
  python bili_fav_dl.py download --folder-id 3939429731 --out "D:\BiliFav\AI"

  # 4) 先试跑，看看会下哪些、多大，不真下载
  python bili_fav_dl.py download --folder "AI" --out "D:\BiliFav\AI" --dry-run

  # 5) 只下前 5 个 / 指定清晰度 720P / 3 个并发
  python bili_fav_dl.py download --folder "AI" --out "D:\BiliFav\AI" --limit 5 --quality 720 --concurrency 3

  # 6) 下载全部收藏夹（每个收藏夹一个子文件夹）
  python bili_fav_dl.py download --all --out "D:\BiliFav"

  # 7) 手动指定 Cookie（不想读 Bilidown 时）
  python bili_fav_dl.py list --cookie "SESSDATA=xxx; bili_jct=xxx; DedeUserID=xxx"
"""

import argparse
import concurrent.futures as futures
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path

try:
    import requests
except ImportError:
    sys.exit("缺少 requests 库，请先执行： python -m pip install requests")

try:
    from tqdm import tqdm
except ImportError:
    tqdm = None

# 控制台/重定向到文件时，标题里的 emoji 等字符可能超出当前编码
# （中文 Windows 重定向时是 GBK），这里降级成 ? 而不是直接崩掉。
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(errors="replace")
    except Exception:
        pass


# ---------------------------------------------------------------- 基础配置

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

API_NAV = "https://api.bilibili.com/x/web-interface/nav"
API_FAV_LIST = "https://api.bilibili.com/x/v3/fav/folder/created/list-all"
API_FAV_RES = "https://api.bilibili.com/x/v3/fav/resource/list"
API_VIEW = "https://api.bilibili.com/x/web-interface/view"
API_PLAYURL = "https://api.bilibili.com/x/player/playurl"

# qn -> 名字
QN_NAME = {
    127: "8K", 126: "杜比视界", 125: "HDR", 120: "4K", 116: "1080P60",
    112: "1080P+", 80: "1080P", 74: "720P60", 64: "720P",
    32: "480P", 16: "360P", 6: "240P",
}
# 按画质从高到低排列（qn 数值本身并不单调，不能直接比大小）
QUALITY_ORDER = [127, 126, 125, 120, 116, 112, 80, 74, 64, 32, 16, 6]
# 每档对应的画面高度，用于「不超过某个清晰度」的比较
QN_HEIGHT = {127: 4320, 126: 2160, 125: 2160, 120: 2160, 116: 1080,
             112: 1080, 80: 1080, 74: 720, 64: 720, 32: 480, 16: 360, 6: 240}

NAME_QN = {v.upper(): k for k, v in QN_NAME.items()}
NAME_QN.update({"1080": 80, "720": 64, "480": 32, "360": 16, "240": 6,
                "4K": 120, "2K": 80, "8K": 127})

BILIDOWN_COOKIE_DB = Path(os.environ.get("APPDATA", "")) / "bilidown" / "Cookies"
BILIDOWN_BIN = Path(r"D:\APP\bilidown\resources\bin")

SHOW_BAR = bool(tqdm) and sys.stderr.isatty()   # 重定向到文件/管道时不画进度条


# ---------------------------------------------------------------- 工具函数

def parse_quality(text):
    """把 1080 / 720P / 4K / 80 之类解析成 qn 上限。"""
    key = str(text).strip().upper()
    if key in NAME_QN:
        return NAME_QN[key]
    if key.isdigit():
        n = int(key)
        if n in QN_HEIGHT:            # 直接给的就是 qn
            return n
        for q in QUALITY_ORDER:       # 给的是画面高度，如 1080
            if QN_HEIGHT[q] == n:
                return q
    return 80


def log(msg, level="INFO"):
    ts = time.strftime("%H:%M:%S")
    print(f"[{ts}] {level:<4} {msg}", flush=True)


def sanitize(name, maxlen=90):
    """把标题变成合法的 Windows 文件名。"""
    name = re.sub(r"[\\/:*?\"<>|\r\n\t]", "_", name)
    name = re.sub(r"\s+", " ", name).strip(" .")
    if len(name) > maxlen:
        name = name[:maxlen].rstrip(" .")
    return name or "untitled"


def human_size(n):
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024 or unit == "TB":
            return f"{n:.1f}{unit}" if unit != "B" else f"{int(n)}B"
        n /= 1024


# ---------------------------------------------------------------- Cookie 读取

def cookies_from_bilidown():
    """从 Bilidown 的 Chromium Cookie 数据库里读出 B 站登录态。"""
    src = BILIDOWN_COOKIE_DB
    if not src.exists():
        return None
    tmp = Path(tempfile.gettempdir()) / f"bili_ck_{os.getpid()}.db"
    try:
        shutil.copy2(src, tmp)
        con = sqlite3.connect(str(tmp))
        rows = con.execute(
            "select name, value, length(encrypted_value) from cookies "
            "where host_key like '%bilibili.com'"
        ).fetchall()
        con.close()
    except Exception as e:
        log(f"读取 Bilidown Cookie 失败：{e}", "WARN")
        return None
    finally:
        try:
            tmp.unlink()
        except OSError:
            pass

    jar = {}
    for name, value, enc_len in rows:
        if value:
            jar[name] = value
        elif enc_len:
            log(f"Cookie {name} 是加密存储，无法直接读取", "WARN")

    if "SESSDATA" not in jar:
        return None
    # DedeUserID 缺失时尝试从 SESSDATA 判断（一般不会缺）
    return jar


def build_session(cookie_arg=None):
    s = requests.Session()
    s.headers.update({
        "User-Agent": UA,
        "Referer": "https://www.bilibili.com/",
        "Origin": "https://www.bilibili.com",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9",
    })

    if cookie_arg:
        for part in cookie_arg.split(";"):
            if "=" in part:
                k, v = part.split("=", 1)
                s.cookies.set(k.strip(), v.strip(), domain=".bilibili.com")
        source = "命令行参数"
    else:
        jar = cookies_from_bilidown()
        if not jar:
            sys.exit(
                "没读到 B 站登录 Cookie。\n"
                "  办法一：先打开 Bilidown 并确认已登录 B 站，再运行本脚本；\n"
                "  办法二：用 --cookie \"SESSDATA=...; bili_jct=...; DedeUserID=...\" 手动传入。"
            )
        for k, v in jar.items():
            s.cookies.set(k, v, domain=".bilibili.com")
        source = f"Bilidown ({BILIDOWN_COOKIE_DB})"

    log(f"Cookie 来源：{source}")
    return s


def check_login(s):
    r = s.get(API_NAV, timeout=20).json()
    if r.get("code") != 0 or not r.get("data", {}).get("isLogin"):
        sys.exit(f"B 站登录态无效（{r.get('code')} {r.get('message')}）。"
                 "请重新打开 Bilidown 登录一次 B 站。")
    d = r["data"]
    log(f"已登录：{d['uname']} (mid={d['mid']}, 大会员={'是' if d.get('vipStatus') else '否'})")
    return d["mid"]


# ---------------------------------------------------------------- API 封装

class ApiError(RuntimeError):
    pass


_last_call = 0.0
MIN_API_INTERVAL = 0.6      # 两次 API 调用之间的最小间隔，防止触发风控


def _throttle():
    global _last_call
    gap = time.time() - _last_call
    if gap < MIN_API_INTERVAL:
        time.sleep(MIN_API_INTERVAL - gap)
    _last_call = time.time()


def get_json(s, url, params=None, referer=None, retry=4):
    headers = {"Referer": referer} if referer else None
    last = None
    for i in range(retry):
        _throttle()
        try:
            r = s.get(url, params=params, headers=headers, timeout=30)
            if r.status_code in (412, 429):
                wait = 30 * (i + 1)
                log(f"触发 B 站风控({r.status_code})，等待 {wait} 秒后重试…", "WARN")
                time.sleep(wait)
                last = f"HTTP {r.status_code}"
                continue
            return r.json()
        except Exception as e:
            last = e
            time.sleep(2 + i * 3)
    raise ApiError(f"请求失败 {url}: {last}")


def list_folders(s, mid):
    d = get_json(s, API_FAV_LIST, {"up_mid": mid})
    if d.get("code") != 0:
        sys.exit(f"获取收藏夹列表失败：{d.get('code')} {d.get('message')}")
    data = d.get("data")
    if data is None:
        # 完全没有收藏夹时 data 为 null
        return []
    return data.get("list", []) or []


def list_folder_items(s, media_id):
    """翻页取一个收藏夹里的全部条目。风控时抛 ApiError，由上层决定是否跳过。"""
    items, pn, has_more = [], 1, True
    while has_more:
        d = get_json(s, API_FAV_RES, {
            "media_id": media_id, "pn": pn, "ps": 20,
            "platform": "web", "keyword": "", "order": "mtime",
            "type": 0, "tid": 0,
        }, referer=f"https://www.bilibili.com/medialist/detail/ml{media_id}")
        if d.get("code") != 0:
            log(f"读取收藏夹第 {pn} 页失败：{d.get('code')} {d.get('message')}", "WARN")
            break
        data = d.get("data") or {}
        medias = data.get("medias") or []
        if not medias:
            break
        items.extend(medias)
        has_more = bool(data.get("has_more"))
        pn += 1
    return items


def get_video_info(s, bvid):
    d = get_json(s, API_VIEW, {"bvid": bvid},
                 referer=f"https://www.bilibili.com/video/{bvid}")
    if d.get("code") != 0:
        raise RuntimeError(f"{bvid}: {d.get('code')} {d.get('message')}")
    return d["data"]


def get_playurl(s, bvid, cid, qn):
    """返回 (video_streams, audio_streams)。fnval=4048 表示要 DASH。"""
    d = get_json(s, API_PLAYURL, {
        "bvid": bvid, "cid": cid, "qn": qn,
        "fnval": 4048, "fnver": 0, "fourk": 1,
    }, referer=f"https://www.bilibili.com/video/{bvid}")
    if d.get("code") != 0:
        raise RuntimeError(f"取流失败 {bvid}/cid={cid}: {d.get('code')} {d.get('message')}")
    dash = d.get("data", {}).get("dash")
    if not dash:
        raise RuntimeError(f"{bvid}: 没拿到 DASH 流（可能是番剧/付费内容）")
    return dash.get("video", []), dash.get("audio") or [], d["data"].get("accept_description", [])


def pick_streams(videos, audios, max_qn, prefer_avc=True):
    """挑出最好的可用流。

    注意：DASH 接口即使传了 qn，服务端也常把所有画质都吐回来，
    所以「不超过 max_qn」这一步必须在本地按画面高度再筛一遍。
    同一分辨率优先 AVC（兼容性最好，剪辑软件基本都能吃）。
    """
    if not videos:
        return None, None

    cap = QN_HEIGHT.get(max_qn) or QN_HEIGHT.get(parse_quality(max_qn), 1080)
    ok = [v for v in videos if (v.get("height") or 0) <= cap] or videos

    def rank(v):
        return (v.get("height") or 0, v.get("width") or 0,
                v.get("id") or 0, v.get("bandwidth") or 0)

    top = max(rank(v) for v in ok)
    cands = [v for v in ok if rank(v)[:2] == top[:2]]
    if prefer_avc:
        avc = [v for v in cands if v.get("codecid") == 7]
        if avc:
            cands = avc
    video = max(cands, key=lambda v: v.get("bandwidth") or 0)
    audio = max(audios, key=lambda a: a.get("bandwidth") or 0) if audios else None
    return video, audio


# ---------------------------------------------------------------- 下载

def download_file(s, url, dest, referer="https://www.bilibili.com/", desc=""):
    """流式下载，带断点续传（.part）。非终端环境下只按 10% 打一行日志。"""
    part = dest.with_suffix(dest.suffix + ".part")
    have = part.stat().st_size if part.exists() else 0
    headers = {"Referer": referer}
    if have:
        headers["Range"] = f"bytes={have}-"

    with s.get(url, headers=headers, stream=True, timeout=60) as r:
        if r.status_code == 416:  # 已经下完
            part.replace(dest)
            return
        r.raise_for_status()
        if have and r.status_code != 206:
            have = 0  # 服务端不支持续传，重下
        total = int(r.headers.get("Content-Length", 0)) + have
        mode = "ab" if have else "wb"

        bar, got, next_mark = None, have, 10
        if SHOW_BAR:
            bar = tqdm(total=total, unit="B", unit_scale=True, unit_divisor=1024,
                       desc=desc[:28], ncols=88, leave=False)
            bar.update(have)
        with open(part, mode) as f:
            for chunk in r.iter_content(chunk_size=512 * 1024):
                if not chunk:
                    continue
                f.write(chunk)
                got += len(chunk)
                if bar:
                    bar.update(len(chunk))
                elif total and got * 100 // total >= next_mark:
                    log(f"  {desc[:46]} … {next_mark}%  {human_size(got)}/{human_size(total)}")
                    next_mark = (got * 100 // total) // 10 * 10 + 10
        if bar:
            bar.close()
    part.replace(dest)


def find_ffmpeg():
    """按顺序找 ffmpeg：PATH -> Bilidown 自带 -> 常见安装位置。"""
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    cands = [
        BILIDOWN_BIN / "ffmpeg.exe",
        Path(r"D:\APP\bilidown\resources\bin\ffmpeg.exe"),
        Path(r"C:\Program Files\Bilidown\resources\bin\ffmpeg.exe"),
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "bilidown" / "resources" / "bin" / "ffmpeg.exe",
    ]
    for c in cands:
        if c.exists():
            return str(c)
    sys.exit("找不到 ffmpeg。请把 ffmpeg.exe 放进 PATH，或修改脚本里的 BILIDOWN_BIN 指向 Bilidown 的 bin 目录。")


def merge(ffmpeg, video_path, audio_path, out_path):
    """ffmpeg 无损封装（-c copy），不重新编码。"""
    cmd = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
           "-i", str(video_path)]
    if audio_path:
        cmd += ["-i", str(audio_path)]
    cmd += ["-c", "copy", "-map", "0:v:0"]
    if audio_path:
        cmd += ["-map", "1:a:0"]
    cmd += ["-movflags", "+faststart", str(out_path)]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(f"ffmpeg 合并失败：{p.stderr.strip()[:300]}")


def download_one(s, ffmpeg, item, outdir, max_qn, overwrite=False, max_pages=0):
    """下载收藏夹中的一个条目（自动处理多 P）。

    返回 (成功文件列表, 跳过数, 提示信息)。
    """
    bvid = item.get("bvid")
    if item.get("type") != 2 or not bvid:
        return [], 0, "非视频条目（合集/番剧等），已跳过"

    info = get_video_info(s, bvid)
    title = info.get("title") or item.get("title") or bvid
    all_pages = info.get("pages") or [{"cid": info.get("cid"), "part": title, "page": 1}]
    multi = len(all_pages) > 1          # 是否多 P 按原视频判断，避免限量后命名混乱
    pages = all_pages[:max_pages] if max_pages else all_pages

    base = sanitize(f"{bvid} {title}")
    ref = f"https://www.bilibili.com/video/{bvid}"
    results, skipped = [], 0

    for pg in pages:
        cid = pg.get("cid")
        if not cid:
            continue
        if multi:
            pname = sanitize(pg.get("part") or f"P{pg.get('page')}")
            stem = f"{base} - P{pg.get('page')} {pname}"
        else:
            stem = base
        out_file = outdir / f"{stem}.mp4"
        if out_file.exists() and out_file.stat().st_size > 1024 and not overwrite:
            skipped += 1
            continue

        videos, audios, _ = get_playurl(s, bvid, cid, max_qn)
        video, audio = pick_streams(videos, audios, max_qn)
        if not video:
            raise RuntimeError("没有可用的视频流")

        tmpdir = outdir / ".tmp"
        tmpdir.mkdir(parents=True, exist_ok=True)
        vpath = tmpdir / f"{bvid}_{cid}_v.m4s"
        apath = tmpdir / f"{bvid}_{cid}_a.m4s" if audio else None

        download_file(s, video["baseUrl"], vpath, ref, desc=stem)
        if audio:
            download_file(s, audio["baseUrl"], apath, ref, desc=stem + " [audio]")

        merge(ffmpeg, vpath, apath, out_file)
        vpath.unlink(missing_ok=True)
        if apath:
            apath.unlink(missing_ok=True)
        results.append(out_file)
        qn = video.get("id")
        log(f"完成 {out_file.name}  [{QN_NAME.get(qn, qn)} {video.get('height')}p]")

    try:
        (outdir / ".tmp").rmdir()
    except OSError:
        pass

    note = ""
    if skipped and not results:
        note = f"已存在 {skipped} 个，跳过"
    return results, skipped, note


# ---------------------------------------------------------------- 子命令

def cmd_list(args):
    s = build_session(args.cookie)
    mid = check_login(s)
    folders = list_folders(s, mid)
    if not folders:
        log("这个账号没有收藏夹")
        return
    if args.json:
        print(json.dumps(folders, ensure_ascii=False, indent=2))
        return
    print(f"\n共 {len(folders)} 个收藏夹：\n")
    print(f"{'id':<12} {'数量':>6}  名称")
    print("-" * 60)
    for f in sorted(folders, key=lambda x: -x.get("media_count", 0)):
        print(f"{f['id']:<12} {f.get('media_count', 0):>6}  {f['title']}")
    print()


def resolve_folder(s, mid, args):
    folders = list_folders(s, mid)
    if not folders:
        sys.exit("账号下没有收藏夹")
    if args.folder_id:
        for f in folders:
            if str(f["id"]) == str(args.folder_id):
                return [f]
        sys.exit(f"找不到 id={args.folder_id} 的收藏夹，先用 list 子命令看一下")
    if not args.folder:
        sys.exit("请用 --folder 名称 或 --folder-id id 指定收藏夹（或用 --all）")
    key = args.folder.strip().lower()
    exact = [f for f in folders if f["title"].strip().lower() == key]
    hit = exact or [f for f in folders if key in f["title"].strip().lower()]
    if not hit:
        names = "、".join(f["title"] for f in folders[:20])
        sys.exit(f"没有匹配「{args.folder}」的收藏夹。例如：{names} …")
    return hit


def cmd_download(args):
    out_root = Path(args.out).expanduser().resolve()
    out_root.mkdir(parents=True, exist_ok=True)

    s = build_session(args.cookie)
    mid = check_login(s)

    if args.all:
        folders = list_folders(s, mid)
    else:
        folders = resolve_folder(s, mid, args)
    log(f"目标：{len(folders)} 个收藏夹 -> {out_root}")

    max_qn = parse_quality(args.quality)
    log(f"清晰度上限：{QN_NAME.get(max_qn, max_qn)}（服务端不支持时自动退到可用画质）")

    ffmpeg = find_ffmpeg() if not args.dry_run else None

    if args.dry_run:
        grand, skipped_folders = 0, []
        for folder in folders:
            try:
                items = list_folder_items(s, folder["id"])
            except ApiError as e:
                log(f"收藏夹「{folder['title']}」读取失败，跳过：{e}", "WARN")
                skipped_folders.append(folder["title"])
                continue
            grand += len(items)
            total_sec = sum(int(i.get("duration") or 0) for i in items)
            print(f"\n=== 收藏夹「{folder['title']}」{len(items)} 个，总时长约 "
                  f"{total_sec // 3600} 小时 {total_sec % 3600 // 60} 分")
            lim = items[:args.limit] if args.limit else items
            for i, it in enumerate(lim, 1):
                print(f"  {i:>3}. {it.get('bvid')}  [{it.get('duration')}s]  {it.get('title')}")
        print(f"\n[试跑结束] 共 {len(folders) - len(skipped_folders)} 个收藏夹、"
              f"{grand} 个视频，没有下载任何文件。")
        if skipped_folders:
            print("读取失败被跳过的收藏夹：" + "、".join(skipped_folders))
        return

    grand_ok, grand_fail = 0, []

    for idx, folder in enumerate(folders, 1):
        fid, fname = folder["id"], folder["title"]
        outdir = out_root / sanitize(fname) if args.all else out_root
        outdir.mkdir(parents=True, exist_ok=True)

        log(f"=== [{idx}/{len(folders)}] 收藏夹「{fname}」"
            f"({folder.get('media_count', '?')} 个) -> {outdir}")
        try:
            items = list_folder_items(s, fid)
        except ApiError as e:
            log(f"收藏夹「{fname}」读取失败，跳过：{e}", "WARN")
            grand_fail.append((f"[收藏夹]{fname}", str(e)[:160]))
            time.sleep(10)
            continue
        log(f"实际读到 {len(items)} 个条目")
        if args.limit:
            items = items[:args.limit]

        done, skip, fail = 0, 0, []
        with futures.ThreadPoolExecutor(max_workers=max(1, args.concurrency)) as ex:
            fut = {
                ex.submit(download_one, s, ffmpeg, it, outdir, max_qn,
                          args.overwrite, args.max_pages): it
                for it in items
            }
            for f in futures.as_completed(fut):
                it = fut[f]
                try:
                    files, skipped, note = f.result()
                    done += len(files)
                    skip += skipped
                    if note:
                        log(f"{it.get('bvid')}：{note}")
                except Exception as e:
                    fail.append((it.get("bvid"), str(e)[:160]))
                    log(f"失败 {it.get('bvid')}：{str(e)[:160]}", "ERR")
                time.sleep(args.interval)

        grand_ok += done
        grand_fail += fail
        log(f"收藏夹「{fname}」结束：新下载 {done}，已存在跳过 {skip}，失败 {len(fail)}")

    print("\n" + "=" * 60)
    print(f"全部结束：新下载 {grand_ok} 个，失败 {len(grand_fail)} 个")
    print(f"输出目录：{out_root}")
    if grand_fail:
        print("\n失败清单：")
        for bvid, err in grand_fail:
            print(f"  {bvid}: {err}")
        print("\n失败的多为：已删除/仅大会员/充电专属/区域限制，可稍后重跑（已下载的会自动跳过）。")
    print("=" * 60)


def main():
    ap = argparse.ArgumentParser(
        description="B站收藏夹批量下载（复用 Bilidown 登录态）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    p1 = sub.add_parser("list", help="列出全部收藏夹")
    p1.add_argument("--cookie", help="手动指定 cookie 字符串")
    p1.add_argument("--json", action="store_true", help="输出 JSON")
    p1.set_defaults(func=cmd_list)

    p2 = sub.add_parser("download", help="下载收藏夹")
    g = p2.add_mutually_exclusive_group()
    g.add_argument("--folder", help="收藏夹名称（支持模糊匹配）")
    g.add_argument("--folder-id", help="收藏夹 id")
    g.add_argument("--all", action="store_true", help="下载全部收藏夹（各自建子文件夹）")
    p2.add_argument("--out", required=True, help="保存目录，例如 D:\\BiliFav\\AI")
    p2.add_argument("--quality", default="1080",
                    help="清晰度上限：360/480/720/1080/4K 或 qn 数字（默认 1080）")
    p2.add_argument("--limit", type=int, help="最多处理 N 个视频")
    p2.add_argument("--max-pages", type=int, default=0,
                    help="多 P 视频只下前 N P（0=全部，默认）")
    p2.add_argument("--concurrency", type=int, default=2, help="并发数（默认 2，别太大）")
    p2.add_argument("--interval", type=float, default=0.3, help="每个任务之间的间隔秒数")
    p2.add_argument("--dry-run", action="store_true", help="只列出将下载的内容")
    p2.add_argument("--overwrite", action="store_true", help="覆盖已存在的文件")
    p2.add_argument("--cookie", help="手动指定 cookie 字符串")
    p2.set_defaults(func=cmd_download)

    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n已中断。已下载的文件保留，重跑会自动跳过。")
