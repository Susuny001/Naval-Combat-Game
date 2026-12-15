const path="/__tideline_native__/connect";
document.addEventListener("click",event=>{
  const control=event.target instanceof Element&&event.target.closest("#multi,#publish-map,#lobby-editor");
  if(control?.matches("#multi,#publish-map")){
    event.preventDefault();
    event.stopImmediatePropagation();
    // No JavaScript bridge: only this local navigation is recognized by Android.
    location.assign(path);
  }
},true);
const publish=document.querySelector("#publish-map");
if(publish)publish.lastChild.textContent="去联机发布";
document.querySelector("#online-label").textContent="内置单机";
document.querySelector("#editor .section-header p").textContent=
  "离线可绘制、试玩和备份海图。发布时连接游戏服务器，在联机页面导入草稿。";
