import {cp,mkdir,readFile,writeFile} from "node:fs/promises";
import {relative,resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,"..");
const from=resolve(root,"dist"),local=resolve(process.argv[2]||join(dir,"build","assets","site"));
const online=join(dirname(local),"online");
const prefix="/__tideline_deck__/";
const sw='if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});';
if(local===online||[local,online].some(p=>p===from||relative(root,p).startsWith("..")))
  throw Error("APK asset staging must be in separate project folders.");

async function pack(out,remote){
  await mkdir(out,{recursive:true});
  await cp(from,out,{recursive:true,filter:source=>!/(?:^|\/)(?:sw\.js|manifest\.webmanifest)$/.test(source)});
  let page=await readFile(join(out,"index.html"),"utf8");
  let app=await readFile(join(out,"app.js"),"utf8");
  if(!page.includes('<html lang="zh-CN">')||!app.includes(sw))throw Error("APK overlay is incompatible with this web build.");
  page=page.replace('<html lang="zh-CN">','<html lang="zh-CN" '+(remote?'data-android-online':'data-android-bundle')+'>')
    .replace(/<link rel="manifest"[^>]*>\n/,"")
    .replace("</head>",'<link rel="stylesheet" href="/android-ui.css">\n</head>')
    .replace("</body>",'<script type="module" src="/android-ui.js"></script>\n</body>');
  app=app.replace(sw,"// APK assets are bundled. Do not install a service worker.");
  if(remote){
    page=page.replace(/(href|src)="\/(?=[a-zA-Z])/g,'$1="'+prefix);
    for(const n of ["styles.css","game/ui.js"]){
      const path=join(out,n);
      await writeFile(path,(await readFile(path,"utf8")).replaceAll("/assets/",prefix+"assets/"));
    }
  }else{
    app=app.replace('async function checkServer(){',
      'async function checkServer(){\n  if(document.documentElement.hasAttribute("data-android-bundle"))return;');
  }
  await writeFile(join(out,"index.html"),page);
  await writeFile(join(out,"app.js"),app);
  for(const n of ["android-ui.js","android-ui.css"])await cp(join(dir,n),join(out,n));
}
await pack(local,false);
await pack(online,true);
console.log("Packed offline and same-origin online Android decks.");
