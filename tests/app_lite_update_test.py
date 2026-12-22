#!/usr/bin/env python3
# 自健 FitSelf v2.7.0+：App 整包轻量更新 自动化测试
# 覆盖：启动弹窗识别轻量包并显示 KB 体积 / 点击只调 downloadAppLite（不下载完整 APK）/
#       lite_progress 进度与 lite_stage 解压提示 / lite_done 自动 reloadApp 并记更新记录 /
#       失败原因 + 重试 + 一键改下完整安装包 / 原生壳基线不匹配回退完整包 / 轻量清单版本不等于最新版回退 /
#       已应用轻量更新后的版本显示（v2.9.0 轻量更新自 v2.8.0 安装包）/ 落后多版本直接拿最新版轻量包 /
#       360px 窄屏弹窗不溢出
import subprocess, time, sys, os, json, pathlib, copy
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8774
VERJ = json.loads(pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8"))
INDEX = json.loads(pathlib.Path(os.path.join(ROOT, "static/videos/index.json")).read_text(encoding="utf-8"))
BASE_VER = VERJ["app_version"]  # 当前安装包版本基线（v2.8.0）

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

CORS = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}
LITE_URL = "https://raw.githubusercontent.com/zfdtyjx/fit-self-app/main/static/updates/fit-self-lite-v2.8.5.zip"
LITE_SHA = "b" * 64

def lite_obj(**over):
    l = {"enabled": True, "version": "2.8.5", "version_code": 15, "native_code": 11, "min_native_code": 11,
         "base_content": BASE_VER, "url": LITE_URL, "size": 53043, "sha256": LITE_SHA,
         "files": ["app.js"], "created": "2026-12-22", "note": "累计轻量包"}
    l.update(over)
    return l

def remote_ver(**over):
    v = dict(VERJ)
    v.update({"app_version": "2.8.5", "version_code": 15, "version_name": "2.8.5",
              "apk_url": "https://github.com/zfdtyjx/fit-self-app/releases/download/v2.8.5/fit-self-v2.8.5.apk",
              "apk_name": "fit-self-v2.8.5.apk", "apk_sha256": "a" * 64, "apk_size": 4075724,
              "data_version": 1, "patch_url": "",
              "changelog": "App 整包轻量更新 2.8.5：\n· 修复小问题，直接拿最新版累计轻量包一步更新",
              "lite": lite_obj()})
    v.update(over)
    return v

def stub(lite_info=None):
    li = lite_info or {"supported": True, "nativeVersion": BASE_VER, "nativeCode": 11, "nativeBaseline": 11, "active": False}
    return ("""
window.__liteInfo = %s;
window.__spy = {lite: [], installs: [], pending: 0, reloads: 0};
window.FitApp = {
  getVersionName: function(){ return window.__liteInfo.nativeVersion || '%s'; },
  getVersionCode: function(){ return window.__liteInfo.nativeCode || 11; },
  getLiteInfo: function(){ return JSON.stringify(window.__liteInfo); },
  downloadAppLite: function(u, s, z, ver){ window.__spy.lite.push([u, s, z, ver]); },
  reloadApp: function(){ window.__spy.reloads++; },
  downloadAndInstall: function(u, s, n){ window.__spy.installs.push([u, s, n]); },
  installPending: function(){ window.__spy.pending++; },
  openUrl: function(){}, vibrate: function(){}, setKeepScreenOn: function(){},
  speak: function(){}, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 1000; }, notifyDone: function(){}
};
""" % (json.dumps(li, ensure_ascii=False), BASE_VER))

def base_route(state):
    def handle(route):
        u = route.request.url
        if "version.json" in u:
            return route.fulfill(status=200, headers=CORS, body=json.dumps(state["ver"], ensure_ascii=False))
        if "patch_v2.json" in u or "patch_v3.json" in u:
            return route.fulfill(status=404, headers=CORS, body="{}")
        if "videos/index.json" in u:
            idx = state.get("index") or INDEX
            return route.fulfill(status=200, headers=CORS, body=json.dumps(idx, ensure_ascii=False))
        if "githubusercontent.com" in u or "jsdelivr.net" in u or "/videos/" in u:
            return route.abort()
        return route.continue_()
    return handle

def new_ctx(browser, handler, lite_info=None, vp=None):
    ctx = browser.new_context(viewport=vp or {"width": 400, "height": 860}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(stub(lite_info))
    page.route("**/*", handler)
    return ctx, page

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 启动自动弹窗：发现新版本 v2.8.5 → 支持轻量更新，只下 KB 级增量")
        state = {"ver": remote_ver()}
        ctx, page = new_ctx(browser, base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dlg = page.locator("#upd-modal .upd-dialog")
        dt = dlg.inner_text()
        check("弹窗标题为 发现新版本 v2.8.5", "发现新版本 v2.8.5" in dlg.locator(".upd-title").inner_text(), dlg.locator(".upd-title").inner_text())
        check("副标题写明轻量更新约 51.8 KB、不用下载 3.9 MB 安装包", "轻量更新约 51.8 KB" in dt and "3.9 MB 安装包" in dt, [l for l in dt.split("\n") if "轻量更新" in l][:1])
        btn = dlg.locator('.upd-btns [data-act="install"]')
        check("主按钮是「立即轻量更新（约 51.8 KB）」", btn.count() == 1 and "立即轻量更新（约 51.8 KB）" in btn.inner_text(), btn.inner_text() if btn.count() else "")
        check("说明写明校验 SHA-256/文件清单、自动应用并重启、不用重装", all(k in dt for k in ["SHA-256", "文件清单", "自动应用并重启", "不用重装"]), dt.replace("\n", " ")[-120:])
        check("首页横幅提示可轻量更新", page.evaluate("document.querySelector('.banner.upd') ? document.querySelector('.banner.upd').innerText : ''").find("可轻量更新，约 51.8 KB") >= 0)
        btn.click()
        time.sleep(0.2)
        calls = page.evaluate("window.__spy.lite")
        check("点击只调 downloadAppLite（URL/SHA256/大小/版本号正确），没调完整 APK 下载",
              len(calls) == 1 and calls[0] == [LITE_URL, LITE_SHA, 53043, "2.8.5"] and page.evaluate("window.__spy.installs.length") == 0, calls)
        page.evaluate("window.__updateEvent({type:'lite_progress', pct:37})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("lite_progress 实时显示进度（正在下载轻量包 v2.8.5… 37%）", "正在下载轻量包 v2.8.5" in t and "37%" in t and "校验 SHA-256" in t, t.replace("\n", " ")[:130])
        page.evaluate("window.__updateEvent({type:'lite_progress', pct:100})")
        page.evaluate("window.__updateEvent({type:'lite_stage', stage:'unzip'})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("lite_stage 显示已校验、正在解压应用", "100%" in t and "已校验 SHA-256，正在解压" in t, t.replace("\n", " ")[:130])
        page.evaluate("window.__updateEvent({type:'lite_done', version:'2.8.5', size:53043})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("lite_done 显示轻量更新已应用、正在重启", "轻量更新已应用，正在重启 App" in t and "v2.8.5" in t, t.replace("\n", " ")[:110])
        time.sleep(0.9)
        check("lite_done 后自动调 reloadApp 重启", page.evaluate("window.__spy.reloads") == 1, page.evaluate("window.__spy.reloads"))
        log = page.evaluate("JSON.parse(localStorage.getItem('fss_update_log_v1')||'[]')")
        check("更新记录写入：已完成 App 轻量更新 v2.8.5 / 只下载了 51.8 KB", bool(log) and log[0]["title"] == "已完成 App 轻量更新 v2.8.5" and "51.8 KB" in log[0]["detail"], log[0] if log else None)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_app_lite_done.png"))
        ctx.close()

        print("[2] 轻量更新失败：写明原因，可重试，也可一键改下完整安装包")
        state = {"ver": remote_ver()}
        ctx, page = new_ctx(browser, base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dlg = page.locator("#upd-modal .upd-dialog")
        dlg.locator('[data-act="install"]').click()
        time.sleep(0.15)
        page.evaluate("window.__updateEvent({type:'lite_error', msg:'轻量包校验失败（SHA-256 不一致），已丢弃'})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("弹窗写明轻量更新失败原因", "更新失败" in t and "SHA-256 不一致" in t and "已丢弃" in t, t.replace("\n", " ")[:120])
        check("有「重试」和「下载完整包」两个按钮", page.locator('#upd-modal [data-act="install"]').count() == 1 and page.locator('#upd-modal [data-act="install-full"]').count() == 1)
        page.locator('#upd-modal [data-act="install"]').click()
        time.sleep(0.15)
        check("点重试再次调用轻量包下载", page.evaluate("window.__spy.lite.length") == 2 and page.evaluate("window.__spy.installs.length") == 0)
        page.evaluate("window.__updateEvent({type:'lite_error', msg:'轻量包大小不符'})")
        time.sleep(0.15)
        page.locator('#upd-modal [data-act="install-full"]').click()
        time.sleep(0.2)
        ins = page.evaluate("window.__spy.installs")
        check("点「下载完整包」回退完整 APK 下载（最新版直链）", len(ins) == 1 and ins[0][0].endswith("/v2.8.5/fit-self-v2.8.5.apk") and ins[0][2] == "fit-self-v2.8.5.apk", ins)
        page.evaluate("window.__updateEvent({type:'progress', pct:42})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("完整包下载进度正常显示", "正在下载 v2.8.5" in t and "42%" in t, t.replace("\n", " ")[:90])
        ctx.close()

        print("[3] 轻量条件不满足时自动回退完整包（不是硬用轻量包）")
        state = {"ver": remote_ver(lite=lite_obj(native_code=12, min_native_code=12))}
        ctx, page = new_ctx(browser, base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dlg = page.locator("#upd-modal .upd-dialog")
        t = dlg.inner_text()
        check("原生壳基线不匹配：弹窗改走完整安装包", "安装包 3.9 MB" in t and "不满足轻量更新条件" in t and "立即更新（下载并安装）" in dlg.locator('.upd-btns [data-act="install"]').inner_text(), t.replace("\n", " ")[:140])
        dlg.locator('.upd-btns [data-act="install"]').click()
        time.sleep(0.2)
        check("此时只调用 downloadAndInstall 完整包，不调用 downloadAppLite", page.evaluate("window.__spy.installs.length") == 1 and page.evaluate("window.__spy.lite.length") == 0)
        ctx.close()

        state = {"ver": remote_ver(lite=lite_obj(version="2.8.4"))}
        ctx, page = new_ctx(browser, base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("轻量清单版本不是最新版（2.8.4 ≠ 2.8.5）：回退完整包", "不满足轻量更新条件" in t and "立即更新（下载并安装）" in page.locator('#upd-modal .upd-btns [data-act="install"]').inner_text(), t.replace("\n", " ")[:120])
        ctx.close()

        print("[4] 已应用轻量更新：显示 v2.9.0（轻量更新自 v2.8.0 安装包），再检查已是最新")
        li_active = {"supported": True, "nativeVersion": BASE_VER, "nativeCode": 11, "nativeBaseline": 11, "active": True,
                     "version": "2.9.0", "baseContent": BASE_VER, "liteSize": 61000, "appliedAt": 1766400000000}
        state = {"ver": remote_ver(app_version="2.9.0", version_code=18, lite=lite_obj(version="2.9.0", version_code=18, size=61000))}
        ctx, page = new_ctx(browser, base_route(state), lite_info=li_active)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(1.0)
        check("启动已应用轻量更新后不弹更新框（已是最新）", not page.locator("#upd-modal").is_visible())
        check("页头版本显示轻量内容版本 v2.9.0", "v2.9.0" in page.locator("#top-ver").inner_text(), page.locator("#top-ver").inner_text())
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#btn-check-update")
        page.locator("#btn-check-update").scroll_into_view_if_needed()
        time.sleep(0.3)
        ub = page.locator("#update-box").inner_text()
        check("更新框显示已是最新 + 轻量更新自安装包 v" + BASE_VER, "已是最新版本" in ub and ("轻量更新，安装包 v" + BASE_VER) in ub, ub.replace("\n", " ")[:140])
        mine = page.locator("#page").inner_text()
        check("设置页 App 版本标明（轻量更新，安装包 v" + BASE_VER + "）", ("v2.9.0（轻量更新，安装包 v" + BASE_VER + "）") in mine, [l for l in mine.split("\n") if "App 版本" in l][:1])
        ctx.close()

        print("[5] 不管落后多少个版本：一律只拿线上最新版轻量包（不逐级下载旧版补丁）")
        li_old = {"supported": True, "nativeVersion": BASE_VER, "nativeCode": 11, "nativeBaseline": 11, "active": True,
                  "version": "2.8.2", "baseContent": BASE_VER, "liteSize": 50000}
        state = {"ver": remote_ver(app_version="2.8.9", version_code=21, lite=lite_obj(version="2.8.9", version_code=21, url=LITE_URL.replace("2.8.5", "2.8.9"), sha256="c" * 64))}
        ctx, page = new_ctx(browser, base_route(state), lite_info=li_old)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dl = page.locator("#upd-modal .upd-dialog")
        check("从 v2.8.2 直接发现最新 v2.8.9 并走轻量更新", "发现新版本 v2.8.9" in dl.locator(".upd-title").inner_text() and "立即轻量更新" in dl.locator('.upd-btns [data-act="install"]').inner_text(), dl.inner_text().replace("\n", " ")[:110])
        dl.locator('.upd-btns [data-act="install"]').click()
        time.sleep(0.2)
        calls = page.evaluate("window.__spy.lite")
        check("只请求最新版 v2.8.9 轻量包（没有请求 2.8.3~2.8.8 任何中间包）",
              len(calls) == 1 and calls[0][0].endswith("fit-self-lite-v2.8.9.zip") and calls[0][3] == "2.8.9", calls)
        ctx.close()

        print("[6] 360px 窄屏：轻量更新弹窗不横向溢出")
        state = {"ver": remote_ver()}
        ctx, page = new_ctx(browser, base_route(state), vp={"width": 360, "height": 720})
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        box = page.evaluate("(function(){var r=document.querySelector('#upd-modal .upd-dialog').getBoundingClientRect();return {l:r.left,r:r.right,w:r.width};})()")
        check("360px 轻量更新弹窗无横向溢出且在屏内", sw <= cw + 1 and box["l"] >= 0 and box["r"] <= cw + 1, [sw, cw, box])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_app_lite_360.png"))
        ctx.close()
        browser.close()
except Exception as e:
    import traceback; traceback.print_exc()
    errors.append("EXCEPTION: " + repr(e))
finally:
    srv.terminate()

print("\nJS 错误:", errors if errors else "无")
print("失败项:", failures if failures else "无")
sys.exit(1 if (failures or errors) else 0)