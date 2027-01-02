package com.scoretracker.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean bridgeAttached = false;

    @Override
    protected void load() {
        // 在 super.load()（触发 webView.loadUrl）之前预先绑定 JS 桥接与过滚模式，消除首屏注入竞态
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        attachWebViewHelpers(webView);
        super.load();
        if (getBridge() != null && getBridge().getWebView() != null) {
            attachWebViewHelpers(getBridge().getWebView());
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 首帧根据系统深浅模式设置状态栏/导航栏图标对比度与窗口底色，避免 Android 15 边到边撞色
        int nightFlags = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean isLight = nightFlags != Configuration.UI_MODE_NIGHT_YES;
        applySystemBars(isLight, isLight ? "#F7F8FA" : "#0F1115");

        if (getBridge() != null && getBridge().getWebView() != null) {
            attachWebViewHelpers(getBridge().getWebView());
        }
    }

    private void attachWebViewHelpers(WebView webView) {
        if (webView == null || bridgeAttached) return;
        bridgeAttached = true;
        // 关闭 WebView 原生边缘过滚拉伸光晕，避免与自定义横滑阻尼和独立滚动容器冲突
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new SystemBarsBridge(), "AndroidSystemBars");
    }

    private final class SystemBarsBridge {
        @JavascriptInterface
        public void setAppearance(final boolean lightBars) {
            runOnUiThread(() -> applySystemBars(lightBars, null));
        }

        @JavascriptInterface
        public void setSystemBars(final boolean lightBars, final String bgHex) {
            runOnUiThread(() -> applySystemBars(lightBars, bgHex));
        }
    }

    private void applySystemBars(boolean lightBars, String bgHex) {
        Window window = getWindow();
        if (window == null) return;
        if (bgHex != null && !bgHex.trim().isEmpty()) {
            try {
                int color = Color.parseColor(bgHex.trim());
                window.setBackgroundDrawable(new ColorDrawable(color));
                View decor = window.getDecorView();
                if (decor != null) decor.setBackgroundColor(color);
            } catch (IllegalArgumentException ignored) {
                /* 非法色值安全忽略 */
            }
        }
        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(lightBars);
            controller.setAppearanceLightNavigationBars(lightBars);
        }
    }
}
