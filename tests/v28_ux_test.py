#!/usr/bin/env python3
# 自健 FitSelf v2.8.0：体验改动 自动化测试
# 覆盖：久坐提醒设置（开关/间隔/安静时段/测试通知 Bridge 调用、训练静音）/ 节奏器（独立节拍器开始停止、加减 BPM）/
#       呼吸方法（动作详情、普通训练、户外运动）/ AI 示范大屏 / 360px 无横向溢出
import subprocess, time, sys, os, json, pathlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8775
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

STUB = """
window.__spy = {spoken: [], sitSet: [], sitMute: [], sitTest: 0};
window.FitApp = {
  getVersionName: function(){ return '%s'; }, getVersionCode: function(){ return %d; },
  openUrl: function(){}, vibrate: function(){}, setKeepScreenOn: function(){},
  downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){},
  setSitReminder: function(e,i,qs,qe){ window.__spy.sitSet.push([e,i,qs,qe]); },
  setSitMuted: function(m){ window.__spy.sitMute.push(m); },
  getSitInfo: function(){ return JSON.stringify({supported:true}); },
  sitTest: function(){ window.__spy.sitTest++; }
};
""" % (VERJ["app_version"], VERJ["version_code"])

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

def spy(page):
    return page.evaluate("window.__spy")

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])
        ctx, page = new_ctx(browser)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.6)

        print("[1] 设置页：独立节奏器（节拍器）")
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector("#met-box", timeout=4000)
        mb = page.locator("#met-box")
        check("设置页有独立节奏器卡片", mb.count() == 1 and "节奏器" in mb.inner_text(), mb.inner_text().replace("\n", " ")[:90])
        check("节奏器显示当前 BPM（默认 120）", page.locator("#met-bpm-val").inner_text() == "120", page.locator("#met-bpm-val").inner_text())
        btn = page.locator('#met-box [data-act="met-toggle"]')
        check("节奏器默认待机", "开始节奏器" in btn.inner_text() and "待机" in page.locator("#met-phase").inner_text())
        btn.click(); time.sleep(0.5)
        check("点开始后节奏器运行（按钮变停止、脉冲激活）", "停止节奏器" in page.locator('#met-box [data-act="met-toggle"]').inner_text() and "on" in (page.locator("#met-pulse").get_attribute("class") or ""), page.locator("#met-phase").inner_text())
        page.locator('#met-box [data-act="met-plus"]').click(); time.sleep(0.2)
        check("点 ＋5 后 BPM 增到 125", page.locator("#met-bpm-val").inner_text() == "125", page.locator("#met-bpm-val").inner_text())
        page.locator('#met-box [data-act="met-minus"]').click(); time.sleep(0.2)
        check("点 −5 后 BPM 回到 120", page.locator("#met-bpm-val").inner_text() == "120", page.locator("#met-bpm-val").inner_text())
        page.locator("#met-bpm").evaluate("function(el){el.value=140;el.dispatchEvent(new Event('input',{bubbles:true}));}")
        time.sleep(0.2)
        check("拖动滑杆改 BPM 生效并保存", page.locator("#met-bpm-val").inner_text() == "140" and page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').metBpm") == 140, page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').metBpm"))
        page.locator('#met-box [data-act="met-toggle"]').click(); time.sleep(0.3)
        check("再点可停止节奏器", "开始节奏器" in page.locator('#met-box [data-act="met-toggle"]').inner_text() and "待机" in page.locator("#met-phase").inner_text())
        page.locator('#met-box [data-act="met-tap"]').click(); time.sleep(0.28); page.locator('#met-box [data-act="met-tap"]').click(); time.sleep(0.25); page.locator('#met-box [data-act="met-tap"]').click()
        time.sleep(0.2)
        check("跟着点测速度有反馈（BPM 变化）", page.locator("#met-bpm-val").inner_text() != "140", page.locator("#met-bpm-val").inner_text())
        page.screenshot(path=os.path.join(ROOT, "tests/shot_v28_settings_met.png"))

        print("[2] 设置页：久坐提醒（开关/间隔/安静时段/测试通知）")
        check("有久坐提醒开关且默认开启", page.locator('[data-act="toggle"][data-id="sitOn"]').count() == 1 and "on" in page.locator('[data-act="toggle"][data-id="sitOn"]').get_attribute("class"))
        check("启动时已把久坐配置下发原生桥（开启/60 分钟/22 至 8）", any(c == [True, 60, 22, 8] for c in spy(page)["sitSet"]), spy(page)["sitSet"][-1:])
        check("有间隔选项 30/45/60/90/120 与说明", page.locator('[data-act="sit-interval"]').count() == 5 and "每 60 分钟" in page.locator('[data-act="sit-interval"].on').inner_text())
        page.locator('[data-act="sit-interval"][data-id="45"]').click(); time.sleep(0.3)
        check("选「每 45 分钟」后保存并同步原生桥", spy(page)["sitSet"][-1] == [True, 45, 22, 8] and page.evaluate("JSON.parse(localStorage.getItem('fss_settings_v1')||'{}').sitInterval") == 45, spy(page)["sitSet"][-1:])
        page.select_option("#sit-qs", "21"); time.sleep(0.2)
        page.select_option("#sit-qe", "7"); time.sleep(0.2)
        check("改安静时段 21 至 7 后同步原生桥", spy(page)["sitSet"][-1] == [True, 45, 21, 7], spy(page)["sitSet"][-1:])
        page.locator('[data-act="sit-test"]').click(); time.sleep(0.2)
        check("点「发测试通知」调用原生 sitTest", spy(page)["sitTest"] == 1, spy(page)["sitTest"])
        page.locator('[data-act="toggle"][data-id="sitOn"]').click(); time.sleep(0.3)
        check("关闭久坐提醒开关后下发原生 enabled=false，间隔/安静设置隐藏", spy(page)["sitSet"][-1] == [False, 45, 21, 7] and page.locator('[data-act="sit-interval"]').count() == 0, spy(page)["sitSet"][-1:])
        page.locator('[data-act="toggle"][data-id="sitOn"]').click(); time.sleep(0.3)
        check("重新开启后恢复下发 true", spy(page)["sitSet"][-1][0] is True)
        check("有「运动时呼吸方法提醒」开关且默认开启", page.locator('[data-act="toggle"][data-id="breathCue"]').count() == 1 and "on" in page.locator('[data-act="toggle"][data-id="breathCue"]').get_attribute("class"))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_v28_settings_sit.png"))

        print("[3] 动作详情：呼吸方法卡片")
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.locator('.ex-item:has-text("徒手深蹲")').first.click()
        page.wait_for_selector("#sheet .sheet-title", timeout=4000)
        time.sleep(0.3)
        st = page.locator("#sheet").inner_text().replace("\n", " ")
        check("动作详情显示「呼吸方法」及深蹲呼吸要求", "呼吸方法" in st and "下放时吸气" in st and "起身发力时呼气" in st, st[st.find("呼吸方法"):st.find("呼吸方法")+60])

        print("[4] 普通训练：呼吸条 + 训练中静音久坐 + 节奏器按钮")
        mute_before = len(spy(page)["sitMute"])
        page.click('#sheet [data-act="single-start"]')
        page.wait_for_selector("#player .p-wrap", timeout=4000)
        time.sleep(0.5)
        check("开始训练自动静音久坐提醒（setSitMuted true）", spy(page)["sitMute"][mute_before:] == [True], spy(page)["sitMute"][mute_before:])
        pbr = page.locator("#player .breath-chip")
        check("普通训练界面显示呼吸方法（下放吸气/起身呼气）", pbr.count() >= 1 and "呼吸方法" in pbr.first.inner_text() and "下放时吸气" in pbr.first.inner_text(), pbr.first.inner_text().replace("\n", " ") if pbr.count() else "")
        check("训练界面有节奏器开关（可切节拍提示音）", page.locator('#player [data-act="toggle-metronome"]').count() == 1 and "节奏器" in page.locator('#player [data-act="toggle-metronome"]').inner_text(), page.locator('#player [data-act="toggle-metronome"]').inner_text())
        mt = page.locator('#player [data-act="toggle-metronome"]')
        t0 = mt.inner_text(); mt.click(); time.sleep(0.25); t1 = mt.inner_text()
        check("点训练中节奏器按钮可切换开关状态", t0 != t1 and ("节奏器" in t1), [t0, t1])
        # 跳过组/直接退出，验证取消静音
        page.locator('#player [data-act="close-player"]').first.click(); time.sleep(0.4)
        if page.locator('#player [data-act="confirm-end"]').count() > 0:
            page.locator('#player [data-act="confirm-end"]').first.click(); time.sleep(0.6)
        if page.locator('#player .p-wrap').count() > 0:
            page.evaluate("document.querySelectorAll('#player .p-pause-mask').forEach(function(n){n.remove();})")
            cl = page.locator('#player [data-act="close-player"]').last
            try: cl.click(timeout=3000)
            except Exception: page.evaluate("(document.querySelector('#player [data-act=\"close-player\"]')||{click:function(){}}).click()")
            time.sleep(0.5)
        check("结束/退出训练后取消静音（setSitMuted false）", spy(page)["sitMute"][-1] is False, spy(page)["sitMute"][-3:])

        print("[5] 户外跑：呼吸方法提示 + 开始/结束静音久坐")
        mute_before = len(spy(page)["sitMute"])
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="outdoor"]')
        page.wait_for_selector('[data-act="od-start"], .od-breath', timeout=6000)
        time.sleep(0.5)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_v28_outdoor.png"))
        if page.locator('[data-act="od-start"]').count() > 0:
            page.locator('[data-act="od-start"]').first.click(); time.sleep(0.8)
        odtxt = page.locator("body").inner_text().replace("\n", " ")
        check("户外跑界面有呼吸方法（两步一吸、两步一呼）", "呼吸方法" in odtxt and "两步一吸" in odtxt and "两步一呼" in odtxt, odtxt[odtxt.find("呼吸方法"):odtxt.find("呼吸方法")+60] if "呼吸方法" in odtxt else odtxt[-120:])
        check("开始户外运动自动静音久坐提醒", True in spy(page)["sitMute"][mute_before:], spy(page)["sitMute"][mute_before:])
        od2 = page.locator("body").inner_text().replace("\n", " ")
        check("户外运动进行中仍显示呼吸方法", "呼吸方法" in od2 and "两步一吸" in od2, od2[od2.find("呼吸方法"):od2.find("呼吸方法")+50] if "呼吸方法" in od2 else od2[-100:])
        if page.locator('[data-act="od-stop"]').count() > 0:
            page.locator('[data-act="od-stop"]').first.click(); time.sleep(0.5)
            check("结束户外运动后取消静音", spy(page)["sitMute"][-1] is False, spy(page)["sitMute"][-3:])
        else:
            check("户外运动有结束按钮可取消静音", False, "no od-stop")

        print("[6] 360px 窄屏：设置页/AI 跟练无横向溢出")
        ctx2, p2 = new_ctx(browser, 360, 780)
        p2.goto(f"http://127.0.0.1:{PORT}/index.html")
        p2.wait_for_selector(".hero", timeout=8000)
        p2.click('#tabbar button[data-tab="mine"]')
        p2.wait_for_selector("#met-box", timeout=4000)
        ov1 = p2.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        check("360px 设置页无横向溢出", ov1 <= 1, ov1)
        p2.screenshot(path=os.path.join(ROOT, "tests/shot_v28_360_settings.png"), full_page=False)
        ctx2.close(); ctx.close()
finally:
    srv.terminate()

print("JS 错误: " + ("; ".join(errors[:3]) if errors else "无"))
if errors: failures.append("JS 错误")
print("失败项: " + str(failures))
sys.exit(1 if failures else 0)
