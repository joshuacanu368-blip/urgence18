package fr.urgence18.radio;

import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.TextView;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Mises à jour dans l'appli : on regarde sur le site s'il y a une nouvelle version, on la télécharge
 * et on l'installe par-dessus (réglages gardés). Plus besoin de passer par le navigateur.
 * Android demande une confirmation la première fois (et demande d'autoriser l'appli à installer des mises à jour).
 */
class Maj {
    static final String ACTION = "fr.urgence18.radio.MAJ";
    static final String JSON = MainActivity.SITE + "/urgence18/app/radio-android.json";
    static final String APK = MainActivity.SITE + "/urgence18/app/URGENCE18-Radio.apk";
    final MainActivity a;
    boolean attenteAutorisation = false, enCours = false;

    Maj(MainActivity a) { this.a = a; }

    SharedPreferences sp() { return a.getSharedPreferences("radio", MainActivity.MODE_PRIVATE); }

    /** auto : au démarrage (silencieux si rien de neuf) ; sinon : bouton « Rechercher une mise à jour » */
    void verifier(boolean auto) {
        if (auto && !sp().getBoolean("majAuto", true)) return;
        if (auto && System.currentTimeMillis() - sp().getLong("maj", 0) < 3 * 3600000L) return; // au plus toutes les 3 h
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(JSON + "?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(6000); c.setReadTimeout(6000);
                JSONObject j = new JSONObject(new String(MainActivity.readAll(c.getInputStream()), "UTF-8"));
                sp().edit().putLong("maj", System.currentTimeMillis()).apply();
                long vc = j.optLong("versionCode");
                String nom = j.optString("versionName"), taille = j.optString("size");
                a.runOnUiThread(() -> {
                    if (vc > a.versionCode()) new AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                        .setTitle("🔄 Mise à jour disponible")
                        .setMessage("La version " + nom + " de l'appli est prête" + (taille.isEmpty() ? "" : " (" + taille + ")") + ".\nVous avez la version " + a.version() + ".\n\nElle s'installe directement, vos réglages sont gardés.")
                        .setPositiveButton("Mettre à jour", (x, y) -> installer())
                        .setNegativeButton("Plus tard", null).show();
                    else if (!auto) info("✅ À jour", "Vous avez la dernière version (" + a.version() + ").");
                });
            } catch (Exception e) {
                if (!auto) a.runOnUiThread(() -> info("Pas de connexion", "Impossible de vérifier les mises à jour : le téléphone doit être connecté à Internet."));
            }
        }).start();
    }

    void info(String t, String m) { new AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle(t).setMessage(m).setPositiveButton("OK", null).show(); }

    /** Téléchargement puis installation par-dessus l'appli actuelle */
    void installer() {
        if (enCours) return;
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) {
            new AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("Une autorisation, une seule fois")
                .setMessage("Pour que l'appli puisse se mettre à jour toute seule, Android demande de l'autoriser à installer des applis.\n\nTouchez « Autoriser », activez l'interrupteur, puis revenez avec la flèche retour : la mise à jour continuera.")
                .setPositiveButton("Autoriser", (x, y) -> {
                    attenteAutorisation = true;
                    try { a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); } catch (Exception e) { attenteAutorisation = false; }
                })
                .setNegativeButton("Annuler", null).show();
            return;
        }
        enCours = true;
        TextView tv = new TextView(a); tv.setPadding(60, 40, 60, 10); tv.setTextSize(16); tv.setText("Téléchargement… 0 %");
        AlertDialog d = new AlertDialog.Builder(a, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle("🔄 Mise à jour").setView(tv).setCancelable(false).show();
        new Thread(() -> {
            PackageInstaller.Session s = null;
            try {
                PackageInstaller pi = a.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                p.setAppPackageName(a.getPackageName());
                if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // si Android l'accepte : sans confirmation
                int id = pi.createSession(p);
                s = pi.openSession(id);
                HttpURLConnection c = (HttpURLConnection) new URL(APK + "?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(20000);
                long total = c.getContentLengthLong();
                try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("urgence18-radio.apk", 0, total > 0 ? total : -1)) {
                    byte[] b = new byte[16384]; int n; long lu = 0; int dernier = -1;
                    while ((n = in.read(b)) > 0) {
                        out.write(b, 0, n); lu += n;
                        int pc = total > 0 ? (int) (lu * 100 / total) : -1;
                        if (pc != dernier) { dernier = pc; final String t = pc >= 0 ? "Téléchargement… " + pc + " %" : "Téléchargement… " + (lu / 1024) + " Ko"; a.runOnUiThread(() -> tv.setText(t)); }
                    }
                    s.fsync(out);
                }
                a.runOnUiThread(() -> tv.setText("Installation…"));
                Intent i = new Intent(a, MainActivity.class).setAction(ACTION);
                int f = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? 0x02000000 /* FLAG_MUTABLE */ : 0);
                s.commit(PendingIntent.getActivity(a, 7, i, f).getIntentSender());
                s.close();
                a.runOnUiThread(d::dismiss);
            } catch (Exception e) {
                if (s != null) try { s.abandon(); } catch (Exception x) { }
                a.runOnUiThread(() -> { d.dismiss(); info("Mise à jour impossible", "Le téléchargement a échoué (" + e.getMessage() + "). Vérifiez la connexion Internet et réessayez depuis ⚙ Paramètres."); });
            } finally { enCours = false; }
        }).start();
    }

    /** Réponse d'Android pendant l'installation */
    boolean resultat(Intent i) {
        if (i == null || !ACTION.equals(i.getAction())) return false;
        int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmer = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmer != null) try { a.startActivity(confirmer); } catch (Exception e) { }
        } else if (st != PackageInstaller.STATUS_SUCCESS && st != -999) {
            String m = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            info("Mise à jour non installée", st == PackageInstaller.STATUS_FAILURE_ABORTED ? "Installation annulée. Vous pourrez réessayer depuis ⚙ Paramètres." : "Android a refusé la mise à jour" + (m == null ? "." : " : " + m));
        }
        return true;
    }

    /** Retour des réglages Android après « Autoriser » */
    void reprise() {
        if (!attenteAutorisation) return;
        attenteAutorisation = false;
        if (Build.VERSION.SDK_INT < 26 || a.getPackageManager().canRequestPackageInstalls()) installer();
    }
}
