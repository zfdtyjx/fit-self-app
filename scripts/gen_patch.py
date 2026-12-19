#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
自健 FitSelf · 轻量化数据补丁生成器
用法：
  python3 scripts/gen_patch.py --extra scripts/extra_v2.py --version 2
作用：
  1) 用 crawl_open.build(extra) 生成新版动作库
  2) 与当前 app/assets/www/data/exercises.json（旧版基准）逐条对比
  3) 只把新增 / 修改过的动作写入 static/patches/patch_v<version>.json
  4) 同步更新 static/version.json 的 data_version / patch_url
手机端启动 App 或点「检查更新」时只拉取这个增量补丁并合并到本地，不重装 APK。
  5) 如存在 scripts/extra_plans_v<version>.py，同时生成新增内置计划的 plans_upsert
手机端启动 App 或点「检查更新」时只拉取这个增量补丁并合并到本地，不重装 APK。
"""
import json, os, sys, importlib.util, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
import crawl_open  # noqa: E402

BASE_EX = os.path.join(ROOT, "app/assets/www/data/exercises.json")
BASE_PLANS = os.path.join(ROOT, "app/assets/www/data/plans.json")
STATIC_VER = os.path.join(ROOT, "static/version.json")
PATCH_DIR = os.path.join(ROOT, "static/patches")


def load_module(path):
    spec = importlib.util.spec_from_file_location("extra_mod", path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m.EXTRA


def diff(old, new):
    old_map = {x["id"]: x for x in old}
    new_map = {x["id"]: x for x in new}
    upsert = [x for x in new if x["id"] not in old_map or old_map[x["id"]] != x]
    delete = [x["id"] for x in old if x["id"] not in new_map]
    return upsert, delete


def main():
    if "--extra" not in sys.argv or "--version" not in sys.argv:
        raise SystemExit(__doc__)
    extra = load_module(sys.argv[sys.argv.index("--extra") + 1])
    version = int(sys.argv[sys.argv.index("--version") + 1])
    old = json.load(open(BASE_EX, encoding="utf-8"))
    new = crawl_open.build(extra)
    upsert, delete = diff(old, new)
    # 计划增量：只读基线 plans.json + 版本附加计划模块，不改写基线文件
    old_plans = json.load(open(BASE_PLANS, encoding="utf-8"))
    new_plans = list(old_plans)
    plan_mod_path = os.path.join(ROOT, "scripts/extra_plans_v%d.py" % version)
    if os.path.exists(plan_mod_path):
        spec = importlib.util.spec_from_file_location("extra_plans", plan_mod_path)
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        have = {x["id"] for x in new_plans}
        for pl in getattr(m, "PLANS", []):
            if pl["id"] not in have:
                new_plans.append(pl)
    old_pmap = {x["id"]: x for x in old_plans}
    new_pmap = {x["id"]: x for x in new_plans}
    plans_upsert = [x for x in new_plans if x["id"] not in old_pmap or old_pmap[x["id"]] != x]
    plans_delete = [x["id"] for x in old_plans if x["id"] not in new_pmap]
    os.makedirs(PATCH_DIR, exist_ok=True)
    patch = {
        "data_version": version,
        "base_data_version": version - 1,
        "created": datetime.date.today().isoformat(),
        "note": "轻量化增量补丁：只包含新增/修改的动作和训练计划，合并到手机本地存储",
        "exercises_upsert": upsert,
        "exercises_delete": delete,
        "plans_upsert": plans_upsert,
        "plans_delete": plans_delete,
    }
    ppath = os.path.join(PATCH_DIR, "patch_v%d.json" % version)
    json.dump(patch, open(ppath, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    ver = json.load(open(STATIC_VER, encoding="utf-8"))
    ver["data_version"] = version
    ver["patch_url"] = "https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/patches/patch_v%d.json" % version
    json.dump(ver, open(STATIC_VER, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("动作 %d -> %d | upsert %d, delete %d | 计划 %d -> %d | upsert %d, delete %d | %s (%d bytes)" % (
        len(old), len(new), len(upsert), len(delete), len(old_plans), len(new_plans),
        len(plans_upsert), len(plans_delete), ppath, os.path.getsize(ppath)))


if __name__ == "__main__":
    main()