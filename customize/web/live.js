/* Language choice for the Jellyfin web page. Loaded by nginx, not part of Jellyfin.
   Jellyfin reads <html data-culture> when the user has not set a language in their own settings. */
(function () {
  var fa = /(?:^|; )lang=fa(?:;|$)/.test(document.cookie);
  document.documentElement.setAttribute("data-culture", fa ? "fa" : "en-us");
  /* The site name in place of Jellyfin's logo while the page loads, and in place of "Jellyfin" as the title of the browser tab. */
  var site = document.currentScript && document.currentScript.getAttribute("data-site") || location.hostname;
  var splash = '.splashLogo{position:fixed!important;top:0!important;right:0!important;bottom:0!important;left:0!important;width:auto!important;height:auto!important;margin:0!important;transform:none!important;background:#1a1a19!important;display:flex;align-items:center;justify-content:center}' +
    '.splashLogo::after{content:"' + site.replace(/[^a-z0-9.-]/gi, "") + '";direction:ltr;color:#fff;font:600 clamp(1.4rem,5vw,2.4rem)/1.2 "Noto Sans",system-ui,sans-serif;letter-spacing:.01em}';
  function title() { if (document.title === "Jellyfin") document.title = site; }
  /* Vazir font: the whole site in Farsi, also when a user chose Farsi in their own settings, and the Farsi button in English. Icon fonts are left alone. */
  var css = document.createElement("style");
  css.textContent = splash + '@font-face{font-family:Vazirmatn;src:url(/custom/vazirmatn.woff2) format("woff2");font-weight:100 900;font-display:swap}#loginPage .liveLang:lang(fa){font-family:Vazirmatn,sans-serif}' +
    [":lang(fa)", ':not([lang])[data-culture="fa"]'].map(function (x) { return "html" + x + ",html" + x + ' body,html' + x + ' body *:not(.material-icons):not([class*="material-icons"]):not([class*="material-symbols"]):not(.moonFlag){font-family:Vazirmatn,"Noto Sans",sans-serif!important}'; }).join("");
  document.head.appendChild(css);
  var words = fa ? { signup: "ساخت حساب جدید", forgot: "فراموشی رمز عبور", apps: "برنامه‌ها" } : { signup: "New account", forgot: "Forgot password", apps: "Apps" };
  /* Login page background: wallpapers of the latest TV shows, a new one every 30 seconds. It lives inside the login page,
     so it goes away after login, and nothing is loaded while the page or the browser tab is hidden. */
  var EVERY = 30000, papers = null, next = 0;
  function show(box) {
    if (!papers.length) return;
    var width = Math.min(1920, Math.ceil(Math.max(innerWidth, innerHeight * 16 / 9) * Math.min(devicePixelRatio || 1, 2) / 320) * 320);
    var picture = new Image();
    picture.onload = function () {
      var layer = document.createElement("div"); layer.style.backgroundImage = 'url("' + picture.src + '")';
      box.appendChild(layer); layer.offsetWidth; layer.className = "on";
      setTimeout(function () { while (box.children.length > 1) box.removeChild(box.firstChild); }, 2000);
    };
    picture.src = papers[next++ % papers.length] + "&maxWidth=" + width;
  }
  function wallpaper(page) {
    if (page.querySelector(".liveWall")) return;
    var box = document.createElement("div"); box.className = "liveWall"; box.setAttribute("aria-hidden", "true"); page.insertBefore(box, page.firstChild);
    var start = function () { show(box); setInterval(function () { if (!document.hidden && box.offsetWidth) show(box); }, EVERY); };
    if (papers) return start();
    fetch("/custom/wallpapers.json").then(function (r) { return r.json(); }).then(function (list) {
      /* Random order, and never the same first picture twice in a row, so each refresh looks different. */
      for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = list[i]; list[i] = list[j]; list[j] = x; }
      try { if (list.length > 1 && list[0] === localStorage.getItem("liveWall")) list.push(list.shift()); localStorage.setItem("liveWall", list[0]); } catch (e) {}
      papers = list; start();
    }).catch(function () {});
  }
  function update() {
    var page = document.getElementById("loginPage");
    if (page) wallpaper(page);
    var box = page && page.querySelector(".readOnlyContent");
    if (!box) return;
    ["signup", "forgot", "apps"].forEach(function (name) {
      var a = box.querySelector('.loginDisclaimer a[href*="/' + name + '"]');
      if (a && !a.dataset.live) { a.dataset.live = "1"; a.textContent = words[name]; a.href = a.href.split("?")[0] + "?lang=" + (fa ? "fa" : "en"); a.target = "_self"; }
    });
    if (!box.querySelector(".liveLang")) {
      var b = document.createElement("button");
      b.type = "button"; b.className = "liveLang"; b.lang = fa ? "en" : "fa"; b.textContent = fa ? "English" : "فارسی";
      b.onclick = function () { document.cookie = "lang=" + (fa ? "en" : "fa") + "; Path=/; Max-Age=31536000; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : ""); location.reload(); };
      box.appendChild(b);
    }
  }
  /* Too many logins from one address (nginx answers 429): say so. Jellyfin would tell people to check if the server is running. */
  var ask = window.fetch;
  if (ask) window.fetch = function (what) {
    var answer = ask.apply(this, arguments), url = String(what && what.url || what);
    if (/\/users\/authenticatebyname/i.test(url)) answer.then(function (r) { if (r.status === 429) explain(40); }, function () {});
    return answer;
  };
  function explain(left) {
    var box = document.querySelector(".dialog.opened, .dialog"), head = box && box.querySelector(".formDialogHeaderTitle"), text = box && box.querySelector(".text");
    if (!text) { if (left) setTimeout(function () { explain(left - 1); }, 50); return; }
    if (head) head.textContent = fa ? "کمی صبر کنید" : "Please wait"; text.textContent = fa ? "تعداد تلاش برای ورود زیاد بود. یک دقیقه دیگر دوباره امتحان کنید." : "Too many login attempts. Try again in a minute.";
  }
  document.addEventListener("DOMContentLoaded", function () { title(); new MutationObserver(title).observe(document.head, { childList: true, subtree: true, characterData: true }); new MutationObserver(update).observe(document.body, { childList: true, subtree: true }); update(); });
})();
