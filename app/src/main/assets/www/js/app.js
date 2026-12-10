/* Count 123: screens and game logic. */
(function () {
  'use strict';
  var T = function (k, v) { return I18N.t(k, v); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var VERSION = '1.2.0';
  var LV = Num.LEVELS;
  var PLACE_COLOR = ['green', 'blue', 'orange', 'purple', 'coral'];
  var BLOCK_CLASS = ['u', 'r', 'f', 'c', 'tt'];
  var OBJECTS = ['🍎', '⭐', '🐞', '🐟', '🌸', '🦋', '🍓', '🎈', '🐢', '🍌'];
  var MODE_ICONS = { learn: 'menu_book', test: 'task_alt', quiz: 'quiz', speed: 'bolt' };

  /* ---------- storage ---------- */
  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem('c123.' + key)); return v === null || v === undefined ? def : v; } catch (e) { return def; }
  }
  function save(key, v) { try { localStorage.setItem('c123.' + key, JSON.stringify(v)); } catch (e) {} }

  var settings = Object.assign({ lang: 'en', theme: 'system', rate: 0.85, sounds: true, autospeak: true, level: 0, micMode: 'offline' }, load('settings', {}));
  if (!settings.v12) { settings.micMode = 'offline'; settings.v12 = true; }
  var progress = Object.assign({ stars: {}, best: {} }, load('progress', {}));
  function saveSettings() { save('settings', settings); }
  function saveProgress() { save('progress', progress); }
  function level() { return LV[settings.level] || LV[0]; }
  function starsFor(lvId, mode) { return (progress.stars[lvId] && progress.stars[lvId][mode]) || 0; }
  function setStars(lvId, mode, n) {
    progress.stars[lvId] = progress.stars[lvId] || {};
    if (n > (progress.stars[lvId][mode] || 0)) progress.stars[lvId][mode] = n;
    saveProgress();
  }
  function bestFor(lvId, game) { return (progress.best[lvId] && progress.best[lvId][game]) || 0; }
  function totalStars() {
    var t = 0;
    Object.keys(progress.stars).forEach(function (k) { Object.keys(progress.stars[k]).forEach(function (m) { t += progress.stars[k][m]; }); });
    return t;
  }

  /* ---------- helpers ---------- */
  var timers = [];
  function later(fn, ms) { var id = setTimeout(fn, ms); timers.push(id); return id; }
  function every(fn, ms) { var id = setInterval(fn, ms); timers.push(id); return id; }
  function clearTimers() { timers.forEach(function (id) { clearTimeout(id); clearInterval(id); }); timers = []; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function sfx(name) { if (settings.sounds) Voice.sfx[name](); }
  function say(text, onDone) { Voice.speak(text, { rate: settings.rate, onDone: onDone }); }
  function sayNum(n, onDone) { say(String(n), onDone); }
  function words(n) { return Num.toWords(n, I18N.lang); }
  function toast(msg) {
    var el = $('#toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.hidden = true; }, 2600);
  }
  function starsHTML(n, cls) {
    var s = '';
    for (var i = 0; i < 3; i++) s += '<span class="ms ' + (i < n ? 'on' : '') + '">star</span>';
    return '<span class="' + (cls || 'mini-stars') + '">' + s + '</span>';
  }
  function frogHTML(text, small, vertical) {
    return '<div class="frog ' + (small ? 'small' : '') + (vertical ? ' vertical' : '') + '" id="frog"><img src="img/logo.png" alt="">' +
      '<div class="bubble" id="bubble"><span id="bubbleText">' + text + '</span>' +
      '<button class="btn icon tonal speak" id="bubbleSpeak" aria-label="' + T('hear') + '"><span class="ms">volume_up</span></button></div></div>';
  }
  function bindFrog() {
    var b = $('#bubbleSpeak');
    if (b) b.onclick = function () { say($('#bubbleText').textContent); };
  }
  function frogSays(text, mood, speakIt) {
    var t = $('#bubbleText'); if (t) t.textContent = text;
    var f = $('#frog');
    if (f && mood) { f.classList.remove('jump', 'shake'); void f.offsetWidth; f.classList.add(mood); }
    if (speakIt) say(text);
  }
  function range(lv) { return { min: lv.min, max: lv.max }; }
  function placeName(i) { return T('place_' + Num.PLACE_IDS[i]); }

  /* Blocks / objects pictures of a number */
  function blocksHTML(n, places) {
    var d = Num.digitsOf(n), html = '';
    for (var p = places - 1; p >= 0; p--) {
      if (!d[p]) continue;
      var g = '';
      for (var k = 0; k < d[p]; k++) g += '<i class="blk ' + BLOCK_CLASS[p] + '">' + (p === 4 ? '10,000' : '') + '</i>';
      html += '<div class="bgroup">' + g + '</div>';
    }
    return '<div class="blocks p' + places + '">' + html + '</div>';
  }
  function legendHTML(places) {
    var cols = { 0: 'var(--green)', 1: 'var(--blue)', 2: 'var(--orange)', 3: 'var(--purple)', 4: 'var(--coral)' };
    var s = '';
    for (var p = places - 1; p >= 0; p--) s += '<span><i style="background:' + cols[p] + '"></i>' + Num.fmt(Num.PLACE_VALUES[p]) + ' = ' + placeName(p) + '</span>';
    return '<div class="legend">' + s + '</div>';
  }
  function objectsHTML(n, emoji, tappable) {
    var s = '';
    for (var i = 0; i < n; i++) s += '<button class="obj" ' + (tappable ? '' : 'disabled') + ' data-i="' + i + '">' + emoji + '</button>';
    return '<div class="objs">' + s + '</div>';
  }
  function pvHTML(n, places) {
    var d = Num.digitsOf(n), s = '';
    for (var p = places - 1; p >= 0; p--) {
      s += '<div class="col"><div class="h c-' + PLACE_COLOR[p] + '">' + placeName(p) + '</div><div class="v t-' + PLACE_COLOR[p] + '">' + d[p] + '</div></div>';
    }
    return '<div class="pv">' + s + '</div>';
  }
  function coloredNum(n, places) {
    var d = Num.digitsOf(n), s = '';
    var top = places - 1;
    while (top > 0 && !d[top] && n < Num.PLACE_VALUES[top]) top--;
    for (var p = top; p >= 0; p--) {
      s += '<span class="d t-' + PLACE_COLOR[p] + '">' + d[p] + '</span>';
      if (p === 3) s += '<span class="d">,</span>';
    }
    return s;
  }
  /* Picture used in "how many" style questions */
  function pictureHTML(n, lv) {
    if (lv.places === 1) return objectsHTML(n, pick(OBJECTS), false);
    return blocksHTML(n, lv.places) + legendHTML(lv.places);
  }

  /* ---------- theme & language ---------- */
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    var dark = settings.theme === 'dark' || (settings.theme === 'system' && mq && mq.matches);
    document.documentElement.classList.toggle('dark', !!dark);
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', applyTheme);
  function applyLang() {
    I18N.lang = settings.lang;
    document.documentElement.lang = settings.lang;
    document.documentElement.dir = settings.lang === 'ar' ? 'rtl' : 'ltr';
    $$('[data-t]').forEach(function (el) { el.textContent = T(el.getAttribute('data-t')); });
  }

  /* ---------- navigation ---------- */
  var current = 'home';
  var screens = {};
  function go(name, arg) {
    clearTimers(); Voice.stopSpeaking(); Voice.stopListening(); Wave.stop();
    current = name;
    $$('.rail-btn').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-go') === name || (name === 'about' && b.getAttribute('data-go') === 'settings')); });
    $('#screenTitle').textContent = T('title_' + name);
    $('#levelChipText').textContent = T('lvl_' + level().id);
    $('#starTotal').textContent = totalStars();
    $('#levelChip').hidden = name === 'settings' || name === 'about';
    var sc = $('#screen'); sc.scrollTop = 0;
    screens[name](sc, arg);
  }
  window.appBack = function () {
    if (current === 'about') { go('settings'); return true; }
    if (current !== 'home') { go('home'); return true; }
    return false;
  };

  /* ---------- HOME ---------- */
  screens.home = function (sc) {
    var lv = level();
    var levels = LV.map(function (l, i) {
      var st = starsFor(l.id, 'test') + starsFor(l.id, 'quiz');
      return '<button class="level ' + (i === settings.level ? 'sel' : '') + '" data-lv="' + i + '">' +
        '<span class="num t-' + l.color + '">' + Num.fmt(l.min) + '</span>' +
        '<span class="name">' + T('lvl_' + l.id) + '</span>' +
        '<span class="meta"><span class="tag c-' + l.color + '">' + T('ages', { a: '<bdi>' + l.ages + '</bdi>' }) + '</span>' +
        starsHTML(Math.round(st / 2)) + '</span></button>';
    }).join('');
    var colors = { learn: 'c-blue', test: 'c-green', quiz: 'c-orange', speed: 'c-purple' };
    var modes = ['learn', 'test', 'quiz', 'speed'].map(function (m) {
      return '<button class="mode" data-mode="' + m + '"><span class="ic ' + colors[m] + '"><span class="ms fill">' + MODE_ICONS[m] + '</span></span>' +
        '<span><b>' + T('mode_' + m) + '</b><span class="d">' + T('mode_' + m + '_d') + '</span></span></button>';
    }).join('');
    sc.innerHTML = '<div class="two-pane home">' +
      '<div class="card" style="display:flex;flex-direction:column;justify-content:center;align-items:center">' + frogHTML(T('frog_hi'), false, true) +
      '</div>' +
      '<div><div class="levels">' + levels + '</div><h3 class="section-h">' + T('modes') + '</h3><div class="modes">' + modes + '</div></div></div>';
    bindFrog();
    $$('.level', sc).forEach(function (b) {
      b.onclick = function () {
        settings.level = +b.getAttribute('data-lv'); saveSettings(); sfx('tap');
        var l = level();
        say(T('lvl_' + l.id));
        go('home');
      };
    });
    $$('.mode', sc).forEach(function (b) { b.onclick = function () { sfx('tap'); go(b.getAttribute('data-mode')); }; });
    if (!screens.home.greeted && settings.autospeak) { screens.home.greeted = true; later(function () { say(T('frog_hi')); }, 500); }
  };

  /* ---------- LEARN: counting guide ---------- */
  var learn = { n: null, lvId: null, step: 1, running: false };
  function stepsFor(lv) {
    return { ones: [1], tens: [1, 10], hundreds: [1, 10, 100], thousands: [1, 10, 100, 1000], tenthousands: [1, 100, 1000, 10000] }[lv.id];
  }
  screens.learn = function (sc) {
    var lv = level();
    if (learn.lvId !== lv.id) { learn.lvId = lv.id; learn.n = lv.places === 1 ? 1 : lv.guideMin; learn.step = stepsFor(lv)[stepsFor(lv).length - 1]; }
    learn.running = false;
    var steps = stepsFor(lv);
    sc.innerHTML = '<div class="two-pane wide-left">' +
      '<div class="card">' +
      '<div class="bignum" id="lnum"></div><div class="words" id="lwords"></div>' +
      '<div id="lvisual"></div>' +
      '<div class="row center" style="margin-top:24px">' +
      '<button class="btn icon tonal" id="lprev" aria-label="' + T('prev') + '"><span class="ms dir">arrow_back</span></button>' +
      '<button class="btn" id="lhear"><span class="ms">volume_up</span>' + T('hear') + '</button>' +
      '<button class="btn green" id="lalong"><span class="ms">play_arrow</span><span id="lalongT">' + T('count_along') + '</span></button>' +
      '<button class="btn icon tonal" id="lnext" aria-label="' + T('next') + '"><span class="ms dir">arrow_forward</span></button>' +
      '</div></div>' +
      '<div style="display:flex;flex-direction:column;gap:24px">' +
      '<div class="card">' + frogHTML('', true) + '</div>' +
      (steps.length > 1 ? '<div class="card"><div class="set-row"><b>' + T('count_by') + '</b><div class="step-tabs" id="lsteps">' +
        steps.map(function (s) { return '<button data-s="' + s + '" class="' + (s === learn.step ? 'on' : '') + '">' + Num.fmt(s) + '</button>'; }).join('') +
        '</div></div></div>' : '') +
      '<button class="btn tonal" id="lrand"><span class="ms">casino</span>' + T('random') + '</button>' +
      '</div></div>';
    bindFrog();
    renderLearn(false);
    $('#lprev').onclick = function () { stopAlong(); moveLearn(-1); };
    $('#lnext').onclick = function () { stopAlong(); moveLearn(1); };
    $('#lhear').onclick = function () { stopAlong(); sayNum(learn.n); };
    $('#lrand').onclick = function () { stopAlong(); learn.n = Num.rand(lv.places === 1 ? 1 : lv.min, lv.max); renderLearn(true); };
    $('#lalong').onclick = function () { if (learn.running) stopAlong(); else startAlong(); };
    $$('#lsteps button').forEach(function (b) {
      b.onclick = function () {
        learn.step = +b.getAttribute('data-s');
        $$('#lsteps button').forEach(function (x) { x.classList.toggle('on', x === b); });
        sfx('tap');
      };
    });
  };
  function learnStep() { return level().places === 1 ? 1 : learn.step; }
  function moveLearn(dir) {
    var lv = level(), lo = lv.places === 1 ? 0 : lv.guideMin;
    var n = learn.n + dir * learnStep();
    if (n > lv.max) n = lo;
    if (n < lo) n = lv.max;
    learn.n = n;
    sfx('tap'); renderLearn(true);
  }
  function renderLearn(speak) {
    var lv = level(), n = learn.n;
    $('#lnum').innerHTML = coloredNum(n, lv.places);
    $('#lwords').textContent = words(n);
    var tip;
    if (lv.places === 1) {
      $('#lvisual').innerHTML = '<p class="muted" style="text-align:center;margin-top:16px;font-weight:700">' + T('tap_to_count') + '</p>' + objectsHTML(n, OBJECTS[n % OBJECTS.length], true);
      tip = n === 1 ? T('learn_tip_one') : n === 0 ? T('learn_tip_zero') : T('learn_tip_ones', { n: n });
      var count = 0;
      $$('#lvisual .obj').forEach(function (o) {
        o.onclick = function () {
          if (o.classList.contains('counted')) return;
          count++; o.classList.add('counted');
          o.insertAdjacentHTML('beforeend', '<span class="badge">' + count + '</span>');
          sayNum(count);
          if (count === n) later(function () { frogSays(T('right'), 'jump', true); sfx('right'); }, 700);
        };
      });
    } else {
      $('#lvisual').innerHTML = pvHTML(n, lv.places) + blocksHTML(n, lv.places) + legendHTML(lv.places);
      var d = Num.digitsOf(n), parts = [];
      for (var p = lv.places - 1; p >= 0; p--) if (d[p]) parts.push(T('learn_part', { d: d[p], place: d[p] === 1 ? T('place_sg_' + Num.PLACE_IDS[p]) : placeName(p).toLowerCase() }));
      var joined = parts.length > 1 ? parts.slice(0, -1).join(I18N.lang === 'ar' ? ' و' : ', ') + ' ' + T('and') + ' ' + parts[parts.length - 1] : parts[0];
      if (I18N.lang === 'ar' && parts.length > 1) joined = parts.join(' و');
      tip = T('learn_tip_many', { n: Num.fmt(n), parts: joined });
    }
    frogSays(tip);
    if (speak) sayNum(n);
  }
  function startAlong() {
    var lv = level();
    learn.running = true;
    $('#lalongT').textContent = T('stop');
    $('#lalong .ms').textContent = 'stop';
    var tick = function () {
      if (!learn.running || current !== 'learn') return;
      renderLearn(false);
      sayNum(learn.n, function () {
        if (!learn.running || current !== 'learn') return;
        if (learn.n + learnStep() > lv.max) { stopAlong(); sfx('win'); return; }
        learn.n += learnStep();
        later(tick, 350);
      });
    };
    tick();
  }
  function stopAlong() {
    if (!learn.running) return;
    learn.running = false; Voice.stopSpeaking();
    if ($('#lalongT')) { $('#lalongT').textContent = T('count_along'); $('#lalong .ms').textContent = 'play_arrow'; }
  }

  /* ---------- Question generators ---------- */
  function near(n, lv, count, exclude) {
    var set = {}, out = [];
    set[n] = 1; (exclude || []).forEach(function (x) { set[x] = 1; });
    var spreads = [1, 2, Num.PLACE_VALUES[Math.max(0, lv.places - 2)], Num.PLACE_VALUES[lv.places - 1]];
    var guard = 0;
    while (out.length < count && guard++ < 200) {
      var s = pick(spreads) * (Math.random() < .5 ? -1 : 1) * (1 + Math.floor(Math.random() * 3));
      var c = n + s;
      if (guard > 100) c = Num.rand(lv.min, lv.max);
      if (c < lv.min || c > lv.max || set[c]) continue;
      set[c] = 1; out.push(c);
    }
    return out;
  }
  // a number whose digits differ (helps place-value questions)
  function richNumber(lv) {
    var n = Num.rand(lv.min, lv.max);
    if (lv.places > 1 && Math.random() < .7) {
      var d = [];
      for (var i = 0; i < lv.places; i++) d.push(i === lv.places - 1 ? Num.rand(1, 9) : Num.rand(0, 9));
      n = 0; d.forEach(function (x, i) { n += x * Num.PLACE_VALUES[lv.places - 1 - i]; });
    }
    return n;
  }

  function testQuestion(lv, canVoice) {
    var types = ['count', 'listen', 'next', 'before'];
    if (canVoice) types.push('read', 'read');
    var type = pick(types), n, q = { type: type };
    if (type === 'count') {
      n = lv.places === 1 ? Num.rand(1, 9) : richNumber(lv);
      q.answer = n; q.text = T('q_how_many'); q.html = pictureHTML(n, lv);
    } else if (type === 'listen') {
      n = richNumber(lv); q.answer = n; q.text = T('q_listen_type'); q.speakNum = n;
      q.html = '<div class="showcase"><button class="btn yellow" id="replay" style="min-height:96px;font-size:28px"><span class="ms">hearing</span>' + T('hear') + '</button></div>';
    } else if (type === 'next') {
      n = Num.rand(lv.places === 1 ? 1 : lv.min, (lv.places === 1 ? 8 : lv.max - 1)); q.answer = n + 1; q.text = T('q_next');
      q.html = '<div class="showcase"><div class="bignum">' + Num.fmt(n) + ' → ?</div></div>';
    } else if (type === 'before') {
      n = Num.rand(lv.places === 1 ? 2 : lv.min + 1, lv.max); q.answer = n - 1; q.text = T('q_before');
      q.html = '<div class="showcase"><div class="bignum">? → ' + Num.fmt(n) + '</div></div>';
    } else { // read aloud (voice)
      n = richNumber(lv); q.answer = n; q.text = T('q_say_number'); q.voiceOnly = true;
      q.html = '<div class="showcase"><div class="bignum">' + coloredNum(n, lv.places) + '</div></div>';
    }
    return q;
  }

  function quizQuestion(lv) {
    var types = ['listen', 'next', 'before', 'bigger', 'smaller', 'blocks', 'words'];
    if (lv.places > 1) types.push('digit', 'digit');
    var type = pick(types), q = { type: type }, n;
    if (type === 'listen') {
      n = richNumber(lv); q.answer = n; q.options = shuffle([n].concat(near(n, lv, 3))); q.text = T('q_listen_pick'); q.speakNum = n;
      q.html = '<div class="row center"><button class="btn yellow" id="replay"><span class="ms">hearing</span>' + T('hear') + '</button></div>';
    } else if (type === 'next' || type === 'before') {
      n = type === 'next' ? Num.rand(lv.places === 1 ? 1 : lv.min, lv.max - 1) : Num.rand(lv.places === 1 ? 2 : lv.min + 1, lv.max);
      q.answer = type === 'next' ? n + 1 : n - 1;
      q.options = shuffle([q.answer].concat(near(q.answer, lv, 3, [n])));
      q.text = T(type === 'next' ? 'q_next' : 'q_before');
      q.html = '<div class="showcase" style="min-height:120px"><div class="bignum">' + (type === 'next' ? Num.fmt(n) + ' → ?' : '? → ' + Num.fmt(n)) + '</div></div>';
    } else if (type === 'bigger' || type === 'smaller') {
      n = richNumber(lv); var m = near(n, lv, 1)[0];
      if (m === undefined) m = n === lv.max ? n - 1 : n + 1;
      q.answer = type === 'bigger' ? Math.max(n, m) : Math.min(n, m);
      q.options = shuffle([n, m]); q.text = T('q_' + type); q.html = '';
    } else if (type === 'blocks') {
      n = lv.places === 1 ? Num.rand(1, 9) : richNumber(lv);
      q.answer = n; q.options = shuffle([n].concat(near(n, lv, 3))); q.text = lv.places === 1 ? T('q_how_many') : T('q_blocks_pick');
      q.html = pictureHTML(n, lv);
    } else if (type === 'words') {
      n = richNumber(lv); q.answer = n; q.options = shuffle([n].concat(near(n, lv, 3))); q.text = T('q_words_pick', { w: words(n) }); q.html = '';
    } else { // digit in a place
      n = richNumber(lv);
      var place = Num.rand(0, lv.places - 1), d = Num.digitsOf(n)[place];
      q.answer = d;
      var opts = [d], all = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      Num.digitsOf(n).slice(0, lv.places).forEach(function (x) { if (opts.indexOf(x) < 0 && opts.length < 4) opts.push(x); });
      all.forEach(function (x) { if (opts.indexOf(x) < 0 && opts.length < 4) opts.push(x); });
      q.options = shuffle(opts); q.text = T('q_digit_place', { place: placeName(place) }); q.plain = true;
      q.html = '<div class="showcase" style="min-height:120px"><div class="bignum">' + coloredNum(n, lv.places) + '</div></div>';
    }
    return q;
  }

  /* ---------- TEST (type or say the answer) ---------- */
  var TEST_LEN = 10;
  screens.test = function (sc) {
    var lv = level(), canVoice = Voice.canListen();
    var st = { i: 0, score: 0, q: null, entry: '', locked: false };
    function render() {
      st.q = testQuestion(lv, canVoice); st.entry = ''; st.locked = false;
      var maxLen = String(lv.max).length + 1;
      sc.innerHTML = '<div class="two-pane wide-left"><div class="card">' +
        '<div class="qhead"><b>' + T('question_of', { i: st.i + 1, n: TEST_LEN }) + '</b><div class="progress"><i style="width:' + (st.i / TEST_LEN * 100) + '%"></i></div></div>' +
        '<div class="qtext">' + st.q.text + '<button class="btn icon tonal" id="qsay" aria-label="' + T('hear') + '"><span class="ms">volume_up</span></button></div>' +
        st.q.html + '<div style="margin-top:24px">' + frogHTML(T('frog_hi_short'), true) + '</div></div>' +
        '<div><div class="card">' + answerPadHTML(canVoice) + '</div></div></div>';
      bindFrog();
      bindAnswerPad(st, maxLen, answer);
      $('#qsay').onclick = function () { speakQ(st.q); };
      if ($('#replay')) $('#replay').onclick = function () { sayNum(st.q.speakNum); };
      if (settings.autospeak || st.q.speakNum !== undefined) later(function () { speakQ(st.q); }, 350);
    }
    function answer(n) {
      st.locked = true;
      var ok = n === st.q.answer, abox = $('#abox');
      abox.classList.add(ok ? 'ok' : 'bad');
      if (ok) { st.score++; sfx('right'); frogSays(T('right'), 'jump', true); }
      else { sfx('wrong'); abox.textContent = Num.fmt(st.q.answer); frogSays(T('wrong', { n: Num.fmt(st.q.answer) }), 'shake', true); }
      later(function () { st.i++; if (st.i >= TEST_LEN) finish(sc, 'test', st.score, TEST_LEN); else render(); }, ok ? 1800 : 3000);
    }
    render();
  };
  function speakQ(q) {
    if (q.speakNum !== undefined) say(q.text, function () { later(function () { sayNum(q.speakNum); }, 200); });
    else say(q.text.replace(/[“”«»]/g, ''));
  }
  /* ---------- Answer pad: answer box + mic with live waveform + keypad (always) ---------- */
  function keypadHTML(compact) {
    if (compact) {
      return '<div class="keypad row12">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(function (k) { return '<button class="key" data-k="' + k + '">' + k + '</button>'; }).join('') +
        '<button class="key fn" data-k="b" aria-label="' + T('clear') + '"><span class="ms">backspace</span></button>' +
        '<button class="key fn go" id="check" aria-label="' + T('check') + '"><span class="ms">check</span></button></div>';
    }
    return '<div class="keypad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (k) { return '<button class="key" data-k="' + k + '">' + k + '</button>'; }).join('') +
      '<button class="key fn" data-k="c" aria-label="' + T('clear') + '"><span class="ms">close</span></button><button class="key" data-k="0">0</button>' +
      '<button class="key fn" data-k="b" aria-label="' + T('clear') + '"><span class="ms">backspace</span></button></div>' +
      '<button class="btn" id="check" style="width:100%;margin-top:12px"><span class="ms">check</span>' + T('check') + '</button>';
  }
  function answerPadHTML(canVoice, compact) {
    return '<div class="answer-row"><div class="answer-box" id="abox">&nbsp;</div>' +
      '<button class="mic" id="mic" aria-label="' + T('speak_answer') + '"' + (canVoice ? '' : ' disabled') + '><span class="ms fill">mic</span></button></div>' +
      '<div class="wave-wrap" id="wavewrap"><canvas id="wave"></canvas></div>' +
      '<div class="heard" id="heard">' + (canVoice ? T('tap_mic') : T('mic_unavailable')) + '</div>' +
      (compact ? '' : keypadHTML());
  }
  /** Wires the pad. st needs {entry, locked, q:{answer}}; onSubmit(n) is called with the answer. */
  function bindAnswerPad(st, maxLen, onSubmit) {
    var abox = $('#abox');
    st.entry = '';
    function show() { abox.textContent = st.entry ? Num.fmt(+st.entry) : ' '; }
    $$('.key').forEach(function (k) {
      k.onclick = function () {
        if (st.locked) return;
        if ($('#mic').classList.contains('on')) stopMic();
        var v = k.getAttribute('data-k'); sfx('tap');
        if (v === 'c') st.entry = ''; else if (v === 'b') st.entry = st.entry.slice(0, -1);
        else if (st.entry.length < maxLen) st.entry = (st.entry === '0' ? '' : st.entry) + v;
        show();
      };
    });
    $('#check').onclick = function () { if (!st.locked && st.entry !== '') onSubmit(+st.entry); };
    $('#mic').onclick = function () { listenFor(st, function (n) { st.entry = String(n); show(); onSubmit(n); }); };
    Wave.attach($('#wave'));
    return { show: show };
  }

  /* Live waveform drawn from the microphone level. */
  var Wave = {
    canvas: null, levels: [], on: false, raf: 0, lastPush: 0, t: 0,
    attach: function (c) { this.canvas = c; this.on = false; this.levels = []; this.draw(); },
    start: function () { this.on = true; this.levels = []; this.lastPush = 0; this.loop(); },
    stop: function () { this.on = false; cancelAnimationFrame(this.raf); this.draw(); },
    push: function (db) {
      var v = Math.max(0, Math.min(1, (db + 2) / 11));
      this.levels.push(Math.sqrt(v)); if (this.levels.length > 64) this.levels.shift();
      this.lastPush = Date.now();
    },
    loop: function () {
      var self = this;
      if (!self.on) return;
      self.t += 1;
      // keep the line moving gently even before sound arrives, so the child sees it is listening
      if (Date.now() - self.lastPush > 120) { self.levels.push(0.06 + 0.04 * Math.abs(Math.sin(self.t / 6))); if (self.levels.length > 64) self.levels.shift(); }
      self.draw();
      self.raf = requestAnimationFrame(function () { self.loop(); });
    },
    draw: function () {
      var c = this.canvas; if (!c || !c.isConnected) return;
      var dpr = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
      if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      var g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      var n = 48, bw = w / n, mid = h / 2;
      var dark = document.documentElement.classList.contains('dark');
      for (var i = 0; i < n; i++) {
        var v = this.on ? (this.levels[this.levels.length - n + i] || 0.04) : 0.04;
        var bh = Math.max(4, v * (h - 8));
        g.fillStyle = !this.on ? (dark ? 'rgba(255,255,255,.25)' : 'rgba(27,31,59,.18)') : v > 0.35 ? '#9BCB3B' : v > 0.15 ? '#1268B5' : (dark ? '#5BA4E6' : '#1268B5');
        var x = i * bw + bw * 0.2, r = Math.min(3, bw * 0.3);
        g.beginPath();
        if (g.roundRect) g.roundRect(x, mid - bh / 2, bw * 0.6, bh, r); else g.rect(x, mid - bh / 2, bw * 0.6, bh);
        g.fill();
      }
    }
  };

  function stopMic() {
    Voice.stopListening(); Wave.stop();
    var mic = $('#mic'); if (mic) mic.classList.remove('on');
    var heard = $('#heard'); if (heard) heard.textContent = T('tap_mic');
  }

  /** Listen for a spoken number; calls onNumber(n) with the best match. */
  function listenFor(st, onNumber) {
    if (st.locked) return;
    var mic = $('#mic'), heard = $('#heard');
    if (!mic) return;
    // second tap while listening: finish now and use what was heard
    if (mic.classList.contains('on')) { heard.textContent = T('thinking'); Voice.finishListening(); return; }
    mic.classList.add('on'); heard.textContent = T('get_ready'); Wave.start();
    var done = function () { mic.classList.remove('on'); Wave.stop(); };
    Voice.listen({
      onState: function (s) {
        if (s === 'ready') heard.textContent = T('speak_now');
        else if (s === 'speaking') heard.textContent = T('listening');
        else if (s === 'end') heard.textContent = T('thinking');
        else if (s === 'systemui') { heard.textContent = T('google_window'); }
        else if (s === 'loading') { heard.textContent = T('mic_loading'); }
      },
      onLevel: function (db) { Wave.push(db); },
      onPartial: function (text) { heard.textContent = T('i_hear', { x: text }); },
      onResult: function (list) {
        done();
        var nums = Num.parseSpoken(list);
        if (!nums.length) { heard.textContent = T('didnt_catch') + (list && list[0] ? ' (' + list[0] + ')' : ''); sfx('wrong'); return; }
        var n = nums.indexOf(st.q.answer) >= 0 ? st.q.answer : nums[0];
        heard.textContent = T('i_heard', { x: Num.fmt(n) });
        onNumber(n);
      },
      onError: function (code) {
        done();
        heard.textContent = code === 'permission' ? T('mic_denied') : code === 'unavailable' ? T('mic_unavailable')
          : code === 'nomatch' ? T('didnt_catch') : T('mic_error');
      }
    }, { mode: settings.micMode });
  }

  /* ---------- QUIZ (multiple choice) ---------- */
  var QUIZ_LEN = 10;
  screens.quiz = function (sc) {
    var lv = level();
    var st = { i: 0, score: 0, q: null, locked: false };
    function render() {
      st.q = quizQuestion(lv); st.locked = false;
      sc.innerHTML = '<div class="two-pane wide-left"><div class="card">' +
        '<div class="qhead"><b>' + T('question_of', { i: st.i + 1, n: QUIZ_LEN }) + '</b><div class="progress"><i style="width:' + (st.i / QUIZ_LEN * 100) + '%"></i></div></div>' +
        '<div class="qtext">' + st.q.text + '<button class="btn icon tonal" id="qsay" aria-label="' + T('hear') + '"><span class="ms">volume_up</span></button></div>' +
        st.q.html +
        '<div class="options">' + st.q.options.map(function (o) { return '<button class="opt" data-v="' + o + '">' + (st.q.plain ? o : Num.fmt(o)) + '</button>'; }).join('') + '</div>' +
        '</div><div><div class="card">' + frogHTML(T('frog_hi_short'), true) + '</div></div></div>';
      bindFrog();
      $$('.opt', sc).forEach(function (b) {
        b.onclick = function () {
          if (st.locked) return; st.locked = true;
          var v = +b.getAttribute('data-v'), ok = v === st.q.answer;
          b.classList.add(ok ? 'ok' : 'bad');
          if (!ok) $$('.opt', sc).forEach(function (x) { if (+x.getAttribute('data-v') === st.q.answer) x.classList.add('ok'); });
          if (ok) { st.score++; sfx('right'); frogSays(T('right'), 'jump', true); }
          else { sfx('wrong'); frogSays(T('wrong', { n: st.q.plain ? st.q.answer : Num.fmt(st.q.answer) }), 'shake', true); }
          later(function () { st.i++; if (st.i >= QUIZ_LEN) finish(sc, 'quiz', st.score, QUIZ_LEN); else render(); }, ok ? 1600 : 2800);
        };
      });
      $('#qsay').onclick = function () { speakQ(st.q); };
      if ($('#replay')) $('#replay').onclick = function () { sayNum(st.q.speakNum); };
      if (settings.autospeak || st.q.speakNum !== undefined) later(function () { speakQ(st.q); }, 350);
    }
    render();
  };

  function finish(sc, mode, score, total) {
    var lv = level();
    var stars = score >= total * 0.9 ? 3 : score >= total * 0.7 ? 2 : score >= total * 0.5 ? 1 : 0;
    setStars(lv.id, mode, stars);
    $('#starTotal').textContent = totalStars();
    sc.innerHTML = '<div class="card result"><img src="img/logo.png" alt=""><h3>' + T('done_title') + '</h3>' +
      starsHTML(stars, 'big-stars') + '<p style="font-size:22px;font-weight:700">' + T('done_score', { s: score, n: total }) + '</p>' +
      '<div class="row center" style="margin-top:24px"><button class="btn" id="again"><span class="ms">replay</span>' + T('play_again') + '</button>' +
      '<button class="btn tonal" id="home"><span class="ms">home</span>' + T('go_home') + '</button></div></div>';
    sfx('win'); say(T('done_title') + ' ' + T('done_score', { s: score, n: total }));
    $('#again').onclick = function () { go(mode); };
    $('#home').onclick = function () { go('home'); };
  }

  /* ---------- SPEED GAMES ---------- */
  var GAME_SECONDS = 60;
  screens.speed = function (sc) {
    var lv = level(), canVoice = Voice.canListen();
    var games = [
      { id: 'listen', icon: 'hearing', color: 'c-yellow' },
      { id: 'bigger', icon: 'compare_arrows', color: 'c-orange' },
      { id: 'say', icon: 'record_voice_over', color: 'c-coral', voice: true }
    ];
    sc.innerHTML = '<div class="card" style="margin-bottom:24px">' + frogHTML(T('mode_speed_d'), true) + '</div><div class="games">' +
      games.map(function (g) {
        var dis = g.voice && !canVoice;
        return '<button class="game" data-g="' + g.id + '" ' + (dis ? 'disabled style="opacity:.45"' : '') + '>' +
          '<span class="ic ' + g.color + '"><span class="ms fill">' + g.icon + '</span></span>' +
          '<b>' + T('speed_' + g.id) + '</b><span class="muted">' + (dis ? T('mic_unavailable') : T('speed_' + g.id + '_d')) + '</span>' +
          '<span class="best"><span class="ms fill star" style="font-size:20px;vertical-align:-3px">trophy</span> ' + T('speed_best') + ': ' + bestFor(lv.id, g.id) + '</span></button>';
      }).join('') + '</div>';
    bindFrog();
    $$('.game', sc).forEach(function (b) { b.onclick = function () { sfx('tap'); runGame(sc, b.getAttribute('data-g')); }; });
  };

  function runGame(sc, game) {
    var lv = level();
    var st = { score: 0, combo: 0, left: GAME_SECONDS * 10, over: false, q: null, locked: false };
    sc.innerHTML = '<div class="card">' +
      '<div class="hud"><div class="box"><small>' + T('speed_score') + '</small><span id="gscore">0</span></div>' +
      '<div class="box"><small>' + T('speed_time') + '</small><span id="gtime">' + GAME_SECONDS + '</span></div>' +
      '<div class="box"><small>' + T('speed_best') + '</small>' + bestFor(lv.id, game) + '</div>' +
      '<div style="flex:1"></div><button class="btn icon tonal" id="gstop" aria-label="' + T('stop') + '"><span class="ms">close</span></button></div>' +
      '<div class="timer"><i id="gbar" style="width:100%"></i></div><div class="combo" id="gcombo"></div>' +
      '<div class="qtext" id="gtext" style="justify-content:center"></div><div id="garea"></div></div>';
    $('#gstop').onclick = function () { go('speed'); };
    every(function () {
      if (st.over) return;
      st.left--;
      $('#gbar').style.width = (st.left / (GAME_SECONDS * 10) * 100) + '%';
      $('#gtime').textContent = Math.ceil(st.left / 10);
      if (st.left <= 0) end();
    }, 100);

    function hit(ok) {
      if (ok) {
        st.combo++; st.score += 10 + Math.min(st.combo - 1, 5) * 2; sfx('right');
        $('#gcombo').textContent = st.combo > 1 ? '×' + st.combo + ' 🔥' : '';
      } else { st.combo = 0; sfx('wrong'); $('#gcombo').textContent = ''; }
      $('#gscore').textContent = st.score;
    }
    function next() {
      if (st.over) return;
      st.locked = false;
      var area = $('#garea'), n;
      if (game === 'listen') {
        n = richNumber(lv); st.q = n;
        $('#gtext').innerHTML = '<button class="btn yellow" id="replay"><span class="ms">hearing</span>' + T('hear') + '</button>';
        var opts = shuffle([n].concat(near(n, lv, 3)));
        area.innerHTML = '<div class="options">' + opts.map(function (o) { return '<button class="opt" data-v="' + o + '">' + Num.fmt(o) + '</button>'; }).join('') + '</div>';
        $('#replay').onclick = function () { sayNum(n); };
        sayNum(n);
        bindOpts(area);
      } else if (game === 'bigger') {
        n = richNumber(lv); var m = near(n, lv, 1)[0]; if (m === undefined) m = n === lv.max ? n - 1 : n + 1;
        st.q = Math.max(n, m);
        $('#gtext').textContent = T('q_bigger');
        area.innerHTML = '<div class="duel">' + shuffle([n, m]).map(function (o) { return '<button class="opt" data-v="' + o + '">' + Num.fmt(o) + '</button>'; }).join('') + '</div>';
        bindOpts(area);
      } else { // say it fast (voice, keypad always available)
        n = richNumber(lv); st.q = n;
        $('#gtext').textContent = T('q_say_number');
        area.innerHTML = '<div class="say-top"><div class="bignum">' + coloredNum(n, lv.places) + '</div>' +
          '<div>' + answerPadHTML(Voice.canListen(), true) + '</div></div>' + keypadHTML(true);
        var pad = { entry: '', locked: false, q: { answer: n } };
        bindAnswerPad(pad, String(lv.max).length + 1, function (said) {
          if (st.over || pad.locked) return;
          pad.locked = true; Voice.stopListening(); Wave.stop();
          var ok = said === n; hit(ok);
          $('#abox').classList.add(ok ? 'ok' : 'bad');
          $('.bignum', area).style.color = ok ? 'var(--green)' : 'var(--coral)';
          later(next, ok ? 500 : 1000);
        });
        if (settings.micMode !== 'google' && Voice.canListen()) later(function () { if (!st.over && !pad.locked) $('#mic').click(); }, 300);
      }
    }
    function bindOpts(area) {
      $$('.opt', area).forEach(function (b) {
        b.onclick = function () {
          if (st.locked || st.over) return; st.locked = true;
          var ok = +b.getAttribute('data-v') === st.q;
          b.classList.add(ok ? 'ok' : 'bad'); hit(ok);
          later(next, ok ? 350 : 800);
        };
      });
    }
    function end() {
      st.over = true; clearTimers(); Voice.stopListening(); Voice.stopSpeaking();
      var best = bestFor(lv.id, game), isBest = st.score > best;
      if (isBest) { progress.best[lv.id] = progress.best[lv.id] || {}; progress.best[lv.id][game] = st.score; saveProgress(); }
      sc.innerHTML = '<div class="card result"><img src="img/logo.png" alt=""><h3>' + T('speed_over') + '</h3>' +
        '<p style="font-size:45px;font-weight:900;margin-top:8px">' + T('speed_points', { s: st.score }) + '</p>' +
        (isBest ? '<p style="font-size:22px;font-weight:800" class="t-orange">🏆 ' + T('speed_new_best') + '</p>' : '') +
        '<div class="row center" style="margin-top:24px"><button class="btn" id="again"><span class="ms">replay</span>' + T('play_again') + '</button>' +
        '<button class="btn tonal" id="back"><span class="ms">bolt</span>' + T('title_speed') + '</button></div></div>';
      sfx('win'); say(T('speed_over') + ' ' + T('speed_points', { s: st.score }) + (isBest ? '. ' + T('speed_new_best') : ''));
      $('#again').onclick = function () { runGame(sc, game); };
      $('#back').onclick = function () { go('speed'); };
    }
    next();
  }

  /* ---------- SETTINGS / ABOUT ---------- */
  screens.settings = function (sc) {
    function seg(id, opts, val) {
      return '<div class="seg" id="' + id + '">' + opts.map(function (o) {
        return '<button data-v="' + o[0] + '" class="' + (String(o[0]) === String(val) ? 'on' : '') + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    }
    sc.innerHTML = '<div class="set-list">' +
      '<div class="card set-row"><b>' + T('set_language') + '</b>' + seg('slang', [['en', 'English'], ['ar', 'العربية']], settings.lang) + '</div>' +
      '<div class="card set-row"><b>' + T('set_theme') + '</b>' + seg('stheme', [['system', T('theme_system')], ['light', T('theme_light')], ['dark', T('theme_dark')]], settings.theme) + '</div>' +
      '<div class="card set-row"><b>' + T('set_voice') + '</b>' + seg('srate', [[0.7, T('voice_slow')], [0.85, T('voice_normal')]], settings.rate) + '</div>' +
      '<div class="card set-row"><b>' + T('set_mic') + '</b>' + seg('smic', [['offline', T('mic_offline')], ['app', T('mic_app')], ['google', T('mic_google')]], settings.micMode) +
        '<p class="muted" style="width:100%;font-size:14px">' + T('mic_note') + '</p></div>' +
      '<div class="card set-row"><b>' + T('set_autospeak') + '</b>' + seg('sauto', [['1', T('on')], ['0', T('off')]], settings.autospeak ? '1' : '0') + '</div>' +
      '<div class="card set-row"><b>' + T('set_sounds') + '</b>' + seg('ssnd', [['1', T('on')], ['0', T('off')]], settings.sounds ? '1' : '0') + '</div>' +
      '<div class="row"><button class="btn tonal" id="sabout"><span class="ms">info</span>' + T('about_btn') + '</button>' +
      '<button class="btn tonal" id="sreset"><span class="ms">restart_alt</span>' + T('set_reset') + '</button></div>' +
      '</div><p class="copyright footer-copy">' + T('copyright') + '</p>';
    function bindSeg(id, fn) {
      $$('#' + id + ' button').forEach(function (b) {
        b.onclick = function () { sfx('tap'); fn(b.getAttribute('data-v')); saveSettings(); go('settings'); };
      });
    }
    bindSeg('slang', function (v) { settings.lang = v; applyLang(); });
    bindSeg('stheme', function (v) { settings.theme = v; applyTheme(); });
    bindSeg('srate', function (v) { settings.rate = +v; say(T('frog_hi_short')); });
    bindSeg('smic', function (v) { settings.micMode = v; });
    bindSeg('sauto', function (v) { settings.autospeak = v === '1'; });
    bindSeg('ssnd', function (v) { settings.sounds = v === '1'; });
    $('#sabout').onclick = function () { go('about'); };
    $('#sreset').onclick = function () { progress = { stars: {}, best: {} }; saveProgress(); toast(T('reset_done')); go('settings'); };
  };
  screens.about = function (sc) {
    sc.innerHTML = '<div class="card about"><img src="img/logo.png" alt=""><h3>Count 123</h3>' +
      '<p class="muted">' + T('about_version', { v: VERSION }) + ' · ' + T('about_owner') + '</p>' +
      '<p>' + T('about_text') + '</p><p class="muted" style="font-size:14px">' + T('privacy') + '</p>' +
      '<p class="muted" style="font-size:14px">' + T('about_designed') + '</p>' +
      '<p class="copyright" style="margin-top:16px">' + T('copyright') + '</p>' +
      '<button class="btn tonal" id="aback" style="margin-top:8px"><span class="ms dir">arrow_back</span>' + T('back') + '</button></div>';
    $('#aback').onclick = function () { go('settings'); };
  };

  /* ---------- start ---------- */
  function start() {
    applyTheme(); applyLang();
    $$('[data-go]').forEach(function (b) { b.onclick = function () { sfx('tap'); go(b.getAttribute('data-go')); }; });
    setTimeout(function () {
      $('#app').hidden = false;
      go('home');
      var sp = $('#splash'); sp.classList.add('out');
      setTimeout(function () { sp.hidden = true; }, 350);
    }, 1800);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
