#!/usr/bin/env python3
# 自健 FitSelf v2.8.1：AI 示范视频顺滑播放回归测试
# 覆盖：视频文件 30fps/720×1280/往返无缝循环/哈希与清单一致；旧 IndexedDB 缓存(demo:<id>)不会被继续使用，自动下载新版；
#       旧本机索引不会盖掉内置新清单；播放器每帧刷新已限频并跳过无变化写入。
import subprocess, time, sys, os, json, pathlib, hashlib, shutil
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8776
VER = pathlib.Path(os.path.join(ROOT, "static/version.json")).read_text(encoding="utf-8")
PATCH = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v3.json")).read_text(encoding="utf-8")
PATCH2 = pathlib.Path(os.path.join(ROOT, "static/patches/patch_v2.json")).read_text(encoding="utf-8")
VERJ = json.loads(VER)
INDEX_TXT = pathlib.Path(os.path.join(ROOT, "static/videos/index.json")).read_text(encoding="utf-8")
INDEX = json.loads(INDEX_TXT)
VIDEO = os.path.join(ROOT, "static/videos/Bodyweight_Squat.mp4")
POSTER = os.path.join(ROOT, "static/videos/posters/Bodyweight_Squat.jpg")
DEMOS = json.loads(pathlib.Path(os.path.join(ROOT, "app/assets/www/data/demos.json")).read_text(encoding="utf-8"))
APPJS = pathlib.Path(os.path.join(ROOT, "app/assets/www/app.js")).read_text(encoding="utf-8")
META = INDEX["videos"]["Bodyweight_Squat"]
CORS = {"Access-Control-Allow-Origin": "*"}

srv = None
errors, failures = [], []
def check(name, cond, extra=""):
    print(("  PASS " if cond else "  FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: failures.append(name)

print("[1] 视频文件与清单一致性 / 顺滑参数")
sha = hashlib.sha256(open(VIDEO, "rb").read()).hexdigest()
size = os.path.getsize(VIDEO)
check("static 与内置 demos.json 清单完全一致", DEMOS["videos"]["Bodyweight_Squat"] == META)
check("视频 sha256 与清单一致", META["sha256"] == sha, sha[:16])
check("视频大小与清单一致", META["size"] == size, size)
check("清单为 720×1280（解码比 1080×1920 更轻）", META["w"] == 720 and META["h"] == 1280, META)
check("时长约 15.7 秒（正向 + 原速回放，首尾无缝）", abs(META["dur"] - 15.666) < 0.1, META["dur"])
if shutil.which("ffprobe"):
    info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate,avg_frame_rate,width,height,nb_frames", "-of", "json", VIDEO]))
    st = info["streams"][0]
    check("视频恒定 30fps（不再是 24fps 停顿节奏）", st["r_frame_rate"] == "30/1" and st["avg_frame_rate"] == "30/1", st)
    check("视频实际分辨率 720×1280", st["width"] == 720 and st["height"] == 1280, st)
else:
    print("  SKIP 本机没有 ffprobe，跳过码流帧率抽检")

print("[2] 代码级回归点")
check("缓存键带视频 sha256 前16位", "? String(cfg.sha256).slice(0, 16)" not in APPJS and "String(cfg.sha256).slice(0, 16)" in APPJS)
check("使用新键 demo:<id>:<sha前16>，并清理旧 demo:<id>", "var key = 'demo:' + id + ':' + ver;" in APPJS and "idbDel(legacyKey)" in APPJS)
check("缓存命中时校验大小防止旧片顶替", "Math.abs(blob.size - cfg.size) <= 16" in APPJS)
check("内置 demos.json 覆盖本机旧索引（先读 stored 再读内置）", APPJS.index("if (stored) demoMergeIndex(stored);") < APPJS.index("fetchJSON('data/demos.json', 6000).then(function (j) { demoMergeIndex(j); })"))
check("训练循环刷新限频约 33fps", "now - (P.lastPaint || 0) < 30" in APPJS)
check("大字/计时文本无变化不写 DOM", "P.lastBig === sv" in APPJS and "P.lastElapsedTxt === txt" in APPJS)

print("[3] 老版本缓存过的旧视频不会再播：自动弃用旧键并下载新版")
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
STUB = """
window.__spy = {spoken: []};
window.FitApp = {
  getVersionName: function(){ return '%s'; }, getVersionCode: function(){ return %d; },
  openUrl: function(){}, vibrate: function(){}, setKeepScreenOn: function(){}, downloadAndInstall: function(){}, installPending: function(){},
  speak: function(t){ window.__spy.spoken.push(t); }, stopSpeak: function(){},
  getPermissionStatus: function(){ return JSON.stringify({location:'granted', activity:'granted', notification:'granted', sdk:34}); },
  requestPermission: function(){}, openAppSettings: function(){}, getSteps: function(){ return 5000; }, notifyDone: function(){},
  getLiteInfo: function(){ return '{"supported":false,"nativeBaseline":0,"active":false}'; }
};
""" % (VERJ["app_version"], VERJ["version_code"])
try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": 400, "height": 860}, device_scale_factor=2)
        page = ctx.new_page()
        hits = {"video": 0}
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.add_init_script(STUB)
        # 预置 v2.8.0 的旧缓存：旧键 demo:Bodyweight_Squat 里是旧片（假 Blob 1200 字节），本机索引记录旧 sha/旧时长/1080 宽
        page.add_init_script("""
localStorage.setItem('fss_demo_index_v1', JSON.stringify({version:1, videos:{Bodyweight_Squat:{src:'videos/Bodyweight_Squat.mp4', poster:'videos/posters/Bodyweight_Squat.jpg', dur:8.04, w:1080, h:1920, size:1200, sha256:'oldsha_should_not_be_used_0000000000000000000000000000000000000000', chapters:[]}}}));
window.__seed = new Promise(function(res){ var r = indexedDB.open('fitself_media', 1); r.onupgradeneeded = function(){ var db=r.result; if(!db.objectStoreNames.contains('files')) db.createObjectStore('files'); }; r.onsuccess = function(){ var db=r.result; var tx=db.transaction('files','readwrite'); var blob=new Blob([new Uint8Array(1200)], {type:'video/mp4'}); tx.objectStore('files').put(blob, 'demo:Bodyweight_Squat'); tx.oncomplete=function(){res(true);}; tx.onerror=function(){res(false);}; }; });
""")
        def handle(route):
            u = route.request.url
            if "version.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=VER)
            if "patch_v2.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=PATCH2)
            if "patch_v3.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=PATCH)
            if "videos/index.json" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "application/json"}), body=INDEX_TXT)
            if "videos/Bodyweight_Squat.mp4" in u:
                hits["video"] += 1
                return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "video/mp4"}), path=VIDEO)
            if "videos/posters/" in u: return route.fulfill(status=200, headers=dict(CORS, **{"Content-Type": "image/jpeg"}), path=POSTER)
            if "githubusercontent.com" in u or "jsdelivr.net" in u: return route.abort()
            return route.continue_()
        page.route("**/*", handle)
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        page.evaluate("window.__seed")
        for _ in range(20):
            if page.locator("#upd-modal:not(.hidden)").count(): page.evaluate("var m=document.getElementById('upd-modal');if(m&&!m.classList.contains('hidden')){var b=m.querySelector('[data-act=\"close-upd\"]');if(b)b.click();}")
            time.sleep(0.1)
        page.click('#tabbar button[data-tab="sport"]'); page.wait_for_selector("#sport-seg")
        page.click('#sport-seg [data-act="seg"][data-id="library"]'); page.wait_for_selector(".ex-item")
        page.fill("#lib-q", "徒手深蹲"); time.sleep(0.3)
        page.locator('.ex-item:has-text("徒手深蹲")').first.click(); page.wait_for_selector(".sheet-title")
        page.wait_for_selector('#vd-el[src^="blob:"]', timeout=9000)
        page.wait_for_function("document.getElementById('vd-el').readyState >= 2", timeout=9000)
        check("旧缓存旧片没被复用：重新下载新版 1 次", hits["video"] == 1, hits)
        vw = page.evaluate("document.getElementById('vd-el').videoWidth")
        vh = page.evaluate("document.getElementById('vd-el').videoHeight")
        check("实际播放的是新版 720×1280", vw == 720 and vh == 1280, (vw, vh))
        cache = page.evaluate("""() => new Promise(function(res){
            var r = indexedDB.open('fitself_media', 1);
            r.onsuccess = function(){ try { var tx=r.result.transaction('files','readonly'); var os=tx.objectStore('files');
              var g1=os.get('demo:Bodyweight_Squat'); var g2=os.get('demo:Bodyweight_Squat:' + 'SHA16');
              var out={}; g1.onsuccess=function(){out.legacy=g1.result?g1.result.size:0;}; g2.onsuccess=function(){out.fresh=g2.result?g2.result.size:0;};
              tx.oncomplete=function(){res(out);}; } catch(e){ res({err:String(e)}); } };
        })""".replace("SHA16", META["sha256"][:16]))
        check("新版写入带 sha 的新缓存键（大小与文件一致）", cache.get("fresh") == size, cache)
        check("旧键 demo:Bodyweight_Squat 已清理", cache.get("legacy") in (0, None), cache)
        idx = page.evaluate("fetch('data/demos.json').then(function(r){return r.json();}).then(function(j){return j.videos.Bodyweight_Squat.sha256;})")
        check("页面拿到的是新版清单 sha256", idx == sha, str(idx)[:16])
        ctx.close(); browser.close()
except Exception as e:
    import traceback; traceback.print_exc()
    errors.append("EXCEPTION: " + repr(e))
finally:
    if srv: srv.terminate()
print("\nJS 错误:", errors if errors else "无")
print("失败项:", failures if failures else "无")
sys.exit(1 if (failures or errors) else 0)