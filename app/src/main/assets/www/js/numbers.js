/* Count 123: number words, parsing of spoken answers, level data. */
(function () {
  'use strict';

  var EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
    'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  var EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

  function enBelow100(n) {
    if (n < 20) return EN_ONES[n];
    var t = Math.floor(n / 10), o = n % 10;
    return EN_TENS[t] + (o ? '-' + EN_ONES[o] : '');
  }
  function enBelow1000(n) {
    var h = Math.floor(n / 100), r = n % 100, s = '';
    if (h) s = EN_ONES[h] + ' hundred';
    if (r) s += (s ? ' and ' : '') + enBelow100(r);
    return s;
  }
  function toEnglish(n) {
    if (n === 0) return 'zero';
    var th = Math.floor(n / 1000), r = n % 1000, s = '';
    if (th) s = enBelow1000(th) + ' thousand';
    if (r) s += (s ? (r < 100 ? ' and ' : ' ') : '') + enBelow1000(r);
    return s;
  }

  var AR_ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة'];
  var AR_TEENS = { 11: 'أحد عشر', 12: 'اثنا عشر' };
  var AR_TENS = ['', 'عشرة', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  var AR_HUND = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];

  function arBelow100(n) {
    if (n <= 10) return AR_ONES[n];
    if (AR_TEENS[n]) return AR_TEENS[n];
    if (n < 20) return AR_ONES[n - 10] + ' عشر';
    var t = Math.floor(n / 10), o = n % 10;
    return o ? AR_ONES[o] + ' و' + AR_TENS[t] : AR_TENS[t];
  }
  function arBelow1000(n) {
    var h = Math.floor(n / 100), r = n % 100, parts = [];
    if (h) parts.push(AR_HUND[h]);
    if (r) parts.push(arBelow100(r));
    return parts.join(' و');
  }
  function toArabic(n) {
    if (n === 0) return AR_ONES[0];
    var th = Math.floor(n / 1000), r = n % 1000, parts = [];
    if (th === 1) parts.push('ألف');
    else if (th === 2) parts.push('ألفان');
    else if (th >= 3 && th <= 10) parts.push(arBelow100(th) + ' آلاف');
    else if (th > 10) parts.push(arBelow1000(th) + ' ألفًا');
    if (r) parts.push(arBelow1000(r));
    return parts.join(' و');
  }

  /* ---------- parsing what the child said ---------- */
  var EN_WORDS = {
    zero: 0, oh: 0, one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, tree: 3, free: 3, four: 4, for: 4, fore: 4,
    five: 5, six: 6, sicks: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10, tin: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
    twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
  };
  var AR_WORDS = {
    'صفر': 0, 'واحد': 1, 'واحده': 1, 'واحدة': 1, 'احد': 1, 'أحد': 1, 'إحدى': 1, 'احدى': 1,
    'اثنان': 2, 'اثنين': 2, 'اثنا': 2, 'اثني': 2, 'إثنان': 2, 'إثنين': 2, 'اتنين': 2,
    'ثلاثة': 3, 'ثلاثه': 3, 'ثلاث': 3, 'تلاتة': 3, 'أربعة': 4, 'اربعة': 4, 'أربعه': 4, 'اربعه': 4, 'أربع': 4, 'اربع': 4,
    'خمسة': 5, 'خمسه': 5, 'خمس': 5, 'ستة': 6, 'سته': 6, 'ست': 6, 'سبعة': 7, 'سبعه': 7, 'سبع': 7,
    'ثمانية': 8, 'ثمانيه': 8, 'ثماني': 8, 'ثمان': 8, 'تسعة': 9, 'تسعه': 9, 'تسع': 9,
    'عشرة': 10, 'عشره': 10, 'عشر': 10,
    'عشرون': 20, 'عشرين': 20, 'ثلاثون': 30, 'ثلاثين': 30, 'أربعون': 40, 'اربعون': 40, 'أربعين': 40, 'اربعين': 40,
    'خمسون': 50, 'خمسين': 50, 'ستون': 60, 'ستين': 60, 'سبعون': 70, 'سبعين': 70, 'ثمانون': 80, 'ثمانين': 80,
    'تسعون': 90, 'تسعين': 90,
    'مئتان': 200, 'مئتين': 200, 'مائتان': 200, 'مائتين': 200,
    'ثلاثمئة': 300, 'ثلاثمائة': 300, 'أربعمئة': 400, 'اربعمئة': 400, 'أربعمائة': 400, 'اربعمائة': 400,
    'خمسمئة': 500, 'خمسمائة': 500, 'ستمئة': 600, 'ستمائة': 600, 'سبعمئة': 700, 'سبعمائة': 700,
    'ثمانمئة': 800, 'ثمانمائة': 800, 'ثمانيمئة': 800, 'تسعمئة': 900, 'تسعمائة': 900
  };
  var AR_HUNDRED = { 'مئة': 1, 'مائة': 1, 'ميه': 1, 'مية': 1 };
  var AR_THOUSAND = { 'ألف': 1, 'الف': 1, 'آلاف': 1, 'الاف': 1, 'ألفا': 1, 'الفا': 1, 'ألفًا': 1, 'آلف': 1 };
  var AR_TWO_THOUSAND = { 'ألفان': 1, 'ألفين': 1, 'الفين': 1, 'الفان': 1 };

  function normDigits(s) {
    return s.replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }

  function parseDigits(s) {
    // "10,000", "10 000", "1.000" -> 10000; keep the longest digit group
    var cleaned = s.replace(/(\d)[\s,.٬،](?=\d{3}\b)/g, '$1');
    var m = cleaned.match(/\d+/g);
    if (!m) return null;
    if (m.length === 1) return parseInt(m[0], 10);
    return null;
  }

  function parseEnglish(s) {
    var toks = s.toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
    var total = 0, cur = 0, seen = false;
    for (var i = 0; i < toks.length; i++) {
      var w = toks[i];
      if (w === 'and') continue;
      if (w === 'a' && (toks[i + 1] === 'hundred' || toks[i + 1] === 'thousand')) { cur = 1; seen = true; continue; }
      if (w in EN_WORDS) { cur += EN_WORDS[w]; seen = true; }
      else if (w === 'hundred') { cur = (cur || 1) * 100; seen = true; }
      else if (w === 'thousand') { total += (cur || 1) * 1000; cur = 0; seen = true; }
    }
    return seen ? total + cur : null;
  }

  function parseArabic(s) {
    var toks = s.replace(/[^؀-ۿ\s]/g, ' ').split(/\s+/).filter(Boolean);
    var total = 0, cur = 0, seen = false;
    for (var i = 0; i < toks.length; i++) {
      var w = toks[i];
      if (w === 'و') continue;
      var known = function (x) { return (x in AR_WORDS) || (x in AR_HUNDRED) || (x in AR_THOUSAND) || (x in AR_TWO_THOUSAND); };
      if (!known(w) && w.charAt(0) === 'و' && known(w.slice(1))) w = w.slice(1);
      if (w in AR_WORDS) { cur += AR_WORDS[w]; seen = true; }
      else if (w in AR_HUNDRED) { cur = (cur || 1) * 100; seen = true; }
      else if (w in AR_TWO_THOUSAND) { total += 2000; cur = 0; seen = true; }
      else if (w in AR_THOUSAND) { total += (cur || 1) * 1000; cur = 0; seen = true; }
    }
    return seen ? total + cur : null;
  }

  /** Every number the recognizer's alternatives could mean. */
  function parseSpoken(alternatives) {
    var out = [];
    (alternatives || []).forEach(function (raw) {
      var s = normDigits(String(raw));
      var d = parseDigits(s);
      if (d !== null) out.push(d);
      // mixed: "5 thousand" -> replace digits with words is overkill; try words too
      var e = parseEnglish(s.replace(/\d+/g, function (x) { return ' ' + toEnglish(parseInt(x, 10)) + ' '; }));
      if (e !== null) out.push(e);
      var a = parseArabic(s);
      if (a !== null) out.push(a);
    });
    return out;
  }

  /* ---------- levels ---------- */
  var LEVELS = [
    { id: 'ones', min: 1, max: 9, guideMin: 0, places: 1, step: 1, ages: '3–4', color: 'green' },
    { id: 'tens', min: 10, max: 99, guideMin: 10, places: 2, step: 10, ages: '4–5', color: 'blue' },
    { id: 'hundreds', min: 100, max: 999, guideMin: 100, places: 3, step: 100, ages: '5–6', color: 'orange' },
    { id: 'thousands', min: 1000, max: 9999, guideMin: 1000, places: 4, step: 1000, ages: '6–7', color: 'purple' },
    { id: 'tenthousands', min: 10000, max: 99999, guideMin: 10000, places: 5, step: 10000, ages: '7–8', color: 'coral' }
  ];
  var PLACE_IDS = ['ones', 'tens', 'hundreds', 'thousands', 'tenthousands'];
  var PLACE_VALUES = [1, 10, 100, 1000, 10000];

  function rand(min, max) { return min + Math.floor(Math.random() * (max - min + 1)); }

  function digitsOf(n) {
    var d = [];
    for (var i = 0; i < 5; i++) { d.push(Math.floor(n / PLACE_VALUES[i]) % 10); }
    return d; // d[0] ones ... d[4] ten-thousands
  }

  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  window.Num = {
    toWords: function (n, lang) { return lang === 'ar' ? toArabic(n) : toEnglish(n); },
    toEnglish: toEnglish, toArabic: toArabic,
    parseSpoken: parseSpoken, parseEnglish: parseEnglish, parseArabic: parseArabic,
    LEVELS: LEVELS, PLACE_IDS: PLACE_IDS, PLACE_VALUES: PLACE_VALUES,
    rand: rand, digitsOf: digitsOf, fmt: fmt
  };
})();
