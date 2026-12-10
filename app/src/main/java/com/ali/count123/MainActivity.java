package com.ali.count123;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Count 123: hosts the web UI (assets/www) in a WebView and gives it native
 * text-to-speech and speech recognition through the "Native" JavaScript bridge.
 */
public class MainActivity extends Activity implements TextToSpeech.OnInitListener {

    private static final int REQ_MIC = 42;

    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private SpeechRecognizer recognizer;
    private final Handler main = new Handler(Looper.getMainLooper());
    private String pendingListenLang = null;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        boolean night = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int bg = night ? Color.parseColor("#121826") : Color.parseColor("#CDEBF5");
        web.setBackgroundColor(bg);
        root.setBackgroundColor(bg);
        root.addView(web, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Native");

        // Keep content out of the status bar, navigation bar and display cutouts
        // (Android 15 draws apps edge to edge).
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
            } else {
                l = insets.getSystemWindowInsetLeft();
                t = insets.getSystemWindowInsetTop();
                r = insets.getSystemWindowInsetRight();
                b = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(l, t, r, b);
            return insets;
        });

        setContentView(root);
        web.loadUrl("file:///android_asset/www/index.html");

        tts = new TextToSpeech(this, this);

        // Prepare the offline speech model in the background (first launch unpacks it).
        offline = new OfflineRecognizer(this);
        if (OfflineRecognizer.hasModelAsset(this)) offline.load(null, null);
    }

    @Override
    public void onInit(int status) {
        ttsReady = status == TextToSpeech.SUCCESS;
        if (ttsReady) {
            tts.setLanguage(Locale.US);
            tts.setSpeechRate(0.9f);
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { js("window.onNativeSpeakDone && window.onNativeSpeakDone(" + JSONObject.quote(id) + ")"); }
                @Override public void onError(String id) { onDone(id); }
            });
        }
        js("window.onNativeTtsReady && window.onNativeTtsReady(" + ttsReady + ")");
    }

    private void js(final String code) {
        main.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private Locale localeFor(String lang) {
        if (lang != null && lang.startsWith("ar")) return new Locale("ar");
        return Locale.US;
    }

    /** Methods the web UI calls as window.Native.*  */
    private class Bridge {
        @JavascriptInterface
        public boolean hasTts() { return ttsReady; }

        @JavascriptInterface
        public boolean hasRecognizer() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this) || systemUiAvailable();
        }

        @JavascriptInterface
        public void speak(final String text, final String lang, final float rate, final String id) {
            main.post(() -> {
                if (!ttsReady) { js("window.onNativeSpeakDone && window.onNativeSpeakDone(" + JSONObject.quote(id) + ")"); return; }
                int r = tts.setLanguage(localeFor(lang));
                if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) tts.setLanguage(Locale.US);
                tts.setSpeechRate(rate > 0 ? rate : 0.9f);
                tts.setPitch(1.1f);
                Bundle p = new Bundle();
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, p, id);
            });
        }

        @JavascriptInterface
        public void stopSpeaking() { main.post(() -> { if (ttsReady) tts.stop(); }); }

        @JavascriptInterface
        public void listen(final String lang, final String mode) {
            main.post(() -> {
                pendingMode = mode;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingListenLang = lang;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                    return;
                }
                beginListening(lang, mode);
            });
        }

        /** True when the offline English speech model is inside the app. */
        @JavascriptInterface
        public boolean hasOffline() { return OfflineRecognizer.hasModelAsset(MainActivity.this); }

        /** Stop recording now and return what was heard so far. */
        @JavascriptInterface
        public void finishListening() {
            main.post(() -> {
                if (offline.isRunning()) offline.finish();
                else if (recognizer != null && listening) recognizer.stopListening();
            });
        }

        @JavascriptInterface
        public void stopListening() { main.post(MainActivity.this::cancelListening); }

        @JavascriptInterface
        public String recognizerName() {
            ComponentName c = pickRecognizer();
            return c == null ? "" : c.getPackageName();
        }

        @JavascriptInterface
        public void exitApp() { main.post(MainActivity.this::finish); }
    }

    /* ------------------------------------------------------------------
     * Speech recognition
     * - Prefers Google's recognizer (Samsung's default service often fails
     *   for apps), sends live mic level for the waveform, keeps partial
     *   results, retries once on a busy/client error and falls back to the
     *   Google voice window when the in-app recognizer cannot work.
     * ------------------------------------------------------------------ */
    private static final int REQ_SPEECH_UI = 43;
    private String pendingMode = "offline";
    private OfflineRecognizer offline;
    private boolean listening = false;
    private int retries = 0;
    private String listenLang = "en";
    private String lastPartial = null;
    private long lastRmsSent = 0;
    private Runnable watchdog = null;

    private ComponentName pickRecognizer() {
        List<ResolveInfo> list = getPackageManager().queryIntentServices(
                new Intent(RecognitionService.SERVICE_INTERFACE), 0);
        if (list == null || list.isEmpty()) return null;
        String[] preferred = {"com.google.android.googlequicksearchbox", "com.google.android.tts", "com.google.android.as"};
        for (String pkg : preferred) {
            for (ResolveInfo r : list) {
                if (r.serviceInfo != null && pkg.equals(r.serviceInfo.packageName))
                    return new ComponentName(r.serviceInfo.packageName, r.serviceInfo.name);
            }
        }
        ResolveInfo r = list.get(0);
        return r.serviceInfo == null ? null : new ComponentName(r.serviceInfo.packageName, r.serviceInfo.name);
    }

    private boolean systemUiAvailable() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        return i.resolveActivity(getPackageManager()) != null;
    }

    private Intent recognizerIntent(String lang) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        String tag = (lang != null && lang.startsWith("ar")) ? "ar-AE" : "en-US";
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, tag);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        // Children speak short and slowly: give them time before and after.
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 800L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
        return i;
    }

    private void beginListening(String lang, String mode) {
        listenLang = lang;
        retries = 0;
        if (ttsReady) tts.stop();
        boolean english = lang == null || !lang.startsWith("ar");
        if ("offline".equals(mode) && english && OfflineRecognizer.hasModelAsset(this)) {
            if (offline.isReady()) {
                main.postDelayed(this::startOffline, 250);
            } else {
                js("window.onNativeListenState && window.onNativeListenState('loading')");
                offline.load(() -> main.post(this::startOffline),
                        () -> main.post(() -> beginListening(lang, "app")));
            }
            return;
        }
        if ("google".equals(mode) || !SpeechRecognizer.isRecognitionAvailable(this) || pickRecognizer() == null) {
            if (!launchSystemUi()) js("window.onNativeListenError && window.onNativeListenError('unavailable')");
            return;
        }
        // short pause so the end of Math Frog's voice is not recorded
        main.postDelayed(this::startRecognizer, 250);
    }

    private void startOffline() {
        listening = true;
        offline.start(new OfflineRecognizer.Listener() {
            @Override public void onReady() { js("window.onNativeListenState && window.onNativeListenState('ready')"); }
            @Override public void onSpeech() { js("window.onNativeListenState && window.onNativeListenState('speaking')"); }
            @Override public void onLevel(float level) { js("window.onNativeListenLevel && window.onNativeListenLevel(" + level + ")"); }
            @Override public void onPartial(String text) { js("window.onNativeListenPartial && window.onNativeListenPartial(" + JSONObject.quote(text) + ")"); }
            @Override public void onResult(String text) {
                main.post(() -> { ArrayList<String> l = new ArrayList<>(); l.add(text); deliver(l); });
            }
            @Override public void onNoMatch() {
                main.post(() -> { listening = false; js("window.onNativeListenError && window.onNativeListenError('nomatch')"); });
            }
            @Override public void onError(String code) {
                // offline engine could not record or load: use Google's recognizer instead
                main.post(() -> { listening = false; startRecognizer(); });
            }
        });
    }

    private boolean launchSystemUi() {
        if (!systemUiAvailable()) return false;
        try {
            Intent i = recognizerIntent(listenLang);
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, listenLang.startsWith("ar") ? "قل الرقم" : "Say the number");
            startActivityForResult(i, REQ_SPEECH_UI);
            js("window.onNativeListenState && window.onNativeListenState('systemui')");
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void startRecognizer() {
        destroyRecognizer();
        ComponentName comp = pickRecognizer();
        try {
            recognizer = comp != null ? SpeechRecognizer.createSpeechRecognizer(this, comp)
                    : SpeechRecognizer.createSpeechRecognizer(this);
        } catch (Exception e) {
            recognizer = null;
        }
        if (recognizer == null) {
            if (!launchSystemUi()) js("window.onNativeListenError && window.onNativeListenError('unavailable')");
            return;
        }
        lastPartial = null;
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { js("window.onNativeListenState && window.onNativeListenState('ready')"); }
            @Override public void onBeginningOfSpeech() { js("window.onNativeListenState && window.onNativeListenState('speaking')"); }
            @Override public void onRmsChanged(float rmsdB) {
                long now = System.currentTimeMillis();
                if (now - lastRmsSent < 40) return;
                lastRmsSent = now;
                js("window.onNativeListenLevel && window.onNativeListenLevel(" + rmsdB + ")");
            }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { js("window.onNativeListenState && window.onNativeListenState('end')"); }
            @Override public void onError(int error) { handleRecognizerError(error); }
            @Override public void onResults(Bundle results) {
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if ((list == null || list.isEmpty()) && lastPartial != null) {
                    list = new ArrayList<>();
                    list.add(lastPartial);
                }
                deliver(list);
            }
            @Override public void onPartialResults(Bundle partialResults) {
                ArrayList<String> list = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (list != null && !list.isEmpty() && list.get(0) != null && !list.get(0).trim().isEmpty()) {
                    lastPartial = list.get(0);
                    js("window.onNativeListenPartial && window.onNativeListenPartial(" + JSONObject.quote(lastPartial) + ")");
                }
            }
            @Override public void onEvent(int eventType, Bundle params) { }
        });
        listening = true;
        try {
            recognizer.startListening(recognizerIntent(listenLang));
        } catch (Exception e) {
            handleRecognizerError(SpeechRecognizer.ERROR_CLIENT);
            return;
        }
        // Safety net: never leave the child waiting more than 10 seconds.
        if (watchdog != null) main.removeCallbacks(watchdog);
        watchdog = () -> { if (listening && recognizer != null) recognizer.stopListening(); };
        main.postDelayed(watchdog, 10000);
    }

    private void handleRecognizerError(int error) {
        if (!listening) return;
        listening = false;
        if (lastPartial != null) {               // we heard something: use it
            ArrayList<String> l = new ArrayList<>();
            l.add(lastPartial);
            deliver(l);
            return;
        }
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                destroyRecognizer();
                js("window.onNativeListenError && window.onNativeListenError('nomatch')");
                return;
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                destroyRecognizer();
                js("window.onNativeListenError && window.onNativeListenError('permission')");
                return;
            case SpeechRecognizer.ERROR_CLIENT:
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                if (retries++ < 1) {
                    destroyRecognizer();
                    main.postDelayed(this::startRecognizer, 400);
                    return;
                }
                // fall through to the Google voice window
            default:
                destroyRecognizer();
                if (!launchSystemUi())
                    js("window.onNativeListenError && window.onNativeListenError('e" + error + "')");
        }
    }

    private void deliver(ArrayList<String> list) {
        listening = false;
        if (watchdog != null) main.removeCallbacks(watchdog);
        JSONArray arr = new JSONArray();
        if (list != null) for (String x : list) arr.put(x);
        js("window.onNativeListenResult && window.onNativeListenResult(" + arr.toString() + ")");
        main.post(this::destroyRecognizer);
    }

    private void cancelListening() {
        listening = false;
        offline.stop();
        if (watchdog != null) main.removeCallbacks(watchdog);
        if (recognizer != null) { try { recognizer.cancel(); } catch (Exception ignored) { } }
        destroyRecognizer();
    }

    private void destroyRecognizer() {
        if (recognizer != null) {
            try { recognizer.destroy(); } catch (Exception ignored) { }
            recognizer = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_SPEECH_UI) return;
        ArrayList<String> list = (resultCode == RESULT_OK && data != null)
                ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        if (list == null || list.isEmpty()) {
            js("window.onNativeListenError && window.onNativeListenError('nomatch')");
        } else {
            listening = true;
            deliver(list);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && pendingListenLang != null) {
                beginListening(pendingListenLang, pendingMode);
            } else {
                js("window.onNativeListenError && window.onNativeListenError('permission')");
            }
            pendingListenLang = null;
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? window.appBack() : false", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (ttsReady) tts.stop();
        // keep listening while the Google voice window is on top of us, but stop our own mic recording
        if (offline != null && offline.isRunning()) {
            offline.stop();
            listening = false;
            js("window.onNativeListenError && window.onNativeListenError('nomatch')");
        }
    }

    @Override
    protected void onDestroy() {
        destroyRecognizer();
        if (offline != null) offline.stop();
        if (tts != null) tts.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
