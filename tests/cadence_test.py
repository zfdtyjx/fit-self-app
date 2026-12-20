#!/usr/bin/env python3
# 自健 FitSelf v2.4.0：步频自动配乐自动化测试
# 覆盖：设置开关 / 户外跑计步传感器驱动 BPM（168→180）/ 暂停恢复 / 健走 / 本地音乐保调变速 / GPS 速度估算兜底 / 平均步频入库
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8770
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

STUB = """
window.__sim = { steps: 5000, ok: true };
window.FitApp = {
  getVersionName: function(){ return '2.4.0'; }, getVersionCode: function(){ return 7; },
  openUrl: function(){}, vibrate: function(){}, setKeepScreenOn: function(){},
  downloadAndInstall: function(){}, installPending: function(){}, speak: function(){}, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){},
  getSteps: function(){ return window.__sim.ok ? Math.floor(window.__sim.steps) : -1; }, notifyDone: function(){}
};
window.__feed = async function(spm, ms) {
  var t0 = Date.now(), s0 = window.__sim.steps;
  while (Date.now() - t0 < ms) {
    await new Promise(function(r){ setTimeout(r, 100); });
    window.__sim.steps = Math.round(s0 + spm * (Date.now() - t0) / 60000);
  }
};
"""
SET = "JSON.parse(localStorage.getItem('fss_settings_v1')||'{}')"
def rv(page, expr):
    return page.evaluate("(function(){var R=window.Rhythm;return " + expr + ";})()")
def feed(page, spm, ms):
    page.evaluate("(function(a){ return window.__feed(a[0], a[1]); })", [spm, ms])
def set_settings(page, patch):
    page.evaluate("(function(patch){ var s=" + SET + "; for (var k in patch) s[k]=patch[k]; localStorage.setItem('fss_settings_v1', JSON.stringify(s)); })", patch)
def go_outdoor(page):
    page.wait_for_selector("#tabbar")
    page.click('#tabbar button[data-tab="sport"]')
    page.wait_for_selector("#sport-seg")
    page.click('#sport-seg [data-act="seg"][data-id="outdoor"]')
    page.wait_for_selector('[data-act="od-start"]')

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
        ctx.route("**/*", lambda route: route.abort() if ("githubusercontent.com" in route.request.url or "jsdelivr.net" in route.request.url) else route.continue_())
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.add_init_script(STUB)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)

        print("[1] 设置页：步频自动配乐开关（默认开）")
        page.click('#tabbar button[data-tab="mine"]')
        sw = page.locator('[data-act="toggle"][data-id="cadenceMusic"]')
        sw.scroll_into_view_if_needed()
        check("设置页有步频自动配乐开关且默认开启", sw.count() == 1 and "on" in (sw.get_attribute("class") or ""), sw.get_attribute("class"))
        stxt = page.locator("#page").inner_text()
        check("说明写明对齐区间与本地音乐只是贴近步频", ("130–195" in stxt and "80–145" in stxt and "不是精确对齐原曲" in stxt))
        sw.scroll_into_view_if_needed()
        page.screenshot(path=os.path.join(ROOT, "tests/shot_cadence_settings.png"))
        page.click('[data-act="toggle"][data-id="cadenceMusic"]'); time.sleep(0.3)
        check("关闭后写入 cadenceMusic=false", page.evaluate("(function(){var s=" + SET + ";return s.cadenceMusic;})()") is False)
        page.click('[data-act="toggle"][data-id="cadenceMusic"]'); time.sleep(0.3)
        check("再次打开 cadenceMusic=true", page.evaluate("(function(){var s=" + SET + ";return s.cadenceMusic;})()") is True)

        print("[2] 户外跑：计步传感器步频 168 → 配乐 BPM 自动对齐")
        go_outdoor(page)
        tip = page.locator(".od-tip").inner_text()
        check("开始前提示会播「跑步配乐」并跟着步频", "跑步配乐" in tip and "步频" in tip, tip[:60])
        page.click('[data-act="od-start"]'); time.sleep(0.8)
        check("开始后跑步配乐在播放（style=run）", rv(page, "R.playing") is True and rv(page, "R.style") == "run", [rv(page, "R.playing"), rv(page, "R.style")])
        check("起跑步频未测出前用基准 165 BPM", rv(page, "R.bpm") == 165, rv(page, "R.bpm"))
        check("状态条提示正在测步频", "步频测量中" in page.locator("#od-cad").inner_text(), page.locator("#od-cad").inner_text()[:50])
        feed(page, 168, 13000)
        b1 = rv(page, "R.bpm"); t1 = page.locator("#od-cad").inner_text()
        check("喂 168 步/分后 BPM 对齐到 162–172", 162 <= b1 <= 172, f"bpm={b1}")
        check("状态条显示步频与来源（计步传感器）和 BPM", ("计步传感器" in t1) and ("BPM" in t1) and ("每拍一步" in t1), t1.replace("\n", " "))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_cadence_running.png"))
        feed(page, 180, 13000)
        b2 = rv(page, "R.bpm")
        check("加速到 180 步/分后 BPM 跟着升到 175–186", 175 <= b2 <= 186 and b2 > b1, f"bpm {b1} -> {b2}")

        print("[3] 暂停 / 恢复")
        page.click('[data-act="od-pause"]'); time.sleep(0.6)
        check("暂停后配乐停止", rv(page, "R.playing") is False, rv(page, "R.playing"))
        page.click('[data-act="od-resume"]'); time.sleep(0.7)
        check("恢复后配乐继续", rv(page, "R.playing") is True, rv(page, "R.playing"))
        feed(page, 174, 13000)
        b3 = rv(page, "R.bpm")
        check("恢复后重新测步频，174 步/分 → BPM 168–180", 168 <= b3 <= 180, f"bpm={b3}")
        t3 = page.locator("#od-cad").inner_text()
        check("恢复后状态条显示计步传感器步频", "计步传感器" in t3 and "步频" in t3, t3.replace("\n", " "))

        print("[4] 结束保存：平均步频写入记录")
        page.click('[data-act="od-stop"]'); time.sleep(0.6)
        check("结束后配乐停止", rv(page, "R.playing") is False)
        done = page.locator(".od-card").inner_text()
        log = page.evaluate("JSON.parse(localStorage.getItem('fss_logs_v1')||'[]')[0] || null")
        check("结束页显示平均步频", "平均步频" in done and "步/分" in done, [l for l in done.split("\n") if "步频" in l])
        check("训练记录保存 cadence 且约 170 左右", bool(log) and 160 <= (log.get("cadence") or 0) <= 182, log and log.get("cadence"))

        print("[5] 户外健走：步频 110 → 对齐到健走区间")
        page.click('[data-act="od-clear"]'); time.sleep(0.2)
        page.click('[data-act="od-mode"][data-id="walk"]'); time.sleep(0.2)
        check("健走开始前提示 80–145 步/分", "80–145" in page.locator(".od-tip").inner_text(), page.locator(".od-tip").inner_text()[:70])
        page.click('[data-act="od-start"]'); time.sleep(0.8)
        check("健走起始基准 115 BPM 且仍在播放", rv(page, "R.bpm") == 115 and rv(page, "R.playing") is True, [rv(page, "R.bpm"), rv(page, "R.playing")])
        feed(page, 110, 13000)
        bw = rv(page, "R.bpm")
        check("喂 110 步/分后 BPM 对齐到 104–116", 104 <= bw <= 116, f"bpm={bw}")
        page.click('[data-act="od-pause"]'); time.sleep(0.4)
        page.click('[data-act="od-stop"]'); time.sleep(0.5)
        logw = page.evaluate("JSON.parse(localStorage.getItem('fss_logs_v1')||'[]')[0] || null")
        check("健走记录 cadence 约 105–116", bool(logw) and 104 <= (logw.get("cadence") or 0) <= 116, logw and logw.get("cadence"))
        check("健走名称正确", "户外健走" in (logw or {}).get("planName", ""), logw and logw.get("planName"))

        print("[6] 本地音乐：按步频保调变速（0.85–1.15 倍）")
        set_settings(page, {"style": "local", "musicName": "test.mp3", "musicSize": 2048, "cadenceMusic": True, "mode": "both"})
        page.reload(); page.wait_for_selector(".hero", timeout=8000); time.sleep(0.3)
        go_outdoor(page)
        tip2 = page.locator(".od-tip").inner_text()
        check("选本地音乐后提示改为“按步频保调变速”", "本地音乐" in tip2 and "保调变速" in tip2, tip2[:60])
        page.click('[data-act="od-start"]'); time.sleep(0.8)
        check("本地音乐模式：style=local 且原速 1 倍", rv(page, "R.style") == "local" and rv(page, "R.localRate") == 1, [rv(page, "R.style"), rv(page, "R.localRate")])
        feed(page, 180, 13000)
        r6 = rv(page, "R.localRate"); b6 = rv(page, "R.bpm"); t6 = page.locator("#od-cad").inner_text()
        check("180 步/分 → 本地音乐约 1.09 倍（1.05–1.13）", 1.05 <= r6 <= 1.13, f"rate={r6}")
        check("本地音乐模式节拍 BPM 同步对齐 174–186", 174 <= b6 <= 186, f"bpm={b6}")
        check("状态条写明保调变速倍率", "保调变速" in t6 and "×" in t6, t6.replace("\n", " "))
        pr = page.evaluate("(function(){var a=document.getElementById('bgm-audio');return {rate:a.playbackRate, pitch:a.preservesPitch};})()")
        check("audio 元素 playbackRate 已改且保持音调", abs(pr["rate"] - r6) < 0.001 and pr["pitch"] is not False, pr)
        check("setLocalRate 上限 1.15 / 下限 0.85", rv(page, "R.setLocalRate(3)") == 1.15 and rv(page, "R.setLocalRate(0.1)") == 0.85, [rv(page, "R.setLocalRate(3)"), rv(page, "R.setLocalRate(0.1)")])
        page.click('[data-act="od-pause"]'); time.sleep(0.4)
        page.click('[data-act="od-stop"]'); time.sleep(0.5)
        check("结束后本地音乐倍速恢复 1", rv(page, "R.localRate") == 1 and page.evaluate("document.getElementById('bgm-audio').playbackRate") == 1, [rv(page, "R.localRate"), page.evaluate("document.getElementById('bgm-audio').playbackRate")])

        print("[7] 没有计步传感器：GPS 速度粗估步频兜底")
        set_settings(page, {"style": "plan", "musicName": "", "musicSize": 0, "cadenceMusic": True, "mode": "both"})
        ctx.grant_permissions(["geolocation"], origin=f"http://127.0.0.1:{PORT}")
        lat, lng = 12.5000, 13.4000
        ctx.set_geolocation({"latitude": lat, "longitude": lng, "accuracy": 8})
        page.reload(); page.wait_for_selector(".hero", timeout=8000); time.sleep(0.3)
        page.evaluate("window.__sim.ok = false")
        go_outdoor(page)
        page.click('[data-act="od-start"]'); time.sleep(0.6)
        for i in range(15):
            time.sleep(1.0)
            lat += 2.8 / 111320.0   # 约 2.8 米/秒（慢跑）
            ctx.set_geolocation({"latitude": lat, "longitude": lng, "accuracy": 8})
        time.sleep(0.8)
        t7 = page.locator("#od-cad").inner_text(); b7 = rv(page, "R.bpm")
        check("状态条标注 GPS 速度估算", "GPS 速度估算" in t7, t7.replace("\n", " "))
        check("2.8 米/秒 → 估算步频约 160、BPM 150–170", 150 <= b7 <= 170, f"bpm={b7}")
        page.click('[data-act="od-pause"]'); time.sleep(0.4)
        page.click('[data-act="od-stop"]'); time.sleep(0.5)

        check("JS 错误：无", not errors, errors[:3])
        browser.close()
except Exception as e:
    errors.append("EXCEPTION: " + repr(e))
finally:
    srv.terminate()
print("\nJS 错误: " + (str(errors[:5]) if errors else "无"))
print("失败项: " + (str(failures) if failures else "无"))
sys.exit(1 if (failures or errors) else 0)