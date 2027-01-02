import json, urllib.request, time, glob
from playwright.sync_api import sync_playwright
BASE="http://localhost:3000"
R=[]
def check(ok,m): R.append(ok); print(("PASS " if ok else "FAIL ")+m, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--disable-features=WebRtcHideLocalIpsWithMdns","--autoplay-policy=no-user-gesture-required"])
    ph=b.new_context(viewport={"width":1440,"height":900}).new_page()
    ph.on("console", lambda m: print("CONSOLE", m.text[:160]) if m.type in ("error","warning") else None)
    ph.goto(BASE+"/host/lansidai"); ph.fill("input[type=password]","host123"); ph.click("button:has-text('进入')"); ph.wait_for_selector("text=看下一题")
    ph.click("button:has-text('摄像头 关')"); ph.wait_for_timeout(1500)
    if ph.locator("button:has-text('开始放投影片')").count(): ph.click("button:has-text('开始放投影片')")
    ph.click("button:has-text('录影')"); ph.wait_for_selector("text=停止录影", timeout=10000)
    check(True, "recording started")
    ph.screenshot(path="/home/claude/shots/rec_1_recording.png")
    ph.wait_for_timeout(8000); ph.keyboard.press("ArrowRight"); ph.wait_for_timeout(4000)
    ph.click("button:has-text('麦克风 关')")
    ph.locator("nav button:has-text('名单')").click(); ph.wait_for_timeout(6000)   # switch tab mid-recording
    check(ph.locator("text=停止录影").count()==1, "still recording after switching tab")
    ph.locator("nav button:has-text('直播')").click()
    ph.keyboard.press("ArrowRight"); ph.wait_for_timeout(8000)
    up=ph.locator("text=已上传").inner_text(); print("uploaded label:", up)
    ph.click("button:has-text('停止录影')")
    ph.wait_for_selector("text=录影已存好", timeout=60000); check(True, "saved, link shown")
    ph.wait_for_timeout(800); ph.screenshot(path="/home/claude/shots/rec_2_saved.png")
    b.close()
fs=glob.glob("/tmp/bais-drive-mock/*/*")
print("files:", fs)
check(len(fs)==1, "one file in the webinar folder")
st=json.loads(urllib.request.urlopen(urllib.request.Request(BASE+"/api/host/recording?slug=lansidai",headers={"x-host-key":"host123"})).read())
print(json.dumps(st["recordings"],ensure_ascii=False)[:400])
check(st["recordings"][0]["status"]=="done", "recording marked done")
print("SUMMARY", sum(R), "/", len(R))
