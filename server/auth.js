import {randomBytes,createHash,timingSafeEqual,scrypt as rawScrypt} from "node:crypto";
import {promisify} from "node:util";
const scrypt=promisify(rawScrypt);
const SCRYPT={N:32768,r:8,p:1,maxmem:64*1024*1024};
const DUMMY="A".repeat(22)+"."+"A".repeat(43);
export const MAX_AGE=30*24*60*60*1000;
export const digest=s=>createHash("sha256").update(s).digest("hex");
export function equal(a,b){
  if(typeof a!=="string"||typeof b!=="string")return false;
  return timingSafeEqual(Buffer.from(digest(a),"hex"),Buffer.from(digest(b),"hex"));
}
export async function hash(input) {
  const salt=randomBytes(16).toString("base64url");
  return salt+"."+(await scrypt(input,salt,32,SCRYPT)).toString("base64url");
}
export async function verify(input,record) {
  const [salt,wanted]=(record||DUMMY).split(".");
  const got=(await scrypt(input,salt,32,SCRYPT)).toString("base64url");
  return equal(got,wanted)&&!!record;
}
export function bearer(headers) {
  const match=(headers.cookie??"").match(/(?:^|;\s*)naval=([a-zA-Z0-9_-]{43})(?:;|$)/);
  return match?digest(match[1]):null;
}
export async function newSession(db,user,res,secure){
  const raw=randomBytes(32).toString("base64url");
  await db.session(digest(raw),user.id,Date.now()+MAX_AGE);
  res.setHeader("Set-Cookie",cookie(raw,secure));
}
export function cookie(value,secure){
  return "naval="+value+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(value?MAX_AGE/1000:0)+(secure?"; Secure":"");
}
const clean=(v)=>typeof v==="string"?v.normalize("NFKC").trim():"";
export function handle(v) {
  v=clean(v).toLowerCase();
  return /^[\p{L}\p{N}_-]{3,24}$/u.test(v)?v:null;
}
export function name(v,min=1,max=24) {
  v=clean(v);
  const size=[...v].length;
  return size>=min&&size<=max&&!/[\p{Cc}\p{Cf}]/u.test(v)?v:null;
}
export function password(v,minimum=8,limit=128){
  return typeof v==="string"&&[...v].length>=minimum&&Buffer.byteLength(v,"utf8")<=limit?v:null;
}
export const profile=u=>({id:u.id,handle:u.handle,nickname:u.nickname});
