package com.ali.count123;

import android.annotation.SuppressLint;
import android.content.Context;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;
import org.vosk.Model;
import org.vosk.Recognizer;
import org.vosk.android.StorageService;

import java.io.IOException;

/**
 * Offline (on-tablet) English speech recognition with Vosk.
 * Records the microphone itself so it can report the sound level for the
 * waveform, and limits the vocabulary to number words so children's short
 * answers are recognised quickly and accurately without internet.
 */
public class OfflineRecognizer {

    public interface Listener {
        void onReady();
        void onSpeech();
        void onLevel(float level);
        void onPartial(String text);
        void onResult(String text);
        void onNoMatch();
        void onError(String code);
    }

    private static final String TAG = "Count123Offline";
    private static final String ASSET_DIR = "model-en-us";
    private static final int RATE = 16000;

    private final Context ctx;
    private volatile Model model;
    private volatile boolean loading = false;
    private volatile boolean running = false;
    private volatile boolean finishRequested = false;
    private Thread thread;
    private static String grammar;

    public OfflineRecognizer(Context ctx) { this.ctx = ctx.getApplicationContext(); }

    public static boolean hasModelAsset(Context c) {
        try {
            String[] l = c.getAssets().list(ASSET_DIR);
            return l != null && l.length > 0;
        } catch (IOException e) {
            return false;
        }
    }

    public boolean isReady() { return model != null; }
    public boolean isRunning() { return running; }

    /** Unpacks the model from the APK (first launch only) and loads it. */
    public synchronized void load(final Runnable onDone, final Runnable onFail) {
        if (model != null) { if (onDone != null) onDone.run(); return; }
        if (loading) return;
        loading = true;
        StorageService.unpack(ctx, ASSET_DIR, "model",
                m -> { model = m; loading = false; if (onDone != null) onDone.run(); },
                e -> { loading = false; Log.e(TAG, "model load failed", e); if (onFail != null) onFail.run(); });
    }

    public void start(final Listener l) {
        stop();
        running = true;
        finishRequested = false;
        thread = new Thread(() -> run(l), "count123-offline-asr");
        thread.start();
    }

    /** Stop now and use what was heard. */
    public void finish() { finishRequested = true; }

    /** Stop and discard. */
    public void stop() {
        running = false;
        Thread t = thread;
        thread = null;
        if (t != null && t != Thread.currentThread()) {
            try { t.join(600); } catch (InterruptedException ignored) { }
        }
    }

    private static synchronized String grammar() {
        if (grammar != null) return grammar;
        String[] ones = {"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
                "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"};
        String[] tens = {"twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"};
        JSONArray g = new JSONArray();
        for (String o : ones) g.put(o);
        for (String t : tens) {
            g.put(t);
            for (int i = 1; i < 10; i++) g.put(t + " " + ones[i]);
        }
        for (int i = 1; i < 10; i++) { g.put(ones[i] + " hundred"); g.put(ones[i] + " thousand"); }
        for (String t : tens) g.put(t + " thousand");
        g.put("hundred"); g.put("thousand"); g.put("and"); g.put("a hundred"); g.put("a thousand"); g.put("oh");
        g.put("[unk]");
        grammar = g.toString();
        return grammar;
    }

    private static String field(String json, String key) {
        try {
            String t = new JSONObject(json).optString(key, "");
            return t.replace("[unk]", "").trim().replaceAll("\\s+", " ");
        } catch (Exception e) {
            return "";
        }
    }

    @SuppressLint("MissingPermission") // checked by MainActivity before starting
    private void run(Listener l) {
        AudioRecord rec = null;
        Recognizer r = null;
        try {
            if (model == null) { l.onError("nomodel"); return; }
            r = new Recognizer(model, (float) RATE, grammar());
            try { r.setEndpointerDelays(6.0f, 1.2f, 12.0f); } catch (Throwable ignored) { }
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, RATE,
                    AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE * 2));
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) {
                rec.release();
                rec = new AudioRecord(MediaRecorder.AudioSource.MIC, RATE,
                        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, RATE * 2));
            }
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) { l.onError("audio"); return; }
            rec.startRecording();
            l.onReady();

            short[] buf = new short[800]; // 50 ms
            long start = System.currentTimeMillis();
            boolean speech = false;
            String lastPartial = "";
            while (running) {
                int n = rec.read(buf, 0, buf.length);
                if (n <= 0) continue;
                double sum = 0;
                for (int i = 0; i < n; i++) sum += (double) buf[i] * buf[i];
                double rms = Math.sqrt(sum / n);
                double db = 20 * Math.log10(rms / 32768.0 + 1e-9);   // about -90 (silence) .. 0 (very loud)
                l.onLevel((float) ((db + 60) / 5 - 2));               // same scale as Android's recognizer
                if (!speech && db > -38) { speech = true; l.onSpeech(); }

                if (r.acceptWaveForm(buf, n)) {
                    String t = field(r.getResult(), "text");
                    if (!t.isEmpty()) { l.onResult(t); return; }
                } else {
                    String p = field(r.getPartialResult(), "partial");
                    if (!p.isEmpty() && !p.equals(lastPartial)) { lastPartial = p; l.onPartial(p); }
                }
                long el = System.currentTimeMillis() - start;
                if (finishRequested || el > 12000 || (!speech && lastPartial.isEmpty() && el > 8000)) {
                    String t = field(r.getFinalResult(), "text");
                    if (t.isEmpty()) t = lastPartial;
                    if (!t.isEmpty()) l.onResult(t); else l.onNoMatch();
                    return;
                }
            }
        } catch (Throwable e) {
            Log.e(TAG, "offline recognition failed", e);
            if (running) l.onError("offline");
        } finally {
            running = false;
            if (rec != null) {
                try { rec.stop(); } catch (Exception ignored) { }
                rec.release();
            }
            if (r != null) { try { r.close(); } catch (Throwable ignored) { } }
        }
    }
}
