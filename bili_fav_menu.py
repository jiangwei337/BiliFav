#!/usr/bin/env python
# -*- coding: utf-8 -*-
r"""
bili_fav_menu.py —— 双击就能用的交互式菜单（调用 bili_fav_dl.py）

不用记命令行参数，按提示输入数字 / 路径即可。
"""

import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CORE = HERE / "bili_fav_dl.py"

DEFAULT_ROOT = Path("D:/BiliFav")
QUALITY_CHOICES = [("1080", "1080P（默认，推荐）"), ("720", "720P（省空间）"),
                   ("480", "480P（更省）"), ("4K", "4K（仅大会员，体积很大）")]


def run(args, dry=False):
    cmd = [sys.executable, str(CORE)] + args
    print("\n> " + " ".join(f'"{c}"' if " " in c else c for c in cmd[1:]) + "\n", flush=True)
    # stdin 给空：子进程自己不需要输入，别把菜单的输入吃掉
    return subprocess.call(cmd, stdin=subprocess.DEVNULL)


EOF = False


def ask(prompt, default=""):
    global EOF
    try:
        s = input(f"{prompt}" + (f" [默认 {default}]" if default else "") + "：").strip()
    except EOFError:
        EOF = True
        print()
        return default
    return s or default


def main():
    if not CORE.exists():
        print(f"找不到 {CORE.name}，请确认脚本和本菜单放在同一个文件夹。")
        return 1

    while True:
        print("\n" + "=" * 58)
        print("        B 站收藏夹批量下载")
        print("=" * 58)
        print("  1. 查看我的所有收藏夹")
        print("  2. 下载某个收藏夹（先预览，再确认）")
        print("  3. 下载全部收藏夹")
        print("  0. 退出")
        print("=" * 58)
        choice = ask("请输入数字", "1")
        if EOF:
            return 0

        if choice == "0":
            return 0
        if choice == "1":
            run(["list"])
            ask("\n按回车返回菜单…")
        elif choice == "2":
            download_one_folder()
        elif choice == "3":
            download_all()
        else:
            print("没有这个选项。")


def download_one_folder():
    print("\n--- 第 1 步：收藏夹 ---")
    run(["list"])
    key = ask("\n输入收藏夹名称（可只写一部分）或直接输入 id", "")
    if not key:
        return
    is_id = key.isdigit() and len(key) >= 6
    sel = ["--folder-id", key] if is_id else ["--folder", key]

    print("\n--- 第 2 步：保存位置 ---")
    out = ask("保存到哪个文件夹", str(DEFAULT_ROOT))
    out = str(Path(out))

    print("\n--- 第 3 步：清晰度 ---")
    for i, (v, label) in enumerate(QUALITY_CHOICES, 1):
        print(f"  {i}. {label}")
    q = ask("请输入数字", "1")
    quality = QUALITY_CHOICES[int(q) - 1][0] if q.isdigit() and 1 <= int(q) <= len(QUALITY_CHOICES) else "1080"

    # 先预览
    print("\n" + "-" * 58)
    print("先预览一下要下哪些（不会真的下载）…")
    print("-" * 58)
    if run(["download"] + sel + ["--out", out, "--dry-run"]) != 0:
        ask("\n预览失败，按回车返回菜单…")
        return

    print("\n" + "-" * 58)
    if ask("确认开始下载？(y/n)", "y").lower() not in ("y", "yes", "是"):
        print("已取消。")
        return

    limit = ask("最多下前几个（留空=全部）", "")
    extra = ["--limit", limit] if limit.isdigit() else []
    concurrency = ask("同时下几个（默认 2，网络差就填 1）", "2")
    run(["download"] + sel + ["--out", out, "--quality", quality,
                              "--concurrency", concurrency] + extra)
    ask("\n下载结束，按回车返回菜单…")


def download_all():
    print("\n--- 保存位置 ---")
    out = ask("保存到哪个文件夹（每个收藏夹会建一个子文件夹）", str(DEFAULT_ROOT))
    out = str(Path(out))

    print("\n--- 清晰度 ---")
    for i, (v, label) in enumerate(QUALITY_CHOICES, 1):
        print(f"  {i}. {label}")
    q = ask("请输入数字", "1")
    quality = QUALITY_CHOICES[int(q) - 1][0] if q.isdigit() and 1 <= int(q) <= len(QUALITY_CHOICES) else "1080"

    limit = ask("每个收藏夹最多下几个（留空=全部）", "")
    extra = ["--limit", limit] if limit.isdigit() else []

    print("\n提示：全部收藏夹加起来可能几百 G，建议先填个数量试水。")
    if ask("确认开始？(y/n)", "n").lower() not in ("y", "yes", "是"):
        print("已取消。")
        return

    run(["download", "--all", "--out", out, "--quality", quality,
         "--concurrency", "2"] + extra)
    ask("\n下载结束，按回车返回菜单…")


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\n已退出。")
