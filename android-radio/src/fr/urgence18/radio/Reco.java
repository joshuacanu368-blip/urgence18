package fr.urgence18.radio;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

/** Micro : reconnaissance de la voix par le téléphone (bouton PARLER), à la place de celle du navigateur. */
class Reco implements RecognitionListener {
    final MainActivity a;
    SpeechRecognizer sr;
    boolean on = false, muted = false;
    final Handler h = new Handler(Looper.getMainLooper());
    // pas de « bip » du téléphone quand le micro s'ouvre ou se ferme : on coupe ces sons le temps de l'écoute
    static final int[] STREAMS = { AudioManager.STREAM_MUSIC, AudioManager.STREAM_SYSTEM, AudioManager.STREAM_NOTIFICATION };
    final Runnable unmute = new Runnable() { public void run() { mute(false); } };
    void mute(boolean m) {
        h.removeCallbacks(unmute);
        if (m && !a.prefs().getBoolean("bipOff", true)) return; // réglage : bip gardé
        if (m == muted) return;
        muted = m;
        try { AudioManager am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE); for (int s : STREAMS) am.adjustStreamVolume(s, m ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0); } catch (Exception e) { }
    }
    void unmuteSoon() { h.removeCallbacks(unmute); h.postDelayed(unmute, 700); }

    Reco(MainActivity a) { this.a = a; }

    void start(String lang, boolean interim, boolean offline) {
        if (!SpeechRecognizer.isRecognitionAvailable(a)) { send("error", "service-not-allowed"); send("end", null); return; }
        if (sr == null) { sr = SpeechRecognizer.createSpeechRecognizer(a); sr.setRecognitionListener(this); }
        else if (on) sr.cancel();
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang == null ? "fr-FR" : lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, interim);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, a.getPackageName());
        if (offline) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true); // sans Internet : reconnaissance sur le téléphone
        on = true;
        mute(true);
        try { sr.startListening(i); } catch (Exception e) { on = false; mute(false); send("error", "aborted"); send("end", null); }
    }

    void stop() { if (sr != null && on) sr.stopListening(); }

    void cancel() { if (sr != null && on) { on = false; sr.cancel(); } unmuteSoon(); }

    void close() { mute(false); try { if (sr != null) sr.destroy(); } catch (Exception e) { } }

    void send(String ev, String data) { a.call("__u18sr", ev, data); }

    void results(Bundle b, boolean fin) {
        ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (l == null || l.isEmpty() || l.get(0).isEmpty()) return;
        try { send("result", new JSONArray().put(new JSONObject().put("t", l.get(0)).put("f", fin)).toString()); } catch (Exception e) { }
    }

    @Override public void onReadyForSpeech(Bundle p) { send("start", null); }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float v) { }
    @Override public void onBufferReceived(byte[] b) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onEvent(int t, Bundle p) { }
    @Override public void onPartialResults(Bundle b) { results(b, false); }
    @Override public void onResults(Bundle b) { if (!on) return; on = false; unmuteSoon(); results(b, true); send("end", null); }

    @Override
    public void onError(int e) {
        if (!on) return;
        on = false;
        unmuteSoon();
        String w;
        switch (e) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: w = "not-allowed"; break;
            case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: w = "network"; break;
            case SpeechRecognizer.ERROR_AUDIO: w = "audio-capture"; break;
            case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: w = "no-speech"; break;
            default: w = "aborted";
        }
        send("error", w);
        send("end", null);
    }
}
