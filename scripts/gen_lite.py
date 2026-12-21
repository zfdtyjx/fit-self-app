#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
自健 FitSelf · App 整包轻量更新包生成器（v2.7.0 起）
用法：python3 scripts/gen_lite.py

规则（手机端不管落后多少个版本，都直接拿线上最新版的累计轻量包）：
  1) 以最近一次「安卓原生壳变更」的版本作为基线（static/updates/base_manifest.json）：
     - 原生壳源码（app/src/**、app/res/**、AndroidManifest 去掉 versionCode/versionName 后）哈希没变：
       当前版本 = 同一原生基线上的网页层更新 → 生成「相对基线累计差异」的轻量 zip，
       包含基线以来所有新增/修改的 app/assets/www 文件；任何装了该原生基线 APK 的旧版本
       都能一步套到当前最新版。
     - 原生壳有改动：当前版本必须作为新的完整 APK 基线；脚本会刷新 base_manifest.json，
       并要求 MainActivity.java 的 LITE_NATIVE_BASELINE 等于 version_code（防止漏改）。
  2) 轻量 zip 里带 lite_manifest.json：version / version_code / native_code /
     min_native_code / base_content / files[{path,size,sha256}]，供手机端二次校验。
  3) 写 static/updates/fit-self-lite-v<ver>.zip，并把清单写进 static/version.json 的 lite 字段；
     旧版本轻量 zip 只保留最近两版（当前版 + 上一版）。
"""
import datetime
import hashlib
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app", "assets", "www")
STATIC = os.path.join(ROOT, "static")
VER_JSON = os.path.join(STATIC, "version.json")
UPD_DIR = os.path.join(STATIC, "updates")
BASE_MANIFEST = os.path.join(UPD_DIR, "base_manifest.json")
MAIN_JAVA = os.path.join(ROOT, "app", "src", "com", "zd", "fitself", "MainActivity.java")
MANIFEST_XML = os.path.join(ROOT, "app", "AndroidManifest.xml")
REPO_RAW = "https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/"
FIXED_ZIP_TIME = (2026, 1, 1, 0, 0, 0)


def sha256_bytes(b):
    return hashlib.sha256(b).hexdigest()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def walk_files(root, rel_prefix=""):
    out = {}
    if not os.path.isdir(root):
        return out
    for dirpath, _dirnames, filenames in os.walk(root):
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            out[rel_prefix + rel] = full
    return out


def native_hashes():
    """安卓原生壳指纹：改到这些文件才算新完整包基线（清单里的版本号字段不算）。"""
    h = {}
    src_dir = os.path.join(ROOT, "app", "src")
    for rel, full in walk_files(src_dir).items():
        h["src/" + rel] = sha256_file(full)
    res_dir = os.path.join(ROOT, "app", "res")
    for rel, full in walk_files(res_dir).items():
        if rel.endswith(".png") and "/mipmap-" in "/" + rel:
            # 每次构建 make_icons.py 可能重复生成图标，不把图标当原生逻辑变化
            continue
        h["res/" + rel] = sha256_file(full)
    if os.path.isfile(MANIFEST_XML):
        txt = open(MANIFEST_XML, encoding="utf-8").read()
        txt = re.sub(r'android:versionCode="[^"]*"', 'android:versionCode="*"', txt)
        txt = re.sub(r'android:versionName="[^"]*"', 'android:versionName="*"', txt)
        h["AndroidManifest.xml"] = sha256_bytes(txt.encode("utf-8"))
    return h


def www_snapshot():
    snap = {}
    for rel, full in sorted(walk_files(WWW).items()):
        snap[rel] = {"size": os.path.getsize(full), "sha256": sha256_file(full)}
    return snap


def load_json(path, dft=None):
    try:
        return json.load(open(path, encoding="utf-8"))
    except Exception:
        return dft


def dump_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


def write_zip(path, files, manifest):
    """确定性 zip：固定时间戳、排序路径，便于重复构建哈希一致。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path):
        os.remove(path)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        def add_bytes(arcname, data):
            zi = zipfile.ZipInfo(arcname, date_time=FIXED_ZIP_TIME)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = 0o644 << 16
            z.writestr(zi, data)
        mbytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
        add_bytes("lite_manifest.json", mbytes)
        for rel in sorted(files):
            full = files[rel]
            add_bytes(rel, open(full, "rb").read())


def prune_old_zips(current_ver):
    """只留当前版 + 上一版轻量包，避免仓库无限膨胀。"""
    try:
        names = [n for n in os.listdir(UPD_DIR) if re.match(r"^fit-self-lite-v.+\.zip$", n)]
    except Exception:
        return
    def keyof(n):
        v = n[len("fit-self-lite-v"):-len(".zip")]
        return [int(x) if x.isdigit() else 0 for x in re.split(r"[.\-]", v)]
    names.sort(key=keyof)
    cur_name = "fit-self-lite-v%s.zip" % current_ver
    keep = set([cur_name])
    older = [n for n in names if n != cur_name]
    if older:
        keep.add(older[-1])
    for n in names:
        if n not in keep:
            try:
                os.remove(os.path.join(UPD_DIR, n))
            except Exception:
                pass


def main():
    ver = load_json(VER_JSON)
    if not ver:
        raise SystemExit("读不到 static/version.json")
    app_version = str(ver["app_version"])
    version_code = int(ver.get("version_code", 0))
    os.makedirs(UPD_DIR, exist_ok=True)

    native_now = native_hashes()
    native_now_hash = sha256_bytes(json.dumps(native_now, ensure_ascii=False, sort_keys=True).encode("utf-8"))
    base = load_json(BASE_MANIFEST)
    www_now = www_snapshot()

    native_changed = False
    if not base or base.get("native_hash") != native_now_hash or not base.get("www"):
        native_changed = True

    if native_changed:
        # 改了原生壳：本次必须发完整 APK，并把当前版本立为新基线
        m = re.search(r"LITE_NATIVE_BASELINE\s*=\s*(\d+)", open(MAIN_JAVA, encoding="utf-8").read())
        java_baseline = int(m.group(1)) if m else -1
        if java_baseline != version_code:
            raise SystemExit(
                "原生壳有改动：请把 MainActivity.java 的 LITE_NATIVE_BASELINE 改为 %d（当前 %s），"
                "并确认 version_code 已递增；本次需要作为新的完整 APK 基线。" % (version_code, java_baseline))
        base = {
            "base_version": app_version,
            "native_code": version_code,
            "created": datetime.date.today().isoformat(),
            "native_hash": native_now_hash,
            "native": native_now,
            "www": www_now,
        }
        dump_json(BASE_MANIFEST, base)
    else:
        # 同一原生基线：对比基线 www，挑出所有变更/新增文件（累计，不是只跟上个版本比）
        changed = {}
        all_files = walk_files(WWW)
        for rel, meta in www_now.items():
            old = base["www"].get(rel)
            if not old or old.get("sha256") != meta["sha256"]:
                changed[rel] = all_files[rel]
        www_now = base["www"]  # 保留基线清单用于下一版继续累计

    base_version = str(base["base_version"])
    native_code = int(base["native_code"])

    if native_changed:
        files_to_pack = {}
    else:
        files_to_pack = changed

    file_entries = []
    for rel in sorted(files_to_pack):
        full = files_to_pack[rel]
        file_entries.append({"path": rel, "size": os.path.getsize(full), "sha256": sha256_file(full)})

    manifest = {
        "version": app_version,
        "version_code": version_code,
        "native_code": native_code,
        "min_native_code": native_code,
        "base_content": base_version,
        "created": datetime.date.today().isoformat(),
        "files": file_entries,
        "note": "App 整包轻量更新包：相对原生壳基线 v%s 的累计变更文件，手机端任意旧版可直接一步套到 v%s" % (base_version, app_version),
    }
    zname = "fit-self-lite-v%s.zip" % app_version
    zpath = os.path.join(UPD_DIR, zname)
    write_zip(zpath, files_to_pack, manifest)
    zsha = sha256_file(zpath)
    zsize = os.path.getsize(zpath)

    lite = {
        "enabled": True,
        "version": app_version,
        "version_code": version_code,
        "native_code": native_code,
        "min_native_code": native_code,
        "base_content": base_version,
        "url": REPO_RAW + "updates/" + zname,
        "size": zsize,
        "sha256": zsha,
        "files": [e["path"] for e in file_entries],
        "created": manifest["created"],
        "note": manifest["note"],
    }
    ver["lite"] = lite
    dump_json(VER_JSON, ver)
    prune_old_zips(app_version)

    print("== App 轻量更新包 ==")
    print("版本: v%s (code %s) | 原生基线: v%s (native_code %s) | 原生壳变化: %s" % (
        app_version, version_code, base_version, native_code, "是（完整 APK 基线）" if native_changed else "否（轻量累计）"))
    print("轻量包: static/updates/%s | %d bytes | sha256=%s" % (zname, zsize, zsha[:16]))
    print("包含文件 %d 个: %s" % (len(files_to_pack), ", ".join(sorted(files_to_pack)) if files_to_pack else "(本次无网页文件差异)"))


if __name__ == "__main__":
    main()