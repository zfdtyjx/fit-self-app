#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
自健 FitSelf · 训练计划封面图脚本
作用：下载 8 套内置计划的写实健身封面（AI 生成、无水印），居中裁切 760x475 并压缩为 JPEG，
      存到 app/assets/www/img/plans/<计划ID>.jpg；已存在则跳过（可重复执行）。
用法：python3 scripts/fetch_covers.py
"""
import os, sys, io, json, urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "app/assets/www/img/plans")
CACHE_DIR = "/tmp/fitself_cover_cache"
W, H = 760, 475
QUALITY = 74

COVERS = {
    "fullbody_beginner": "https://aka.doubaocdn.com/s/OHqczOmhPE",  # 哑铃站姿推举
    "hiit_burn": "https://aka.doubaocdn.com/s/FrTBAoQpkA",          # 开合跳 / 腾空爆发
    "push_day": "https://aka.doubaocdn.com/s/eoVp9sAGpw",           # 杠铃卧推
    "pull_day": "https://aka.doubaocdn.com/s/dvXnQQC374",           # 引体向上（背面）
    "leg_day": "https://aka.doubaocdn.com/s/zzjshlgwOM",            # 杠铃深蹲
    "core_abs": "https://aka.doubaocdn.com/s/k0nF9QcMWG",           # 平板支撑
    "stretch_cooldown": "https://aka.doubaocdn.com/s/44HqESAYFX",   # 坐姿体前屈
    "morning_warmup": "https://aka.doubaocdn.com/s/UuaeIiV9YO",     # 晨光双臂上举
}


def load_plan_ids():
    p = os.path.join(ROOT, "app/assets/www/data/plans.json")
    d = json.load(open(p, encoding="utf-8"))
    plans = d if isinstance(d, list) else d.get("plans", d)
    return [x["id"] for x in plans]


def fetch(pid, url):
    out = os.path.join(OUT_DIR, "%s.jpg" % pid)
    if os.path.exists(out) and os.path.getsize(out) > 2000:
        return "skip", os.path.getsize(out)
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache = os.path.join(CACHE_DIR, "%s.raw" % pid)
    raw = None
    if os.path.exists(cache) and os.path.getsize(cache) > 10000:
        raw = open(cache, "rb").read()
    else:
        last = None
        for _ in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "FitSelf-cover-fetch"})
                raw = urllib.request.urlopen(req, timeout=60).read()
                open(cache, "wb").write(raw)
                break
            except Exception as e:  # noqa: BLE001
                last = e
        if raw is None:
            return "FAIL %s" % last, 0
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    # 居中裁切到 760:475 比例，再缩放
    tr = W / H
    r = im.width / im.height
    if r > tr:
        nw = round(im.height * tr)
        x = (im.width - nw) // 2
        im = im.crop((x, 0, x + nw, im.height))
    else:
        nh = round(im.width / tr)
        y = (im.height - nh) // 2
        im = im.crop((0, y, im.width, y + nh))
    im = im.resize((W, H), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=QUALITY, optimize=True, progressive=True)
    data = buf.getvalue()
    with open(out, "wb") as f:
        f.write(data)
    return "ok", len(data)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    ids = load_plan_ids()
    missing = [i for i in ids if i not in COVERS]
    if missing:
        print("计划缺少封面映射:", missing)
        sys.exit(1)
    ok = skip = fail = 0
    total = 0
    for pid in ids:
        status, size = fetch(pid, COVERS[pid])
        if status == "ok":
            ok += 1; total += size
        elif status == "skip":
            skip += 1; total += size
        else:
            fail += 1
            print("失败:", pid, status)
        print("  %-18s %s %d B" % (pid, status, size))
    print("计划封面 %d 张：新生成 %d，已存在 %d，失败 %d，共 %.0f KB" % (len(ids), ok, skip, fail, total / 1024))
    if fail:
        sys.exit(1)


if __name__ == "__main__":
    main()