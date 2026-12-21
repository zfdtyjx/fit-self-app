#!/usr/bin/env python3
# 自健 FitSelf v2.2：热更新多源回退/失败提示 + AI 教练示范与要领讲解 自动化测试
import subprocess, time, sys, os, json, pathlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8767
VER = pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8")
PATCH = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v3.json")).read_text(encoding="utf-8")
PATCH2 = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v2.json")).read_text(encoding="utf-8")
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

VERJ = json.loads(VER)
SPY = ("""
window.__spy = {spoken: [], stopped: 0, vib: 0};
window.FitApp = {
  getVersionName: function(){ return '%s'; },
  getVersionCode: function(){ return %d; },""" % (VERJ["app_version"], VERJ["version_code"])) + """
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; },
  setKeepScreenOn: function(){}, downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){ window.__spy.stopped++; }
};
"""
CORS = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}

def new_page(browser, mode):
    ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(SPY)
    def handle(route):
        u = route.request.url
        if "version.json" in u:
            if mode == "fallback-raw-blocked" and "raw.githubusercontent.com" in u:
                return route.abort()
            if mode == "all-blocked":
                return route.abort()
            return route.fulfill(status=200, headers=CORS, body=VER)
        if "patch_v2.json" in u:
            if mode == "fallback-raw-blocked" and "raw.githubusercontent.com" in u:
                return route.abort()
            if mode == "all-blocked":
                return route.abort()
            return route.fulfill(status=200, headers=CORS, body=PATCH2)
        if "patch_v3.json" in u:
            if mode == "fallback-raw-blocked" and "raw.githubusercontent.com" in u:
                return route.abort()
            if mode == "all-blocked":
                return route.abort()
            return route.fulfill(status=200, headers=CORS, body=PATCH)
        # v2.5.0：示范视频/索引一律拦截，模拟“视频没加载出来”→ 应回退到「小健」矢量示范
        if "/videos/" in u:
            return route.abort()
        return route.continue_()
    page.route("**/*", handle)
    return ctx, page

def dismiss_upd(page):
    """v2.6.0：启动自动检查完成后可能弹出更新弹窗（轻量更新/新版本），关掉后继续测试页面交互"""
    for _ in range(30):
        try:
            if page.locator("#upd-modal:not(.hidden)").count():
                page.evaluate("var m=document.getElementById('upd-modal');if(m&&!m.classList.contains('hidden')){var b=m.querySelector('[data-act=\"close-upd\"]');if(b)b.click();}")
                time.sleep(0.25)
        except Exception:
            pass
        time.sleep(0.1)

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 热更新：raw 被拦时自动回退 jsDelivr，补丁含动作 + 计划")
        ctx, page = new_page(browser, "fallback-raw-blocked")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        ok = False
        for _ in range(24):
            time.sleep(0.4)
            st = page.evaluate("({v:localStorage.getItem('fss_data_version'),n:JSON.parse(localStorage.getItem('fss_exercises_v1')||'[]').length,pl:JSON.parse(localStorage.getItem('fss_plans_v1')||'[]').length})")
            if str(st["v"]) == "3" and st["n"] == 113 and st["pl"] == 10:
                ok = True; break
        check("raw 不通仍通过 CDN 热更到数据 v3（113 动作 / 10 计划）", ok, st)
        check("页头数据徽标 v3", "v3" in page.locator("#top-data").inner_text(), page.locator("#top-data").inner_text())
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#update-box")
        ub = page.locator("#update-box").inner_text()
        check("更新框显示已是最新 + 更新源 CDN", ("已是最新" in ub) and ("CDN" in ub or "Fastly" in ub or "Gcore" in ub), ub.replace("\n", " "))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_update_ok.png"))
        page.click('#tabbar button[data-tab="sport"]')
        time.sleep(0.3)
        check("运动页出现 10 套计划（含 2 套补丁新增）", page.locator(".plan-row").count() == 10, page.locator(".plan-row").count())
        check("补丁计划：出差酒店徒手", page.locator('.plan-row:has-text("出差酒店徒手")').count() == 1)
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        check("动作库 113 个动作", page.locator(".ex-item").count() == 113, page.locator(".ex-item").count())

        print("[2] AI 人物示范（动作详情） + 听讲解")
        page.fill("#lib-q", "深蹲")
        time.sleep(0.2)
        page.locator('.ex-item:has-text("徒手深蹲")').first.click()
        page.wait_for_selector(".sheet-title")
        # v2.5.0：徒手深蹲已上线 AI 真人示范视频；视频取不到时自动回退到矢量 AI 示范
        page.wait_for_selector(".ai-video.failed", timeout=8000)
        check("视频加载失败时回退到 AI 示范面板（.ai-video.failed + .ai-demo）", page.locator(".ai-video.failed").count() == 1 and page.locator(".ai-demo").count() == 1)
        check("失败原因有提示且可重试", "没加载出来" in page.locator(".ai-video.failed").inner_text() and page.locator('.ai-video.failed [data-act="vd-retry"]').count() == 1, page.locator(".ai-video.failed").inner_text().replace("\n", " ")[:60])
        check("动作详情含 AI 示范面板", page.locator(".ai-demo").count() == 1)
        check("AI 示范人物 SVG 已渲染", page.locator(".ai-demo svg .ai-fig").count() == 1)
        pat = page.locator(".ai-demo").get_attribute("data-pattern")
        check("AI 示范按动作匹配到深蹲模式", pat == "squat", pat)
        check("AI 示范文字含要领", "肌肉" in page.locator(".ai-demo").inner_text() or "要领" in page.locator(".ai-demo").inner_text() or "蹲" in page.locator(".ai-demo").inner_text())
        page.click('.ai-demo [data-act="ai-speak"]')
        sp = page.evaluate("window.__spy.spoken")
        check("点听讲解触发中文语音桥接", len(sp) >= 1 and "动作要领" in sp[-1], sp[-1][:40] if sp else "")
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_detail.png"))
        page.click('[data-act="close-sheet"]')
        time.sleep(0.2)

        print("[3] 训练中的 AI 示范与要领讲解插播")
        page.fill("#lib-q", "高抬腿")
        time.sleep(0.2)
        page.locator('.ex-item:has-text("高抬腿")').first.click()
        page.wait_for_selector(".sheet-title")
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        check("准备阶段出现 AI 教练示范卡", page.locator("#player .ai-demo.compact").count() == 1)
        check("高抬腿匹配有氧模式", page.locator("#player .ai-demo.compact").get_attribute("data-pattern") == "cardio", page.locator("#player .ai-demo.compact").get_attribute("data-pattern"))
        sp = page.evaluate("window.__spy.spoken")
        check("新动作开始自动语音讲解要领", len(sp) >= 1 and "高抬腿" in sp[-1] and "动作要领" in sp[-1], sp[-1][:36] if sp else "")
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_prepare.png"))
        page.click('[data-act="skip-rest"]')
        time.sleep(0.5)
        check("训练中出现 AI 要领条", page.locator("#player .ai-live").count() == 1, page.locator("#player .ai-live").inner_text()[:30] if page.locator("#player .ai-live").count() else "")
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_work.png"))
        # 结束训练
        page.click('[data-act="end"]'); page.wait_for_selector(".confirm-box"); page.click('[data-act="confirm-end"]')
        page.wait_for_selector(".p-summary", timeout=3000)
        page.click('.p-summary [data-act="close-player"]')
        time.sleep(0.3)
        check("关闭播放器时停止语音", page.evaluate("window.__spy.stopped") >= 1)
        ctx.close()

        print("[4] 所有更新源都失败时：明确提示失败原因，不误报已是最新")
        ctx, page = new_page(browser, "all-blocked")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(1.5)
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="check-update"]')
        page.click('[data-act="check-update"]')
        ub = ""
        for _ in range(40):
            time.sleep(0.25)
            ub = page.locator("#update-box").inner_text()
            if "上次检查失败" in ub:
                break
        check("更新框显示：上次检查失败", "上次检查失败" in ub, ub.replace("\n", " ")[:110])
        check("失败时不显示 已是最新", "已是最新" not in ub)
        check("仍显示当前版本与动作数", ("v" + VERJ["app_version"]) in ub and "93 个动作" in ub, ub.replace("\n", " ")[:100])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_update_fail.png"))

        print("[5] 设置中 AI 开关生效")
        check("设置含 AI 示范开关", page.locator('[data-act="toggle"][data-id="aiDemo"]').count() == 1)
        check("设置含 AI 语音讲解开关", page.locator('[data-act="toggle"][data-id="aiVoice"]').count() == 1)
        page.click('[data-act="toggle"][data-id="aiDemo"]')
        time.sleep(0.2)
        check("关闭 AI 示范写入设置", page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').aiDemo") is False)
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.locator(".ex-item").first.click()
        page.wait_for_selector(".sheet-title")
        check("关闭 AI 示范后详情无 .ai-demo", page.locator(".ai-demo").count() == 0)
        check("关闭 AI 示范后也不加载 .ai-video", page.locator(".ai-video").count() == 0)
        ctx.close()

        print("[6] 360px 窄屏：AI 详情与播放器无横向溢出")
        ctx, page = new_page(browser, "fallback-raw-blocked")
        page.set_viewport_size({"width": 360, "height": 780})
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        page.click('#tabbar button[data-tab="sport"]')
        time.sleep(0.4)
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.locator(".ex-item").first.click()
        page.wait_for_selector(".sheet-title")
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 动作详情无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.click('[data-act="close-sheet"]'); time.sleep(0.2)
        page.locator(".ex-item").first.click(); page.wait_for_selector(".sheet-title")
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring")
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 播放器无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_360.png"))
        ctx.close()
        browser.close()
finally:
    srv.terminate()

print("\nJS 错误:", errors if errors else "无")
print("失败项:", failures if failures else "无")
sys.exit(1 if (failures or errors) else 0)
