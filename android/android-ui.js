const offline=document.documentElement.hasAttribute("data-android-bundle");
const roots={connect:"/__tideline_native__/connect",settings:"/__tideline_native__/settings"};
document.addEventListener("click",event=>{
  const control=event.target instanceof Element&&event.target.closest("#multi,#publish-map,#apk-server");
  if(control&&(control.id==="apk-server"||(offline&&["multi","publish-map"].includes(control.id)))){
    event.preventDefault();event.stopImmediatePropagation();
    location.assign(roots[control.id==="apk-server"?"settings":"connect"]);
  }
},true);
if(offline){
  const publish=document.querySelector("#publish-map");
  if(publish)publish.lastChild.textContent="去联机发布";
  document.querySelector("#online-label").textContent="内置单机";
  document.querySelector("#editor .section-header p").textContent=
    "离线可绘制、试玩和备份海图。发布时连接游戏服务器，在联机页面导入草稿。";
}
document.querySelector("#apk-server").hidden=false;
