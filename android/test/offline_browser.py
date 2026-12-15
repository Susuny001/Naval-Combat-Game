"""Chromium test of the APK's bundled UI, using the native URL/CSP contract.
This is not an Android-device or emulator install test.
"""
import json
import mimetypes
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

android = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(android.parent/"test"))
from scene_helpers import battlefield_point
assets = Path(os.environ.get("APK_WEB_TEST_ROOT", android / "build/assets/site")).resolve()
home = "https://appassets.androidplatform.net/"
source = (android/"src/main/java/io/github/susuny001/tideline/MainActivity.java").read_text()
def literal(name):
    body = source.split(f"String {name} =",1)[1]
    segments = re.findall(r'"(?:[^"\\]|\\.)*"',body.split(';\n',1)[0])
    return ''.join(json.loads(s) for s in segments)

def route_test(route):
    u = urlsplit(route.request.url)
    if u.scheme!="https" or u.netloc!="appassets.androidplatform.net":
        leaks.append(route.request.url)
        return route.abort()
    if u.path=="/__tideline_native__/connect":
        native.append(u.path)
        return route.fulfill(status=204)
    if u.path.startswith("/api/"):
        leaks.append(u.path)
        return route.abort()
    f=(assets/("index.html" if u.path=="/" else u.path[1:])).resolve()
    if not f.is_relative_to(assets) or not f.is_file():
        missing.append(u.path)
        return route.fulfill(status=404)
    mt={".js":"application/javascript",".svg":"image/svg+xml"}.get(f.suffix) or mimetypes.guess_type(f)[0]
    route.fulfill(path=str(f),content_type=(mt or "application/octet-stream"),
        headers={"Content-Security-Policy":"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
                 "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"})

assert (assets/"index.html").is_file(), "Run the web packaging step first."
native,leaks,missing,errors=[],[],[],[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None, args=["--no-sandbox"]+(["--use-angle=swiftshader","--enable-unsafe-swiftshader"] if os.getenv("TIDELINE_FORCE_GL")=="1" else []))
    phone=browser.new_context(viewport={"width":390,"height":805},device_scale_factor=1.5,
        is_mobile=True,has_touch=True,offline=True,service_workers="block",reduced_motion="reduce")
    phone.route("**/*",route_test)
    phone.add_init_script("""(() => {
      if (!window.AudioContext) return;
      const orig = window.AudioContext;
      window.__notes = 0;
      class Probe extends orig {createOscillator(){ window.__notes++; return super.createOscillator(); }}
      window.AudioContext = Probe;
    })();""")
    tab=phone.new_page()
    tab.on("pageerror",lambda e:errors.append(str(e)))
    tab.goto(home,wait_until="networkidle")
    expect(tab.locator("html")).to_have_attribute("data-android-bundle","")
    expect(tab.locator("#profile")).to_be_hidden()
    expect(tab.locator("#replays-btn")).to_be_hidden()
    expect(tab.locator("#solo")).to_be_visible()
    expect(tab.locator("#multi")).to_be_visible()
    assert tab.evaluate("document.documentElement.scrollWidth <= innerWidth")
    tab.locator("#audio").tap()
    expect(tab.locator("#audio")).to_have_attribute("aria-pressed","false")
    tab.locator("#audio").tap()
    expect(tab.locator("#audio")).to_have_attribute("aria-pressed","true")
    tab.locator("#solo").tap()
    if os.getenv("TIDELINE_FORCE_GL")=="1":expect(tab.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
    tab.locator("[data-buy='fast']").tap()
    expect(tab.locator("#money")).to_have_text("45,000")
    expect(tab.locator("#selected-label")).to_have_text("已选 1 个单位")
    tab.wait_for_function("window.__notes>0")
    arena=tab.locator("#battle")
    arena.tap(position=battlefield_point(arena,10.5,10.5))
    expect(tab.locator("#site-info")).to_contain_text("营地")
    expect(tab.locator("#commit-order")).to_be_visible()
    tab.locator("#undo-order").tap()
    expect(tab.locator("#order-controls")).to_be_hidden()
    arena.tap(position=battlefield_point(arena,10.5,10.5))
    tab.locator("#commit-order").tap()
    expect(tab.locator("#order-controls")).to_be_hidden()
    tab.set_viewport_size({"width":813,"height":410})
    assert tab.evaluate("document.documentElement.scrollWidth <= innerWidth")
    expect(tab.locator("#game")).to_be_visible()
    expect(tab.locator("#money")).to_have_text("45,000")
    tab.set_viewport_size({"width":390,"height":805})
    # Evaluate the exact non-privileged back/pause scripts compiled into MainActivity.
    tab.evaluate(literal("PAUSE_LOCAL"))
    expect(tab.locator("#pause")).to_have_text("继续")
    assert tab.evaluate(literal("BACK_IN_GAME")) is True
    expect(tab.locator("#dialog-title")).to_have_text("离开单机对局？")
    assert tab.evaluate(literal("BACK_IN_GAME")) is True
    expect(tab.locator("#dialog")).to_be_hidden()
    assert tab.evaluate(literal("BACK_IN_GAME")) is True
    tab.get_by_role("button",name="结束对局").tap()
    expect(tab.locator("#home")).to_be_visible()
    assert tab.evaluate(literal("BACK_IN_GAME")) is False

    tab.locator("#editor-btn").tap()
    expect(tab.locator("#publish-map")).to_have_text("去联机发布")
    tab.locator("#map-title").fill("离线测试海图")
    w=tab.locator("#chart").bounding_box()["width"]
    tab.locator("#chart").tap(position={"x":w*(8.5+.31)/13.62,"y":w*(2.5+.31)/13.62})
    expect(tab.locator("#point-count")).to_have_text("12 / 20")
    assert tab.evaluate(literal("BACK_IN_GAME")) is True
    expect(tab.locator("#home")).to_be_visible()
    tab.locator("#multi").tap()
    tab.wait_for_timeout(150)
    assert native==["/__tideline_native__/connect"],native
    assert not leaks and not missing and not errors,(leaks,missing,errors)
    print("APK web assets PASS (Chromium, offline first launch; touch, rotation, capture order, sound trigger, back, maps, online-config handoff).")
