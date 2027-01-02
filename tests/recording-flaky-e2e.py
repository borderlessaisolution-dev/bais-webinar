import json, urllib.request, glob, subprocess
from playwright.sync_api import sync_playwright
BASE="http://localhost:3000"
R=[]
def check(ok,m): R.append(ok); print(("PASS " if ok else "FAIL ")+m, flush=True)
fails={"n":0}
with sync_playwright() as p:
    b=p.chromium.launch(args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--disable-features=WebRtcHideLocalIpsWithMdns","--autoplay-policy=no-user-gesture-required"])
    ctx=b.new_context(viewport={"width":1440,"height":900})
    ph=ctx.new_page()
    ph.goto(BASE+"/host/lansidai"); ph.evaluate("localStorage.setItem('bais-rec-part-ms','20000')")
    ph.fill("input[type=password]","host123"); ph.click("button:has-text('进入')"); ph.wait_for_selector("text=看下一题")
    ph.click("button:has-text('摄像头 关')"); ph.click("button:has-text('麦克风 关')"); ph.wait_for_timeout(1500)
    if ph.locator("button:has-text('开始放投影片')").count(): ph.click("button:has-text('开始放投影片')")
    # simulate flaky network: fail the 2nd and 3rd chunk requests
    def flaky(route):
        fails["n"]+=1
        if fails["n"] in (2,3): route.abort(); return
        route.continue_()
    ctx.route("**/api/host/recording/chunk**", flaky)
    ph.click("button:has-text('录影')"); ph.wait_for_selector("text=停止录影", timeout=10000)
    for i in range(6):
        ph.wait_for_timeout(5000); ph.keyboard.press("ArrowRight")
    ph.click("button:has-text('停止录影')")
    ph.wait_for_selector("text=录影已存好", timeout=90000); check(True, "saved after flaky network + part switch")
    ph.wait_for_timeout(1000); ph.screenshot(path="/home/claude/shots/rec_3_list.png")
    b.close()
print("chunk requests:", fails["n"])
fs=sorted(glob.glob("/tmp/bais-drive-mock/*/*"))
for f in fs:
    out=subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f],capture_output=True,text=True).stdout.strip()
    print(f.split('/')[-1], "duration", out)
check(len(fs)==2, "two parts (第2段) created at the 20s switch")
ok=all(float(subprocess.run(["ffprobe","-v","error","-show_entries","format=duration","-of","csv=p=0",f],capture_output=True,text=True).stdout.strip() or 0)>5 for f in fs)
check(ok, "both parts are playable videos")
st=json.loads(urllib.request.urlopen(urllib.request.Request(BASE+"/api/host/recording?slug=lansidai",headers={"x-host-key":"host123"})).read())
check(all(r["status"]=="done" for r in st["recordings"]) and len(st["recordings"])==2, "both marked done")
print("SUMMARY", sum(R), "/", len(R))
