package fr.urgence18.radio;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * La radio portative d'URGENCE 18 dans une appli : c'est la même page que sur le site (copie intégrée pour marcher
 * sans Internet), plus ce que le navigateur de l'appli n'a pas : voix et micro du téléphone, scan du QR code,
 * liaison Wi-Fi sans Internet et Bluetooth.
 */
public class MainActivity extends Activity {
    static final String HOST = "joshuacanu368-blip.github.io";
    static final String SITE = "https://" + HOST;
    static final String RADIO = SITE + "/urgence18/app/radio/";
    static final int P_MICRO = 1, P_CAM = 2, P_BT = 3, R_BT_ON = 11;

    WebView wv;
    Voix voix;
    Reco reco;
    Ble ble;
    Maj maj;
    volatile boolean forceAssets = Config.TEST;
    volatile Network wifiBound = null;
    PermissionRequest camWait = null;
    Runnable btWait = null;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        maj = new Maj(this);
        if (prefs().getBoolean("ecran", true)) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        voix = new Voix(this);
        reco = new Reco(this);
        ble = new Ble(this);

        if (Config.TEST) WebView.setWebContentsDebuggingEnabled(true); // essais seulement
        wv = new WebView(this);
        WebSettings s = wv.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE); // toujours la radio la plus récente du site (sans Internet : copie intégrée)
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); // mode Wi-Fi : liaison « ws:// » vers l'ordinateur
        s.setUserAgentString(s.getUserAgentString() + " U18Radio/" + version());
        wv.setBackgroundColor(0xff1b1d20);
        wv.addJavascriptInterface(new Pont(), "U18Android");
        wv.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest req) {
                runOnUiThread(() -> {
                    for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r) && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                        camWait = req; requestPermissions(new String[]{Manifest.permission.CAMERA}, P_CAM); return;
                    }
                    req.grant(req.getResources());
                });
            }
        });
        wv.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return fromAssets(r.getUrl()); }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost()) && u.getPath() != null && u.getPath().startsWith("/urgence18/app/radio")) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && !forceAssets) { forceAssets = true; v.loadUrl(r.getUrl().toString()); } // pas de réseau : copie intégrée
            }
        });
        setContentView(wv);
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, P_MICRO);
        open(getIntent(), true);
        premiereFois();
        if (!maj.resultat(getIntent())) maj.verifier(true);
    }

    @Override
    protected void onResume() { super.onResume(); if (maj != null) maj.reprise(); }

    SharedPreferences prefs() { return getSharedPreferences("radio", MODE_PRIVATE); }

    /** ⚙ Paramètres de l'appli */
    void reglages() {
        SharedPreferences sp = prefs();
        String[] noms = { "Mises à jour automatiques (au démarrage)", "Couper le bip du micro", "Garder l'écran allumé", "Vibrations" };
        String[] cles = { "majAuto", "bipOff", "ecran", "vib" };
        boolean[] val = new boolean[cles.length];
        for (int i = 0; i < cles.length; i++) val[i] = sp.getBoolean(cles[i], true);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("⚙ Paramètres · version " + version())
            .setMultiChoiceItems(noms, val, (d, i, on) -> {
                sp.edit().putBoolean(cles[i], on).apply();
                if (i == 2) { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
            })
            .setPositiveButton("🔄 Rechercher une mise à jour", (d, w) -> maj.verifier(false))
            .setNeutralButton("Plus…", (d, w) -> new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("⚙ Paramètres")
                .setItems(new String[]{ "📖 Revoir le didacticiel", "🔐 Autorisations de l'appli (micro, appareil photo, Bluetooth)", "ℹ À propos" }, (d2, k) -> {
                    if (k == 0) js("window.__u18tuto&&__u18tuto()");
                    else if (k == 1) { try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { } }
                    else maj.info("URGENCE 18 Radio", "Version " + version() + "\nLa radio portative du jeu URGENCE 18 (simulation fictive et pédagogique).");
                }).setNegativeButton("Fermer", null).show())
            .setNegativeButton("Fermer", null).show();
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); if (maj.resultat(i)) return; open(i, false); }

    /** Adresse de la radio dans le lien : urgence18radio://radio?r=123456789~b ou https://…/app/radio/#123456789 */
    static String addrOf(Uri u) {
        if (u == null) return null;
        String a = "urgence18radio".equals(u.getScheme()) ? u.getQueryParameter("r") : u.getFragment();
        if (a == null) a = u.getQueryParameter("r");
        if (a == null) return null;
        a = a.replaceAll("\\s", "");
        return a.matches("\\d{9}(~(b|w\\d{1,3}(\\.\\d{1,3}){3}))?") ? a : null;
    }

    void open(Intent i, boolean first) {
        String a = i == null ? null : addrOf(i.getData());
        if (a != null) setAddr(a);
        if (first || wv.getUrl() == null) wv.loadUrl(RADIO + (a != null ? "#" + a : ""));
        else if (a != null) js("location.hash=" + JSONObject.quote(a));
    }

    /** Mode Wi-Fi sans Internet : le téléphone doit passer par le Wi-Fi (et pas par la 4G) pour trouver l'ordinateur */
    void setAddr(String a) {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (a != null && a.contains("~w")) {
            for (Network n : cm.getAllNetworks()) {
                NetworkCapabilities c = cm.getNetworkCapabilities(n);
                if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) { cm.bindProcessToNetwork(n); wifiBound = n; return; }
            }
        } else if (wifiBound != null) { cm.bindProcessToNetwork(null); wifiBound = null; }
    }

    boolean online() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        Network n = wifiBound != null ? wifiBound : cm.getActiveNetwork();
        NetworkCapabilities c = n == null ? null : cm.getNetworkCapabilities(n);
        return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    /** Sans Internet, les fichiers du site viennent de la copie intégrée à l'appli (assets/site/…) */
    WebResourceResponse fromAssets(Uri u) {
        if (!HOST.equals(u.getHost()) || u.getPath() == null || !u.getPath().startsWith("/urgence18/")) return null;
        if (!forceAssets && online()) return null;
        String p = u.getPath();
        if (p.endsWith("/")) p += "index.html";
        try {
            InputStream in = getAssets().open("site" + p);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache");
            h.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse(mime(p), "utf-8", 200, "OK", h, in);
        } catch (Exception e) { return null; }
    }

    static String mime(String p) {
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        return "application/octet-stream";
    }

    void js(String code) { wv.post(() -> wv.evaluateJavascript(code, null)); }
    void call(String fn, String a, String b) { js("window." + fn + "&&" + fn + "(" + JSONObject.quote(a) + "," + (b == null ? "null" : JSONObject.quote(b)) + ")"); }

    String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; } }
    long versionCode() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); } catch (Exception e) { return 0; } }

    /** Première ouverture : comment faire pour que l'appareil photo ouvre directement l'appli */
    void premiereFois() {
        SharedPreferences sp = getSharedPreferences("radio", MODE_PRIVATE);
        if (sp.getBoolean("vu", false)) return;
        sp.edit().putBoolean("vu", true).apply();
        AlertDialog.Builder d = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("📻 Radio URGENCE 18")
            .setMessage("Pour relier la radio à l'ordinateur : touche gauche « Scanner », puis visez le QR code affiché par le jeu.\n\n"
                + "Astuce : pour que l'appareil photo du téléphone ouvre directement l'appli, touchez « Régler », puis « Ouvrir les liens compatibles » et ajoutez le lien du jeu.")
            .setNegativeButton("Plus tard", null);
        if (Build.VERSION.SDK_INT >= 31) d.setPositiveButton("Régler", (x, y) -> {
            try { startActivity(new Intent(Settings.ACTION_APP_OPEN_BY_DEFAULT_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { }
        });
        d.show();
    }

    static byte[] readAll(InputStream in) throws java.io.IOException {
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
        in.close(); return o.toByteArray();
    }


    // ---------- Bluetooth : permissions puis allumage ----------
    void btReady(Runnable go) {
        List<String> need = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 31) {
            for (String p : new String[]{Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT})
                if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) need.add(p);
        }
        if (!need.isEmpty()) { btWait = () -> btReady(go); requestPermissions(need.toArray(new String[0]), P_BT); return; }
        if (!ble.enabled()) {
            btWait = () -> { if (ble.enabled()) go.run(); else call("__u18bt", "err", "Bluetooth éteint"); };
            try { startActivityForResult(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE), R_BT_ON); } catch (Exception e) { btWait = null; call("__u18bt", "err", "Bluetooth indisponible"); }
            return;
        }
        go.run();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        boolean ok = res.length > 0; for (int r : res) ok &= r == PackageManager.PERMISSION_GRANTED;
        if (code == P_CAM && camWait != null) { if (ok) camWait.grant(camWait.getResources()); else camWait.deny(); camWait = null; }
        else if (code == P_BT) { Runnable w = btWait; btWait = null; if (ok && w != null) w.run(); else call("__u18bt", "err", "Bluetooth refusé"); }
    }

    @Override
    protected void onActivityResult(int code, int res, Intent data) {
        if (code == R_BT_ON) { Runnable w = btWait; btWait = null; if (w != null) w.run(); }
    }

    @Override
    protected void onDestroy() { ble.stop(); voix.close(); reco.close(); super.onDestroy(); }

    /** Ce que la page peut demander au téléphone (window.U18Android) */
    class Pont {
        @JavascriptInterface public void speak(String id, String text, double rate, double pitch, double vol) { voix.speak(id, text, (float) rate, (float) pitch, (float) vol); }
        @JavascriptInterface public void stopSpeak() { voix.stop(); }
        @JavascriptInterface public void srStart(String lang, boolean interim) { runOnUiThread(() -> reco.start(lang, interim, !online())); }
        @JavascriptInterface public void srStop() { runOnUiThread(reco::stop); }
        @JavascriptInterface public void srCancel() { runOnUiThread(reco::cancel); }
        @JavascriptInterface public int battery() {
            try { Intent b = registerReceiver(null, new android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED)); int l = b.getIntExtra("level", -1), s = b.getIntExtra("scale", 100); return l < 0 || s <= 0 ? -1 : l * 100 / s; } catch (Exception e) { return -1; }
        }
        @JavascriptInterface public void settings() { runOnUiThread(MainActivity.this::reglages); }
        @JavascriptInterface public void vibrate(String json) {
            if (!prefs().getBoolean("vib", true)) return;
            try {
                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE); if (v == null) return;
                Object o = new org.json.JSONTokener(json).nextValue();
                if (o instanceof Number) { long ms = ((Number) o).longValue(); if (ms > 0) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE)); else v.cancel(); }
                else if (o instanceof JSONArray) {
                    JSONArray a = (JSONArray) o; long[] p = new long[a.length() + 1];
                    for (int i = 0; i < a.length(); i++) p[i + 1] = a.getLong(i);
                    if (a.length() > 0) v.vibrate(VibrationEffect.createWaveform(p, -1)); else v.cancel();
                }
            } catch (Exception e) { }
        }
        @JavascriptInterface public void setAddr(String a) { MainActivity.this.setAddr(a); }
        @JavascriptInterface public void btStart(String code) { runOnUiThread(() -> btReady(() -> ble.start())); }
        @JavascriptInterface public void btStop() { runOnUiThread(ble::stop); }
        @JavascriptInterface public void btSend(String json) { ble.send(json); }
        @JavascriptInterface public String version() { return MainActivity.this.version(); }
    }
}
