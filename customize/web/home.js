/* The home page for every user, in the style of the TV apps of Plex: large pictures of new titles at the top, in its own colors. The suggestions are others every day. Loaded by nginx, not part of Jellyfin.
   All data comes from this Jellyfin with the account of the visitor, so everybody sees only the libraries they may see.
   The cards use Jellyfin's own card attributes: play, the menu of a long press and the player work as everywhere else.
   If nothing can be loaded, Jellyfin's own home page is shown instead. */
(function () {
  "use strict";
  var root = document.documentElement, names = window.moonNames, EVERY = 9000, big = matchMedia("(min-width: 900px) and (min-height: 520px) and (hover: hover) and (pointer: fine)"), KEEP = 300000, cache = {};
  root.classList.add("moonOn");

  var FA = { "Play": "پخش", "Resume": "ادامه پخش", "More info": "اطلاعات بیشتر", "Featured": "پیشنهاد ویژه", "Up Next": "ادامه تماشا", "Libraries": "کتابخانه‌ها", "New in {0}": "تازه‌های {0}", "Just released": "تازه منتشر شده",
    "Top 10 movies for today": "۱۰ فیلم برتر امروز", "Top 10 shows for today": "۱۰ سریال برتر امروز", "Because you watched {0}": "چون {0} را دیدید", "My favorites": "علاقه‌مندی‌های من", "Live TV": "تلویزیون زنده",
    "Something different today": "امروز یک چیز متفاوت", "New episodes": "قسمت‌های تازه", "Live": "زنده", "Watch": "تماشا", "Channel {0}": "کانال {0}", "{0} channels": "{0} کانال", "Search channels": "جستجوی کانال", "Recently watched": "آخرین تماشا", "Popular": "پربیننده", "All channels": "همه کانال‌ها", "Favorites": "علاقه‌مندی‌ها", "Persian": "فارسی", "Surprise me": "یک کانال تصادفی", "Add to favorites": "افزودن به علاقه‌مندی‌ها", "Remove from favorites": "حذف از علاقه‌مندی‌ها", "Guide": "برنامه‌ها", "Movies & series": "فیلم و سریال", "News": "خبر", "Music": "موسیقی", "Sports": "ورزش", "Kids": "کودک", "Documentary": "مستند", "Entertainment": "سرگرمی", "Culture": "فرهنگ", "General": "عمومی", "Previous": "قبلی", "Next": "بعدی", "Pause": "توقف", "Continue": "ادامه", "Show {0}": "نمایش {0}", "{0} min left": "{0} دقیقه مانده", "Season {0}": "فصل {0}", "Watched": "دیده شده",
    "Genres": "ژانرها", "Countries": "کشورها", "Loved by our users": "محبوب کاربران ما", "From {0}": "ساخت {0}", "{0} titles": "{0} عنوان", "1 title": "۱ عنوان", "All": "همه", "Movies": "فیلم‌ها", "Shows": "سریال‌ها", "Back to home": "بازگشت به خانه", "Newest first": "جدیدترین‌ها", "Highest rated": "بالاترین امتیاز", "Release year": "سال ساخت", "Order": "ترتیب", "Nothing here.": "چیزی نیست.", "Not available right now.": "در حال حاضر در دسترس نیست." };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  function t(s, x) { s = farsi() && FA[s] || s; return x === undefined ? s : s.replace("{0}", x); }
  function el(tag, name, text) { var e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
  function fresh(n) { n = names.library(n); return farsi() && /ها$/.test(n) ? n + "ی تازه" : farsi() && /های فارسی$/.test(n) ? n + " تازه" : t("New in {0}", n); }
  function titles(n) { return t(n === 1 ? "1 title" : "{0} titles", count(n)); }
  function icon(name) { var i = el("span", "material-icons " + name); i.setAttribute("aria-hidden", "true"); return i; }
  function api() { return window.ApiClient; }
  function get(path, query) { return api().getJSON(api().getUrl(path, query)); }
  function items(r) { return Array.isArray(r) ? r : r && r.Items || []; }
  function link(i) { return "#/details?id=" + i.Id + "&serverId=" + (i.ServerId || api().serverId()); }
  /* A few fixed sizes only, so that the server makes and keeps each picture once. */
  function picture(id, kind, tag, css) {
    var w = css * Math.min(devicePixelRatio || 1, 2), sizes = [240, 400, 640, 960, 1280, 1920], i = 0;
    while (i < sizes.length - 1 && sizes[i] < w) i++;
    return api().getUrl("Items/" + id + "/Images/" + kind, { maxWidth: sizes[i], quality: 92, tag: tag });
  }
  function img(src, eager) { var x = el("img"); x.alt = ""; x.decoding = "async"; if (!eager) x.loading = "lazy"; x.onerror = function () { x.remove(); }; x.src = src; return x; }
  function poster(i) {
    var tags = i.ImageTags || {};
    if (i.Type === "Episode" && i.SeriesPrimaryImageTag) return picture(i.SeriesId, "Primary", i.SeriesPrimaryImageTag, 200);
    return tags.Primary ? picture(i.Id, "Primary", tags.Primary, 200) : null;
  }
  function wide(i) {
    var tags = i.ImageTags || {}, back = i.BackdropImageTags || [], up = i.ParentBackdropImageTags || [];
    if (i.Type === "Episode" && tags.Primary) return picture(i.Id, "Primary", tags.Primary, 340);
    if (tags.Thumb) return picture(i.Id, "Thumb", tags.Thumb, 340);
    if (back.length) return picture(i.Id, "Backdrop/0", back[0], 340);
    if (up.length) return picture(i.ParentBackdropItemId, "Backdrop/0", up[0], 340);
    return tags.Primary ? picture(i.Id, "Primary", tags.Primary, 340) : null;
  }
  function mark(e, i) {
    var d = { id: i.Id, serverid: i.ServerId || api().serverId(), type: i.Type, mediatype: i.MediaType, isfolder: i.IsFolder ? "true" : "false", channelid: i.ChannelId, positionticks: i.UserData && i.UserData.PlaybackPositionTicks };
    for (var k in d) if (d[k] !== undefined && d[k] !== null) e.setAttribute("data-" + k, d[k]);
  }
  /* Jellyfin's own list element: it runs data-action and opens the menu. */
  function list(name) { var x = el("div"); x.innerHTML = '<div is="emby-itemscontainer"></div>'; x = x.firstChild; x.className = "itemsContainer " + name; return x; }

  function card(i, kind, place) {
    var a = el("a", "card moonCard itemAction"), p = el("span", "moonPicture"), u = i.UserData || {}, channel = i.Type === "TvChannel", ep = i.Type === "Episode";
    mark(a, i); a.href = link(i); a.setAttribute("aria-label", (ep && i.SeriesName ? i.SeriesName + ", " : "") + i.Name); a.setAttribute("data-action", channel ? "play" : kind === "wide" ? "resume" : "link");
    if (place) { var n = el("span", "moonRank", place); n.setAttribute("aria-hidden", "true"); a.appendChild(n); }
    var src = kind === "wide" ? wide(i) : poster(i), title = ep && i.SeriesName || i.Name, more;
    p.appendChild(el("span", "noArt", title)); if (src) { var x = img(src); x.onload = function () { p.firstChild.textContent = ""; }; p.appendChild(x); }
    if (u.PlayedPercentage > 0 && u.PlayedPercentage < 100) { var b = el("span", "bar"), f = el("i"); f.style.width = u.PlayedPercentage + "%"; b.appendChild(f); p.appendChild(b); }
    if (u.Played && !channel) { var s = el("span", "seen"); s.appendChild(icon("check")); s.setAttribute("aria-label", t("Watched")); s.setAttribute("role", "img"); p.appendChild(s); }
    else if (u.UnplayedItemCount) p.appendChild(el("span", "seen", u.UnplayedItemCount > 99 ? "99+" : u.UnplayedItemCount));
    a.appendChild(p); a.appendChild(el("span", "moonName", title));
    if (ep) more = "S" + i.ParentIndexNumber + " E" + i.IndexNumber + (kind === "wide" && i.Name ? " · " + i.Name : "");
    else if (u.PlaybackPositionTicks && i.RunTimeTicks) more = t("{0} min left", Math.max(1, Math.round((i.RunTimeTicks - u.PlaybackPositionTicks) / 6e8)));
    else more = i.more ? t("New episodes") : i.ProductionYear || "";
    if (more && !channel) { more = el("bdi", "moonMore", more); a.appendChild(more); }
    return a;
  }

  /* One row. load() gives the items; a row without items disappears. Rows further down load when they come near. */
  function row(home, name, title, load, options) {
    options = options || {};
    var r = el("section", "moonRow " + name), h = el("h2"), s = list("moonStrip"), label = el(options.href ? "a" : "span");
    r.hidden = true; label.textContent = title; h.appendChild(label); if (options.href) { label.href = options.href; label.appendChild(icon("chevron_right")); }
    r.appendChild(h); r.appendChild(s); home.appendChild(r);
    ["back", "next"].forEach(function (d) {
      var b = el("button", "moonArrow " + d); b.type = "button"; b.tabIndex = -1; b.title = t(d === "back" ? "Previous" : "Next"); b.setAttribute("aria-label", b.title); b.appendChild(icon(d === "back" ? "chevron_left" : "chevron_right"));
      b.onclick = function () { s.scrollBy({ left: s.clientWidth * .85 * (d === "back" ? -1 : 1) * (getComputedStyle(s).direction === "rtl" ? -1 : 1), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
      r.appendChild(b);
    });
    function arrows() { var at = Math.abs(s.scrollLeft); r.children[2].hidden = at < 8; r.children[3].hidden = at + s.clientWidth > s.scrollWidth - 8; }
    s.addEventListener("scroll", arrows, { passive: true }); r.addEventListener("mouseenter", arrows);
    r.fill = function () {
      return Promise.resolve().then(load).then(function (found) {
        var made = items(found).map(function (i, n) { return options.card ? options.card(i) : card(i, /wide/.test(name) ? "wide" : "", options.rank && n + 1); });
        s.textContent = ""; made.forEach(function (c) { s.appendChild(c); }); r.hidden = !made.length; if (made.length) arrows(); return made.length;
      }).catch(function (e) { console.warn("home:", title, e); r.hidden = true; return 0; });
    };
    return r;
  }

  function count(n) { return new Intl.NumberFormat(farsi() ? "fa" : "en").format(n); }
  function own(path) { var k = api().getCurrentUserId() + path, c = cache[k]; if (c && Date.now() - c.at < KEEP) return c.answer; var p = names.ask(path); cache[k] = { at: Date.now(), answer: p }; p.catch(function () { delete cache[k]; }); return p; }
  /* Titles by their ids, in the same order */
  function byId(ids) {
    if (!ids.length) return Promise.resolve([]);
    return get("Items", { userId: api().getCurrentUserId(), ids: ids.join(","), enableImageTypes: "Primary,Backdrop,Thumb", imageTypeLimit: 1, enableTotalRecordCount: false }).then(function (r) { var m = {}; items(r).forEach(function (i) { m[i.Id] = i; }); return ids.map(function (x) { return m[x]; }).filter(Boolean); });
  }
  /* A tile of a genre or a country: a picture of one of its titles, the flag, the name and the number of titles */
  function tile(kind, g) {
    var a = el("a", "moonCard"), p = el("span", "moonPicture"), l = el("span", "moonLabel"), b = el("b"); a.href = names.link(kind, g.name);
    if (g.item) p.appendChild(img(picture(g.item, "Backdrop/0", g.art, 270)));
    if (kind === "country") l.appendChild(names.flag(g.name)); b.textContent = kind === "country" ? names.country(g.name) : names.genre(g.name); l.appendChild(b); l.appendChild(el("span", "", titles(g.count))); p.appendChild(l); a.appendChild(p); return a;
  }

  function length(i) { var m = Math.round(i.RunTimeTicks / 6e8); return farsi() ? m + " دقیقه" : m >= 60 ? Math.floor(m / 60) + "h " + m % 60 + "m" : m + "m"; }
  function badge(kind, sign, value, name) { var b = el("span", "score " + kind), x = el("i", "", sign); x.setAttribute("aria-hidden", "true"); b.title = name; b.appendChild(x); b.appendChild(el("span", "moonHidden", name + " ")); b.appendChild(document.createTextNode(value)); return b; }
  function facts(i, r, more) {
    var o = [i.Type === "Episode" ? "S" + i.ParentIndexNumber + " · E" + i.IndexNumber : i.ProductionYear, i.Type !== "Series" && i.RunTimeTicks && length(i), (more && more.genres || i.Genres || []).slice(0, 2).map(names.genre).join(farsi() ? "، " : ", ")];
    if (i.OfficialRating) o.push(el("span", "cert", i.OfficialRating));
    if (more && more.countries.length) { var c = el("span"); c.appendChild(names.flag(more.countries[0])); c.appendChild(document.createTextNode(" " + names.country(more.countries[0]))); o.push(c); }
    if (r && r.imdb) o.push(badge("imdb", "IMDb", r.imdb.toFixed(1), "IMDb")); else if (i.CommunityRating) o.push(badge("star", "★", i.CommunityRating.toFixed(1), "TMDB"));
    if (r && r.tomatoes !== null && r.tomatoes !== undefined) o.push(badge("tomato", "🍅", r.tomatoes + "%", "Rotten Tomatoes"));
    var p = el("p", "moonFacts"); o.filter(Boolean).forEach(function (x, n) { if (n) p.appendChild(document.createTextNode(" ")); var b = el("bdi"); b.append(x); p.appendChild(b); }); return p;
  }
  function backdrop(i) { var own = (i.BackdropImageTags || [])[0], up = (i.ParentBackdropImageTags || [])[0]; return own ? [i.Id, own] : up ? [i.ParentBackdropItemId, up] : null; }
  function full(id) { return kept(api().getCurrentUserId(), "Items/" + id, { userId: api().getCurrentUserId() }); }
  /* One title in the large part at the top */
  function slide(i) {
    var s = el("div", "moonSlide"), a = el("div", "moonAbout"), tags = i.ImageTags || {}, h = el("h2"), b = el("div", "moonButtons"), live = i.Type === "TvChannel", ep = i.Type === "Episode", name = ep && i.SeriesName || i.Name;
    var logo = live ? tags.Primary && [i.Id, "Primary", tags.Primary] : tags.Logo ? [i.Id, "Logo", tags.Logo] : i.ParentLogoImageTag ? [i.ParentLogoItemId, "Logo", i.ParentLogoImageTag] : null;
    mark(s, i); s.item = i;
    if (logo) { var l = img(picture(logo[0], logo[1], logo[2], 380), true); l.className = "moonLogo"; l.alt = name; l.onerror = function () { h.textContent = name; }; h.appendChild(l); } else h.textContent = name;
    a.appendChild(h); if (ep) a.appendChild(el("p", "moonSub", i.Name)); if (live) { var p = el("p", "moonFacts"); p.appendChild(el("span", "moonLive", t("Live"))); p.appendChild(el("bdi", "", i.Name)); p.appendChild(el("bdi", "", t("Channel {0}", i.Number || i.ChannelNumber || ""))); a.appendChild(p); } else { var about = facts(i); if (i.more) about.insertBefore(el("span", "more", t("New episodes")), about.firstChild); a.appendChild(about); }
    if (i.Overview) { var o = el("p", "moonText", i.Overview); o.dir = "auto"; a.appendChild(o); }
    var cast = (i.People || []).filter(function (x) { return x.Type === "Actor"; }).slice(0, 4).map(function (x) { return "\u2068" + x.Name + "\u2069"; }).join(farsi() ? "، " : ", "), who = el("p", "moonCast", cast); a.appendChild(who);
    var play = el("button", "moonButton play itemAction"); play.type = "button"; play.setAttribute("data-action", live ? "play" : "resume"); play.appendChild(icon("play_arrow")); play.appendChild(document.createTextNode(t(live ? "Watch" : i.UserData && i.UserData.PlaybackPositionTicks ? "Resume" : "Play"))); b.appendChild(play);
    if (!live) { var info = el("a", "moonButton", t("More info")); info.href = link(i); b.appendChild(info); }
    a.appendChild(b); s.appendChild(a); return s;
  }
  function art(s) {
    var i = s.item, b = backdrop(i), tag = (i.ImageTags || {}).Primary;
    if (b && !s.art) { s.art = true; s.insertBefore(img(picture(b[0], "Backdrop/0", b[1], Math.max(innerWidth * .75, innerHeight * 1.2)), true), s.firstChild); }
    return b ? picture(b[0], "Backdrop/0", b[1], 100) : tag ? picture(i.Id, "Primary", tag, 100) : "";
  }
  function hero(home, found) {
    var box = list("moonHero"), dots = el("div", "moonDots"), slides = found.map(slide), at = -1, timer, still = matchMedia("(prefers-reduced-motion: reduce)").matches, stop = still, hold = false;
    box.setAttribute("role", "region"); box.setAttribute("aria-label", t("Featured"));
    slides.forEach(function (s, n) { box.appendChild(s); var d = el("button"); d.type = "button"; d.setAttribute("aria-label", t("Show {0}", found[n].Name)); d.appendChild(el("i")); d.onclick = function () { show(n); }; dots.appendChild(d); });
    function on(s) {
      [].forEach.call(box.children, function (x) { if (x.item) x.classList.toggle("on", x === s); }); box.now = s.item.Id;
      var src = art(s); home.paint = function () { window.moonLook.paint(src); }; if (current() && !home.browsing) home.paint();
    }
    function show(n) {
      at = (n + slides.length) % slides.length; on(slides[at]);
      slides.forEach(function (s, k) { dots.children[k].setAttribute("aria-current", k === at); });
      clearTimeout(timer); timer = setTimeout(tick, EVERY);
    }
    function tick() {
      if (!box.isConnected) return;
      if (stop || hold || document.hidden || !box.offsetWidth || scrollY > box.offsetHeight / 2) { timer = setTimeout(tick, 2000); return; }
      art(slides[(at + 1) % slides.length]); show(at + 1);
    }
    if (slides.length > 1) {
      var p = el("button"); p.type = "button"; var draw = function () { p.textContent = ""; p.appendChild(icon(stop ? "play_arrow" : "pause")); p.setAttribute("aria-label", t(stop ? "Continue" : "Pause")); };
      p.onclick = function () { stop = !stop; draw(); }; draw(); dots.appendChild(p); box.appendChild(dots);
      box.addEventListener("focusin", function (e) { hold = e.target.matches(":focus-visible"); }); box.addEventListener("focusout", function () { hold = false; });
      var x = null; box.addEventListener("touchstart", function (e) { x = e.touches[0].clientX; }, { passive: true });
      box.addEventListener("touchend", function (e) { var d = e.changedTouches[0].clientX - x; if (x !== null && Math.abs(d) > 60) show(at + (d < 0 ? 1 : -1) * (getComputedStyle(box).direction === "rtl" ? -1 : 1)); x = null; });
    }
    /* On a TV the down key goes from the large picture to the first row */
    box.addEventListener("keydown", function (e) {
      if (e.key !== "ArrowDown" || !root.classList.contains("layout-tv") || !e.target.closest(".moonSlide")) return; var c = home.querySelector(".moonRow:not([hidden]) .moonCard"); if (!c) return;
      e.preventDefault(); e.stopPropagation(); c.focus({ preventScroll: true }); c.scrollIntoView({ block: "center", behavior: "smooth" });
    }, true);
    home.insertBefore(box, home.firstChild); home.hero = box; if (slides.length) show(0); rated(box, found);
    found.forEach(function (i, n) { full(i.Id).then(function (f) { slides[n].querySelector(".moonCast").textContent = (f.People || []).filter(function (x) { return x.Type === "Actor"; }).slice(0, 4).map(function (x) { return "\u2068" + x.Name + "\u2069"; }).join(farsi() ? "، " : ", "); }).catch(function () {}); });
  }

  /* Ratings, clean genres and countries from our own server, see customize/comments.py and customize/browse.py */
  function rated(box, found) {
    var ids = found.map(function (i) { return (i.ProviderIds || {}).Imdb; }), none = function () { return {}; };
    Promise.all([own("ratings?ids=" + ids.filter(Boolean).join(",")).catch(none), own("browse?items=" + found.map(function (i) { return i.Id; }).join(",")).catch(none)]).then(function (r) {
      box.querySelectorAll(".moonFacts").forEach(function (p, n) { p.replaceWith(facts(found[n], r[0][ids[n]], r[1][found[n].Id])); });
    });
  }
  /* Every day other titles. The day is the seed, so the page stays the same until midnight. A list is used up before a title comes back. */
  function day() { var d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5); }
  function shuffle(a, seed) {
    var next = function () { seed = seed + 0x6D2B79F5 | 0; var x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(next() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a;
  }
  function daily(l, n, salt) {
    if (l.length <= n) return shuffle(l, day() * 31 + salt);
    var turns = Math.floor(l.length / n), turn = Math.floor(day() / turns), at = day() % turns * n; return shuffle(l, turn * 97 + salt).slice(at, at + n);
  }
  window.moonDaily = daily;
  /* The answer is kept for five minutes, so that going back to the home page is immediate. */
  function kept(user, path, query) {
    var k = user + path + JSON.stringify(query), c = cache[k];
    if (c && Date.now() - c.at < KEEP) return c.answer;
    var p = get(path, query); cache[k] = { at: Date.now(), answer: p }; p.catch(function () { delete cache[k]; }); return p;
  }

  /* On wide screens the large title stays at the top and only the rows move, as in the TV apps of Plex */
  function fit(home) {
    home.classList.toggle("wideTop", !!home.hero && (big.matches || root.classList.contains("layout-tv")));
    if (home.offsetWidth) { home.style.marginTop = "0"; home.style.marginTop = -Math.max(0, home.getBoundingClientRect().top + scrollY) + "px"; }
  }
  big.addEventListener("change", function () { document.querySelectorAll(".moonHome").forEach(function (h) { fit(h); }); });

  /* The channels, with their kinds from customize/browse.py. Without it there are only the names. */
  var LIVE = "#/home?moon=live.all";
  function channels() {
    var user = api().getCurrentUserId();
    return Promise.all([get("LiveTv/Channels", { userId: user, addCurrentProgram: false, enableTotalRecordCount: false, limit: 1000 }), names.ask("browse?live=1").catch(function () { return { channels: [], popular: [], recent: [] }; })]).then(function (r) {
      var all = items(r[0]), about = {}, id = {}; r[1].channels.forEach(function (c) { about[c.number + " " + c.name] = c; }); all.forEach(function (i) { id[i.Id] = i; i.about = about[(i.Number || i.ChannelNumber) + " " + i.Name] || { kinds: [] }; });
      function pick(l) { return l.map(function (x) { return id[x]; }).filter(Boolean); } return { all: all, popular: pick(r[1].popular), recent: pick(r[1].recent) };
    });
  }
  function live(home, s) {
    var stage = list("moonStage"), tabs = el("div", "moonTabs"), find = el("input", "moonFind"), body = el("div"), data, kind = "all", shown;
    find.type = "search"; find.placeholder = t("Search channels"); find.setAttribute("aria-label", t("Search channels")); find.addEventListener("keydown", function (e) { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); });
    tabs.setAttribute("role", "group"); tabs.setAttribute("aria-label", t("All channels")); var bar = el("div", "moonLiveBar"); bar.appendChild(tabs); bar.appendChild(find); s.classList.add("moonLiveTv"); s.appendChild(stage); s.appendChild(bar); s.appendChild(body);
    function heart(i, b) {
      var on = !!(i.UserData && i.UserData.IsFavorite); b.setAttribute("aria-pressed", on); b.querySelector(".material-icons").className = "material-icons " + (on ? "favorite" : "favorite_border"); b.title = t(on ? "Remove from favorites" : "Add to favorites"); b.setAttribute("aria-label", b.title + ": " + i.Name);
    }
    function love(i) { var on = !(i.UserData && i.UserData.IsFavorite); i.UserData = i.UserData || {}; api().updateFavoriteStatus(api().getCurrentUserId(), i.Id, on).then(function () { i.UserData.IsFavorite = on; s.querySelectorAll(".heart").forEach(function (b) { if (b.item === i) heart(i, b); }); if (kind === "love") draw(); }).catch(function () {}); }
    function loveButton(i, name) { var b = el("button", name + " heart"); b.type = "button"; b.item = i; b.appendChild(icon("favorite")); b.onclick = function (e) { e.preventDefault(); e.stopPropagation(); love(i); }; heart(i, b); return b; }
    function show(i) {
      if (!i || shown === i) return; shown = i; var tag = (i.ImageTags || {}).Primary, a = el("div", "about"), p = el("p", "moonFacts"), b = el("div", "moonButtons"), play = el("button", "moonButton play itemAction"), other = el("button", "moonButton", t("Surprise me")), pic = el("div", "screen");
      stage.textContent = ""; mark(stage, i); p.appendChild(el("span", "moonLive", t("Live"))); p.appendChild(el("bdi", "", t("Channel {0}", i.Number || i.ChannelNumber || ""))); if (i.about.kinds.length) p.appendChild(el("bdi", "", i.about.kinds.map(function (k) { return t(k); }).join(farsi() ? "، " : ", "))); if (i.about.country) { var f = el("bdi"); f.appendChild(names.flag(i.about.country)); f.appendChild(document.createTextNode(" " + names.country(i.about.country))); p.appendChild(f); }
      var h = el("h1", "", i.Name); h.dir = "auto"; play.type = other.type = "button"; play.setAttribute("data-action", "play"); play.appendChild(icon("play_arrow")); play.appendChild(document.createTextNode(t("Watch"))); other.insertBefore(icon("shuffle"), other.firstChild); other.onclick = function () { show(data.all[Math.floor(Math.random() * data.all.length)]); stage.querySelector(".play").focus({ preventScroll: true }); };
      b.appendChild(play); b.appendChild(loveButton(i, "moonButton")); b.appendChild(other); a.appendChild(p); a.appendChild(h); a.appendChild(b); stage.appendChild(a);
      if (tag) { pic.appendChild(img(picture(i.Id, "Primary", tag, 400), true)); } else pic.appendChild(el("b", "", i.Name)); stage.appendChild(pic); window.moonLook.paint(tag ? picture(i.Id, "Primary", tag, 100) : "");
    }
    function tileOf(i) { var w = el("div", "moonChannel"), c = card(i, "", 0); w.appendChild(c); w.appendChild(loveButton(i, "")); return w; }
    function part(name, l, strip) { if (!l.length) return; var x = el("section", "moonPart"), g = list(strip ? "moonStrip" : "moonLiveGrid"); if (name) x.appendChild(el("h2", "", name)); l.forEach(function (i) { g.appendChild(tileOf(i)); }); x.appendChild(g); body.appendChild(x); }
    var tests = { all: function () { return true; }, love: function (i) { return i.UserData && i.UserData.IsFavorite; }, fa: function (i) { return i.about.group === "fa"; } };
    function spoken(l) { try { return new Intl.DisplayNames([farsi() ? "fa" : "en"], { type: "language" }).of(l); } catch (e) { return l.toUpperCase(); } }
    function fits(i) { return kind.indexOf("lang:") === 0 ? i.about.lang === kind.slice(5) : tests[kind] ? tests[kind](i) : i.about.kinds.indexOf(kind) >= 0; }
    function draw() {
      var q = find.value.trim().toLowerCase(), l = data.all.filter(function (i) { return q ? (i.Name + " " + (i.Number || "")).toLowerCase().indexOf(q) >= 0 : fits(i); }); body.textContent = "";
      if (!q && kind === "all") { part(t("Popular"), data.popular.slice(0, 20), true); part(t("Recently watched"), data.recent.slice(0, 12), true); }
      part(!q && kind === "all" ? t("All channels") : t("{0} channels", count(l.length)), l); if (!l.length) body.appendChild(el("p", "moonNote", t("Nothing here.")));
    }
    find.oninput = function () { draw(); };
    channels().then(function (d) {
      if (!s.isConnected) return; data = d; var n = {}; d.all.forEach(function (i) { i.about.kinds.forEach(function (k) { n[k] = (n[k] || 0) + 1; }); });
      var l = [["all", t("All")], ["love", t("Favorites")]]; if (d.all.some(tests.fa)) l.push(["fa", t("Persian")]);
      var said = {}; d.all.forEach(function (i) { var x = i.about.lang; if (x && x !== "fa") said[x] = (said[x] || 0) + 1; }); Object.keys(said).filter(function (k) { return said[k] > 1; }).sort(function (a, b) { return said[b] - said[a]; }).slice(0, 10).forEach(function (k) { l.push(["lang:" + k, spoken(k)]); }); Object.keys(n).filter(function (k) { return n[k] > 1; }).sort(function (a, b) { return n[b] - n[a]; }).slice(0, 10).forEach(function (k) { l.push([k, t(k)]); });
      l.forEach(function (x) { var b = el("button", "", x[1]); b.type = "button"; b.setAttribute("aria-pressed", x[0] === kind); b.onclick = function () { kind = x[0]; find.value = ""; [].forEach.call(tabs.children, function (y) { y.setAttribute("aria-pressed", y === b); }); draw(); }; tabs.appendChild(b); });
      if (!d.all.length) { bar.remove(); body.appendChild(el("p", "moonNote", t("Nothing here."))); return; } show(d.popular[0] || d.all[0]); draw();
      if (root.classList.contains("layout-tv")) setTimeout(function () { var w = stage.querySelector(".play"); if (w && location.hash.indexOf("moon=live") > 0) w.focus({ preventScroll: true }); }, 700);   /* the remote starts at Watch, not at the search */
    }).catch(function (e) { console.warn("live tv:", e); location.replace("#/livetv?tab=2"); });
  }

  function build(tab) {
    var user = api().getCurrentUserId(), home = el("div", "moonHome"), soon = [];
    if (tab.querySelector(".moonHome")) return;
    home.user = user; tab.insertBefore(home, tab.firstChild);
    var base = { userId: user, recursive: true, enableTotalRecordCount: false, enableImageTypes: "Primary,Backdrop,Thumb,Logo", imageTypeLimit: 1 };
    function find(q) { return kept(user, "Items", Object.assign({}, base, q)); }
    function later(r) { soon.push(r); return r; }
    function upNext() {
      return Promise.all([get("UserItems/Resume", { userId: user, mediaTypes: "Video", limit: 12, enableTotalRecordCount: false }), get("Shows/NextUp", { userId: user, limit: 20, enableResumable: false, enableTotalRecordCount: false })]).then(function (r) {
        var seen = {}; return items(r[0]).concat(items(r[1])).filter(function (i) { var k = i.SeriesId || i.Id; return !seen[k] && (seen[k] = true); });
      });
    }
    var rows = el("div", "moonRows"); home.appendChild(rows); home.day = day(); fit(home);
    function top(kind) { return find({ includeItemTypes: kind, sortBy: "CommunityRating", sortOrder: "Descending", imageTypes: "Backdrop", limit: kind === "Movie" ? 120 : 60 }).then(items); }
    function newest(q) { return find(Object.assign({ sortBy: "DateCreated", sortOrder: "Descending", imageTypes: "Backdrop", limit: 60, fields: "DateCreated" }, q)).then(items); }
    /* When a show came in and when it was last on TV, from its newest episodes. The date of the show itself is the one of its folder, and that is new again when a disk was copied or a library was made again. */
    var shows = {};
    function born(i) { return i.Type === "Series" ? (shows[i.Id] || {}).added || 0 : Date.parse(i.DateCreated) || 0; }
    function newShows() {
      return find({ includeItemTypes: "Episode", sortBy: "DateCreated", sortOrder: "Descending", limit: 400, fields: "DateCreated", enableImages: false, enableUserData: false }).then(items).then(function (l) {
        l.forEach(function (e) { if (!e.SeriesId) return; var s = shows[e.SeriesId] = shows[e.SeriesId] || { added: 0, aired: 0 }; s.added = Math.max(s.added, Date.parse(e.DateCreated) || 0); s.aired = Math.max(s.aired, Date.parse(e.PremiereDate) || 0); });
        var want = Object.keys(shows).sort(function (a, b) { return shows[b].added - shows[a].added; }).slice(0, 60); return want.length ? newest({ includeItemTypes: "Series", ids: want.join(",") }) : [];
      });
    }
    /* When a title came out. For a show, its newest episode. */
    function out(i) { return Math.max(Date.parse(i.PremiereDate) || 0, (i.Type === "Series" && shows[i.Id] || {}).aired || 0) || (i.ProductionYear ? Date.UTC(i.ProductionYear, 11, 31) : 0); }
    /* The large pictures: only titles that were added in the last month and came out in the last year, other ones every day. In a quiet month it looks back two or three months, then also at older titles, and last of all at the newest ones there are. */
    function added(movies, series) {
      var DAY = 864e5, all = movies.concat(series).sort(function (a, b) { return born(b) - born(a); }), l = [];
      [[31, 1], [62, 1], [93, 1], [31, 0], [62, 0], [93, 0]].some(function (x) { l = all.filter(function (i) { return Date.now() - born(i) < x[0] * DAY && (!x[1] || Date.now() - out(i) < 365 * DAY); }); return l.length >= 8; });
      if (!l.length) l = all.slice(0, 8);
      movies = l.filter(function (i) { return i.Type !== "Series"; }); series = l.filter(function (i) { return i.Type === "Series"; });
      var m = daily(movies, Math.max(4, 8 - series.length), 1), s = daily(series, Math.max(4, 8 - movies.length), 2), r = [];
      for (var n = 0; n < 8; n++) r.push(m[n], s[n]); return r.filter(Boolean).slice(0, 8);
    }
    function ids(l) { return l.map(function (i) { return i.Id; }); }
    Promise.all([kept(user, "UserViews", { userId: user }), newest({ includeItemTypes: "Movie" }), newShows()]).then(function (r) {
      var want = added(r[1], r[2]).map(function (i) { return i.Id; });
      return (want.length ? get("Items", { userId: user, ids: want.join(","), fields: "Overview,Genres,ProviderIds", enableImageTypes: "Primary,Backdrop,Logo", imageTypeLimit: 1, enableTotalRecordCount: false }) : Promise.resolve([])).then(function (x) { return [r[0], want.map(function (id) { return items(x).filter(function (i) { return i.Id === id; })[0]; }).filter(Boolean).map(function (i) { i.more = i.Type === "Series" && Date.now() - Date.parse(i.PremiereDate) > 31536e6 && Date.now() - (shows[i.Id] || {}).aired < 31536e6; return i; })]; });
    }).then(function (r) {
      var views = items(r[0]), top10 = r[1];
      if (!home.isConnected) return;
      if (!views.length) throw new Error("no libraries");
      if (top10.length) hero(home, top10); else home.classList.add("noHero");
      fit(home); root.classList.toggle("moonTop", !!top10.length && !home.browsing); scrolled();
      function url(v) { return v.CollectionType === "livetv" ? LIVE : v.CollectionType === "movies" ? "#/movies?topParentId=" + v.Id + "&collectionType=movies" : v.CollectionType === "tvshows" ? "#/tv?topParentId=" + v.Id + "&collectionType=tvshows" : "#/list?parentId=" + v.Id + "&serverId=" + v.ServerId; }
      var media = views.filter(function (v) { return v.CollectionType === "movies" || v.CollectionType === "tvshows" || v.CollectionType === "homevideos" || !v.CollectionType; });
      var live = views.filter(function (v) { return v.CollectionType === "livetv"; })[0];
      /* The newest first, and titles that came out in the last year before older ones. */
      media.forEach(function (v, n) { later(row(rows, "", fresh(v.Name), function () {
        return kept(user, "Items/Latest", { userId: user, parentId: v.Id, limit: 60, imageTypeLimit: 1, enableImageTypes: "Primary", fields: "DateCreated" }).then(items).then(function (l) {
          var seen = {}, last = l.filter(function (i) { var k = i.SeriesId || i.Id; return Date.now() - Math.max(out(i), (shows[k] || {}).aired || 0) < 31536e6 && !seen[k] && (seen[k] = true); }).slice(0, 24);
          /* For a show with one new season or episode Jellyfin gives only that part. The card is always the show. */
          var part = last.filter(function (i) { return i.SeriesId; }).map(function (i) { return i.SeriesId; });
          return (part.length ? find({ includeItemTypes: "Series", ids: part.join(",") }) : Promise.resolve([])).then(items).then(function (x) {
            return last.map(function (i) { var s = i.SeriesId ? x.filter(function (y) { return y.Id === i.SeriesId; })[0] : i; if (s && s.Type === "Series") s.more = Date.now() - Date.parse(s.PremiereDate) > 31536e6; return s; }).filter(Boolean);
          }).then(function (l) {
            /* A row is never nearly empty: after the new titles come the next newest ones of the library. */
            if (l.length >= 12) return l;
            return find({ parentId: v.Id, includeItemTypes: "Movie,Series,Video", sortBy: "PremiereDate,ProductionYear", sortOrder: "Descending", maxPremiereDate: new Date(Math.floor(Date.now() / 864e5) * 864e5).toISOString(), limit: 24 }).then(items).then(function (x) {
              return l.concat(x.filter(function (i) { return !l.some(function (y) { return y.Id === i.Id; }); })).slice(0, 12);
            });
          });
        }); }, { href: url(v) })); });
      later(home.next = row(rows, "wide", t("Up Next"), upNext));
      /* The channels that people watch most. The list of all channels has the same order. */
      if (live) later(row(rows, "channels", t("Live TV"), function () { return channels().then(function (c) { return c.popular.concat(c.all).filter(function (i, n, l) { return l.indexOf(i) === n; }).slice(0, 24); }); }, { href: LIVE }));
      function best(kind, salt) { return function () { return top(kind).then(function (l) { return daily(l, 10, salt).sort(function (a, b) { return (b.CommunityRating || 0) - (a.CommunityRating || 0); }); }); }; }
      var because;
      var more = [
        function () { return row(rows, "", t("Just released"), function () { return find({ includeItemTypes: "Movie", sortBy: "PremiereDate", sortOrder: "Descending", maxPremiereDate: new Date(Math.floor(Date.now() / 864e5) * 864e5).toISOString(), limit: 80 }).then(items).then(function (l) { return daily(l, 20, 40).sort(function (a, b) { return l.indexOf(a) - l.indexOf(b); }); }); }); },
        function () { return row(rows, "top", t("Top 10 movies for today"), best("Movie", 41), { rank: true }); },
        function () { return because = row(rows, "", "", function () {
          return get("Items", Object.assign({}, base, { includeItemTypes: "Movie,Episode", filters: "IsPlayed", sortBy: "DatePlayed", sortOrder: "Descending", limit: 60 })).then(items).then(function (l) {
            var seen = {}, last = l.filter(function (i) { var k = i.SeriesId || i.Id; return !seen[k] && (seen[k] = true); }).slice(0, 10); if (!last.length) return [];
            last = last[day() % last.length]; because.querySelector("h2 span").textContent = t("Because you watched {0}", last.SeriesName || last.Name);
            return kept(user, "Items/" + (last.SeriesId || last.Id) + "/Similar", { userId: user, limit: 60 }).then(items).then(function (x) { return daily(x, 20, 42); });
          });
        }); },
        function () { return row(rows, "top", t("Top 10 shows for today"), best("Series", 43), { rank: true }); },
        function () { return row(rows, "", t("Loved by our users"), function () { return names.ask("browse?liked=1").then(function (r) { return r.ids.length < 10 ? [] : byId(daily(r.ids, 20, 44)); }); }); },
        function () { return row(rows, "", t("My favorites"), function () { return get("Items", Object.assign({}, base, { includeItemTypes: "Movie,Series", filters: "IsFavorite", sortBy: "SortName", limit: 200 })).then(items).then(function (l) { return daily(l, 30, 45); }); }); },
        function () { return row(rows, "wide", t("Something different today"), function () { return find({ includeItemTypes: "Movie", filters: "IsUnplayed", sortBy: "SortName", imageTypes: "Backdrop", limit: 1000 }).then(items).then(function (l) { return daily(l, 20, 46); }); }); }
      ];
      daily(more, more.length, 47).forEach(function (make) { later(make()); });
      if (!root.classList.contains("moonRailOn") || root.classList.contains("moonPhone")) later(row(rows, "tiles", t("Libraries"), function () { return views; }, { card: function (v) {
        var a = el("a", "moonCard"), p = el("span", "moonPicture"), tag = (v.ImageTags || {}).Primary; a.href = url(v);
        if (tag) p.appendChild(img(picture(v.Id, "Primary", tag, 270))); else p.appendChild(el("span", "noArt", names.library(v.Name))); a.appendChild(p); a.appendChild(el("span", "moonName", names.library(v.Name))); return a; } }));
      later(row(rows, "tiles", t("Genres"), function () { return own("browse").then(function (b) { return daily(b.genres, 100, 48); }); }, { card: function (g) { return tile("genre", g); } }));
      later(row(rows, "tiles", t("Countries"), function () { return own("browse").then(function (b) { return b.countries.slice().sort(function (x, y) { return y.count - x.count; }); }); }, { card: function (g) { return tile("country", g); } }));
      later(row(rows, "", "", function () {   /* Not a row itself: chooses the genres and countries of today for the rows below */
        return own("browse").then(function (b) {
          var big = function (l, n, salt) { return daily(l.filter(function (g) { return g.count >= 8; }), n, salt); };
          var g = big(b.genres, 4, 50).map(function (x) { return ["genre", x.name, names.genre(x.name)]; }), c = big(b.countries.slice(1), 2, 51).map(function (x) { return ["country", x.name, t("From {0}", names.country(x.name))]; });
          [g[0], c[0], g[1], g[2], c[1], g[3]].filter(Boolean).forEach(function (x) { watch(row(rows, "", x[2], function () { return names.ask("browse?sort=daily&" + x[0] + "=" + encodeURIComponent(x[1])).then(function (r) { return byId(r.ids.slice(0, 20)); }); }, { href: names.link(x[0], x[1]) })); }); return [];
        });
      }));
      soon.forEach(watch);
    }).catch(function (e) { console.warn("home page: Jellyfin's own page is used", e); home.remove(); root.classList.remove("moonOn", "moonTop"); window.moonLook.paint(""); });

    /* A hidden row has no place on the page, so rows are loaded in order, a few at a time, while the end of the page is near. */
    var queue = [], busy = 0;
    function watch(r) { queue.push(r); pump(); }
    function near() { return home.offsetWidth && !home.browsing && home.getBoundingClientRect().bottom < innerHeight * 2.5; }
    function pump() { while (queue.length && busy < 3 && near()) { busy++; queue.shift().fill().then(function () { busy--; pump(); }); } }
    home.pump = pump;
  }

  /* All titles of one genre or country, on the address #/home?moon=country.KR */
  function asked() { var m = /^#\/home\?(?:.*&)?moon=(genre|country|live)\.([^&]+)/.exec(location.hash); try { return m && [m[1], decodeURIComponent(m[2])]; } catch (e) { return null; } }
  function browse(home) {
    var want = asked(), key = want ? want.join(".") : "", old = home.querySelector(".moonBrowse");
    if ((home.browsing || "") === key) return;
    if (!home.browsing) { home.place = scrollY; }
    home.browsing = key; if (old) old.remove(); home.classList.toggle("browsing", !!want);
    fit(home); if (!want) { if (home.paint) home.paint(); requestAnimationFrame(function () { scrollTo(0, home.place || 0); home.pump(); }); return; }
    function under(s) { scrollTo(0, 0); var head = [].filter.call(document.querySelectorAll(".MuiAppBar-root, .skinHeader"), function (x) { return x.offsetHeight; }).reduce(function (n, x) { return Math.max(n, x.getBoundingClientRect().bottom); }, 0); s.style.paddingTop = Math.max(0, head - s.getBoundingClientRect().top) + 20 + "px"; }
    if (want[0] === "live") { var tv = el("section", "moonBrowse"); tv.more = function () {}; home.appendChild(tv); under(tv); live(home, tv); return; }
    window.moonLook.paint(""); var s = el("section", "moonBrowse"), h = el("h1"), many = el("p", "moonMore"), bar = el("div", "moonBar"), grid = list("moonGrid"), note = el("p", "moonNote"), back = el("a", "moonBackLink", t("Back to home")), kind = "", sort = "", start = 0, total = 1, busy = false, turn = 0;
    back.href = "#/home"; back.insertBefore(icon("arrow_back"), back.firstChild); note.setAttribute("role", "status");
    if (want[0] === "country") { h.appendChild(names.flag(want[1])); h.appendChild(document.createTextNode(" " + names.country(want[1]))); } else h.textContent = names.genre(want[1]);
    var kinds = el("div", "moonKinds"); [["", "All"], ["Movie", "Movies"], ["Series", "Shows"]].forEach(function (x) { var b = el("button", "", t(x[1])); b.type = "button"; b.setAttribute("aria-pressed", x[0] === ""); b.onclick = function () { kind = x[0]; [].forEach.call(kinds.children, function (y) { y.setAttribute("aria-pressed", y === b); }); again(); }; kinds.appendChild(b); });
    var order = el("select"); order.setAttribute("aria-label", t("Order")); [["", "Newest first"], ["rating", "Highest rated"], ["year", "Release year"]].forEach(function (x) { var o = el("option", "", t(x[1])); o.value = x[0]; order.appendChild(o); }); order.onchange = function () { sort = order.value; again(); };
    bar.appendChild(kinds); bar.appendChild(order); [back, h, many, bar, grid, note].forEach(function (x) { s.appendChild(x); });
    function again() { turn++; start = 0; total = 1; busy = false; grid.textContent = ""; note.textContent = ""; more(); }
    function more() {
      if (busy || start >= total || !s.isConnected || !s.offsetWidth || s.getBoundingClientRect().bottom > innerHeight * 2.5) return;
      busy = true; var now = turn;
      own("browse?" + want[0] + "=" + encodeURIComponent(want[1]) + "&kind=" + kind + "&sort=" + sort + "&start=" + start).then(function (r) { return byId(r.ids).then(function (l) { if (now !== turn) return; total = r.total; start += 40; many.textContent = titles(total); l.forEach(function (i) { grid.appendChild(card(i, "")); }); if (!total) note.textContent = t("Nothing here."); busy = false; more(); }); }).catch(function (e) { console.warn("browse:", e); if (now === turn) { note.textContent = t("Not available right now."); start = total; busy = false; } });
    }
    s.more = more; home.appendChild(s); under(s); again();
  }

  function current() { var tab = document.querySelector(".page:not(.hide) #homeTab"); return tab && tab.offsetWidth ? tab : null; }
  function scrolled() { root.classList.toggle("moonScrolled", scrollY > 60); }
  function update() {
    var tab = current(), home = tab && tab.querySelector(".moonHome");
    if (home && home.day !== day() && !home.browsing) { home.remove(); home = null; }   /* a new day: other suggestions */
    if (tab && !home && root.classList.contains("moonOn") && api() && api().getCurrentUserId()) build(tab);
    else if (home && api() && home.user !== api().getCurrentUserId()) { home.remove(); return update(); }
    home = tab && tab.querySelector(".moonHome"); if (home) { browse(home); if (home.paint && !home.browsing) home.paint(); }
    root.classList.toggle("moonTop", !!(home && home.querySelector(".moonHero") && !home.browsing));
  }
  addEventListener("scroll", function () { scrolled(); var tab = current(), home = tab && tab.querySelector(".moonHome"); if (home) { home.pump(); var s = home.querySelector(".moonBrowse"); if (s) s.more(); } }, { passive: true });
  /* Live TV opens our page of channels. Jellyfin's own page stays at #/livetv?tab=0 and so on. */
  /* Live TV opens our channels page. First let Jellyfin finish its own page, or that one comes up last and stays on the screen. */
  var going, seen;
  document.addEventListener("viewshow", function (e) { seen = e.target; }, true);
  function tv() {
    if (going || !/^#\/livetv(?!.*[?&]tab=)/.test(location.hash) || !root.classList.contains("moonOn")) return;
    function go() { clearTimeout(going); going = 0; document.removeEventListener("viewshow", go); setTimeout(function () { if (/^#\/livetv(?!.*[?&]tab=)/.test(location.hash)) location.replace(LIVE); root.classList.remove("moonGoing"); }, 0); }
    root.classList.add("moonGoing"); going = setTimeout(go, seen && /livetv/i.test(seen.id + seen.className) ? 0 : 1500); document.addEventListener("viewshow", go);
  }
  tv(); addEventListener("hashchange", function () { tv(); setTimeout(update, 0); });
  /* Back from a movie or the player: the row with the things to continue is read again. */
  document.addEventListener("viewshow", function () { setTimeout(function () { update(); scrolled(); var tab = current(), home = tab && tab.querySelector(".moonHome"); if (home) { if (home.shown) home.next.fill(); home.shown = true; home.pump(); } }, 0); }, true);
  document.addEventListener("DOMContentLoaded", function () { var asked; new MutationObserver(function () { if (!asked) asked = requestAnimationFrame(function () { asked = 0; update(); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); });
})();
