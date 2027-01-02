package io.gmuseo.app;

import android.content.pm.PackageManager;
import android.os.Bundle;
import android.webkit.WebSettings;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // OpenStreetMap's tile usage policy asks clients to identify themselves.
        // Keep the WebView's default User-Agent and append the app identifier.
        WebSettings settings = getBridge().getWebView().getSettings();
        settings.setUserAgentString(
            settings.getUserAgentString() + " GMuseo/" + appVersionName() + " (Android; io.gmuseo.app" + contactSuffix() + ")"
        );
    }

    // Contact comes from android/local.properties (gmuseo.contact) via BuildConfig.
    private String contactSuffix() {
        String contact = BuildConfig.GMUSEO_CONTACT;
        return contact.isEmpty() ? "" : "; " + contact;
    }

    // versionName comes from package.json through android/app/build.gradle.
    private String appVersionName() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "unknown";
        }
    }
}
