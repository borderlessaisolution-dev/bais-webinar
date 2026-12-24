"""Phone UI audit: every page/state at several phone sizes.
Writes screenshots to /home/claude/audit/<size>/NN_name.png and prints overflow problems."""
import json, os, sys, time, urllib.request
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
OUT = "/home/claude/audit"
SIZES = [(360, 760), (390, 844), (412, 915)]
if len(sys.argv) > 1:
    SIZES = [tuple(map(int, s.split("x"))) for s in sys.argv[1:]]
PROBLEMS = []

DETECT = r"""() => {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight, out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push('PAGE scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + vw);
  const clipped = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p); if (['auto','scroll'].includes(s.overflowX)) return true; } return false; };
  const name = (el) => (el.tagName.toLowerCase() + ' "' + (el.innerText || el.getAttribute('aria-label') || el.alt || '').trim().slice(0, 30).replace(/\s+/g,' ') + '"');
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity === 0) continue;
    if (el.closest('.danmaku') || el.classList.contains('danmaku') || el.closest('.emoji-float')) continue;
    if (el.closest('[data-audit-skip]')) continue;
    if (!clipped(el) && (r.right > vw + 1 || r.left < -1)) out.push('OFF-SCREEN x: ' + name(el) + ' [' + Math.round(r.left) + '..' + Math.round(r.right) + '] vw=' + vw);
    // buttons whose text wraps into a tall narrow block (e.g. 1 char per line)
    if ((el.tagName === 'BUTTON' || el.tagName === 'A') && el.innerText && el.innerText.trim().length >= 2) {
      const tops = new Set();
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let t = tw.nextNode(); t; t = tw.nextNode()) { if (!t.textContent.trim()) continue;
        const rg = document.createRange(); rg.selectNodeContents(t);
        for (const x of rg.getClientRects()) if (x.width > 0) tops.add(Math.round(x.top / 4)); }
      const chars = el.innerText.trim().replace(/\s+/g,'').length;
      if (tops.size >= 2 && chars <= tops.size * 3) out.push('SQUASHED text: ' + name(el) + ' ' + Math.round(r.width) + 'px wide, ' + tops.size + ' lines');
    }
  }
  // fixed / sticky things that cover clickable buttons
  const fixed = [...document.querySelectorAll('body *')].filter(e => { const p = getComputedStyle(e).position; return (p === 'fixed' || p === 'sticky') && e.getBoundingClientRect().height > 0; });
  for (const f of fixed) { const r = f.getBoundingClientRect();
    if (r.top < -1 || r.bottom > vh + 1 || r.left < -1 || r.right > vw + 1) {
      const full = r.width >= vw - 2 && r.height >= vh - 2; if (!full) out.push('FIXED box off-screen: ' + name(f) + ' [' + [r.left,r.top,r.right,r.bottom].map(Math.round) + ']'); } }
  return [...new Set(out)].slice(0, 12);
}"""


def post(path, body, host=False):
    h = {"content-type": "application/json"}
    if host:
        h["x-host-key"] = "host123"
    r = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), headers=h)
    return json.loads(urllib.request.urlopen(r).read())


def get(path, host=False):
    h = {"x-host-key": "host123"} if host else {}
    return json.loads(urllib.request.urlopen(urllib.request.Request(BASE + path, headers=h)).read())


def reg(i):
    return post("/api/register", {"slug": "lansidai", "name": ["Amy Lim", "陈美玲 Chen Mei Ling", "Nur Aisyah binti Abdullah", "Bella"][i % 4],
                                  "email": f"a{i}@t.com", "phone": f"6012555{i:04d}", "country": "MY", "occupation": "美容院老板",
                                  "interests": ["产后修复"], "attend_days": "both", "consent": True})


with sync_playwright() as p:
    b = p.chromium.launch(args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--disable-features=WebRtcHideLocalIpsWithMdns"])
    for i in range(6):
        reg(i)
    acts = get("/api/host/activities?slug=lansidai", host=True)["activities"]
    day1 = [a for a in acts if a.get("day") == "day1"]
    quiz5 = [a for a in day1 if len(a["options"]) == 5][0]
    poll = [a for a in day1 if a["type"] == "poll"][0]
    longq = day1[0]

    for (W, H) in SIZES:
        d = f"{OUT}/{W}x{H}"; os.makedirs(d, exist_ok=True)
        n = [0]

        def snap(pg, name, full=False):
            n[0] += 1
            pg.wait_for_timeout(450)
            pg.screenshot(path=f"{d}/{n[0]:02d}_{name}.png", full_page=full)
            for prob in pg.evaluate(DETECT):
                PROBLEMS.append(f"{W}x{H} {name}: {prob}")

        mob = dict(viewport={"width": W, "height": H}, device_scale_factor=2, is_mobile=True, has_touch=True)
        post("/api/host/state", {"slug": "lansidai", "action": "idle"}, host=True)
        post("/api/host/slide", {"slug": "lansidai", "deck": None, "index": 0, "v": int(time.time() * 1000)}, host=True)
        post("/api/host/offer", {"slug": "lansidai", "open": False}, host=True)

        # ---------- landing / privacy / checkout ----------
        lp = b.new_context(**mob).new_page()
        lp.goto(BASE + "/w/lansidai"); lp.wait_for_load_state("networkidle"); snap(lp, "landing_top")
        lp.locator("form").first.scroll_into_view_if_needed(); snap(lp, "landing_form")
        lp.locator("form button:not([type=button])").last.click(); snap(lp, "landing_form_errors")
        lp.goto(BASE + "/privacy"); snap(lp, "privacy")
        lp.goto(BASE + "/checkout/lansidai"); lp.wait_for_load_state("networkidle"); snap(lp, "checkout")
        lp.context.close()

        # ---------- host on phone ----------
        hp = b.new_context(**mob).new_page()
        hp.goto(BASE + "/host/lansidai"); snap(hp, "host_login")
        hp.fill("input[type=password]", "host123"); hp.click("button:has-text('进入')"); hp.wait_for_selector("text=看下一题")
        hp.click("button:has-text('摄像头')"); hp.wait_for_timeout(1500)
        snap(hp, "host_live_top")
        hp.click("button:has-text('入场链接')"); hp.wait_for_selector("text=复制链接"); snap(hp, "host_grouplink")
        hp.click("button[aria-label='关闭']")
        hp.click("button:has-text('开始放投影片')"); hp.wait_for_timeout(800); snap(hp, "host_slides")
        hp.locator("text=看下一题").first.scroll_into_view_if_needed(); snap(hp, "host_questions_list")
        hp.locator("button:has-text('看下一题')").first.click(); snap(hp, "host_preview")
        hp.locator("button:has-text('显示给学员')").click(); hp.wait_for_timeout(800)

        # student phone joins
        sp = b.new_context(**mob).new_page()
        sp.goto(BASE + "/live/lansidai"); snap(sp, "stu_entry")
        sp.fill("input", "a1@t.com"); sp.click("button:has-text('进入直播教室')"); sp.wait_for_selector("text=LIVE"); sp.wait_for_timeout(2500)
        snap(sp, "stu_quiz_long_options")
        sp.locator("div.grid button").first.click(); snap(sp, "stu_answered")
        snap(hp, "host_question_live")
        post("/api/host/state", {"slug": "lansidai", "action": "reveal"}, host=True); sp.wait_for_timeout(1200)
        snap(sp, "stu_reveal", full=True)
        hp.wait_for_timeout(1500); hp.locator("text=已公布").first.scroll_into_view_if_needed(); snap(hp, "host_revealed")
        post("/api/host/state", {"slug": "lansidai", "action": "start", "activityId": quiz5["id"]}, host=True); sp.wait_for_timeout(1200)
        snap(sp, "stu_quiz_5_options")
        post("/api/host/state", {"slug": "lansidai", "action": "start", "activityId": poll["id"]}, host=True); sp.wait_for_timeout(1200)
        snap(sp, "stu_poll")
        post("/api/host/state", {"slug": "lansidai", "action": "close"}, host=True); sp.wait_for_timeout(1200)
        snap(sp, "stu_poll_closed", full=True)
        post("/api/host/state", {"slug": "lansidai", "action": "leaderboard"}, host=True); sp.wait_for_timeout(1200)
        snap(sp, "stu_leaderboard"); hp.wait_for_timeout(1200); snap(hp, "host_leaderboard")
        post("/api/host/state", {"slug": "lansidai", "action": "idle"}, host=True); sp.wait_for_timeout(1000)
        # chat with long messages
        for t in ["老师好！我来自新山，开美容院 5 年了", "请问剖腹产的妈妈多久之后可以开始做骨盆调理？我的顾客很多都是剖腹产", "👍👍👍", "Thank you Jessie, very useful information for my salon business!!"]:
            sp.fill("input[placeholder='说点什么…']", t); sp.keyboard.press("Enter"); sp.wait_for_timeout(2700)
        snap(sp, "stu_chat")
        hp.locator("button:has-text('开放正式课程报名')").click(); sp.wait_for_timeout(1500)
        snap(sp, "stu_offer_sheet")
        sp.click("text=继续看直播，稍后再报名"); snap(sp, "stu_offer_banner")
        hp.wait_for_timeout(1000); hp.locator("text=报名弹窗开放中").first.scroll_into_view_if_needed(); snap(hp, "host_offer_open")
        # fullscreen portrait + question
        post("/api/host/state", {"slug": "lansidai", "action": "start", "activityId": longq["id"]}, host=True); sp.wait_for_timeout(1000)
        sp.click("button:has-text('全屏')"); sp.wait_for_selector("button[aria-label='退出全屏']"); sp.wait_for_timeout(800)
        snap(sp, "stu_full_portrait_question")
        fitp = sp.evaluate("""() => { const card = document.querySelector('.pop-in.absolute'); if (!card) return 'no card';
            const cr = card.getBoundingClientRect(); const tiles = [...card.querySelectorAll('div.grid button')];
            const bad = tiles.filter(t => t.getBoundingClientRect().bottom > cr.bottom + 1).length;
            return bad ? bad + ' answer tiles need scrolling' : 'ok'; }""")
        if fitp != "ok": PROBLEMS.append(f"{W}x{H} portrait fullscreen question: {fitp}")
        sp.locator("button[aria-label='缩小']").click(); snap(sp, "stu_full_portrait_min")
        sp.click("button[aria-label='退出全屏']")
        lsp = b.new_context(viewport={"width": H, "height": W}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
        lsp.goto(BASE + "/live/lansidai"); lsp.fill("input", "a2@t.com"); lsp.click("button:has-text('进入直播教室')"); lsp.wait_for_selector("text=LIVE"); lsp.wait_for_timeout(2000)
        snap(lsp, "stu_landscape_offer_sheet")
        if lsp.locator("text=继续看直播，稍后再报名").count(): lsp.click("text=继续看直播，稍后再报名")
        snap(lsp, "stu_landscape_auto_theater_question")
        fit = lsp.evaluate("""() => { const card = document.querySelector('.pop-in.absolute'); if (!card) return 'no card';
            const cr = card.getBoundingClientRect(); const tiles = [...card.querySelectorAll('div.grid button')];
            const bad = tiles.filter(t => t.getBoundingClientRect().bottom > cr.bottom + 1).length;
            return bad ? bad + ' answer tiles need scrolling (card ' + Math.round(cr.height) + 'px)' : 'ok'; }""")
        if fit != "ok": PROBLEMS.append(f"{W}x{H} landscape question: {fit}")
        lsp.locator("button[aria-label='缩小']").click(); snap(lsp, "stu_landscape_min")
        lsp.locator("button[aria-label='表情']").click(); snap(lsp, "stu_landscape_emoji")
        lsp.context.close()
        post("/api/host/state", {"slug": "lansidai", "action": "idle"}, host=True)
        hp.locator("button:has-text('关闭弹窗')").click()
        sp.context.close()

        # guest link page
        gl = post("/api/host/group-link", {"slug": "lansidai", "group": "JB"}, host=True)["path"]
        gp = b.new_context(**mob).new_page(); gp.goto(BASE + gl); gp.wait_for_selector("text=JB 学员专用入口"); snap(gp, "guest_form")
        gp.click("button:has-text('进入直播教室')"); snap(gp, "guest_form_error"); gp.context.close()

        # other host tabs
        for tab, nm in [("题库", "host_bank"), ("报名", "host_sales"), ("名单", "host_regs"), ("页面", "host_content")]:
            hp.locator(f"nav button:has-text('{tab}')").click(); hp.wait_for_timeout(1200); snap(hp, nm)
        hp.locator("nav button:has-text('题库')").click(); hp.wait_for_timeout(600)
        add = hp.locator("button:has-text('新增')")
        if add.count():
            add.first.click(); snap(hp, "host_bank_form")
        hp.context.close()

        ap = b.new_context(**mob).new_page(); ap.goto(BASE + "/admin/lansidai"); ap.wait_for_timeout(1500); snap(ap, "admin_list"); ap.context.close()
    b.close()

print("\n=== PROBLEMS (%d) ===" % len(PROBLEMS))
for x in PROBLEMS:
    print(x)
