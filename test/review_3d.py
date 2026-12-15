"""Actual 3D camera/asset review, no synthetic mock scene or real Android hardware claim."""
from pathlib import Path
import os,subprocess
from playwright.sync_api import sync_playwright,expect
from scene_helpers import battlefield_point

out=Path(".test-artifacts")/"3d-review"
out.mkdir(parents=True,exist_ok=True)
server_code="""import {createService} from './server/index.js';
const s=await createService({databaseUrl:'',production:false,origin:'',sqlitePath:':memory:',invite:'review-only'});
console.log((await s.listen()).port);"""
proc=subprocess.Popen(["node","--input-type=module","-e",server_code],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)

def touch_orbit(ctx,page):
    r=page.locator("#battle").bounding_box()
    x=r["x"]+r["width"]*.55;y=r["y"]+r["height"]*.49
    cdp=ctx.new_cdp_session(page)
    for kind,pts in (("touchStart",[(-49,0),(49,0)]),("touchMove",[(-36,-35),(36,35)]),("touchEnd",[])):
        cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[{"id":i+1,"x":x+dx,"y":y+dy} for i,(dx,dy) in enumerate(pts)]})
    cdp.detach()

def capture(p,n):p.screenshot(path=out/(n+".png"),animations="disabled")

try:
    line=proc.stdout.readline().strip();assert line,proc.stderr.read()
    url="http://127.0.0.1:"+line+"/"
    with sync_playwright() as w:
        args=["--no-sandbox"]
        if os.environ.get("TIDELINE_FORCE_GL")=="1":args.extend(["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        browser=w.chromium.launch(executable_path=os.getenv("CHROMIUM") or None,args=args)
        desk=browser.new_page(viewport={"width":1440,"height":900})
        errors=[]
        desk.on("pageerror",lambda e:errors.append(str(e)))
        desk.goto(url,wait_until="networkidle")
        expect(desk.locator("#title-sea")).to_have_attribute("data-renderer","webgl2")
        desk.wait_for_timeout(320)
        capture(desk,"desktop-menu")
        desk.locator("#solo").click()
        expect(desk.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
        field=desk.locator("#battle")
        for kind,x,y in (("regular",10.18,11.16),("fast",11.33,9.98),("cannon",11.15,11.14)):
            desk.locator(f"[data-buy='{kind}']").click()
            field.click(position=battlefield_point(field,x,y),button="right")
        desk.wait_for_timeout(2100)
        desk.locator("#select-all").click()
        field.click(position=battlefield_point(field,8.5,8.5))
        expect(desk.locator("#commit-order")).to_be_visible()
        capture(desk,"desktop-overview")
        desk.locator("#undo-order").click()
        desk.locator("#mini-map").click(position={"x":88,"y":71})
        desk.locator("#zoom-in").click();desk.locator("#zoom-in").click()
        g=field.bounding_box()
        x,y=g["width"]*.47,g["height"]*.54
        previous=float(field.get_attribute("data-camera-yaw"))
        desk.mouse.move(x,y);desk.mouse.down(button="middle");desk.mouse.move(x+123,y-27,steps=15);desk.mouse.up(button="middle")
        assert abs(float(field.get_attribute("data-camera-yaw"))-previous)>.50
        assert desk.locator("#order-controls").is_hidden()
        expect(desk.locator("#selected-label")).to_contain_text("3")
        capture(desk,"desktop-rotated-close")
        gl=desk.locator("#sea3d").evaluate("""c=>{const g=c.getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');
          return {device:e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER),error:g.getError()};}""")
        assert gl["error"]==0,gl
        desk.close()

        ctx=browser.new_context(viewport={"width":393,"height":852},is_mobile=True,has_touch=True,device_scale_factor=1.5)
        phone=ctx.new_page();phone.on("pageerror",lambda e:errors.append(str(e)))
        phone.goto(url,wait_until="networkidle")
        phone.locator("#solo").tap()
        expect(phone.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
        phone.locator("[data-buy=fast]").tap()
        field=phone.locator("#battle")
        before=float(field.get_attribute("data-camera-yaw"))
        touch_orbit(ctx,phone)
        assert abs(float(field.get_attribute("data-camera-yaw"))-before)>.15
        assert phone.locator("#order-controls").is_hidden()
        field.tap(position=battlefield_point(field,10.5,10.5,.26))
        expect(phone.locator("#commit-order")).to_be_visible()
        expect(phone.locator("#command-target")).to_contain_text("营地")
        capture(phone,"phone-orbit-order")
        phone.locator("#undo-order").tap()
        phone.set_viewport_size({"width":844,"height":390})
        phone.locator("#zoom-reset").tap()
        phone.wait_for_timeout(280)
        expect(phone.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
        hdr=phone.locator("#game .hud-fleets").bounding_box()
        q=battlefield_point(field,.5,.5,.42)
        assert q["y"]>hdr["y"]+hdr["height"],(q,hdr)
        field.tap(position=q)
        expect(phone.locator("#commit-order")).to_be_visible()
        expect(phone.locator("#command-target")).to_contain_text("赤汐总基地")
        capture(phone,"phone-landscape-orbit")
        assert not errors,errors
        print("WebGL2 real desktop/phone render; mouse orbit, two-finger twist, rotated roof hit, and visible landscape base",gl,flush=True)
finally:
    proc.terminate();proc.wait(timeout=4)

