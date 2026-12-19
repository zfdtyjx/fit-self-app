#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
抖音动作教学元信息采集/维护脚本（自用）。
说明：抖音没有公开开放接口，本脚本维护的是「动作标题 + 原视频分享链接」元信息（douyin_links.json），
不下载、不转存视频文件；App 内点击按钮直接跳转抖音原链接观看。
用法：
  python3 scripts/crawl_douyin_meta.py --check          # 校验链接格式并统计
  python3 scripts/crawl_douyin_meta.py --add KEY URL 标题 # 新增/更新一条
搜索采集：由助手通过 video_search 检索关键词，把命中的点赞最高教学视频写入本文件。
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = os.path.join(ROOT, "scripts/douyin_links.json")
URL_RE = re.compile(r"^https://www\.iesdouyin\.com/share/video/\d+$")


def load():
    return json.load(open(PATH, encoding="utf-8"))


def save(d):
    json.dump(d, open(PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("已保存", PATH)


def main():
    d = load()
    items = d.setdefault("items", {})
    if "--add" in sys.argv:
        i = sys.argv.index("--add")
        key, url, title = sys.argv[i + 1], sys.argv[i + 2], sys.argv[i + 3]
        if not URL_RE.match(url):
            raise SystemExit("链接格式不符合抖音分享链接: " + url)
        items[key] = {"url": url, "title": title}
        save(d)
        return
    bad = []
    for k, v in items.items():
        if not URL_RE.match(v.get("url", "")):
            bad.append(k)
    print("抖音元信息条数:", len(items), "| 非法链接:", bad or "无")
    print("键:", ", ".join(items.keys()))


if __name__ == "__main__":
    main()