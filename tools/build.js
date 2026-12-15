import {readFile,writeFile,readdir,mkdir,copyFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {join,relative} from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
const root=fileURLToPath(new URL("../",import.meta.url));
async function walk(base){
  let found=[];
  for(const p of await readdir(base,{withFileTypes:true})){
    if(p.isDirectory())found.push(...await walk(join(base,p.name)));
    else if(p.isFile())found.push(join(base,p.name));
  }
  return found.sort();
}
const from=join(root,"public"),out=join(root,"dist");
const files=await walk(from);
for(const src of [...files,...await walk(join(root,"server"))].filter(f=>f.endsWith(".js"))){
  if(spawnSync(process.execPath,["--check",src],{stdio:"inherit"}).status!==0)process.exit(1);
}
const manifest=JSON.parse(await readFile(join(from,"manifest.webmanifest"),"utf8"));
for(const i of manifest.icons){await readFile(join(from,i.src));}
const hash=createHash("sha256");
for(const f of files){hash.update(relative(from,f));hash.update(await readFile(f));}
const id=hash.digest("hex").slice(0,16);
for(const f of files){
  const rel=relative(from,f),target=join(out,rel);
  await mkdir(join(target,".."),{recursive:true});
  if(rel==="sw.js")await writeFile(target,(await readFile(f,"utf8")).replace("__BUILD_ID__",id));
  else await copyFile(f,target);
}
console.log("Build "+id+": "+files.length+" assets → dist/");
