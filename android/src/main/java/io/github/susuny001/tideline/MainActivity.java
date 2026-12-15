package io.github.susuny001.tideline;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;

/** Thin native host. Local files and the user-selected HTTPS site never share an origin. */
public final class MainActivity extends Activity {
    private static final int INK = Color.rgb(8,25,33);
    private static final int NAV = Color.rgb(10,30,39);
    private static final int PANEL = Color.rgb(16,43,54);
    private static final int MINT = Color.rgb(118,236,200);
    private static final int TEXT = Color.rgb(244,238,224);
    private static final int SOFT = Color.rgb(166,186,183);
    private static final int LINE = Color.rgb(41,70,77);
    private static final String CONNECT = "/__tideline_native__/connect";
    private static final String PREFS = "tideline_android";
    private static final String KEY = "server_origin";
    private static final Pattern LOCAL_FILE = Pattern.compile(
            "^(?:index\\.html|styles\\.css|app\\.js|android-ui\\.js|android-ui\\.css|" +
            "assets/[a-zA-Z0-9_-]+\\.(?:png|svg)|game/[a-zA-Z0-9_-]+\\.js)$");
    private static final String BACK_IN_GAME =
            "(function(){var open=document.querySelector('dialog[open]');" +
            "if(open){var x=document.getElementById('close-dialog');if(x)x.click();return true;}" +
            "var v=document.body&&document.body.dataset.view;if(v==='game'){" +
            "var e=document.getElementById('exit-game');if(e){e.click();return true;}}" +
            "if(v&&v!=='home'){var b=document.getElementById('brand');if(b){b.click();return true;}}" +
            "return false;})()";
    private static final String PAUSE_LOCAL =
            "(function(){if(document.body&&document.body.dataset.view==='game'){" +
            "var p=document.getElementById('pause');if(p&&!p.hidden&&p.textContent==='暂停')p.click();}})()";
    private static final Map<String,String> LOCAL_HEADERS = localHeaders();

    private LinearLayout root;
    private FrameLayout viewport;
    private WebView web;
    private View overlay;
    private SharedPreferences preferences;
    private String origin;
    private boolean bundled;
    private boolean configuring;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        preferences = getSharedPreferences(PREFS, MODE_PRIVATE);
        getWindow().setStatusBarColor(NAV);
        getWindow().setNavigationBarColor(INK);
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(INK);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets s = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                // Keep forms usable when the keyboard covers their bottom controls.
                Insets ime = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(s.left, s.top, s.right, Math.max(s.bottom, ime.bottom));
                return insets;
            });
            root.requestApplyInsets();
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        // A fresh launch is always playable even when a stored server is unavailable.
        showBundled();
    }

    @Override public void onBackPressed() { goBack(); }

    private void goBack() {
        if (overlay != null && !bundled) { showBundled(); return; }
        if (web == null) { finish(); return; }
        final WebView current = web;
        current.evaluateJavascript(BACK_IN_GAME, handled -> {
            if (current != web || "true".equals(handled)) return;
            if (bundled) finish(); else showBundled();
        });
    }

    @Override protected void onPause() {
        if (web != null) {
            if (bundled) web.evaluateJavascript(PAUSE_LOCAL, null);
            web.onPause();
        }
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override protected void onDestroy() {
        releaseWeb();
        super.onDestroy();
    }

    private void showBundled() { show(Origin.BUNDLE, true); }

    private void show(String destination, boolean offline) {
        releaseWeb();
        bundled = offline;
        origin = destination;
        root.removeAllViews();
        overlay = null;
        if (!offline) root.addView(serverBar());
        viewport = new FrameLayout(this);
        root.addView(viewport, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        try {
            web = new WebView(this);
        } catch (RuntimeException unavailable) {
            showProblem("无法启动系统网页引擎。请更新 Android System WebView 或系统 Chrome 后再试。");
            return;
        }
        web.setBackgroundColor(INK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHorizontalScrollBarEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        web.setWebViewClient(new SiteClient(destination, offline));
        viewport.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(destination + "/");
    }

    private void releaseWeb() {
        if (web == null) return;
        web.stopLoading();
        if (web.getParent() instanceof ViewGroup) ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        web = null;
    }

    private View serverBar() {
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(NAV);
        bar.setPadding(dp(8), 0, dp(8), 0);
        bar.setLayoutParams(new LinearLayout.LayoutParams(-1, dp(44)));
        TextView mode = new TextView(this);
        mode.setText("在线服务器");
        mode.setTextColor(SOFT);
        mode.setTextSize(12);
        mode.setSingleLine(true);
        mode.setPadding(dp(12),0,0,0);
        bar.addView(action("返回单机", v -> requestLeaveOnline()),new LinearLayout.LayoutParams(-2,-1));
        bar.addView(mode,new LinearLayout.LayoutParams(0,-2,1));
        bar.addView(action("地址", v -> askServer()),new LinearLayout.LayoutParams(-2,-1));
        return bar;
    }

    private void requestLeaveOnline() {
        new AlertDialog.Builder(this).setTitle("返回单机？")
                .setMessage("会断开眼前的联机页面。对局仍由服务器运行，短时间内可重进原房间。")
                .setNegativeButton("继续联机", null)
                .setPositiveButton("返回单机", (dialog, which) -> showBundled()).show();
    }

    private String configuredServer() {
        return Origin.preferredServer(preferences.getString(KEY, null));
    }

    private void askServer() {
        if (configuring || isFinishing()) return;
        configuring = true;
        EditText address = new EditText(this);
        address.setSingleLine();
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setHint("https:// 你的游戏站点");
        address.setText(configuredServer());
        address.setSelectAllOnFocus(true);
        address.setContentDescription("联机服务器 HTTPS 网址");
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(22),0,dp(22),dp(7));
        content.addView(address, new LinearLayout.LayoutParams(-1,-2));
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("连接游戏服务器")
                .setMessage("填部署后的 HTTPS 站点首页，不用填数据库连接串。没有网址也能继续单机。")
                .setView(content)
                .setNegativeButton("取消", null)
                .setPositiveButton("连接", null).create();
        dialog.setOnDismissListener(ignored -> configuring = false);
        dialog.setOnShowListener(ignored ->
                dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
                    String saved = Origin.validatedServer(address.getText().toString());
                    if (saved == null) {
                        address.setError("请输入有效的 HTTPS 站点首页，例如 https://game.example");
                        address.requestFocus();
                    } else {
                        preferences.edit().putString(KEY, saved).apply();
                        dialog.dismiss();
                        show(saved,false);
                    }
                }));
        dialog.show();
    }

    private void showProblem(String message) {
        if (viewport == null || isFinishing()) return;
        if (overlay != null) viewport.removeView(overlay);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(19), dp(18), dp(19), dp(13));
        GradientDrawable frame = new GradientDrawable();
        frame.setColor(PANEL);
        frame.setCornerRadius(dp(15));
        frame.setStroke(dp(1), LINE);
        panel.setBackground(frame);
        TextView title = new TextView(this);
        title.setText(bundled ? "暂时无法打开游戏" : "联机页面未打开");
        title.setTextColor(TEXT);
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        panel.addView(title);
        TextView detail = new TextView(this);
        detail.setText(message);
        detail.setTextColor(SOFT);
        detail.setTextSize(14);
        detail.setPadding(0,dp(9),0,dp(12));
        panel.addView(detail);
        panel.addView(action("重试", v -> show(origin,bundled)));
        if (!bundled) {
            panel.addView(action("更改网址", v -> askServer()));
            panel.addView(action("直接玩单机", v -> showBundled()));
        }
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER);
        p.setMargins(dp(16),dp(12),dp(16),dp(12));
        overlay = panel;
        viewport.addView(panel,p);
    }

    private Button action(String label, View.OnClickListener run) {
        Button b = new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setText(label);
        b.setAllCaps(false);
        b.setTextColor(MINT);
        b.setOnClickListener(run);
        return b;
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }

    private final class SiteClient extends WebViewClient {
        private final String site;
        private final boolean local;

        SiteClient(String site, boolean local) { this.site=site; this.local=local; }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (local && matches(url) && CONNECT.equals(url.getPath())) {
                if (request.isForMainFrame()) view.post(() -> {
                    if (view == web) show(configuredServer(), false);
                });
                return true;
            }
            if (!matches(url) && request.isForMainFrame()) {
                return true;
            }
            return !matches(url);
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!matches(url)) return unavailable(403,"Forbidden");
            if (!local) return null;
            if (!"GET".equals(request.getMethod()) && !"HEAD".equals(request.getMethod()))
                return unavailable(405,"Method Not Allowed");
            String path = url.getPath();
            if (path == null) return unavailable(404,"Not Found");
            String name = "/".equals(path) ? "index.html" : path.substring(1);
            if (!LOCAL_FILE.matcher(name).matches()) return unavailable(404,"Not Found");
            try {
                InputStream stream = getAssets().open("site/" + name);
                return new WebResourceResponse(mime(name),"UTF-8",200,"OK",LOCAL_HEADERS,stream);
            } catch (IOException notPackaged) {
                return unavailable(404,"Not Found");
            }
        }

        private boolean matches(Uri url) {
            return url.getUserInfo() == null && Origin.matches(site,url.getScheme(),url.getHost(),url.getPort());
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && view == web)
                showProblem(local ? "没有读到内置页面，请重试或重新安装。"
                        : "检查网络与网址。还没部署游戏时，可以先返回单机。");
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame() && view == web)
                showProblem("页面返回 HTTP " + response.getStatusCode() + "，请检查游戏服务是否已上线。");
        }

        @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
            handler.cancel();
            if (view == web) showProblem("服务器的 HTTPS 证书无法验证，连接已停止。");
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == web) {
                releaseWeb();
                showProblem("系统停止了渲染进程。重试即可重新加载；联机可重进原房间。");
            }
            return true;
        }
    }

    private static WebResourceResponse unavailable(int status,String reason) {
        byte[] data = reason.getBytes(StandardCharsets.UTF_8);
        return new WebResourceResponse("text/plain","UTF-8",status,reason,LOCAL_HEADERS,
                new ByteArrayInputStream(data));
    }

    private static String mime(String file) {
        if (file.endsWith(".js")) return "application/javascript";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".png")) return "image/png";
        return "text/html";
    }

    private static Map<String,String> localHeaders() {
        Map<String,String> out=new HashMap<>();
        out.put("X-Content-Type-Options","nosniff");
        out.put("Referrer-Policy","no-referrer");
        out.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; "
                + "connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; "
                + "frame-ancestors 'none'; form-action 'none'");
        return Collections.unmodifiableMap(out);
    }
}
