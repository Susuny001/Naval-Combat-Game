# 潮汐战线 Android 安装包

这是 Android APK，不是浏览器安装页。Android 8.0+（API 26），需要系统有可用的 Android System WebView。包内已包含游戏、海图和音效代码；首次打开无需互联网、账号或服务器即可单人出航。触屏点船再点目标，船队支持全选、加选；点航点先预览，再确认或撤销；双指可旋转、俯仰和缩放，横竖屏都保留对局控制。WebGL2 可用时是实际 3D 海面和手工模型；系统禁用 WebGL2 时会切换到兼容绘制，不影响规则。系统返回手势遵循退局确认。

## 联机

进入首页的 **联机大厅**，默认连接 [海战站点](https://haizhan.traesite.cn)。不用输入地址；需要时也可以在首页的「服务器地址」中修改 HTTPS 站点首页。新版对局界面打在包里，服务器上线的网页版本不影响它。线上对局仍由同一个 HTTPS 服务器判定，账号、房间、协议和回放与网页版一致。应用每次冷启动默认打开包内单机。单机地图的草稿保存在手机本地，可复制 JSON 后去联机站点导入发布。远程页面必须有有效的 HTTPS 证书；不会允许跳过证书错误。

## 构建和签名

- 用 Node 22.15+、Android SDK API 35、Build Tools 35.0.1、JDK 和 Python 3。Windows 可在装好 Linux SDK 的 WSL 构建。
- 设好 ANDROID_HOME 或 ANDROID_SDK_ROOT 后，在仓库运行 `bash android/build-apk.sh`。只调用既有 `npm run build`，再把它的资源复制到 Android 打包目录；不改原网页或 TRAE 入口。
- 成品为 `android/build/Tideline-1.2.0-android.apk`，脚本会验证 v2/v3 签名、APK 对齐、最小与目标 API、应用入口和离线资源并输出 SHA-256。
- 默认用当前构建目录的私有侧载签名密钥。它不在代码或 APK 里。重打包升级必须用同一签名证书；如需长期分发，请自行安全保存签名密钥，通过 APK_KEYSTORE、APK_KEY_ALIAS、APK_KEYSTORE_PASSWORD，以及可选的 APK_KEY_PASSWORD 注入签名设置。只在新的测试设备上替换签名，不要把密钥或密码添加到仓库。
- 如需复验 APK 内网页面：`npm run build && node android/package-web.mjs`，再在有 Chromium 和 Python Playwright 的电脑运行 `python3 android/test/offline_browser.py`。模拟触屏检查不等同于真机或 Android 模拟器安装，实际系统版本验收可用 `adb install -r <apk>` 后打开图标。
