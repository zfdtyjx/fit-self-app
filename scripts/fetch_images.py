#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
自健 FitSelf · 动作示意图本地化脚本
数据源：free-exercise-db（公有领域 / Unlicense，https://github.com/yuhonas/free-exercise-db）
作用：把 107 个开源动作的示意图（每个 2 张）下载并压缩为 App 内置小图，
      存到 app/assets/www/img/ex/<动作ID>_<序号>.jpg，离线可用、不依赖外网。
用法：python3 scripts/fetch_images.py
"""
import os, sys, io, json, importlib.util, urllib.request, concurrent.futures
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import crawl_open  # noqa: E402

OUT_DIR = os.path.join(ROOT, "app/assets/www/img/ex")
CACHE_DIR = "/tmp/fedb_img_cache"
MAX_W = 420
QUALITY = 72


def load_extra():
    p = os.path.join(ROOT, "scripts/extra_v2.py")
    spec = importlib.util.spec_from_file_location("extra_mod", p)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m.EXTRA


def fetch_one(job):
    ex_id, idx, url = job
    out = os.path.join(OUT_DIR, "%s_%d.jpg" % (ex_id, idx))
    if os.path.exists(out) and os.path.getsize(out) > 500:
        return ex_id, idx, "skip", os.path.getsize(out)
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache = os.path.join(CACHE_DIR, "%s_%d.jpg" % (ex_id, idx))
    raw = None
    if os.path.exists(cache) and os.path.getsize(cache) > 1000:
        raw = open(cache, "rb").read()
    else:
        last = None
        for _ in range(3):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": "FitSelf-image-fetch"})
                raw = urllib.request.urlopen(req, timeout=40).read()
                open(cache, "wb").write(raw)
                break
            except Exception as e:  # noqa: BLE001
                last = e
        if raw is None:
            return ex_id, idx, "FAIL %s" % last, 0
    im = Image.open(io.BytesIO(raw)).convert("RGB")
    if im.width > MAX_W:
        im = im.resize((MAX_W, round(im.height * MAX_W / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=QUALITY, optimize=True, progressive=True)
    data = buf.getvalue()
    with open(out, "wb") as f:
        f.write(data)
    return ex_id, idx, "ok", len(data)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    data = crawl_open.build(load_extra())
    jobs = []
    for ex in data:
        for i, u in enumerate((ex.get("images") or [])[:2]):
            jobs.append((ex["id"], i, u))
    ok = fail = skip = 0
    total = 0
    errs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as tp:
        for ex_id, idx, status, size in tp.map(fetch_one, jobs):
            if status == "ok":
                ok += 1; total += size
            elif status == "skip":
                skip += 1; total += size
            else:
                fail += 1; errs.append((ex_id, idx, status))
    files = [f for f in os.listdir(OUT_DIR) if f.endswith(".jpg")]
    dir_size = sum(os.path.getsize(os.path.join(OUT_DIR, f)) for f in files)
    print("动作图片任务 %d：新下载压缩 %d，已存在 %d，失败 %d" % (len(jobs), ok, skip, fail))
    print("输出目录 %s：%d 个文件，共 %.2f MB" % (OUT_DIR, len(files), dir_size / 1048576))
    for e in errs[:10]:
        print("  失败:", e)
    if fail:
        sys.exit(1)


if __name__ == "__main__":
    main()