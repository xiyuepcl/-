package com.scoretracker.app;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final String DISPLAY_PREFS_NAME = "scoretrail_display_prefs";
    private static final String KEY_REFRESH_RATE_MODE = "refresh_rate_mode";
    private static final String DEFAULT_REFRESH_RATE_MODE = "max";
    private static final int MIN_VALID_REFRESH_HZ = 45;
    private static final float EXACT_RATE_TOLERANCE_HZ = 1.5f;
    private static final Set<String> VALID_REFRESH_MODES = Collections.unmodifiableSet(
        new HashSet<>(Arrays.asList("max", "auto", "60", "90", "120", "144", "165"))
    );

    private boolean bridgeAttached = false;
    private volatile String lastEffectiveMode = DEFAULT_REFRESH_RATE_MODE;
    private volatile int lastEffectiveRate = 60;

    @Override
    protected void load() {
        // 在 super.load()（触发 webView.loadUrl）之前预先绑定 JS 桥接与过滚模式，消除首屏注入竞态
        applyRefreshRateOnUiThread(readSavedRefreshRateMode());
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

        // 第 0 帧预生效刷新率，消除冷启动 60Hz -> 120Hz 闪烁
        applyRefreshRateOnUiThread(readSavedRefreshRateMode());

        // 首帧根据系统深浅模式设置状态栏/导航栏图标对比度与窗口底色，避免 Android 15 边到边撞色
        int nightFlags = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean isLight = nightFlags != Configuration.UI_MODE_NIGHT_YES;
        applySystemBars(isLight, isLight ? "#F7F8FA" : "#0F1115");

        if (getBridge() != null && getBridge().getWebView() != null) {
            attachWebViewHelpers(getBridge().getWebView());
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // 防止 HyperOS / ColorOS / OriginOS 从后台恢复时将刷新率重置为 60Hz
        applyRefreshRateOnUiThread(readSavedRefreshRateMode());
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyRefreshRateOnUiThread(readSavedRefreshRateMode());
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyRefreshRateOnUiThread(readSavedRefreshRateMode());
    }

    private void attachWebViewHelpers(WebView webView) {
        if (webView == null || bridgeAttached) return;
        bridgeAttached = true;
        // 关闭 WebView 原生边缘过滚拉伸光晕，避免与自定义横滑阻尼和独立滚动容器冲突
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new SystemBarsBridge(), "AndroidSystemBars");
        webView.addJavascriptInterface(new DisplayBridge(), "AndroidDisplay");
    }

    private String sanitizeRefreshRateMode(String mode) {
        if (mode == null) return DEFAULT_REFRESH_RATE_MODE;
        String trimmed = mode.trim();
        return VALID_REFRESH_MODES.contains(trimmed) ? trimmed : DEFAULT_REFRESH_RATE_MODE;
    }

    private String readSavedRefreshRateMode() {
        try {
            SharedPreferences prefs = getSharedPreferences(DISPLAY_PREFS_NAME, MODE_PRIVATE);
            String saved = prefs.getString(KEY_REFRESH_RATE_MODE, DEFAULT_REFRESH_RATE_MODE);
            return sanitizeRefreshRateMode(saved);
        } catch (Throwable ignored) {
            return DEFAULT_REFRESH_RATE_MODE;
        }
    }

    private void saveRefreshRateMode(String mode) {
        try {
            SharedPreferences prefs = getSharedPreferences(DISPLAY_PREFS_NAME, MODE_PRIVATE);
            prefs.edit().putString(KEY_REFRESH_RATE_MODE, sanitizeRefreshRateMode(mode)).apply();
        } catch (Throwable ignored) {
            /* 存储异常安全兜底 */
        }
    }

    @SuppressWarnings("deprecation")
    private Display resolveDisplay() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Display d = getDisplay();
                if (d != null) return d;
            }
            WindowManager wm = getWindowManager();
            if (wm != null) {
                return wm.getDefaultDisplay();
            }
        } catch (Throwable ignored) {
            /* Display 获取失败时安全返回 null */
        }
        return null;
    }

    private static final class DisplayModeSnapshot {
        final List<Display.Mode> modes;
        final List<Integer> supportedRates;
        final int maxRate;
        final int currentRate;

        DisplayModeSnapshot(List<Display.Mode> modes, List<Integer> supportedRates, int maxRate, int currentRate) {
            this.modes = modes;
            this.supportedRates = supportedRates;
            this.maxRate = maxRate;
            this.currentRate = currentRate;
        }
    }

    private DisplayModeSnapshot inspectSameResolutionModes() {
        Display display = resolveDisplay();
        if (display == null) {
            return new DisplayModeSnapshot(
                Collections.emptyList(),
                Collections.singletonList(60),
                60,
                60
            );
        }

        Display.Mode curMode = display.getMode();
        int curRate = curMode != null ? Math.max(1, Math.round(curMode.getRefreshRate())) : 60;
        int curW = curMode != null ? curMode.getPhysicalWidth() : 0;
        int curH = curMode != null ? curMode.getPhysicalHeight() : 0;

        TreeMap<Integer, Display.Mode> byRate = new TreeMap<>();
        try {
            Display.Mode[] allModes = display.getSupportedModes();
            if (allModes != null && curMode != null) {
                for (Display.Mode m : allModes) {
                    if (m == null) continue;
                    // 严格锁定当前物理分辨率，绝不误切 FHD+ / WQHD+ 分辨率
                    if (m.getPhysicalWidth() != curW || m.getPhysicalHeight() != curH) continue;
                    int hz = Math.round(m.getRefreshRate());
                    if (hz < MIN_VALID_REFRESH_HZ) continue;
                    Display.Mode existing = byRate.get(hz);
                    if (existing == null || Math.abs(m.getRefreshRate() - hz) < Math.abs(existing.getRefreshRate() - hz)) {
                        byRate.put(hz, m);
                    }
                }
            }
        } catch (Throwable ignored) {
            /* 部分 ROM 读取 supportedModes 异常时回退当前模式 */
        }

        if (byRate.isEmpty() && curMode != null) {
            byRate.put(Math.max(curRate, 60), curMode);
        }

        List<Display.Mode> modes = new ArrayList<>();
        List<Integer> rates = new ArrayList<>();
        for (Map.Entry<Integer, Display.Mode> entry : byRate.entrySet()) {
            rates.add(entry.getKey());
            modes.add(entry.getValue());
        }

        int maxRate = rates.isEmpty() ? curRate : rates.get(rates.size() - 1);
        return new DisplayModeSnapshot(modes, rates, maxRate, curRate);
    }

    private Display.Mode findBestModeForRate(List<Display.Mode> modes, float targetHz) {
        if (modes == null || modes.isEmpty()) return null;

        // 优先在 ±1.5Hz 容差内精确匹配硬件档位
        Display.Mode exact = null;
        float exactDiff = Float.MAX_VALUE;
        for (Display.Mode m : modes) {
            float diff = Math.abs(m.getRefreshRate() - targetHz);
            if (diff <= EXACT_RATE_TOLERANCE_HZ && diff < exactDiff) {
                exact = m;
                exactDiff = diff;
            }
        }
        if (exact != null) return exact;

        // 跨设备缺档时自动就近回退到最接近的真实可用模式（平距偏向更高刷新率）
        Display.Mode closest = modes.get(0);
        float bestDiff = Math.abs(closest.getRefreshRate() - targetHz);
        for (int i = 1; i < modes.size(); i++) {
            Display.Mode m = modes.get(i);
            float diff = Math.abs(m.getRefreshRate() - targetHz);
            if (diff < bestDiff || (Math.abs(diff - bestDiff) < 0.01f && m.getRefreshRate() > closest.getRefreshRate())) {
                closest = m;
                bestDiff = diff;
            }
        }
        return closest;
    }

    private Display.Mode findMaxMode(List<Display.Mode> modes) {
        if (modes == null || modes.isEmpty()) return null;
        Display.Mode best = modes.get(0);
        for (int i = 1; i < modes.size(); i++) {
            Display.Mode m = modes.get(i);
            if (m.getRefreshRate() > best.getRefreshRate()) {
                best = m;
            }
        }
        return best;
    }

    private void applyFrameRateCategoryIfSupported(View view, float value) {
        if (view == null || Build.VERSION.SDK_INT < 35) return;
        try {
            view.setRequestedFrameRate(value);
        } catch (Throwable ignored) {
            /* 兼容 Android 15 早期或定制 ROM 的方法差异 */
        }
    }

    private void computeAndApplyRefreshRate(String mode, boolean mutateWindow) {
        String safeMode = sanitizeRefreshRateMode(mode);
        DisplayModeSnapshot snapshot = inspectSameResolutionModes();

        String resolvedMode = safeMode;
        int resolvedRate = snapshot.currentRate;
        int targetModeId = 0;
        float targetRateFloat = 0f;
        float viewFrameRateVote = 0f;

        if ("auto".equals(safeMode)) {
            resolvedMode = "auto";
            resolvedRate = snapshot.currentRate;
            targetModeId = 0;
            targetRateFloat = 0f;
            if (Build.VERSION.SDK_INT >= 35) {
                viewFrameRateVote = View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT;
            }
        } else if ("max".equals(safeMode)) {
            Display.Mode maxMode = findMaxMode(snapshot.modes);
            resolvedMode = "max";
            if (maxMode != null) {
                targetModeId = maxMode.getModeId();
                targetRateFloat = maxMode.getRefreshRate();
                resolvedRate = Math.round(maxMode.getRefreshRate());
            } else {
                resolvedRate = snapshot.maxRate;
                targetRateFloat = snapshot.maxRate;
            }
            if (Build.VERSION.SDK_INT >= 35) {
                viewFrameRateVote = View.REQUESTED_FRAME_RATE_CATEGORY_HIGH;
            }
        } else {
            float requestedHz = snapshot.maxRate;
            try {
                requestedHz = Float.parseFloat(safeMode);
            } catch (NumberFormatException ignored) {
                resolvedMode = "max";
            }
            Display.Mode matched = findBestModeForRate(snapshot.modes, requestedHz);
            if (matched != null) {
                targetModeId = matched.getModeId();
                targetRateFloat = matched.getRefreshRate();
                resolvedRate = Math.round(matched.getRefreshRate());
                resolvedMode = Math.abs(matched.getRefreshRate() - requestedHz) <= EXACT_RATE_TOLERANCE_HZ
                    ? safeMode
                    : String.valueOf(resolvedRate);
                viewFrameRateVote = matched.getRefreshRate();
            } else {
                resolvedMode = "max";
                resolvedRate = snapshot.maxRate;
                targetRateFloat = snapshot.maxRate;
                viewFrameRateVote = snapshot.maxRate;
            }
        }

        lastEffectiveMode = resolvedMode;
        lastEffectiveRate = resolvedRate;

        if (!mutateWindow) return;

        Window window = getWindow();
        if (window == null) return;
        try {
            WindowManager.LayoutParams lp = window.getAttributes();
            if (lp != null) {
                lp.preferredDisplayModeId = targetModeId;
                lp.preferredRefreshRate = targetRateFloat;
                window.setAttributes(lp);
            }
        } catch (Throwable ignored) {
            /* 忽略部分定制 ROM 窗口属性写入异常 */
        }

        if (Build.VERSION.SDK_INT >= 35) {
            applyFrameRateCategoryIfSupported(window.getDecorView(), viewFrameRateVote);
            WebView webView = getBridge() != null ? getBridge().getWebView() : findViewById(com.getcapacitor.android.R.id.webview);
            applyFrameRateCategoryIfSupported(webView, viewFrameRateVote);
        }
    }

    private void applyRefreshRateOnUiThread(String mode) {
        computeAndApplyRefreshRate(mode, true);
    }

    private String buildDisplayInfoJson(String savedModeOverride) {
        try {
            DisplayModeSnapshot snapshot = inspectSameResolutionModes();
            String savedMode = savedModeOverride != null ? sanitizeRefreshRateMode(savedModeOverride) : readSavedRefreshRateMode();
            JSONObject obj = new JSONObject();
            obj.put("native", true);
            JSONArray ratesArr = new JSONArray();
            for (Integer hz : snapshot.supportedRates) {
                ratesArr.put(hz);
            }
            obj.put("supportedRates", ratesArr);
            obj.put("maxRate", snapshot.maxRate);
            obj.put("currentRate", snapshot.currentRate);
            obj.put("savedMode", savedMode);
            obj.put("effectiveMode", lastEffectiveMode);
            obj.put("effectiveRate", lastEffectiveRate);
            obj.put("sdkInt", Build.VERSION.SDK_INT);
            return obj.toString();
        } catch (Throwable ignored) {
            return "{\"native\":true,\"supportedRates\":[60],\"maxRate\":60,\"currentRate\":60,\"savedMode\":\"max\",\"effectiveMode\":\"max\",\"effectiveRate\":60,\"sdkInt\":"
                + Build.VERSION.SDK_INT + "}";
        }
    }

    private final class DisplayBridge {
        @JavascriptInterface
        public String getDisplayInfo() {
            return buildDisplayInfoJson(null);
        }

        @JavascriptInterface
        public String setRefreshRateMode(final String mode) {
            final String safeMode = sanitizeRefreshRateMode(mode);
            saveRefreshRateMode(safeMode);
            // 先同步计算目标生效状态以便立即返回给 JS，再切回 UI 线程写入 Window 属性
            computeAndApplyRefreshRate(safeMode, false);
            runOnUiThread(() -> applyRefreshRateOnUiThread(safeMode));
            return buildDisplayInfoJson(safeMode);
        }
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
