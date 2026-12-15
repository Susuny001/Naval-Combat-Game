"""Play the built site through Chromium in desktop and touch contexts."""
from pathlib import Path
from urllib.parse import urlparse
import mimetypes
import subprocess, os
from playwright.sync_api import sync_playwright, expect
from scene_helpers import battlefield_point

root = Path(__file__).resolve().parents[1]
artifacts = root / ".test-artifacts"
artifacts.mkdir(exist_ok=True)
code = """
import {createService} from './server/index.js';
const svc=await createService({databaseUrl:'',production:false,origin:'',sqlitePath:':memory:',invite:'local-browser-invite',
 onlineRules:{base:{hp:1800,damage:0},regular:{speed:3,damage:960},camp:{capture:2},beacon:{capture:2}}});
const addr=await svc.listen();
console.log('HTTP '+addr.port);
process.on('SIGTERM',()=>svc.close().then(()=>process.exit(0)));
"""
server_root=Path(os.environ.get("TIDELINE_API_TEST_SOURCE",str(root))).resolve()
apk_online_arg=os.environ.get("TIDELINE_PACKAGED_ONLINE")
apk_online=Path(apk_online_arg).resolve() if apk_online_arg else None
proc = subprocess.Popen(["node", "--input-type=module", "-e", code], cwd=server_root,
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
def visible(locator):
    expect(locator).to_be_visible(timeout=12000)
def reg(page, handle, nick):
    page.locator("#profile").click()
    dialog = page.locator("#dialog")
    dialog.get_by_role("button", name="注册", exact=True).click()
    dialog.get_by_label("账号", exact=True).fill(handle)
    dialog.get_by_label("昵称（可选）", exact=True).fill(nick)
    dialog.get_by_label("密码", exact=True).fill("browser-test-pass")
    dialog.get_by_label("邀请码").fill("local-browser-invite")
    dialog.get_by_role("button", name="注册并登录").click()
    expect(page.locator("#profile")).to_contain_text(nick)
def click_map(page, selector, x, y, touch=False, button="left"):
    canvas = page.locator(selector)
    canvas.scroll_into_view_if_needed()
    box = canvas.bounding_box()
    pos = battlefield_point(canvas,x,y) if selector=="#battle" else {"x":box["width"]*(x+.31)/13.62,"y":box["height"]*(y+.31)/13.62}
    if touch: canvas.tap(position=pos)
    else: canvas.click(position=pos, button=button)
def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
def in_view(page, *selectors):
    for sel in selectors:
        rect=page.locator(sel).bounding_box()
        assert rect and rect["y"]>=-2 and rect["y"]+rect["height"]<=page.viewport_size["height"]+2,(sel,rect,page.viewport_size)

def pinch(context,page):
    r=page.locator("#battle").bounding_box()
    x=r["x"]+r["width"]/2; y=r["y"]+r["height"]/2
    cdp=context.new_cdp_session(page)
    for kind,offset in (("touchStart",18),("touchMove",54),("touchEnd",0)):
        pts=[] if not offset else [{"id":1,"x":x-offset,"y":y},{"id":2,"x":x+offset,"y":y}]
        cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":pts})
    cdp.detach()

def ready(page):
    page.wait_for_function("document.querySelector('#online-label').textContent==='联机服务在线'")

try:
    line = proc.stdout.readline().strip()
    if not line.startswith("HTTP "):
        raise RuntimeError(proc.stderr.read())
    origin = "http://127.0.0.1:" + line.split()[1]
    prefix="/__tideline_deck__/"
    home=origin+(prefix if apk_online else "")
    def apk_route(route):
        p=urlparse(route.request.url).path.removeprefix(prefix)
        f=(apk_online/(p or "index.html")).resolve()
        if not f.is_relative_to(apk_online) or not f.is_file():
            return route.fulfill(status=404)
        kind={".js":"application/javascript",".svg":"image/svg+xml"}.get(f.suffix) or mimetypes.guess_type(f)[0]
        route.fulfill(path=str(f),content_type=kind or "application/octet-stream",headers={
            "Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
        })
    with sync_playwright() as pw:
        args=["--no-sandbox"]
        if os.getenv("TIDELINE_FORCE_GL")=="1":args.extend(["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None, args=args)
        desk = browser.new_context(viewport={"width":1440,"height":945}, device_scale_factor=1, reduced_motion="reduce")
        phone = browser.new_context(viewport={"width":390,"height":844}, device_scale_factor=1.5,
                                    has_touch=True,is_mobile=True,reduced_motion="reduce")
        if apk_online:
            for ctx in (desk,phone): ctx.route(origin+prefix+"**",apk_route)
        p = desk.new_page()
        m = phone.new_page()
        errors = []
        p.on("pageerror",lambda err: errors.append(str(err)))
        m.on("pageerror",lambda err: errors.append(str(err)))
        p.goto(home,wait_until="networkidle")
        ready(p); no_overflow(p)
        visible(p.get_by_role("heading",name="潮汐战线"))
        p.screenshot(path=str(artifacts/"desktop-home.png"))
        p.locator("#tuning-btn").click()
        p.locator("#dialog select").select_option("training")
        p.get_by_role("button",name="保存规则").click()
        p.locator("#solo").click()
        if os.getenv("TIDELINE_FORCE_GL")=="1":expect(p.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
        expect(p.locator("#money")).to_have_text("80,000")
        p.locator("[data-buy='fast']").click()
        expect(p.locator("#money")).to_have_text("75,000")
        expect(p.locator("#selected-label")).to_have_text("已选 1 个单位")
        click_map(p,"#battle",10.5,10.5)
        visible(p.locator("#commit-order"))
        expect(p.locator("#command-target")).to_contain_text("营地")
        p.locator("#undo-order").click()
        expect(p.locator("#order-controls")).to_be_hidden()
        yaw=p.locator("#battle").get_attribute("data-camera-yaw")
        p.get_by_role("button",name="向右旋转镜头").click()
        expect(p.locator("#battle")).not_to_have_attribute("data-camera-yaw",yaw)
        expect(p.locator("#order-controls")).to_be_hidden()
        p.get_by_role("button",name="恢复镜头朝向").click()
        p.locator("#zoom-in").click()
        expect(p.locator("#zoom-reset")).not_to_have_text("全图")
        p.locator("#zoom-reset").click()
        click_map(p,"#battle",10.5,10.5,button="right")
        expect(p.locator("#order-controls")).to_be_hidden()
        p.locator("#speed").click(); p.locator("#speed").click()
        expect(p.locator("#events")).to_contain_text("青潮占领营地",timeout=17000)
        visible(p.get_by_role("button",name="防守型",exact=False))
        p.get_by_role("button",name="防守型",exact=False).click()
        expect(p.locator("#site-info")).to_contain_text("防守型")
        p.locator("#pause").click()
        before=p.locator("#match-clock").text_content()
        p.wait_for_timeout(900)
        expect(p.locator("#match-clock")).to_have_text(before)
        p.locator("#pause").click()
        in_view(p,"#battle","#exit-game","#match-clock","#hp-two","#select-all","[data-buy='fast']")
        p.screenshot(path=str(artifacts/"desktop-game.png"))
        p.locator("#exit-game").click();p.get_by_role("button",name="结束对局").click()
        reg(p,"captain-web","青潮舰长")
        expect(p.locator("#profile")).to_contain_text("#1")
        p.locator("#editor-btn").click()
        p.locator("#map-title").fill("试航海图")
        click_map(p,"#chart",8.5,2.5)
        expect(p.locator("#point-count")).to_have_text("12 / 20")
        p.locator("#publish-map").click()
        p.get_by_role("button",name="发布：试航海图").click()
        expect(p.locator("#dialog-title")).to_have_text("海图已发布")
        url=p.get_by_role("textbox",name="海图分享链接").input_value()
        assert "map=" in urlparse(url).query and urlparse(url).path=="/"
        p.get_by_role("button",name="用这张图开房").click()
        df=p.locator("#dialog")
        df.get_by_label("房间名").fill("双端验收")
        df.get_by_label("房间密码（可选）").fill("test-room-code")
        df.get_by_role("button",name="创建房间").click()
        expect(p.locator("#room-card")).to_contain_text("双端验收")

        m.goto(home,wait_until="networkidle")
        ready(m);no_overflow(m)
        m.screenshot(path=str(artifacts/"mobile-home.png"))
        reg(m,"second-web","赤汐舰长")
        expect(m.locator("#profile")).to_contain_text("#2")
        m.locator("#multi").tap()
        row = m.locator("#room-list .row").filter(has_text="双端验收")
        row.get_by_role("button",name="加入").tap()
        md=m.locator("#dialog")
        md.get_by_label("房间密码").fill("wrong password")
        md.get_by_role("button",name="加入",exact=True).tap()
        expect(md.get_by_role("alert")).to_contain_text("密码不匹配")
        md.get_by_label("房间密码").fill("test-room-code")
        md.get_by_role("button",name="加入",exact=True).tap()
        expect(m.locator("#room-card")).to_contain_text("赤汐舰长")
        p.get_by_role("button",name="开始对局").click()
        expect(m.locator("#game-title")).to_have_text("试航海图")
        expect(p.locator("#connection")).to_have_text("实时连接")
        expect(m.locator("#connection")).to_have_text("实时连接")
        no_overflow(m)
        m.locator("[data-buy='fast']").tap()
        expect(m.locator("#money")).to_have_text("45,000")
        commands=[]
        m.on("request",lambda r: commands.append(r.post_data) if r.method=="POST" and r.url.endswith("/command") else None)
        click_map(m,"#battle",2.5,2.5,touch=True)
        expect(m.locator("#command-target")).to_contain_text("营地")
        visible(m.locator("#commit-order"))
        m.wait_for_timeout(220)
        assert not commands,"An unconfirmed tap was sent to the server"
        m.locator("#undo-order").tap()
        expect(m.locator("#order-controls")).to_be_hidden()
        assert not commands
        click_map(m,"#battle",2.5,2.5,touch=True)
        in_view(m,"#battle","#match-clock","#hp-two","#commit-order","[data-buy='fast']")
        m.screenshot(path=str(artifacts/"mobile-game.png"))
        m.locator("#commit-order").tap()
        expect(m.locator("#order-controls")).to_be_hidden()
        assert len(commands)==1 and '"type":"move"' in commands[0]
        expect(m.locator(".unit-buy small").first).to_be_hidden()
        pinch(phone,m)
        expect(m.locator("#zoom-reset")).not_to_have_text("全图")
        m.locator("#zoom-reset").tap()
        expect(m.locator("#zoom-reset")).to_have_text("全图")
        m.set_viewport_size({"width":844,"height":390})
        no_overflow(m);in_view(m,"#battle","#match-clock","#hp-two","[data-buy='fast']")
        m.screenshot(path=str(artifacts/"mobile-landscape.png"))
        click_map(m,"#battle",6.5,6.5,touch=True)
        expect(m.locator("#commit-order")).to_be_visible()
        expect(m.locator("#command-target")).to_contain_text("营地")
        m.locator("#undo-order").tap()
        expect(m.locator("#order-controls")).to_be_hidden()
        m.set_viewport_size({"width":390,"height":844})

        # Force a temporary disconnect and block streams to prove snapshot fallback.
        phone.set_offline(True);m.wait_for_timeout(1850)
        phone.set_offline(False)
        phone.route("**/api/rooms/*/stream",lambda route: route.abort())
        m.reload(wait_until="domcontentloaded");ready(m)
        m.locator("#multi").tap()
        m.get_by_role("button",name="返回对局").tap()
        expect(m.locator("#connection")).to_contain_text("备用")
        # The 3D inspector can run longer in software-rendered CI; supplies and
        # legitimate capture rewards may arrive during the retried connection.
        expect(m.locator("#unit-count")).to_have_text("1 / 48")
        resumed=int(m.locator("#money").inner_text().replace(",",""))
        assert resumed>=45000 and (resumed-45000)%1000==0,resumed
        p.locator("[data-buy='regular']").click();p.locator("[data-buy='regular']").click()
        p.locator("#select-all").click()
        expect(p.locator("#selected-label")).to_have_text("已选 2 个单位")
        field=p.locator("#battle");b=field.bounding_box()
        corners=[battlefield_point(field,x,y) for x,y in [(10.4,10.4),(10.4,12.9),(12.9,10.4),(12.9,12.9)]]
        p.mouse.move(b["x"]+min(v["x"] for v in corners),b["y"]+min(v["y"] for v in corners))
        p.mouse.down()
        p.mouse.move(b["x"]+max(v["x"] for v in corners),b["y"]+max(v["y"] for v in corners),steps=8)
        p.mouse.up()
        expect(p.locator("#selected-label")).to_have_text("已选 2 个单位")
        click_map(p,"#battle",.5,.5,button="right")
        expect(p.locator("#dialog-title")).to_have_text("胜利",timeout=24000)
        p.screenshot(path=str(artifacts/"desktop-result.png"))
        expect(m.locator("#dialog-title")).to_have_text("失利",timeout=12000)
        visible(p.get_by_role("button",name="查看回放",exact=True))
        p.get_by_role("button",name="查看回放",exact=True).click()
        expect(p.locator("#game-mode")).to_have_text("战况回放")
        expect(p.locator("#seek")).to_be_visible()
        p.locator("#seek").fill(p.locator("#seek").get_attribute("max"))
        expect(p.locator("#hp-two")).to_have_text("0",timeout=8000)
        assert not errors, errors

        desk.close()
        phone.close()
        if not apk_online:
            # The built app must still launch an actual solo game with the server offline.
            offline = browser.new_context(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
            cached = offline.new_page()
            cached.goto(origin,wait_until="networkidle")
            cached.evaluate("navigator.serviceWorker.ready")
            cached.wait_for_function("Boolean(navigator.serviceWorker.controller)")
            offline.set_offline(True)
            cached.reload(wait_until="domcontentloaded")
            visible(cached.locator("#solo"))
            cached.locator("#solo").tap()
            cached.locator("[data-buy='regular']").tap()
            expect(cached.locator("#money")).to_have_text("45,000")
            no_overflow(cached)
        mode="bundled Android online assets + existing server API" if apk_online else "web + offline PWA"
        print("Browser E2E PASS ("+mode+"): 1440 desktop + 390 touch + landscape, reversible command preview, drag selection, right click, pinch, solo capture/role/pause, publish/map room, passwords, SSE/fallback/reload, base win and replay.")
finally:
    proc.terminate()
    try:
        _,err=proc.communicate(timeout=7)
    except subprocess.TimeoutExpired:
        proc.kill();_,err=proc.communicate()
    if err: print(err)
