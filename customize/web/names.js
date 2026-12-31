/* Names of genres, countries and libraries, and the flags, for home.js and details.js. Loaded by nginx, not part of Jellyfin. */
(function () {
  "use strict";
  var root = document.documentElement, regions = {};
  var GENRES = { "Drama": "درام", "Action": "اکشن", "Thriller": "هیجان‌انگیز", "Comedy": "کمدی", "Adventure": "ماجراجویی", "Crime": "جنایی", "Horror": "ترسناک", "Science Fiction": "علمی‌تخیلی", "Fantasy": "فانتزی", "Romance": "عاشقانه", "Mystery": "معمایی", "Family": "خانوادگی", "Animation": "انیمیشن",
    "History": "تاریخی", "War": "جنگی", "Documentary": "مستند", "Music": "موسیقی", "Western": "وسترن", "Biography": "زندگی‌نامه", "Sport": "ورزشی", "Mini-Series": "مینی‌سریال", "Anime": "انیمه", "Reality": "واقع‌نما", "Talk": "گفتگو" };
  /* Libraries have the name that the admin gave them. These common names are shown in Farsi to people who use Farsi. Add your own here, in small letters. */
  var LIBRARIES = { "movies": "فیلم‌ها", "films": "فیلم‌ها", "tv shows": "سریال‌ها", "shows": "سریال‌ها", "series": "سریال‌ها", "persian movies": "فیلم‌های فارسی", "persian tv shows": "سریال‌های فارسی", "persian shows": "سریال‌های فارسی", "persian series": "سریال‌های فارسی",
    "live tv": "تلویزیون زنده", "music": "موسیقی", "music videos": "موزیک‌ویدیوها", "collections": "مجموعه‌ها", "playlists": "لیست‌های پخش", "books": "کتاب‌ها", "photos": "عکس‌ها", "home videos": "ویدیوهای خانگی", "documentaries": "مستندها", "anime": "انیمه", "kids": "کودک" };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  window.moonNames = {
    genre: function (g) { return farsi() && GENRES[g] || g; },
    library: function (n) { return farsi() && LIBRARIES[String(n).trim().toLowerCase()] || n; },
    country: function (code) {
      var l = farsi() ? "fa" : root.lang || "en";
      try { regions[l] = regions[l] || new Intl.DisplayNames([l, "en"], { type: "region" }); return regions[l].of(code).replace(/ SAR China$/, ""); } catch (e) { return code; }
    },
    flag: function (code) { var s = document.createElement("span"); s.className = "moonFlag"; s.setAttribute("aria-hidden", "true"); s.textContent = String.fromCodePoint(127397 + code.charCodeAt(0), 127397 + code.charCodeAt(1)); return s; },
    link: function (kind, name) { return "#/home?moon=" + kind + "." + encodeURIComponent(name); },
    ask: function (path) { return fetch("/custom/" + path, { headers: { Authorization: 'MediaBrowser Token="' + window.ApiClient.accessToken() + '"' } }).then(function (r) { if (!r.ok) throw new Error(path + " " + r.status); return r.json(); }); }
  };
})();
