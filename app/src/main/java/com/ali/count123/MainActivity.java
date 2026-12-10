package com.ali.count123;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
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
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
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
        public void listen(final String lang) {
            main.post(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingListenLang = lang;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                    return;
                }
                startListening(lang);
            });
        }

        @JavascriptInterface
        public void stopListening() { main.post(() -> { if (recognizer != null) recognizer.cancel(); }); }

        @JavascriptInterface
        public void exitApp() { main.post(MainActivity.this::finish); }
    }

    private void startListening(String lang) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            js("window.onNativeListenError && window.onNativeListenError('unavailable')");
            return;
        }
        if (ttsReady) tts.stop();
        if (recognizer != null) recognizer.destroy();
        recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { js("window.onNativeListenState && window.onNativeListenState('ready')"); }
            @Override public void onBeginningOfSpeech() { js("window.onNativeListenState && window.onNativeListenState('speaking')"); }
            @Override public void onRmsChanged(float rmsdB) { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { js("window.onNativeListenState && window.onNativeListenState('end')"); }
            @Override public void onError(int error) { js("window.onNativeListenError && window.onNativeListenError('" + error + "')"); }
            @Override public void onResults(Bundle results) {
                ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                JSONArray arr = new JSONArray();
                if (list != null) for (String x : list) arr.put(x);
                js("window.onNativeListenResult && window.onNativeListenResult(" + arr.toString() + ")");
            }
            @Override public void onPartialResults(Bundle partialResults) { }
            @Override public void onEvent(int eventType, Bundle params) { }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        String tag = (lang != null && lang.startsWith("ar")) ? "ar-AE" : "en-US";
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, tag);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        recognizer.startListening(i);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && pendingListenLang != null) {
                startListening(pendingListenLang);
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
        if (recognizer != null) recognizer.cancel();
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) recognizer.destroy();
        if (tts != null) tts.shutdown();
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
