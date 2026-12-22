#!/usr/bin/env python3
# 自健 FitSelf v2.6.0：AI 跟练 自动化测试
# 覆盖：首页 AI 跟练入口 + 选课弹层 / 计划详情与动作详情「AI 跟练」按钮 /
#       播放器 AI 跟练舞台（徽标、教练小健、要领气泡、矢量示范） /
#       即使关闭普通“跟拍计数”，AI 跟练仍自动按节拍计数 / v2.8.0 动作要领整组不轮换、不反复语音提醒 /
#       AI 示范占大屏 + 呼吸方法提醒（吸/呼）/ 组间休息预告要领 / 第 2 组只报组数不重复念要领 / 训练总结 / 360px 无横向溢出
import subprocess, time, sys, os, json, pathlib, copy
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8773
VERJ = json.loads(pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8"))
VER_NO_DATA = dict(VERJ, data_version=1, patch_url="")

srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

CORS = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}
STUB = ("""
window.__spy = {spoken: [], stopped: 0, vib: 0};
window.FitApp = {
  getVersionName: function(){ return '%s'; },
  getVersionCode: function(){ return %d; },
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; }, setKeepScreenOn: function(){},
  downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){ window.__spy.stopped++; },
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){}
};
""" % (VERJ["app_version"], VERJ["version_code"]))

def new_ctx(browser, w=400, h=860):
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(STUB)
    def handle(route):
        u = route.request.url
        if "version.json" in u:
            return route.fulfill(status=200, headers=CORS, body=json.dumps(VER_NO_DATA, ensure_ascii=False))
        if "patch_v" in u or "videos/" in u or "githubusercontent.com" in u or "jsdelivr.net" in u:
            return route.abort()
        return route.continue_()
    page.route("**/*", handle)
    return ctx, page

def spoken(page):
    return page.evaluate("window.__spy.spoken")

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 首页 AI 跟练入口 + 选课弹层")
        ctx, page = new_ctx(browser)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.6)
        ah = page.locator(".ah-card")
        ah_txt = ah.inner_text().replace("\n", " ") if ah.count() else ""
        check("首页有 AI 跟练入口卡片", ah.count() == 1)
        check("入口写明 AI 跟练、教练小健、示范/要领/配乐", all(k in ah_txt for k in ["AI 跟练", "小健", "示范", "要领", "配乐"]), ah_txt[:80])
        ah.click()
        page.wait_for_selector("#sheet:not(.hidden) .af-row", timeout=4000)
        check("点入口打开 AI 跟练选课弹层", "AI 跟练" in page.locator("#sheet .sheet-title").inner_text() and "小健" in page.locator("#sheet .sheet-title").inner_text(), page.locator("#sheet .sheet-title").inner_text())
        check("选课弹层列出 8 套内置计划，每套都有「跟练」按钮", page.locator("#sheet .af-row").count() == 8 and page.locator('#sheet .af-row [data-act="start-ai-follow"]').count() == 8, page.locator("#sheet .af-row").count())
        check("弹层说明写明示范 + 要领 + 节拍计数 + 配乐", all(k in page.locator("#sheet .sheet-sub").inner_text() for k in ["示范", "要领", "节拍", "配乐"]))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_follow_sheet.png"))
        page.click('#sheet [data-act="close-sheet"]'); time.sleep(0.25)
        check("关闭弹层回到首页", page.locator("#sheet").is_hidden() if hasattr(page.locator("#sheet"), "is_hidden") else not page.locator("#sheet").is_visible())

        print("[2] 计划详情：有「AI 跟练（小健带练）」和普通训练两个按钮")
        page.locator(".plan-card").first.click()
        page.wait_for_selector("#sheet:not(.hidden) .sheet-actions", timeout=4000)
        b_ai = page.locator('#sheet .sheet-actions [data-act="start-ai-follow"]')
        b_norm = page.locator('#sheet .sheet-actions [data-act="start-plan"]')
        check("计划详情有 AI 跟练按钮（小健带练）", b_ai.count() == 1 and "AI 跟练" in b_ai.inner_text() and "小健" in b_ai.inner_text(), b_ai.inner_text() if b_ai.count() else "")
        check("普通训练按钮保留", b_norm.count() == 1)
        page.click('#sheet [data-act="close-sheet"]'); time.sleep(0.25)

        print("[3] 动作详情：单动作 AI 跟练（先关掉普通跟拍计数，验证 AI 跟练强制跟拍计数）")
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="toggle"][data-id="follow"]')
        page.click('[data-act="toggle"][data-id="follow"]')
        time.sleep(0.3)
        check("已关闭普通跟拍计数", page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').follow") is False)
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.locator('.ex-item:has-text("徒手深蹲")').first.click()
        page.wait_for_selector("#sheet .sheet-title", timeout=4000)
        bs = page.locator('#sheet .sheet-actions [data-act="single-ai-follow"]')
        check("动作详情有「AI 跟练这个动作」按钮", bs.count() == 1 and "AI 跟练这个动作" in bs.inner_text(), bs.inner_text() if bs.count() else "")
        bs.click()
        page.wait_for_selector("#player .af-stage", timeout=5000)
        time.sleep(0.35)
        stg = page.locator("#player .af-stage")
        check("播放器出现 AI 跟练舞台", stg.count() == 1 and stg.is_visible())
        check("舞台徽标为 AI 跟练，教练是小健", "AI 跟练" in page.locator("#player .af-badge").inner_text() and "小健" in page.locator("#player .af-coach").inner_text(), page.locator("#player .af-head").inner_text().replace("\n", " "))
        check("准备阶段标签为 AI 跟练 · 准备开始", "AI 跟练" in page.locator("#player .p-phase").inner_text() and "准备开始" in page.locator("#player .p-phase").inner_text(), page.locator("#player .p-phase").inner_text())
        check("准备阶段显示示范舞台 + 动作要领气泡", stg.get_attribute("data-phase") == "prepare" and "准备" in page.locator("#player .af-b-label").inner_text() and len(page.locator("#player .af-b-text").inner_text().strip()) >= 6, [page.locator("#player .af-b-label").inner_text(), page.locator("#player .af-b-text").inner_text()[:30]])
        check("没有真人视频时用 AI 卡通教练动画示范", page.locator("#player .af-vec svg").count() == 1)
        sp = spoken(page)
        check("准备阶段语音讲解动作名称 + 动作要领 + 呼吸方法", any(("徒手深蹲" in t) and ("动作要领" in t) and ("呼吸方法" in t) for t in sp), sp[:1])
        rl = page.locator("#player .p-rhythm").inner_text().replace("\n", " ")
        check("普通跟拍计数虽已关闭，AI 跟练仍自动「跟拍计数」", "跟拍计数" in rl and "AI 跟拍计数" in rl, rl[:80])
        check("组次说明写明训练节奏与每次用时（自动计数）", ("标准节奏" in page.locator("#player .p-set").inner_text()) and ("秒/次" in page.locator("#player .p-set").inner_text()), page.locator("#player .p-set").inner_text()[:70])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_follow_prepare.png"))

        print("[4] 训练中：AI 跟拍自动计数 + 要领不频繁提醒 + 呼吸方法 + 大屏示范")
        first_cue = page.locator("#player .af-b-text").inner_text()
        page.click('#player [data-act="skip-rest"]')
        page.wait_for_selector('#player .af-stage[data-phase="work"]', timeout=4000)
        check("进入训练中：舞台切到 work，气泡显示核心要领 1/N", "核心要领 1/" in page.locator("#player .af-b-label").inner_text(), page.locator("#player .af-b-label").inner_text())
        page.wait_for_function("() => +(document.getElementById('p-big')||{}).textContent >= 1", timeout=9000)
        check("不点任何按钮，节拍自动把次数计到 1 次以上", int(page.locator("#p-big").inner_text()) >= 1, page.locator("#p-big").inner_text())
        page.wait_for_function("() => +(document.getElementById('p-big')||{}).textContent >= 3", timeout=12000)
        lab2 = page.locator("#player .af-b-label").inner_text()
        txt2 = page.locator("#player .af-b-text").inner_text()
        dots_on = page.locator("#player .af-cue-dots i.on").count()
        check("次数涨到 3 次以上后要领不再频繁轮换（仍是第 1 条核心要领）", lab2.startswith("核心要领 1/") and txt2 == first_cue and len(txt2) >= 6, [lab2, txt2[:34]])
        check("要领进度点仍高亮第 1 条", dots_on == 1 and "on" in page.locator("#player .af-cue-dots i").first.get_attribute("class"))
        sp = spoken(page)
        check("训练中不再语音插播「注意要领」", not any(t.startswith("注意要领：") for t in sp), [t[:30] for t in sp if t.startswith("注意要领")][:2])
        btxt = page.locator("#player .af-breath").inner_text().replace("\n", " ")
        check("训练中显示呼吸方法（深蹲：下放吸气、起身呼气）", "呼吸" in btxt and "下放时吸气" in btxt and "起身发力时呼气" in btxt, btxt[:80])
        bp = page.locator('#player .af-breath [data-breath-phase]')
        check("呼吸有吸/呼节奏提示", bp.count() == 1 and bp.inner_text() in ("吸", "呼"), bp.inner_text() if bp.count() else "")
        geo = page.evaluate("(function(){var st=document.querySelector('#player .af-stage').getBoundingClientRect();var md=document.querySelector('#player .af-media .ai-fig-box').getBoundingClientRect();return {sw:st.width, sh:st.height, mw:md.width, mh:md.height, vw:window.innerWidth};})()")
        check("AI 示范占界面大幅（舞台整行宽、示范画面高度≥260px）", geo["sw"] >= geo["vw"] - 40 and geo["mw"] >= geo["vw"] - 56 and geo["mh"] >= 260, geo)
        check("训练中舞台显示第几组 + 跟拍计数", "1/3" in page.locator("#player .af-meta").inner_text() and "跟拍计数" in page.locator("#player .af-meta").inner_text(), page.locator("#player .af-meta").inner_text())
        check("训练中有节奏器开关按钮", page.locator('#player [data-act="toggle-metronome"]').count() == 1 and "节奏器" in page.locator('#player [data-act="toggle-metronome"]').inner_text())
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_follow_work.png"))

        print("[5] 完成一组进入休息：预告下一组要领；进入第 2 组语音提醒")
        page.click('#player [data-act="done-set"]')
        page.wait_for_selector('#player .af-stage[data-phase="rest"]', timeout=4000)
        check("休息阶段标签为 AI 跟练 · 组间休息", "AI 跟练" in page.locator("#player .p-phase").inner_text() and "组间休息" in page.locator("#player .p-phase").inner_text(), page.locator("#player .p-phase").inner_text())
        check("休息舞台显示教练陪你休息 + 下一组要领", "陪你休息" in page.locator("#player .af-coach").inner_text() and "下一组" in page.locator("#player .af-b-label").inner_text() and len(page.locator("#player .af-b-text").inner_text().strip()) >= 6, [page.locator("#player .af-coach").inner_text(), page.locator("#player .af-b-label").inner_text()])
        check("休息时预告下一组：徒手深蹲", "下一组" in page.locator("#player .p-next").inner_text() and "徒手深蹲" in page.locator("#player .p-next").inner_text(), page.locator("#player .p-next").inner_text())
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_follow_rest.png"))
        n_before = len(spoken(page))
        page.click('#player [data-act="skip-rest"]')
        page.wait_for_selector('#player .af-stage[data-phase="work"]', timeout=4000)
        time.sleep(0.3)
        sp = spoken(page)
        check("进入第 2 组只语音报组数 + 动作名，不再重复动作要领", len(sp) > n_before and any(("第 2 组" in t) and ("徒手深蹲" in t) and ("动作要领" not in t) and ("呼吸方法" not in t) for t in sp[n_before:]), sp[n_before:][:2])
        check("第 2 组舞台显示第 2/3 组", "2/3" in page.locator("#player .af-meta").inner_text(), page.locator("#player .af-meta").inner_text())

        print("[6] 结束训练：总结标注 AI 跟练完成，记录带 aiFollow 标记")
        page.click('#player [data-act="end"]')
        page.wait_for_selector('#player [data-act="confirm-end"]', timeout=3000)
        page.click('#player [data-act="confirm-end"]')
        page.wait_for_selector("#player .p-summary", timeout=4000)
        sum_txt = page.locator("#player .p-summary").inner_text()
        check("训练总结标题标注 AI 跟练", "AI 跟练" in sum_txt and ("已结束并保存" in sum_txt or "跟练完成" in sum_txt), sum_txt.replace("\n", " ")[:60])
        log0 = page.evaluate("JSON.parse(localStorage.getItem('fss_logs_v1')||'[]')[0]||null")
        check("训练记录保存并带 aiFollow=true", bool(log0) and log0.get("aiFollow") is True, log0 and log0.get("planName"))
        page.click('#player .p-summary [data-act="close-player"]'); time.sleep(0.3)
        ctx.close()

        print("[7] 从首页选课直接开始 AI 跟练：计划第 1 个动作（时间型）也能跟练")
        ctx, page = new_ctx(browser)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.5)
        page.click(".ah-card")
        page.wait_for_selector("#sheet .af-row", timeout=4000)
        page.locator('#sheet .af-row [data-act="start-ai-follow"]').first.click()
        page.wait_for_selector("#player .af-stage", timeout=5000)
        check("选课开始后播放器为 AI 跟练计划模式", "AI 跟练" in page.locator("#player .p-phase").inner_text() and page.locator("#player .af-stage").count() == 1)
        page.click('#player [data-act="skip-rest"]')
        page.wait_for_selector('#player .af-stage[data-phase="work"]', timeout=4000)
        check("时间型动作训练中仍有 AI 教练舞台与要领气泡", len(page.locator("#player .af-b-text").inner_text().strip()) >= 6 and "小健" in page.locator("#player .af-coach").inner_text(), page.locator("#player .af-b-text").inner_text()[:30])
        page.click('#player [data-act="end"]'); page.wait_for_selector('#player [data-act="confirm-end"]', timeout=3000); page.click('#player [data-act="confirm-end"]')
        time.sleep(0.4)
        ctx.close()

        print("[8] 360px 窄屏：AI 跟练首页、选课、播放器无横向溢出")
        ctx, page = new_ctx(browser, 360, 780)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.5)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 首页（含 AI 跟练卡片）无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.click(".ah-card"); page.wait_for_selector("#sheet .af-row", timeout=4000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 选课弹层无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.locator('#sheet .af-row [data-act="start-ai-follow"]').first.click()
        page.wait_for_selector("#player .af-stage", timeout=5000)
        page.click('#player [data-act="skip-rest"]')
        page.wait_for_selector('#player .af-stage[data-phase="work"]', timeout=4000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px AI 跟练播放器无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        box = page.locator("#player .af-stage").bounding_box()
        check("360px AI 跟练舞台在屏幕内", box and box["x"] >= 0 and box["x"] + box["width"] <= 361, box)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_ai_follow_360.png"))
        ctx.close()

        print("JS 错误:", errors or "无")
        print("失败项:", failures or "无")
        browser.close()
finally:
    srv.terminate()
sys.exit(0 if (not failures and not errors) else 1)