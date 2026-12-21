#!/usr/bin/env python3
# 自健 FitSelf v2.6.0：更新提醒弹窗 + 轻量更新 自动化测试
# 覆盖：每次启动自动弹窗列出新版本更新内容 / 首页横幅与红点 / 立即更新下载进度与失败重试 /
#       点「检查更新」即时反馈（按钮检查中 + 实时阶段） / 跨级轻量补丁 v1→v2→v3 合并与弹窗明细 /
#       轻量更新记录持久化 / 新增 AI 示范视频触发轻量更新弹窗 / 全部源失败如实提示 / 360px 窄屏无溢出
import subprocess, time, sys, os, json, pathlib, copy
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8772
VER = pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8")
VERJ = json.loads(VER)
APP_VER = VERJ["app_version"]
NEW_APK = "fit-self-v%s.apk" % APP_VER
PATCH2 = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v2.json")).read_text(encoding="utf-8")
PATCH3 = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v3.json")).read_text(encoding="utf-8")
INDEX_TXT = pathlib.Path(os.path.join(ROOT, "static/videos/index.json")).read_text(encoding="utf-8")
INDEX = json.loads(INDEX_TXT)

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

CORS = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}
VER_NO_DATA_UPDATE = dict(VERJ, data_version=1)   # 动作库不更新的版本清单（隔离测 App 更新）

def stub(ver_name, ver_code):
    return ("""
window.__spy = {spoken: [], stopped: 0, vib: 0, installs: [], pending: 0};
window.FitApp = {
  getVersionName: function(){ return '%s'; },
  getVersionCode: function(){ return %d; },
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; }, setKeepScreenOn: function(){},
  downloadAndInstall: function(u, s, n){ window.__spy.installs.push([u, s, n]); },
  installPending: function(){ window.__spy.pending++; },
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){ window.__spy.stopped++; },
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){}
};
""" % (ver_name, ver_code))

def new_ctx(browser, ver_name, ver_code, handler):
    ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(stub(ver_name, ver_code))
    page.route("**/*", handler)
    return ctx, page

def base_route(state):
    """state 是可变 dict，用来在测试中途切换远端返回内容（模拟“新版本刚发布”）"""
    def handle(route):
        u = route.request.url
        if "version.json" in u:
            if state.get("delay"):
                time.sleep(state["delay"])
            v = state.get("ver") or VER_NO_DATA_UPDATE
            return route.fulfill(status=200, headers=CORS, body=json.dumps(v, ensure_ascii=False))
        if "patch_v2.json" in u:
            if not state.get("patches"): return route.fulfill(status=404, headers=CORS, body="{}")
            return route.fulfill(status=200, headers=CORS, body=PATCH2)
        if "patch_v3.json" in u:
            if not state.get("patches"): return route.fulfill(status=404, headers=CORS, body="{}")
            return route.fulfill(status=200, headers=CORS, body=PATCH3)
        if "videos/index.json" in u:
            idx = state.get("index") or INDEX
            return route.fulfill(status=200, headers=CORS, body=json.dumps(idx, ensure_ascii=False))
        if "/videos/" in u or "githubusercontent.com" in u or "jsdelivr.net" in u:
            return route.abort()
        return route.continue_()
    return handle

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 每次启动（登录）自动弹窗：发现新版本 v%s + 列出更新内容" % APP_VER)
        state = {"ver": VER_NO_DATA_UPDATE}
        ctx, page = new_ctx(browser, "2.5.0", 8, base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dlg = page.locator("#upd-modal .upd-dialog")
        dtxt = dlg.inner_text()
        check("启动后自动弹出更新弹窗", page.locator("#upd-modal").is_visible())
        check("弹窗标题为 发现新版本 v%s" % APP_VER, ("发现新版本 v" + APP_VER) in dlg.locator(".upd-title").inner_text(), dlg.locator(".upd-title").inner_text())
        check("弹窗写明当前版本与安装包大小", ("当前 v2.5.0" in dtxt) and ("MB" in dtxt or "来自 GitHub Release" in dtxt), dtxt.replace("\n", " ")[:120])
        cl_lines = [l for l in VERJ["changelog"].split("\n") if l.strip()]
        check("弹窗逐条列出更新内容（条数与 changelog 一致）", dlg.locator(".ul-log-li").count() == len(cl_lines), [dlg.locator(".ul-log-li").count(), len(cl_lines)])
        check("更新内容含关键说明（自动弹窗 / 轻量更新 / 修复）", all(k in dtxt for k in ["每次打开 App", "轻量更新", "逐级叠加轻量补丁"]))
        check("有「立即更新」和「稍后再说」两个按钮", dlg.locator('.upd-btns [data-act="install"]').count() == 1 and dlg.locator('.upd-btns [data-act="close-upd"]').count() == 1 and "稍后再说" in dlg.locator('.upd-btns').inner_text(), dlg.locator('.upd-btns').inner_text().replace("\n"," "))
        check("旧版无轻量更新通道时回退完整安装包按钮", "立即更新" in dlg.locator('.upd-btns [data-act="install"]').inner_text(), dlg.locator('.upd-btns [data-act="install"]').inner_text().strip())
        check("更新内容为多行排版（不是一坨纯文本）", dlg.locator(".ul-log-li").count() >= 5)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_upd_modal_app.png"))
        # 首页横幅 + 顶部/底栏提示
        dlg.locator('.upd-x').click()
        time.sleep(0.25)
        check("点稍后再说关闭弹窗", not page.locator("#upd-modal").is_visible())
        check("首页顶部有更新横幅（含版本和更新内容摘要）", page.locator(".banner.upd").count() == 1 and (("发现新版本 v" + APP_VER) in page.locator(".banner.upd").inner_text()) and ("查看更新内容" in page.locator(".banner.upd").inner_text()), page.locator(".banner.upd").inner_text().replace("\n", " ") if page.locator(".banner.upd").count() else "")
        check("页头数据徽标提示 有新版本", "有新版本" in page.locator("#top-data").inner_text(), page.locator("#top-data").inner_text())
        check("底栏「我的」有红点", page.locator('#tabbar button[data-tab="mine"] .dot').count() == 1)
        page.click(".banner.upd")
        time.sleep(0.25)
        check("点首页横幅「查看更新内容」再次打开弹窗", page.locator("#upd-modal").is_visible() and (("发现新版本 v" + APP_VER) in page.locator("#upd-modal .upd-title").inner_text()))

        print("[2] 立即更新：原生下载参数 + 进度 + 失败重试 + 未知应用权限")
        dlg = page.locator("#upd-modal .upd-dialog")
        dlg.locator('[data-act="install"]').click()
        time.sleep(0.2)
        ins = page.evaluate("window.__spy.installs")
        check("点立即更新调用原生下载（GitHub Release 直链 + APK 文件名 + SHA256）",
              len(ins) == 1 and ins[0][0].endswith("/v%s/%s" % (APP_VER, NEW_APK)) and ins[0][2] == NEW_APK and isinstance(ins[0][1], str), ins)
        page.evaluate("window.__updateEvent({type:'progress', pct:42})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("下载进度实时显示在弹窗（正在下载 v%s… 42%%）" % APP_VER, ("正在下载 v" + APP_VER) in t and "42%" in t, t.replace("\n", " ")[:80])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_upd_modal_download.png"))
        page.evaluate("window.__updateEvent({type:'error', msg:'网络断了'})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("下载失败弹窗写明原因并提供重试", "更新失败" in t and "网络断了" in t and page.locator('#upd-modal [data-act="install"]').count() == 1)
        page.locator('#upd-modal [data-act="install"]').click()
        time.sleep(0.2)
        check("点重试再次调用原生下载", len(page.evaluate("window.__spy.installs")) == 2)
        page.evaluate("window.__updateEvent({type:'need_permission'})")
        time.sleep(0.15)
        t = page.locator("#upd-modal .upd-dialog").inner_text()
        check("缺“安装未知应用”权限时提示继续安装", "需要允许" in t and "继续安装" in t)
        page.locator('#upd-modal [data-act="install"]').click()
        time.sleep(0.1)
        check("点继续安装调用 installPending 返回系统授权页", page.evaluate("window.__spy.pending") == 1)

        print("[3] 每次启动都会提醒（关掉后重新打开 App 仍弹窗）")
        page.reload()
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        check("重新打开 App 再次弹出更新提醒", ("发现新版本 v" + APP_VER) in page.locator("#upd-modal .upd-title").inner_text())
        ctx.close()

        print("[4] 点「检查更新」立即有反应：按钮变检查中 + 实时阶段 + 轻量更新跨级补丁弹窗")
        state = {"ver": VER_NO_DATA_UPDATE, "patches": False}   # 启动时：无更新
        ctx, page = new_ctx(browser, VERJ["app_version"], VERJ["version_code"], base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(1.0)
        check("启动自动检查无更新时不弹窗、不打扰", not page.locator("#upd-modal").is_visible())
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#btn-check-update")
        page.locator("#btn-check-update").scroll_into_view_if_needed()
        # 模拟远端刚发布了 v3 轻量补丁；同步在页面内点击并立刻读取 DOM（fetch 回调是异步的，此刻必然处于“检查中”）
        state["ver"] = dict(VERJ)      # data_version=3
        state["patches"] = True
        mid = page.evaluate("""() => {
            var b = document.getElementById('btn-check-update'); b.click();
            return { txt: b.textContent, dis: b.disabled, mid: document.getElementById('update-box').innerText };
        }""")
        check("点击后按钮立即变「检查中…」并禁用", mid["txt"].strip() == "检查中…" and mid["dis"] is True, [mid["txt"], mid["dis"]])
        check("更新框实时显示阶段（正在检查更新 + 正在连接 GitHub raw）", "正在检查更新" in mid["mid"] and "GitHub raw" in mid["mid"], mid["mid"].replace("\n", " ")[:100])
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=9000)
        dtxt = page.locator("#upd-modal .upd-dialog").inner_text()
        check("合并完成自动弹出「已自动完成轻量更新」弹窗", "已自动完成轻量更新" in dtxt, dtxt.replace("\n", " ")[:100])
        check("弹窗写明不用重装、只下载了 xx KB", ("不用重装 App" in dtxt) and ("只下载了 约" in dtxt) and ("KB" in dtxt), [l for l in dtxt.split("\n") if "只下载" in l][:1])
        rows = page.locator("#upd-modal .upd-row").all_inner_texts()
        rows_flat = " | ".join(r.replace("\n", " ") for r in rows)
        check("弹窗明细：动作库 v1 → v3 新增 20 个动作、更新 1 个动作", ("动作库 v1 → v3" in rows_flat) and ("新增 20 个动作" in rows_flat) and ("更新 1 个动作" in rows_flat), rows_flat)
        check("弹窗明细：新增 2 套训练计划", ("训练计划" in rows_flat) and ("新增 2 套" in rows_flat), rows_flat)
        check("弹窗尾部写明更新后状态（v3 · 113 个动作）", "动作库 v3" in dtxt and "113 个动作" in dtxt, [l for l in dtxt.split("\n") if "当前" in l][:1])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_upd_modal_data.png"))
        page.locator('#upd-modal .upd-x').click()
        time.sleep(0.25)
        st = page.evaluate("({dv:localStorage.getItem('fss_data_version'), n:JSON.parse(localStorage.getItem('fss_exercises_v1')||'[]').length, pl:JSON.parse(localStorage.getItem('fss_plans_v1')||'[]').length, log:JSON.parse(localStorage.getItem('fss_update_log_v1')||'[]')})")
        check("本地数据逐级合并到 v3（113 动作 / 10 计划）", str(st["dv"]) == "3" and st["n"] == 113 and st["pl"] == 10, [st["dv"], st["n"], st["pl"]])
        check("轻量更新写入本机更新记录", len(st["log"]) >= 1 and ("动作库 v1 → v3" in st["log"][0]["detail"]) and ("只下载了" in st["log"][0]["detail"]), st["log"][0]["detail"][:90] if st["log"] else "")
        toast_txt = page.locator("#toast").inner_text()
        check("提示条说明轻量更新结果", ("轻量更新完成" in toast_txt) and ("动作库 v1 → v3" in toast_txt), toast_txt[:90])
        ub = page.locator("#update-box").inner_text()
        check("更新框显示：本次已轻量更新 + 已是最新版本", ("本次已轻量更新" in ub) and ("已是最新版本" in ub), ub.replace("\n", " ")[:110])
        check("更新框显示检查时间、更新源、耗时", ("上次检查" in ub) and ("更新源" in ub) and ("耗时" in ub) and ("毫秒" in ub or "秒" in ub), [l for l in ub.split("\n") if "上次检查" in l][:1])
        check("更新框保留最近更新记录", ("最近更新记录" in ub) and page.locator("#update-box .ulog-row").count() >= 1)
        check("检查结束后按钮恢复「检查更新」且可点", page.locator("#btn-check-update").inner_text().strip() == "检查更新" and not page.locator("#btn-check-update").is_disabled())
        check("页头数据徽标更新为 v3", "v3" in page.locator("#top-data").inner_text(), page.locator("#top-data").inner_text())
        page.screenshot(path=os.path.join(ROOT, "tests/shot_upd_box_after.png"))

        print("[5] 再点一次检查更新：已是最新 → 明确提示，不再弹窗")
        page.click("#btn-check-update")
        page.wait_for_function("() => { var b = document.getElementById('btn-check-update'); return b && !b.disabled && document.getElementById('update-box').innerText.indexOf('已是最新版本') >= 0; }", timeout=9000)
        time.sleep(0.2)
        ub2 = page.locator("#update-box").inner_text()
        t2 = page.locator("#toast").inner_text()
        check("提示已是最新版本（App + 动作库 + 动作数 + 示范视频数）", ("已是最新版本" in t2) and ("App v" + VERJ["app_version"] in t2) and ("113 个动作" in t2), t2[:110])
        check("无更新时不弹窗", not page.locator("#upd-modal").is_visible())
        check("更新框显示 已是最新版本", "已是最新版本" in ub2, ub2.replace("\n", " ")[:90])
        ctx.close()

        print("[6] 新增 AI 示范视频也算轻量更新：启动自动弹窗列出新增视频")
        idx2 = copy.deepcopy(INDEX)
        idx2["videos"]["Pushups"] = copy.deepcopy(INDEX["videos"]["Bodyweight_Squat"])
        state = {"ver": VER_NO_DATA_UPDATE, "patches": False, "index": idx2}
        ctx, page = new_ctx(browser, VERJ["app_version"], VERJ["version_code"], base_route(state))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        dtxt = page.locator("#upd-modal .upd-dialog").inner_text()
        rows_flat = " | ".join(r.replace("\n", " ") for r in page.locator("#upd-modal .upd-row").all_inner_texts())
        check("启动自动弹窗：已自动完成轻量更新", "已自动完成轻量更新" in dtxt)
        check("弹窗列出新增 AI 示范视频（标准俯卧撑）", ("AI 示范视频" in rows_flat) and ("新增 1 个：标准俯卧撑" in rows_flat), rows_flat)
        check("弹窗写明只下载了索引大小", ("只下载了" in dtxt) and ("KB" in dtxt or "B" in dtxt), [l for l in dtxt.split("\n") if "只下载" in l][:1])
        check("当前示范视频数变为 2", "2 个 AI 示范视频" in dtxt, [l for l in dtxt.split("\n") if "当前" in l][:1])
        page.locator('#upd-modal .upd-x').click()
        time.sleep(0.25)
        check("首页出现绿色轻量更新横幅并写明新增视频名", page.locator(".banner.data").count() == 1 and ("标准俯卧撑" in page.locator(".banner.data").inner_text()), page.locator(".banner.data").inner_text().replace("\n", " ")[:110] if page.locator(".banner.data").count() else "")
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#update-box")
        mine = page.locator("#page").inner_text()
        check("设置页计数：已上线 2 个动作", "已上线 2 个动作" in mine.replace("\n", " "), [l for l in mine.split("\n") if "已上线" in l][:1])
        ctx.close()

        print("[7] 全部更新源失败：如实提示失败原因，不误报“已是最新”")
        def block_all(route):
            u = route.request.url
            if "127.0.0.1" in u: return route.continue_()
            return route.abort()
        ctx, page = new_ctx(browser, VERJ["app_version"], VERJ["version_code"], block_all)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(1.0)
        check("自动检查失败时不弹窗打扰", not page.locator("#upd-modal").is_visible())
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#btn-check-update")
        page.click("#btn-check-update")
        ub = ""
        for _ in range(30):
            time.sleep(0.2)
            ub = page.locator("#update-box").inner_text()
            if "上次检查失败" in ub: break
        check("更新框显示 上次检查失败 + 原因", "上次检查失败" in ub and "更新源都连不上" in ub, ub.replace("\n", " ")[:120])
        check("失败时不显示 已是最新", "已是最新" not in ub)
        check("失败提示条写明已尝试全部更新源", "检查更新失败" in page.locator("#toast").inner_text() and "4 个源" in page.locator("#toast").inner_text(), page.locator("#toast").inner_text()[:100])
        check("失败后按钮恢复可用", page.locator("#btn-check-update").inner_text().strip() == "检查更新" and not page.locator("#btn-check-update").is_disabled())
        ctx.close()

        print("[8] 360px 窄屏：更新弹窗不横向溢出")
        state = {"ver": VER_NO_DATA_UPDATE}
        ctx, page = new_ctx(browser, "2.5.0", 8, base_route(state))
        page.set_viewport_size({"width": 360, "height": 720})
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector("#upd-modal:not(.hidden) .upd-dialog", timeout=8000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        box = page.evaluate("(function(){var r=document.querySelector('#upd-modal .upd-dialog').getBoundingClientRect();return {l:r.left,r:r.right,w:r.width};})()")
        check("360px 更新弹窗无横向溢出且在屏内", sw <= cw + 1 and box["l"] >= 0 and box["r"] <= cw + 1, [sw, cw, box])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_upd_modal_360.png"))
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