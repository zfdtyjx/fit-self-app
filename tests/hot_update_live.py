#!/usr/bin/env python3
# 真实环境热更新验证：网页端连线上 static/version.json + patch_v3.json（失败自动切 jsDelivr）
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WWW = os.path.join(ROOT, "app/assets/www")
PORT = 8766
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", WWW],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
net = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/local/bin/chromium", args=["--no-sandbox", "--disable-dev-shm-usage"])
        ctx = b.new_context(viewport={"width": 400, "height": 860})
        page = ctx.new_page()
        page.on("response", lambda r: net.append((r.status, r.url)) if ("githubusercontent" in r.url or "github.com" in r.url) else None)
        page.on("pageerror", lambda e: print("pageerror:", e))
        page.goto(f"http://127.0.0.1:{PORT}/index.html")
        page.wait_for_selector(".hero", timeout=8000)
        st = page.evaluate("({v: localStorage.getItem('fss_data_version'), n: JSON.parse(localStorage.getItem('fss_exercises_v1')||'[]').length})")
        print("初始:", st)
        ok = False
        for _ in range(30):
            time.sleep(0.5)
            st = page.evaluate("({v: localStorage.getItem('fss_data_version'), n: JSON.parse(localStorage.getItem('fss_exercises_v1')||'[]').length})")
            if str(st["v"]) == "3" and st["n"] == 113:
                ok = True
                break
        print("热更新后:", st, "ok=", ok)
        for s, u in net:
            print("  net", s, u[:110])
        # 刷新后 UI 应显示 113 个动作（v2：运动页 / 动作库分段）
        page.reload()
        page.wait_for_selector(".hero", timeout=8000)
        page.click('#tabbar button[data-tab="sport"]')
        page.wait_for_selector("#sport-seg")
        page.click('#sport-seg button[data-id="library"]')
        page.wait_for_selector(".ex-item")
        assert ok, "热更新未生效"
        print("刷新后动作库卡片数:", page.locator(".ex-item").count(), "| 库统计:", page.locator("#lib-count").inner_text())
        names = [x.inner_text() for x in page.locator(".ex-name").all()]
        new_ones = [x for x in ["高抬腿", "原地慢跑", "靠墙静蹲", "熊爬"] if x in names]
        print("自建动作可见:", new_ones)
        # 再触发一次检查更新：版本一致，应提示已是最新（v2：我的页）
        page.click('#tabbar button[data-tab="mine"]')
        page.wait_for_selector(".set-block")
        page.click('[data-act="check-update"]')
        time.sleep(2.5)
        body = page.locator("body").inner_text()
        print("二次检查含'最新':", ("最新" in body) or ("已是最新" in body))
        b.close()
finally:
    srv.terminate()
