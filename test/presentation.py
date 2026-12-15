"""Capture actual desktop/mobile UI, with the game's original Web Audio mix."""
from base64 import b64decode
from pathlib import Path
from subprocess import Popen, PIPE, run
import os
from playwright.sync_api import sync_playwright, expect
from scene_helpers import battlefield_point

root = Path(__file__).resolve().parents[1]
out = root / ".test-artifacts" / "playtest"
out.mkdir(parents=True, exist_ok=True)
record_init = r"""
(() => {
  const raw = AudioNode.prototype.connect;
  let meter, recorder, temp, begin, frames=[];
  AudioNode.prototype.connect = function(dst, ...args) {
    const result=raw.call(this,dst,...args);
    if(!recorder&&dst===this.context.destination&&globalThis.MediaRecorder){
      const ctx=this.context,stream=ctx.createMediaStreamDestination();
      raw.call(this,stream);meter=ctx.createAnalyser();meter.fftSize=1024;raw.call(this,meter);
      const samples=new Float32Array(meter.fftSize),date=performance.now();
      temp=setInterval(()=>{
        if(ctx.state!=="running")return;
        meter.getFloatTimeDomainData(samples);
        const rms=Math.sqrt(samples.reduce((sum,f)=>sum+f*f,0)/samples.length);
        frames.push([Math.round(performance.now()-date),rms]);},44);
      begin=date;
      recorder=new MediaRecorder(stream.stream,{mimeType:"audio/webm;codecs=opus",audioBitsPerSecond:96000});
      const pieces=[];
      recorder.ondataavailable=e=>{if(e.data.size)pieces.push(e.data)};
      window.__gameAudio=()=>new Promise(resolve=>{
        clearInterval(temp);
        recorder.onstop=()=>{
          const r=new FileReader();
          r.onload=()=>resolve({data:r.result.split(",")[1],begin,frames});
          r.readAsDataURL(new Blob(pieces,{type:recorder.mimeType}));
        };
        recorder.stop();
      });
      recorder.start();
    }
    return result;
  }
})();
"""
server_program = """import {createService} from './server/index.js';
const s=await createService({databaseUrl:'',production:false,origin:'',sqlitePath:':memory:',invite:'only-demo'});
console.log('HTTP '+(await s.listen()).port);
process.on('SIGTERM',()=>s.close().then(()=>process.exit(0)));"""
server = Popen(["node","--input-type=module","-e",server_program],
               cwd=root,stdout=PIPE,stderr=PIPE,text=True)
offline = os.environ.get("TIDELINE_RECORD_APK")
apk = Popen(["python3","-m","http.server","8767","--bind","127.0.0.1"],cwd=offline,
            stdout=PIPE,stderr=PIPE,text=True) if offline else None

def cell(page,x,y):
    return battlefield_point(page.locator('#battle'),x,y)

def run_match(browser, origin, phone):
    label="phone-touch" if phone else "desktop"
    shape={"width":392,"height":848} if phone else {"width":1280,"height":816}
    ctx=browser.new_context(viewport=shape,is_mobile=phone,has_touch=phone,
                            reduced_motion="no-preference", record_video_dir=str(out/"raw"),
                            record_video_size=shape)
    page=ctx.new_page()
    page.add_init_script(record_init)
    errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(origin,wait_until="networkidle")
    t0=page.evaluate("performance.now()")
    page.wait_for_timeout(650)
    press=lambda selector:page.locator(selector).tap() if phone else page.locator(selector).click()
    press("#tuning-btn")
    page.locator("#dialog select").select_option("training")
    # Clearly exercise the real training settings via the UI, not the production rules.
    base=page.locator("details").filter(has=page.get_by_text("总基地",exact=True))
    base.locator("summary").click()
    base.get_by_label("耐久",exact=True).fill("2000")
    base.locator("summary").click()
    practice=page.locator("details").filter(has=page.get_by_text("单机对手",exact=True))
    practice.locator("summary").click()
    practice.get_by_label("购兵间隔 / 秒",exact=True).fill("13")
    practice.locator("summary").click()
    page.get_by_role("button",name="保存规则").click()
    press("#solo")
    page.wait_for_timeout(550)
    press("#speed");press("#speed")
    for kind in ("fast","regular","cannon","fast","regular","cannon","regular","regular","regular"):
        press(f"[data-buy='{kind}']")
        page.wait_for_timeout(85)
    expect(page.locator("#unit-count")).to_contain_text("9 /")
    expect(page.locator("#hp-two")).to_have_text("2,000")
    press("#select-all")
    if os.environ.get("TIDELINE_FORCE_GL")=="1":
        expect(page.locator("#sea3d")).to_have_attribute("data-renderer","webgl2")
    yaw=page.locator("#battle").get_attribute("data-camera-yaw")
    press("#orbit-right")
    expect(page.locator("#battle")).not_to_have_attribute("data-camera-yaw",yaw)
    page.wait_for_timeout(430)
    press("#helm-bearing")
    map_=page.locator("#battle")
    if phone:
        map_.tap(position=cell(page,10.5,10.5));page.wait_for_timeout(510)
        press("#undo-order");page.wait_for_timeout(250)
        map_.tap(position=cell(page,10.5,10.5));page.wait_for_timeout(500)
        press("#commit-order")
    else:
        map_.click(position=cell(page,10.5,10.5));page.wait_for_timeout(720)
        press("#commit-order")
    expect(page.locator("#events")).to_contain_text("青潮占领",timeout=14500)
    expect(page.locator("#role-panel")).to_be_visible()
    page.locator("#role-buttons button").nth(1).click()
    page.wait_for_timeout(650)
    def strike():
        if page.locator('#dialog[data-kind=outcome]').is_visible():
            return
        press("#select-all")
        enemy=cell(page,.5,.5)
        if phone:
            loc=page.locator("#commit-order")
            for h in (.39,.12):
                if page.locator('#dialog[data-kind=outcome]').is_visible():return
                if loc.is_visible():break
                map_.tap(position=battlefield_point(map_,.5,.5,h))
                page.wait_for_timeout(650)
            if loc.is_visible():loc.tap(timeout=2500)
        else:
            map_.click(position=enemy,button="right")
    if phone:press("#zoom-reset")
    strike()
    for i in range(19):
        if page.locator('#dialog[data-kind=outcome]').is_visible():break
        page.wait_for_timeout(680)
        if i in (8,14) and not page.locator('#dialog[data-kind=outcome]').is_visible():
            for kind in ("regular","cannon","fast","cannon"):
                b=page.locator(f"[data-buy='{kind}']")
                if b.is_enabled():
                    try:press(f"[data-buy='{kind}']")
                    except Exception:
                        if not page.locator('#dialog[data-kind=outcome]').is_visible():raise
            if not page.locator('#dialog[data-kind=outcome]').is_visible():strike()
    expect(page.locator("#dialog[data-kind=outcome]")).to_be_visible(timeout=22000)
    expect(page.locator("#dialog-title")).to_have_text("胜利")
    expect(page.locator(".score-tile")).to_have_count(3)
    page.wait_for_timeout(1500)
    audio=page.evaluate("window.__gameAudio && window.__gameAudio()")
    assert not errors,errors
    assert audio and audio["frames"],"No rendered sound"
    peak=max(x[1] for x in audio["frames"])
    assert .005<peak<.65,peak
    (out/f"{label}-audio.webm").write_bytes(b64decode(audio["data"]))
    video=page.video
    ctx.close()
    offset=max(0,(audio["begin"]-t0)/1000+.54)
    target=out/(label+".mp4")
    run(["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(video.path()),
         "-itsoffset",f"{offset:.3f}","-i",str(out/f"{label}-audio.webm"),
         "-map","0:v:0","-map","1:a:0","-c:v","libx264","-crf","22","-preset","faster",
         "-pix_fmt","yuv420p","-c:a","aac","-b:a","120k","-movflags","+faststart",str(target)],check=True)
    print(f"{label}: completed actual practice match with movement, order preview, capture, combat and victory; rendered audio max-window RMS={peak:.3f}; video={target.name}",flush=True)

try:
    line=server.stdout.readline().strip()
    assert line.startswith("HTTP "),server.stderr.read()
    url="http://127.0.0.1:"+line.split()[-1]+"/"
    with sync_playwright() as pw:
        args=["--no-sandbox"]
        if os.environ.get("TIDELINE_FORCE_GL")=="1":args.extend(["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        b=pw.chromium.launch(executable_path=os.getenv("CHROMIUM") or None,args=args)
        selected=os.environ.get("TIDELINE_RECORD","both")
        if selected in ("desktop","both"):run_match(b,url,False)
        if selected in ("phone","both"):run_match(b,"http://127.0.0.1:8767/" if apk else url,True)
        b.close()
finally:
    for proc in [server]+([apk] if apk else []):
        proc.terminate();proc.wait(timeout=7)

