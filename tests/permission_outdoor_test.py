#!/usr/bin/env python3
# 自健 FitSelf v2.3：权限申请（定位/运动与健身/通知）+ 户外跑 GPS 轨迹 + 计步 + 训练完成通知 自动化测试
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8768
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

STUB = """
window.__spy = {notify: [], spoken: [], vib: 0, settingsOpened: 0, asked: [], keep: []};
window.__permState = {location: 'denied', activity: 'denied', notification: 'denied', sdk: 34};
window.__denyPerm = null;
window.FitApp = {
  getVersionName: function(){ return '2.3.0'; },
  getVersionCode: function(){ return 5; },
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; },
  setKeepScreenOn: function(v){ window.__spy.keep.push(!!v); },
  downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify(window.__permState); },
  requestPermission: function(name){
    window.__spy.asked.push(name);
    if (window.__denyPerm === name) {
      setTimeout(function(){ window.__updateEvent({type:'permission', name:name, granted:false, status:window.__permState}); }, 30);
      return;
    }
    window.__permState[name] = 'granted';
    setTimeout(function(){ window.__updateEvent({type:'permission', name:name, granted:true, status:window.__permState}); }, 30);
  },
  openAppSettings: function(){ window.__spy.settingsOpened++; },
  getSteps: function(){ return (window.__stepsRaw == null) ? 5000 : window.__stepsRaw; },
  notifyDone: function(t, x){ window.__spy.notify.push([t, x]); }
};
(function(){
  var geo = {
    watchPosition: function(s, e){ window.__geoCb = s; window.__geoErr = e; return 1; },
    clearWatch: function(){ window.__geoCb = null; },
    getCurrentPosition: function(){}
  };
  try { Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); } catch (e) {}
  window.__geoPush = function(lat, lng, acc){
    if (window.__geoCb) window.__geoCb({ coords: { latitude: lat, longitude: lng, accuracy: acc == null ? 5 : acc } });
  };
})();
"""
CORS = {"Access-Control-Allow-Origin": "*", "Content-Type": "application/json; charset=utf-8"}

def new_page(browser, seed_steps=None):
    ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(STUB)
    if seed_steps is not None:
        page.add_init_script("""
(function(){
  var d = new Date();
  var k = d.getFullYear() + '-' + ('0' + (d.getMonth()+1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  localStorage.setItem('fss_step_v1', JSON.stringify({day: k, base: %d}));
})();
""" % int(seed_steps))
    # 屏蔽外部更新请求，避免测试依赖网络
    page.route("**/*", lambda route: route.abort() if ("githubusercontent.com" in route.request.url or "jsdelivr.net" in route.request.url) else route.continue_())
    return ctx, page

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 首页步数卡 + 我的页权限卡（未开启 → 点“去开启”逐个授权）")
        ctx, page = new_page(browser, seed_steps=4950)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        check("首页显示今日步数卡", page.locator(".step-card").count() >= 1, page.locator(".step-card").inner_text().replace("\n", " ") if page.locator(".step-card").count() else "")
        check("今日步数=传感器累计-当日基准（50 步）", "50" in page.locator(".step-card .sc-val").inner_text(), page.locator(".step-card .sc-val").inner_text())
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector(".perm-row")
        check("我的页出现 3 项权限（定位 / 运动与健身 / 通知）", page.locator(".perm-row").count() == 3, page.locator(".perm-row").count())
        check("未授权时显示“未开启”", page.locator(".perm-badge.off").count() == 3, page.locator(".perm-badge.off").count())
        page.click('.perm-row [data-act="perm-ask"][data-id="location"]')
        page.wait_for_function("document.querySelectorAll('.perm-badge.on').length >= 1", timeout=4000)
        check("点定位“去开启”调用原生授权并变为已开启", page.evaluate("window.__spy.asked").count("location") == 1 and page.evaluate("window.__permState.location") == "granted", page.evaluate("window.__permState"))
        page.click('.perm-row [data-act="perm-ask"][data-id="activity"]')
        page.wait_for_function("document.querySelectorAll('.perm-badge.on').length >= 2", timeout=4000)
        page.click('.perm-row [data-act="perm-ask"][data-id="notification"]')
        page.wait_for_function("document.querySelectorAll('.perm-badge.on').length >= 3", timeout=4000)
        check("三项权限全部开通后均显示已开启", page.locator(".perm-badge.on").count() == 3 and page.locator('.perm-row [data-act="perm-ask"]').count() == 0)
        check("设置含“训练完成发通知”开关", page.locator('[data-act="toggle"][data-id="notifyDone"]').count() == 1)
        page.click('[data-act="open-app-settings"]')
        check("系统应用设置按钮调用原生打开", page.evaluate("window.__spy.settingsOpened") == 1)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_permissions.png"))

        print("[2] 户外跑：开始 → 推送 GPS 点 → 暂停/继续 → 结束保存")
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="outdoor"]')
        page.wait_for_selector("#outdoor-box .od-card")
        check("户外跑页有开始按钮（定位权限已开）", page.locator('[data-act="od-start"]').count() == 1 and page.locator(".perm-box.ok").count() == 1)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_outdoor_idle.png"))
        page.click('[data-act="od-start"]')
        page.wait_for_selector("#od-canvas", timeout=4000)
        check("开始后注册 GPS 监听", page.evaluate("typeof window.__geoCb === 'function'"))
        check("开始时保持屏幕常亮", page.evaluate("window.__spy.keep.length >= 1 && window.__spy.keep[window.__spy.keep.length-1] === true"), page.evaluate("window.__spy.keep"))
        # 6 个点，每个纬度 +0.0001°（约 11.1 米），共约 55.6 米
        for i in range(6):
            page.evaluate("window.__geoPush(%f, 13.2345, 5)" % (0.1000 + i * 0.0001))
            time.sleep(0.08)
        time.sleep(0.6)
        dist_txt = page.locator("#od-dist").inner_text()
        pace_txt = page.locator("#od-pace").inner_text()
        check("6 个 GPS 点算出约 0.06 公里", 0.05 <= float(dist_txt) <= 0.065, dist_txt)
        check("超过 30 米后显示配速", pace_txt != "--", pace_txt)
        check("GPS 状态条显示已定位", "已定位" in page.locator("#od-gps").inner_text(), page.locator("#od-gps").inner_text())
        page.screenshot(path=os.path.join(ROOT, "tests/shot_outdoor_running.png"))
        # 暂停后推送的点不计距离
        page.click('[data-act="od-pause"]')
        page.wait_for_selector('[data-act="od-resume"]')
        d_before = float(page.locator("#od-dist").inner_text())
        page.evaluate("window.__geoPush(0.1010, 13.2345, 5)")
        time.sleep(0.6)
        d_pause = float(page.locator("#od-dist").inner_text())
        check("暂停期间不累计距离", abs(d_pause - d_before) < 0.006, "%s -> %s" % (d_before, d_pause))
        page.click('[data-act="od-resume"]')
        page.wait_for_selector('[data-act="od-pause"]')
        page.evaluate("window.__geoPush(0.1006, 13.2345, 5)")
        time.sleep(0.6)
        check("继续后恢复计距离", float(page.locator("#od-dist").inner_text()) >= d_pause)
        # 等够 10 秒才允许保存到记录
        time.sleep(10.3)
        page.click('[data-act="od-stop"]')
        page.wait_for_selector(".od-done-t", timeout=4000)
        check("结束后显示“已保存到训练记录”", "已保存到训练记录" in page.locator(".od-done-t").inner_text(), page.locator(".od-done-t").inner_text())
        logs = page.evaluate("JSON.parse(localStorage.getItem('fss_logs_v1')||'[]')")
        od = logs[0] if logs else {}
        check("训练记录写入户外跑（outdoor=true，约 55 米）", bool(od.get("outdoor")) and 45 <= (od.get("distanceM") or 0) <= 60, {k: od.get(k) for k in ("planName", "distanceM", "durationSec", "kcal", "pace")})
        check("户外跑估算千卡 > 0", (od.get("kcal") or 0) > 0, od.get("kcal"))
        check("结束后停止 GPS 监听并恢复灭屏", page.evaluate("window.__geoCb === null") and page.evaluate("window.__spy.keep[window.__spy.keep.length-1] === false"), page.evaluate("window.__spy.keep"))
        ntf = page.evaluate("window.__spy.notify")
        check("户外运动完成发系统通知", any("户外运动完成" in n[0] for n in ntf), ntf)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_outdoor_done.png"))

        print("[3] 数据页显示户外跑记录")
        page.click('#tabbar button[data-tab="data"]')
        page.wait_for_selector(".log-card")
        lt = page.locator(".log-card").first.inner_text()
        check("数据页记录含 距离/配速/千卡", ("距离" in lt) and ("配速" in lt) and ("千卡" in lt), lt.replace("\n", " ")[:110])

        print("[4] 训练完成发通知 + 通知权限被拒路径")
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.locator(".ex-item").first.click()
        page.wait_for_selector(".sheet-title")
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        page.click('[data-act="skip-rest"]')
        time.sleep(0.4)
        # 直接点“完成本组/提前完成本组”
        page.locator('#player [data-act="done-set"]').first.click()
        time.sleep(0.4)
        page.locator('#player [data-act="end"]').click()
        page.wait_for_selector(".confirm-box")
        page.locator('.confirm-box [data-act="confirm-end"]').click()
        page.wait_for_selector(".p-summary", timeout=3000)
        page.click('.p-summary [data-act="close-player"]')
        time.sleep(0.3)
        ntf = page.evaluate("window.__spy.notify")
        check("完成训练后发“训练完成”通知", any(n[0] == "训练完成" for n in ntf), ntf[-1] if ntf else "")
        ctx.close()

        print("[5] 定位权限被拒绝时不开始，只提示")
        ctx, page = new_page(browser)
        page.add_init_script("window.__denyPerm = 'location';")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="outdoor"]')
        page.wait_for_selector("#outdoor-box .od-card")
        check("未授权时显示“需要定位权限”和去开启按钮", page.locator(".perm-box").inner_text().find("需要定位权限") >= 0 and page.locator('.perm-box [data-act="perm-ask"]').count() == 1)
        page.click('[data-act="od-start"]')
        time.sleep(0.4)
        check("拒绝后仍停留在开始页（未进入运动）", page.locator("#od-canvas").count() == 0 and page.locator('[data-act="od-start"]').count() == 1)
        check("拒绝后弹出权限未开启提示", "未开启" in page.locator("#toast").inner_text() or "未开启" in page.locator(".perm-box").inner_text(), page.locator("#toast").inner_text())
        ctx.close()

        print("[6] 360px 窄屏：户外跑页面无横向溢出")
        ctx, page = new_page(browser)
        page.set_viewport_size({"width": 360, "height": 780})
        page.add_init_script("window.__permState = {location:'granted', activity:'granted', notification:'granted', sdk:34};")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="outdoor"]')
        page.wait_for_selector("#outdoor-box .od-card")
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 户外跑开始页无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.click('[data-act="od-start"]')
        page.wait_for_selector("#od-canvas", timeout=4000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 户外跑进行页无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_outdoor_360.png"))
        ctx.close()
        browser.close()
finally:
    srv.terminate()

print("\nJS 错误:", errors if errors else "无")
print("失败项:", failures if failures else "无")
sys.exit(1 if (failures or errors) else 0)