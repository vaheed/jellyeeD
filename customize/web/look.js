/* The background in the colors of the current artwork, and the menu of icons, in the style of Plex. Loaded by nginx, not part of Jellyfin.
   The colors are read from a small copy of the picture, in the browser. Nothing is sent anywhere. */
(function () {
  "use strict";
  var root = document.documentElement, field, now = "", known = {}, wide = matchMedia("(min-width: 900px)");
  var FA = { "Home": "خانه", "Search": "جستجو", "Favorites": "علاقه‌مندی‌ها", "Settings": "تنظیمات", "Menu": "منو" };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  function t(s) { return farsi() && FA[s] || s; }

  /* The average color of a corner, not too bright and not too grey, so that white text stays easy to read on it */
  function tone(d, x, y) {
    var r = 0, g = 0, b = 0, all = 0;
    for (var i = x; i < x + 4; i++) for (var j = y; j < y + 4; j++) { var k = (j * 8 + i) * 4, hi = Math.max(d[k], d[k + 1], d[k + 2]), w = 20 + hi - Math.min(d[k], d[k + 1], d[k + 2]); r += d[k] * w; g += d[k + 1] * w; b += d[k + 2] * w; all += w; }
    r /= all * 255; g /= all * 255; b /= all * 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min, l = (max + min) / 2, s = c ? c / (1 - Math.abs(2 * l - 1)) : 0;
    var h = !c ? 0 : max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4;
    return [Math.round(h * 60), Math.round(Math.min(.62, s * 1.15) * 100), Math.round(Math.max(.1, Math.min(.21, l * .55)) * 100)];
  }
  function colors(src) {
    return known[src] = known[src] || new Promise(function (done, fail) {
      var x = new Image(); x.onerror = fail;
      x.onload = function () { try { var c = document.createElement("canvas"); c.width = c.height = 8; var p = c.getContext("2d"); p.drawImage(x, 0, 0, 8, 8); var d = p.getImageData(0, 0, 8, 8).data; done([tone(d, 0, 0), tone(d, 4, 0), tone(d, 0, 4), tone(d, 4, 4)]); } catch (e) { fail(e); } };
      x.src = src;
    });
  }
  function hsl(c, a) { return "hsla(" + c[0] + "," + c[1] + "%," + c[2] + "%," + a + ")"; }
  function layer(css) {
    if (!field) return; var i = document.createElement("i"), old = [].slice.call(field.children); if (css) i.style.background = css; else i.style.background = "var(--moon-back)";
    field.appendChild(i); i.offsetWidth; i.className = "on"; setTimeout(function () { old.forEach(function (x) { x.remove(); }); }, 950);
  }
  function paint(src) {
    src = src || ""; if (src === now) return; now = src;
    if (!src) return layer("");
    colors(src).then(function (c) {
      if (now !== src) return; var at = ["0% 0%", "100% 0%", "0% 100%", "100% 100%"], base = [c[0][0], Math.round(c[0][1] * .8), Math.max(6, Math.round(c[0][2] * .55))];
      layer(at.map(function (p, n) { return "radial-gradient(85% 95% at " + p + "," + hsl(c[n], 1) + "," + hsl(c[n], 0) + ")"; }).join(",") + "," + hsl(base, 1));
    }).catch(function () { delete known[src]; if (now === src) layer(""); });
  }
  window.moonLook = { paint: paint };

  /* The menu */
  var rail, user = "", ICONS = { movies: "movie", tvshows: "tv", livetv: "live_tv", music: "music_note", books: "book", homevideos: "photo", musicvideos: "music_video", boxsets: "collections", playlists: "queue_music" };
  function link(v) { var q = "?topParentId=" + v.Id + "&collectionType=" + v.CollectionType; return v.CollectionType === "livetv" ? "#/livetv?collectionType=livetv" : v.CollectionType === "movies" ? "#/movies" + q : v.CollectionType === "tvshows" ? "#/tv" + q : v.CollectionType === "music" ? "#/music" + q : "#/list?parentId=" + v.Id + "&serverId=" + v.ServerId; }
  function add(href, icon, name, end) {
    var a = document.createElement("a"), i = document.createElement("span"), n = document.createElement("span");
    a.href = href; i.className = "material-icons " + icon; i.setAttribute("aria-hidden", "true"); n.textContent = name; if (end) a.className = "end"; a.appendChild(i); a.appendChild(n); rail.appendChild(a);
  }
  function name(n) { return window.moonNames && window.moonNames.library ? window.moonNames.library(n) : n; }
  function fill(id, phone) {
    var key = id + phone + farsi(); if (user === key) return; user = key; rail.setAttribute("aria-label", t("Menu"));
    window.ApiClient.getUser(id).then(function (u) { root.style.setProperty("--moon-initial", JSON.stringify((Array.from(String(u.Name).trim())[0] || "").toUpperCase())); root.classList.add("moonInitial"); }).catch(function () {});
    window.ApiClient.getUserViews({}, id).then(function (r) {
      if (user !== key) return; var views = r.Items || []; rail.textContent = "";
      if (!phone) add("#/search", "search", t("Search"));
      add("#/home", "home", t("Home"));
      views.slice(0, phone ? 3 : 12).forEach(function (v) { add(link(v), ICONS[v.CollectionType] || "folder", name(v.Name)); });
      add("#/home?tab=1", "favorite", t("Favorites")); if (!phone) add("#/mypreferencesmenu", "settings", t("Settings"), true); mark();
    }).catch(function () { user = ""; });
  }
  function mark() {
    var h = location.hash.replace(/^#\/?$/, "#/home").replace(/^#\/home\?moon=live.*/, "#/livetv?collectionType=livetv"), path = h.split("?")[0], id = /(?:topParentId|parentId)=([^&]+)/.exec(h);
    [].forEach.call(rail.children, function (a) { var to = a.getAttribute("href"), on = to === h || (id ? to.indexOf(id[1]) > 0 : to.split("?")[0] === path && !/tab=1/.test(to + h) && path !== "#/list"); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  }
  function update() {
    var path = location.hash.split("?")[0].replace(/^#\/?$/, "#/home"), id = window.ApiClient && window.ApiClient.getCurrentUserId && window.ApiClient.getCurrentUserId();
    var away = /^#\/(video|login|selectserver|addserver|wizard|dashboard|metadata|configurationpage|forgotpassword|startup|queue|lyrics)/i.test(path), phone = root.classList.contains("layout-mobile");
    root.classList.toggle("moonNoField", /^#\/video/.test(path)); if (!/^#\/(home|details)/.test(path)) paint("");
    var on = !!id && !away && !root.classList.contains("layout-tv") && !!document.querySelector(".MuiAppBar-root") && (phone || wide.matches);
    root.classList.toggle("moonPhone", phone); root.classList.toggle("moonRailOn", on); if (on) { fill(id, phone); mark(); }
  }
  /* The names of the libraries in Jellyfin's own menu and page titles, for people who use Farsi */
  function translate() {
    if (farsi()) document.querySelectorAll(".MuiDrawer-paper .MuiListItemText-primary, .mainDrawer .navMenuOptionText, .pageTitle").forEach(function (e) {
      var x = e.firstChild; if (!x || x.nodeType !== 3 || e.childNodes.length > 1) return; var n = name(x.nodeValue); if (n !== x.nodeValue) x.nodeValue = n;
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    /* The title of the browser tab */
    function tab() { var n = farsi() ? name(document.title) : document.title; if (n !== document.title) document.title = n; }
    new MutationObserver(tab).observe(document.head, { childList: true, subtree: true, characterData: true }); tab();
    var soon; new MutationObserver(function () { if (!soon) soon = setTimeout(function () { soon = 0; translate(); }, 30); }).observe(document.body, { childList: true, subtree: true });
    field = document.createElement("div"); field.className = "moonField"; document.body.insertBefore(field, document.body.firstChild);
    rail = document.createElement("nav"); rail.className = "moonRail"; document.body.appendChild(rail);
    var asked; new MutationObserver(function () { if (!asked) asked = setTimeout(function () { asked = 0; update(); }, 60); }).observe(document.getElementById("reactRoot") || document.body, { childList: true, subtree: true }); update();
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ["lang"] });
  });
  addEventListener("hashchange", function () { setTimeout(update, 0); }); document.addEventListener("viewshow", function () { setTimeout(update, 0); }, true); wide.addEventListener("change", update);
})();
