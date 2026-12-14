package app.wasbas;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.io.IOException;
import java.util.Collections;

// The signed APK holds exactly one local document. Never expose a filesystem
// origin, JavaScript interface, intent dispatcher or arbitrary asset path.
public final class Player extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private WebView view;
    private PermissionRequest pending;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        // WebView lays out the document across its entire surface. Keep system
        // bars and the keyboard outside that surface, including in landscape.
        FrameLayout root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        root.addView(view);
        setContentView(root);
        WebSettings settings = view.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // The text console measures and fits all 80 columns itself.
        settings.setMinimumFontSize(1);
        settings.setMinimumLogicalFontSize(1);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
                return request.isForMainFrame() && !ORIGIN.equals(request.getUrl().toString());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest request) {
                if (!request.isForMainFrame()) return null;
                if (ORIGIN.equals(request.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "UTF-8", 200, "OK",
                            Collections.singletonMap("Cache-Control", "no-store"), getAssets().open("index.html"));
                    } catch (IOException ignored) { /* Fail closed. */ }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Denied", null, null);
            }
        });
        view.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                String[] resources = request.getResources();
                if (pending != null || !ORIGIN.equals(request.getOrigin().toString()) ||
                    resources.length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0])) {
                    request.deny();
                } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(resources);
                } else {
                    pending = request;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
                }
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pending == request) pending = null;
            }
        });
        view.loadUrl(ORIGIN);
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != 1 || pending == null) return;
        PermissionRequest request = pending;
        pending = null;
        if (results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED)
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        else request.deny();
    }

    @Override protected void onPause() { view.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); view.onResume(); }

    @Override protected void onDestroy() {
        if (pending != null) pending.deny();
        pending = null;
        ((FrameLayout)view.getParent()).removeView(view);
        view.destroy();
        super.onDestroy();
    }
}
