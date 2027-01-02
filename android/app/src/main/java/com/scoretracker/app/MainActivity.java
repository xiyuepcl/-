package com.scoretracker.app;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // 首帧根据系统深浅模式设置状态栏与导航栏图标对比度，避免白底白字
        int nightFlags = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        applySystemBarAppearance(nightFlags != Configuration.UI_MODE_NIGHT_YES);

        // 暴露桥接接口，让前端亮/暗/自定义主题实时同步系统栏图标颜色
        if (getBridge() != null && getBridge().getWebView() != null) {
            // 关闭 WebView 原生边缘过滚拉伸光晕，避免与自定义横滑阻尼和独立滚动容器冲突
            getBridge().getWebView().setOverScrollMode(View.OVER_SCROLL_NEVER);
            getBridge().getWebView().addJavascriptInterface(new Object() {
                @JavascriptInterface
                public void setAppearance(final boolean lightBars) {
                    runOnUiThread(() -> applySystemBarAppearance(lightBars));
                }
            }, "AndroidSystemBars");
        }
    }

    private void applySystemBarAppearance(boolean lightBars) {
        Window window = getWindow();
        if (window == null) return;
        View decorView = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(lightBars);
            controller.setAppearanceLightNavigationBars(lightBars);
        }
    }
}
