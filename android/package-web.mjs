import {cp,mkdir,readFile,writeFile,readdir,unlink} from "node:fs/promises";
import {relative,resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
const dir=dirname(fileURLToPath(import.meta.url)),root=resolve(dir,"..");
const build=resolve(root,"dist"),out=resolve(process.argv[2]||join(dir,"build","assets","site"));
if(out===build||relative(root,out).startsWith(".."))throw Error("Android asset staging must remain inside the project and separate from dist.");
await mkdir(out,{recursive:true});
await cp(build,out,{recursive:true,filter:source=>!/(?:^|\/)(?:sw\.js|manifest\.webmanifest)$/.test(source)});
const index=join(out,"index.html"), app=join(out,"app.js");
let html=await readFile(index,"utf8");
let js=await readFile(app,"utf8");
if(!html.includes('<html lang="zh-CN">')||!js.includes('navigator.serviceWorker.register("/sw.js")'))
  throw Error("Android overlay no longer matches the web build.");
html=html.replace('<html lang="zh-CN">','<html lang="zh-CN" data-android-bundle>')
  .replace(/<link rel="manifest"[^>]*>\n/,"")
  .replace("</head>",'<link rel="stylesheet" href="/android-ui.css">\n</head>')
  .replace("</body>",'<script type="module" src="/android-ui.js"></script>\n</body>');
js=js.replace('if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});',
  '// This archive carries its assets already; a service worker is unnecessary.')
  .replace('async function checkServer(){','async function checkServer(){\n  if(document.documentElement.hasAttribute("data-android-bundle"))return;');
await writeFile(index,html);await writeFile(app,js);
for(const n of ["android-ui.js","android-ui.css"])await cp(join(dir,n),join(out,n));
console.log("Packaged offline Android web resources at "+relative(root,out)+".");
