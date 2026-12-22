#!/usr/bin/env python3
# 自健 FitSelf v2.5.0：AI 真人示范视频自动化测试
# 覆盖：动作详情视频加载/多源镜像/IndexedDB 缓存/分步章节高亮与跳转/0.5× 慢放/离线缓存回放/
#       无网无缓存回退矢量小健/未上线动作保持矢量示范/训练播放器准备与休息页循环视频/设置页计数与开关/窄屏无溢出
import subprocess, time, sys, os, json, pathlib
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8771
VER = pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8")
PATCH = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v3.json")).read_text(encoding="utf-8")
PATCH2 = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v2.json")).read_text(encoding="utf-8")
VERJ = json.loads(VER)
INDEX = pathlib.Path(os.path.join(ROOT, "static/videos/index.json")).read_text(encoding="utf-8")
VIDEO = os.path.join(ROOT, "static/videos/Bodyweight_Squat.mp4")
POSTER = os.path.join(ROOT, "static/videos/posters/Bodyweight_Squat.jpg")
DEMOS = pathlib.Path(os.path.join(ROOT, "app/assets/www/data/demos.json")).read_text(encoding="utf-8")
VIDMETA = json.loads(INDEX)["videos"]["Bodyweight_Squat"]
VID_W, VID_H = int(VIDMETA["w"]), int(VIDMETA["h"])
CACHE_KEY = "demo:Bodyweight_Squat:" + str(VIDMETA["sha256"])[:16]
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

STUB = """
window.__spy = {spoken: [], stopped: 0, vib: 0};
window.FitApp = {
  getVersionName: function(){ return '%s'; }, getVersionCode: function(){ return %d; },""" % (VERJ["app_version"], VERJ["version_code"]) + """
  openUrl: function(){}, vibrate: function(){ window.__spy.vib++; }, setKeepScreenOn: function(){},
  downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){ window.__spy.stopped++; },
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){}
};
"""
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
CORS = {"Access-Control-Allow-Origin": "*"}

def new_page(browser, mode):
    """mode: online  全部镜像可用（raw 可通）
             cdn      raw 被拦，只能走 jsDelivr 镜像
             offline  视频全部取不到（模拟断网且无缓存）"""
    ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
    page = ctx.new_page()
    hits = {"video": 0, "index": 0}
    page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    page.add_init_script(STUB)
    def handle(route):
        u = route.request.url
        if "version.json" in u:
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=VER)
        if "patch_v2.json" in u:
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=PATCH2)
        if "patch_v3.json" in u:
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=PATCH)
        if "videos/index.json" in u:
            if mode == "offline":
                return route.abort()
            if mode == "cdn" and "raw.githubusercontent.com" in u:
                return route.abort()
            hits["index"] += 1
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=INDEX)
        if "videos/Bodyweight_Squat.mp4" in u:
            if mode == "offline":
                return route.abort()
            if mode == "cdn" and "raw.githubusercontent.com" in u:
                return route.abort()
            hits["video"] += 1
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "video/mp4"}), path=VIDEO)
        if "videos/posters/" in u:
            if mode == "offline":
                return route.abort()
            return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "image/jpeg"}), path=POSTER)
        if "githubusercontent.com" in u or "jsdelivr.net" in u:
            return route.abort()
        return route.continue_()
    page.route("**/*", handle)
    return ctx, page, hits

def open_squat(page):
    page.click('#tabbar button[data-tab="sport"]')
    page.wait_for_selector("#sport-seg")
    page.click('#sport-seg [data-act="seg"][data-id="library"]')
    page.wait_for_selector(".ex-item")
    page.fill("#lib-q", "徒手深蹲")
    time.sleep(0.3)
    page.locator('.ex-item:has-text("徒手深蹲")').first.click()
    page.wait_for_selector(".sheet-title")

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium",
            args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])

        print("[1] 动作详情：AI 真人示范视频替代矢量动画（在线加载 + 缓存）")
        ctx, page, hits = new_page(browser, "online")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        open_squat(page)
        check("详情出现视频模块 .ai-video", page.locator(".ai-video").count() == 1)
        check("矢量小健 .ai-demo 已让位（不重复显示）", page.locator(".ai-demo").count() == 0)
        page.wait_for_selector('#vd-el[src^="blob:"]', timeout=8000)
        page.wait_for_function("document.getElementById('vd-el').readyState >= 2", timeout=8000)
        check("视频从远端下载并生成本机 blob 地址", page.evaluate("document.getElementById('vd-el').src").startswith("blob:"))
        check("视频确实走了远端下载请求（1 次）", hits["video"] == 1, hits)
        info = page.evaluate("(function(){var v=document.getElementById('vd-el');return {w:v.videoWidth,h:v.videoHeight,dur:v.duration,paused:v.paused,st:document.getElementById('vd-state').textContent,rs:v.readyState};})()")
        check("竖屏 %d×%d（30fps 顺滑版）" % (VID_W, VID_H), info["w"] == VID_W and info["h"] == VID_H, info)
        check("时长约 15.7 秒（往返无缝循环）", 15.3 <= info["dur"] <= 16.0, info["dur"])
        check("自动循环播放中（未暂停）", info["paused"] is False and info["rs"] >= 2, info)
        check("状态标签显示“已下载并缓存”", "已下载并缓存" in info["st"], info["st"])
        check("加载遮罩已隐藏", page.locator("#vd-loading").is_hidden() or not page.locator("#vd-loading").is_visible())
        # 已写入 IndexedDB
        in_idb = page.evaluate("""() => new Promise(function(res){
            var r = indexedDB.open('fitself_media', 1);
            r.onsuccess = function(){ try { var tx = r.result.transaction('files','readonly'); var g = tx.objectStore('files').get('demo:Bodyweight_Squat:' + 'SHA16'); g.onsuccess = function(){ res(!!g.result && g.result.size > 100000); }; g.onerror = function(){ res(false); }; } catch(e){ res(false); } };
            r.onerror = function(){ res(false); };
        })""".replace("SHA16", VIDMETA["sha256"][:16]))
        check("视频已写入 IndexedDB 缓存（demo:Bodyweight_Squat:sha前16位）", in_idb is True)

        print("[2] 分步章节：自动高亮 + 点击跳转 + 要点文字")
        chips = page.locator(".vd-chap")
        labels = [chips.nth(i).inner_text().replace("\n", "") for i in range(chips.count())]
        check("5 个分解步骤按钮", chips.count() == 5, labels)
        check("步骤文字正确", ["准备姿势", "屈髋下蹲", "最低点停顿", "发力站起", "完整连贯 1 次"] == [l[1:].split("（")[0] for l in labels], labels)
        check("初始高亮第 1 步", chips.nth(0).get_attribute("class").find("on") >= 0)
        # 播放进度自动高亮：等播放到 1.6s 以后应切到第 2 步
        page.wait_for_function("document.getElementById('vd-el').currentTime > 1.7", timeout=6000)
        cur = page.evaluate("(function(){var c=document.querySelectorAll('.vd-chap');for(var i=0;i<c.length;i++)if(c[i].classList.contains('on'))return i;return -1;})()")
        check("播到 1.7s 后自动高亮第 2 步（屈髋下蹲）", cur == 1, cur)
        check("要点文字随步骤切换", "臀部向后坐" in page.locator("#vd-tip").inner_text(), page.locator("#vd-tip").inner_text())
        # 点第 3 步跳转
        chips.nth(2).click()
        time.sleep(0.5)
        t3 = page.evaluate("document.getElementById('vd-el').currentTime")
        check("点“最低点停顿”跳到 3.9s 附近", 3.9 <= t3 < 4.9, t3)
        cur3 = page.evaluate("(function(){var c=document.querySelectorAll('.vd-chap');for(var i=0;i<c.length;i++)if(c[i].classList.contains('on'))return i;return -1;})()")
        check("高亮同步到第 3 步", cur3 == 2, cur3)
        check("要点文字切到“大腿约与地面平行”", "大腿约与地面平行" in page.locator("#vd-tip").inner_text(), page.locator("#vd-tip").inner_text())

        print("[3] 慢放 0.5× / 从头播放 / 听讲解")
        page.locator("#vd-slow").click(); time.sleep(0.2)
        check("点慢放后 playbackRate = 0.5", abs(page.evaluate("document.getElementById('vd-el').playbackRate") - 0.5) < 1e-6)
        check("按钮文字变为“正常 1×”", "正常 1×" in page.locator("#vd-slow").inner_text(), page.locator("#vd-slow").inner_text())
        page.locator("#vd-slow").click(); time.sleep(0.2)
        check("再点恢复 1×", abs(page.evaluate("document.getElementById('vd-el').playbackRate") - 1) < 1e-6)
        page.locator('[data-act="vd-replay"]').click(); time.sleep(0.4)
        tr = page.evaluate("document.getElementById('vd-el').currentTime")
        check("从头播放：当前时间回到 1 秒以内", tr < 1.0, tr)
        page.locator('.ai-video [data-act="ai-speak"]').click()
        sp = page.evaluate("window.__spy.spoken")
        check("视频下方“听讲解”触发语音", len(sp) >= 1 and "动作要领" in sp[-1], sp[-1][:30] if sp else "")
        page.screenshot(path=os.path.join(ROOT, "tests/shot_video_detail.png"))
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("400px 详情页无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))

        print("[4] 训练播放器：准备页 / 休息页循环播放真人示范")
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        time.sleep(0.6)
        check("准备页显示视频紧凑卡（.ai-video.compact）", page.locator("#player .ai-video.compact").count() == 1)
        check("准备页不再显示矢量卡", page.locator("#player .ai-demo.compact").count() == 0)
        pinfo = page.evaluate("(function(){var v=document.querySelector('#player .ai-video.compact video');return v?{src:v.src.slice(0,5),paused:v.paused,rs:v.readyState}:null;})()")
        check("紧凑卡视频正在播放", pinfo and pinfo["src"] == "blob:" and pinfo["paused"] is False, pinfo)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_video_player_prepare.png"))
        page.click('[data-act="skip-rest"]'); time.sleep(0.4)
        check("训练中显示要领条（不是视频）", page.locator("#player .ai-live").count() == 1 and page.locator("#player .ai-video.compact").count() == 0)
        page.click('#player .p-controls [data-act="done-set"]'); time.sleep(0.5)
        if page.locator('#player .p-pause-mask').count() == 0:
            check("完成一组进入休息页再显示视频紧凑卡", page.locator("#player .ai-video.compact").count() == 1)
            page.screenshot(path=os.path.join(ROOT, "tests/shot_video_player_rest.png"))
        page.click('[data-act="end"]'); time.sleep(0.2)
        page.click('[data-act="confirm-end"]'); time.sleep(0.3)
        if page.locator('.p-summary [data-act="close-player"]').count(): page.click('.p-summary [data-act="close-player"]')
        time.sleep(0.3)

        print("[5] 再打开详情：直接走本机缓存（不再请求网络），断网也能播")
        hits["video"] = 0
        page.reload(); page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.8)
        # 重载后强制“断网”：任何视频请求都拦掉
        ctx2, page2, hits2 = None, None, None
        page.unroute("**/*")
        def handle_offline(route):
            u = route.request.url
            if "version.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=VER)
            if "patch_v3.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=PATCH)
            if "Bodyweight_Squat.mp4" in u:
                hits["video"] += 1
                return route.abort()
            if "/videos/" in u or "githubusercontent.com" in u or "jsdelivr.net" in u:
                return route.abort()
            return route.continue_()
        page.route("**/*", handle_offline)
        page.reload(); page.wait_for_selector(".hero", timeout=8000)
        time.sleep(0.8)
        open_squat(page)
        page.wait_for_selector('#vd-el[src^="blob:"]', timeout=8000)
        page.wait_for_function("document.getElementById('vd-el').readyState >= 1", timeout=8000)
        check("断网重载后仍从本机缓存播放视频", page.evaluate("document.getElementById('vd-el').videoWidth") == VID_W)
        check("状态标签显示“已缓存 · 离线可看”", "已缓存" in page.locator("#vd-state").inner_text(), page.locator("#vd-state").inner_text())
        check("整个过程没有再去请求远端视频文件", hits["video"] == 0, hits)
        page.wait_for_function("document.getElementById('vd-el').currentTime > 0.3", timeout=5000)
        check("离线缓存视频可正常播放（时间在走）", page.evaluate("document.getElementById('vd-el').currentTime") > 0.3)
        page.click('[data-act="close-sheet"]'); time.sleep(0.2)

        print("[6] 未上线视频的动作（高抬腿）继续用“小健”矢量示范")
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        if page.locator('#sport-seg [data-act="seg"][data-id="library"]').count(): page.click('#sport-seg [data-act="seg"][data-id="library"]')
        page.wait_for_selector(".ex-item")
        page.fill("#lib-q", "高抬腿"); time.sleep(0.3)
        page.locator('.ex-item:has-text("高抬腿")').first.click(); page.wait_for_selector(".sheet-title")
        check("高抬腿详情：无视频模块、显示矢量示范", page.locator(".ai-video").count() == 0 and page.locator(".ai-demo").count() == 1)
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        check("高抬腿准备页仍为矢量紧凑卡（cardio）", page.locator("#player .ai-demo.compact").count() == 1 and page.locator("#player .ai-video.compact").count() == 0)
        page.click('[data-act="end"]'); time.sleep(0.2)
        page.click('[data-act="confirm-end"]'); time.sleep(0.3)
        if page.locator('.p-summary [data-act="close-player"]').count(): page.click('.p-summary [data-act="close-player"]')
        time.sleep(0.3)
        ctx.close()

        print("[7] 全新设备 + 断网：视频加载失败给出原因并可重试，自动回退矢量示范")
        ctx, page, hits = new_page(browser, "offline")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        open_squat(page)
        page.wait_for_selector(".ai-video.failed", timeout=9000)
        fail_txt = page.locator(".ai-video.failed").inner_text()
        check("加载失败提示出现且写明原因", ("没加载出来" in fail_txt) and ("HTTP" in fail_txt or "下载超时" in fail_txt or "Failed" in fail_txt or "不可用" in fail_txt), fail_txt.replace("\n", " ")[:90])
        check("失败时同页回退矢量 AI 示范（squat 模式）", page.locator(".ai-demo").count() == 1 and page.locator(".ai-demo").get_attribute("data-pattern") == "squat")
        check("失败回退时也有“听讲解”按钮", page.locator('.ai-demo [data-act="ai-speak"]').count() == 1)
        page.screenshot(path=os.path.join(ROOT, "tests/shot_video_failed_fallback.png"))
        page.locator('.ai-video.failed [data-act="vd-retry"]').click(); time.sleep(0.3)
        page.wait_for_selector(".ai-video.failed", timeout=9000)
        check("点重试会重新尝试并再次回到失败提示", page.locator(".ai-video.failed").count() == 1)
        ctx.close()

        print("[8] jsDelivr 镜像回退（raw 被墙时视频仍能下载）")
        ctx, page, hits = new_page(browser, "cdn")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        open_squat(page)
        page.wait_for_selector('#vd-el[src^="blob:"]', timeout=9000)
        check("raw 被拦时通过 jsDelivr 下载成功", hits["video"] == 1 and page.evaluate("document.getElementById('vd-el').videoWidth") == VID_W, hits)
        ctx.close()

        print("[9] 设置页：示范视频计数 + 开关（关闭后视频和矢量都不显示）")
        ctx, page, hits = new_page(browser, "online")
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector('[data-act="toggle"][data-id="aiDemo"]')
        mine = page.locator("#page").inner_text()
        check("设置页显示“AI 真人示范视频 已上线 1 个动作”", "已上线 1 个动作" in mine.replace("\n", " "), [l for l in mine.split("\n") if "示范视频" in l][:1])
        check("说明文字更新为视频优先 + 矢量兜底", "优先显示 AI 真人示范视频" in mine and "矢量示范兜底" in mine)
        page.locator('[data-act="toggle"][data-id="aiDemo"]').scroll_into_view_if_needed()
        page.click('[data-act="toggle"][data-id="aiDemo"]'); time.sleep(0.2)
        page.click('#tabbar button[data-tab="sport"]'); page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]'); page.wait_for_selector(".ex-item")
        page.fill("#lib-q", "徒手深蹲"); time.sleep(0.3)
        page.locator('.ex-item:has-text("徒手深蹲")').first.click(); page.wait_for_selector(".sheet-title")
        check("关闭 AI 示范后：不显示视频也不显示矢量", page.locator(".ai-video").count() == 0 and page.locator(".ai-demo").count() == 0)
        page.click('[data-act="close-sheet"]'); time.sleep(0.2)
        ctx.close()

        print("[10] 360px 窄屏：视频详情与播放器无横向溢出")
        ctx, page, hits = new_page(browser, "online")
        page.set_viewport_size({"width": 360, "height": 780})
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        dismiss_upd(page)
        open_squat(page)
        page.wait_for_selector('#vd-el[src^="blob:"]', timeout=9000)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 视频详情无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
        page.screenshot(path=os.path.join(ROOT, "tests/shot_video_360.png"))
        page.locator('.sheet-actions [data-act="single-start"]').click()
        page.wait_for_selector("#player .beat-ring", timeout=5000)
        time.sleep(0.4)
        sw = page.evaluate("document.documentElement.scrollWidth"); cw = page.evaluate("document.documentElement.clientWidth")
        check("360px 视频播放器无横向溢出", sw <= cw + 1, "%d/%d" % (sw, cw))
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