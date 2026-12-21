#!/usr/bin/env python3
# 自健 FitSelf v2.3.1：训练节奏（慢/标准/快）自动化测试——跟拍计数不再每拍 1 次、AI 示范动画同步变速
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8769
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

STUB = """
window.__spy = {vib: 0};
window.FitApp = {
  getVersionName: function(){ return '2.5.0'; }, getVersionCode: function(){ return 8; },
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; }, setKeepScreenOn: function(){},
  downloadAndInstall: function(){}, installPending: function(){}, speak: function(){}, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){}
};
"""
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.add_init_script(STUB)
        page.route("**/*", lambda route: route.abort() if ("githubusercontent.com" in route.request.url or "jsdelivr.net" in route.request.url) else route.continue_())
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)

        print("[1] 设置页：训练节奏三档（默认标准）")
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="set-tempo"]')
        chips = page.locator('[data-act="set-tempo"]')
        check("训练节奏 3 个选项", chips.count() == 3, [chips.nth(i).inner_text() for i in range(chips.count())])
        check("默认选中标准", page.locator('[data-act="set-tempo"].on').get_attribute("data-id") == "normal", page.locator('[data-act="set-tempo"].on').inner_text())
        check("设置说明写明“不是每拍都算 1 次”", "不是每拍都算 1 次" in page.locator("#page").inner_text())
        page.locator('[data-act="set-tempo"][data-id="slow"]').scroll_into_view_if_needed()
        page.click('[data-act="set-tempo"][data-id="slow"]')
        time.sleep(0.3)
        check("切到慢速写入设置", page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').tempo") == "slow")
        check("慢速选中高亮", page.locator('[data-act="set-tempo"].on').get_attribute("data-id") == "slow")
        check("AI 示范动画速度变量 --ai-t = 1.5", page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ai-t').trim()") == "1.5", page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ai-t')"))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_tempo_settings.png"))

        print("[2] 动作详情：节奏换算结果写清楚")
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.fill("#lib-q", "徒手深蹲")
        time.sleep(0.3)
        page.locator('.ex-item:has-text("徒手深蹲")').first.click()
        page.wait_for_selector(".sheet-title")
        sh = page.locator(".sheet-panel").inner_text()
        # 徒手深蹲 88 BPM、原 2 拍/次；慢速 3.2 秒 → ceil(3.2*88/60)=5 拍 → 3.4 秒
        check("详情写明当前节奏“慢速”与每 5 拍（约 3.4 秒）1 次", "当前训练节奏“慢速”" in sh and "每 5 拍（约 3.4 秒）完成 1 次" in sh, [l for l in sh.split("\n") if "节奏" in l][:2])
        page.screenshot(path=os.path.join(ROOT, "tests/shot_tempo_detail.png"))
        # 切到快速：1.5 秒 → ceil(1.5*88/60)=3 拍 → 2.0 秒（不低于原 2 拍）
        page.click('[data-act="close-sheet"]'); time.sleep(0.2)
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="set-tempo"]')
        page.locator('[data-act="set-tempo"][data-id="fast"]').scroll_into_view_if_needed()
        page.click('[data-act="set-tempo"][data-id="fast"]'); time.sleep(0.2)
        check("快速 --ai-t = 0.8", page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--ai-t').trim()") == "0.8")
        page.click('#tabbar button[data-tab="sport"]'); page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]'); page.wait_for_selector(".ex-item")
        page.fill("#lib-q", "徒手深蹲"); time.sleep(0.3)
        page.locator('.ex-item:has-text("徒手深蹲")').first.click(); page.wait_for_selector(".sheet-title")
        sh2 = page.locator(".sheet-panel").inner_text()
        check("快速：每 3 拍（约 2 秒）1 次", "当前训练节奏“快速”" in sh2 and "每 3 拍（约 2 秒）完成 1 次" in sh2, [l for l in sh2.split("\n") if "节奏" in l][:2])
        page.click('[data-act="close-sheet"]'); time.sleep(0.2)

        print("[3] 训练播放器（标准）：计数速度是真人数，不是每拍 1 次")
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="set-tempo"]')
        page.locator('[data-act="set-tempo"][data-id="normal"]').scroll_into_view_if_needed()
        page.click('[data-act="set-tempo"][data-id="normal"]'); time.sleep(0.2)
        page.click('#tabbar button[data-tab="home"]')
        page.wait_for_selector(".plan-card")
        page.locator('.plan-card:has-text("全身新手入门")').click()
        page.wait_for_selector(".sheet-title")
        page.locator('.sheet-actions [data-act="start-plan"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        prep = page.locator(".p-set").inner_text()
        check("准备页提示标准节奏约 2.7 秒/次", "标准节奏 2.7 秒/次" in prep, prep)
        page.click('[data-act="skip-rest"]'); time.sleep(0.3)
        wl = page.locator(".p-set").inner_text()
        check("播放器写明 每 4 拍 1 次（约 2.7 秒 1 次）", "每 4 拍 1 次（约 2.7 秒 1 次）" in wl, wl)
        time.sleep(5.8)
        r = int(page.locator("#p-big").inner_text())
        check("5.8+0.3 秒内只记 2 次（旧版每拍 1 次约 8 次）", r == 2, f"reps={r}")
        page.screenshot(path=os.path.join(ROOT, "tests/shot_tempo_player.png"))
        # 暂停退出播放器
        page.click('[data-act="end"]'); time.sleep(0.2)
        page.click('[data-act="confirm-end"]'); time.sleep(0.3)
        if page.locator('[data-act="close-player"]').count(): page.locator('[data-act="close-player"]').last.click()

        print("[4] 重载后设置保持")
        page.reload(); page.wait_for_selector(".hero", timeout=8000)
        check("重载后 tempo 仍为标准", page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').tempo") == "normal")
        check("JS 错误：无", not errors, errors[:3])
        browser.close()
except Exception as e:
    errors.append("EXCEPTION: " + repr(e))
finally:
    srv.terminate()
print("\nJS 错误: " + (str(errors[:5]) if errors else "无"))
print("失败项: " + (str(failures) if failures else "无"))
sys.exit(1 if (failures or errors) else 0)