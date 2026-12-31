/* Names of genres and countries, and the flags, for home.js and details.js. Loaded by nginx, not part of Jellyfin. */
(function () {
  "use strict";
  var root = document.documentElement, regions = {};
  var GENRES = { "Drama": "درام", "Action": "اکشن", "Thriller": "هیجان‌انگیز", "Comedy": "کمدی", "Adventure": "ماجراجویی", "Crime": "جنایی", "Horror": "ترسناک", "Science Fiction": "علمی‌تخیلی", "Fantasy": "فانتزی", "Romance": "عاشقانه", "Mystery": "معمایی", "Family": "خانوادگی", "Animation": "انیمیشن",
    "History": "تاریخی", "War": "جنگی", "Documentary": "مستند", "Music": "موسیقی", "Western": "وسترن", "Biography": "زندگی‌نامه", "Sport": "ورزشی", "Mini-Series": "مینی‌سریال", "Anime": "انیمه", "Reality": "واقع‌نما", "Talk": "گفتگو" };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  window.moonNames = {
    genre: function (g) { return farsi() && GENRES[g] || g; },
    country: function (code) {
      var l = farsi() ? "fa" : root.lang || "en";
      try { regions[l] = regions[l] || new Intl.DisplayNames([l, "en"], { type: "region" }); return regions[l].of(code).replace(/ SAR China$/, ""); } catch (e) { return code; }
    },
    flag: function (code) { var s = document.createElement("span"); s.className = "moonFlag"; s.setAttribute("aria-hidden", "true"); s.textContent = String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1)); return s; },
    link: function (kind, name) { return "#/home?moon=" + kind + "." + encodeURIComponent(name); },
    ask: function (path) { return fetch("/custom/" + path, { headers: { Authorization: 'MediaBrowser Token="' + window.ApiClient.accessToken() + '"' } }).then(function (r) { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }); }
  };
})();
