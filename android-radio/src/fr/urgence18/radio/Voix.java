package fr.urgence18.radio;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Voix du téléphone (synthèse vocale d'Android) pour les messages radio, à la place de celle du navigateur. */
class Voix {
    final MainActivity a;
    TextToSpeech tts;
    int state = 0; // 0 = démarrage, 1 = prête, -1 = indisponible
    final List<Object[]> waiting = new ArrayList<>();

    Voix(MainActivity a) {
        this.a = a;
        tts = new TextToSpeech(a, (st) -> {
            synchronized (waiting) {
                state = st == TextToSpeech.SUCCESS ? 1 : -1;
                if (state == 1) {
                    int r = tts.setLanguage(Locale.FRANCE);
                    if (r < 0) tts.setLanguage(Locale.FRENCH);
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) { a.call("__u18tts", id, "start"); }
                        @Override public void onDone(String id) { a.call("__u18tts", id, "end"); }
                        @Override public void onError(String id) { a.call("__u18tts", id, "error"); }
                        @Override public void onStop(String id, boolean interrupted) { a.call("__u18tts", id, "end"); }
                    });
                }
                for (Object[] w : waiting) speak((String) w[0], (String) w[1], (float) w[2], (float) w[3], (float) w[4]);
                waiting.clear();
            }
        });
    }

    void speak(String id, String text, float rate, float pitch, float vol) {
        synchronized (waiting) {
            if (state == 0) { waiting.add(new Object[]{id, text, rate, pitch, vol}); return; }
        }
        if (state < 0) { a.call("__u18tts", id, "error"); return; }
        tts.setSpeechRate(rate);
        tts.setPitch(pitch);
        Bundle b = new Bundle();
        b.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, Math.max(0f, Math.min(1f, vol)));
        if (tts.speak(text, TextToSpeech.QUEUE_ADD, b, id) != TextToSpeech.SUCCESS) a.call("__u18tts", id, "error");
    }

    void stop() { synchronized (waiting) { waiting.clear(); } if (state == 1) tts.stop(); }

    void close() { try { tts.shutdown(); } catch (Exception e) { } }
}
