/* Language choice for the Jellyfin web page. Loaded by nginx, not part of Jellyfin.
   Jellyfin reads <html data-culture> when the user has not set a language in their own settings. */
(function () {
  var fa = /(?:^|; )lang=fa(?:;|$)/.test(document.cookie);
  document.documentElement.setAttribute("data-culture", fa ? "fa" : "en-us");
  /* Vazir font: the whole site in Farsi, and the Farsi button in English. Icon fonts are left alone. */
  var css = document.createElement("style");
  css.textContent = '@font-face{font-family:Vazirmatn;src:url(/custom/vazirmatn.woff2) format("woff2");font-weight:100 900;font-display:swap}#loginPage .liveLang:lang(fa){font-family:Vazirmatn,sans-serif}' +
    (fa ? 'html,body,body *:not(.material-icons):not([class*="material-icons"]):not([class*="material-symbols"]){font-family:Vazirmatn,"Noto Sans",sans-serif!important}' : "");
  document.head.appendChild(css);
  var words = fa ? { signup: "ساخت حساب جدید", forgot: "فراموشی رمز عبور", apps: "برنامه‌های موبایل و تلویزیون" } : { signup: "New account", forgot: "Forgot password", apps: "TV and phone apps" };
  function update() {
    var page = document.getElementById("loginPage");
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
  document.addEventListener("DOMContentLoaded", function () { new MutationObserver(update).observe(document.body, { childList: true, subtree: true }); update(); });
})();
