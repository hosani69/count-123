/* Count 123: speech output and voice answers.
   Uses the Android bridge (window.Native) in the app and the Web Speech API in a browser. */
(function () {
  'use strict';
  var N = window.Native;
  var speakSeq = 0;
  var speakCallbacks = {};
  var listenHandlers = null;

  window.onNativeSpeakDone = function (id) {
    var cb = speakCallbacks[id];
    delete speakCallbacks[id];
    if (cb) cb();
  };
  window.onNativeListenResult = function (list) {
    var h = listenHandlers; listenHandlers = null;
    if (h) h.onResult(list || []);
  };
  window.onNativeListenError = function (code) {
    var h = listenHandlers; listenHandlers = null;
    if (h) h.onError(String(code));
  };
  window.onNativeListenState = function (state) {
    if (listenHandlers && listenHandlers.onState) listenHandlers.onState(state);
  };

  function speak(text, opts) {
    opts = opts || {};
    var lang = opts.lang || window.I18N.lang;
    var rate = opts.rate || 0.9;
    var done = opts.onDone || function () {};
    var id = 'u' + (++speakSeq);
    if (N && N.speak) {
      speakCallbacks[id] = done;
      try { N.speak(String(text), lang, rate, id); } catch (e) { delete speakCallbacks[id]; done(); }
      return;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(String(text));
        u.lang = lang === 'ar' ? 'ar-AE' : 'en-US';
        u.rate = rate; u.pitch = 1.1;
        u.onend = done; u.onerror = done;
        window.speechSynthesis.speak(u);
        return;
      } catch (e) { /* fall through */ }
    }
    setTimeout(done, 300);
  }

  function stopSpeaking() {
    speakCallbacks = {};
    if (N && N.stopSpeaking) { try { N.stopSpeaking(); } catch (e) {} }
    else if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  function canListen() {
    if (N && N.hasRecognizer) { try { return N.hasRecognizer(); } catch (e) { return false; } }
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  /** handlers: {onResult(list), onError(code), onState(state)} */
  function listen(handlers) {
    stopSpeaking();
    listenHandlers = handlers;
    var lang = window.I18N.lang;
    if (N && N.listen) { N.listen(lang); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { window.onNativeListenError('unavailable'); return; }
    var r = new SR();
    r.lang = lang === 'ar' ? 'ar-AE' : 'en-US';
    r.maxAlternatives = 5;
    r.onresult = function (ev) {
      var out = [];
      for (var i = 0; i < ev.results[0].length; i++) out.push(ev.results[0][i].transcript);
      window.onNativeListenResult(out);
    };
    r.onerror = function (ev) { window.onNativeListenError(ev.error === 'not-allowed' ? 'permission' : ev.error); };
    r.onstart = function () { window.onNativeListenState('ready'); };
    try { r.start(); } catch (e) { window.onNativeListenError('unavailable'); }
  }

  function stopListening() {
    listenHandlers = null;
    if (N && N.stopListening) { try { N.stopListening(); } catch (e) {} }
  }

  /* Small sound effects made with WebAudio (no audio files needed). */
  var ctx = null;
  function tone(freqs, dur, type) {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      var t = ctx.currentTime;
      freqs.forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * dur);
        g.gain.exponentialRampToValueAtTime(0.25, t + i * dur + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (i + 1) * dur);
        o.connect(g); g.connect(ctx.destination);
        o.start(t + i * dur); o.stop(t + (i + 1) * dur + 0.02);
      });
    } catch (e) { /* no audio */ }
  }

  window.Voice = {
    speak: speak, stopSpeaking: stopSpeaking, canListen: canListen, listen: listen, stopListening: stopListening,
    sfx: {
      right: function () { tone([660, 880, 1320], 0.09, 'triangle'); },
      wrong: function () { tone([300, 220], 0.14, 'sine'); },
      tap: function () { tone([520], 0.05, 'triangle'); },
      win: function () { tone([523, 659, 784, 1047], 0.12, 'triangle'); }
    }
  };
})();
