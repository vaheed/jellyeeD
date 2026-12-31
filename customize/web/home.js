/* The home page for every user, in the style of Apple TV. Loaded by nginx, not part of Jellyfin.
   All data comes from this Jellyfin with the account of the visitor, so everybody sees only the libraries they may see.
   The cards use Jellyfin's own card attributes: play, the menu of a long press and the player work as everywhere else.
   If nothing can be loaded, Jellyfin's own home page is shown instead. */
(function () {
  "use strict";
  var root = document.documentElement, names = window.moonNames, EVERY = 9000, KEEP = 300000, cache = {};
  root.classList.add("moonOn");

  var FA = { "Play": "پخش", "Resume": "ادامه پخش", "More info": "اطلاعات بیشتر", "Featured": "پیشنهاد ویژه", "Up Next": "ادامه تماشا", "Libraries": "کتابخانه‌ها", "New in {0}": "تازه‌های {0}", "Just released": "تازه منتشر شده",
    "Top 10 rated movies": "۱۰ فیلم با بالاترین امتیاز", "Top 10 rated shows": "۱۰ سریال با بالاترین امتیاز", "Because you watched {0}": "چون {0} را دیدید", "My favorites": "علاقه‌مندی‌های من", "Live TV": "تلویزیون زنده",
    "Something different tonight": "امشب یک چیز متفاوت", "Previous": "قبلی", "Next": "بعدی", "Pause": "توقف", "Continue": "ادامه", "Show {0}": "نمایش {0}", "{0} min left": "{0} دقیقه مانده", "Season {0}": "فصل {0}", "Watched": "دیده شده",
    "Genres": "ژانرها", "Countries": "کشورها", "Loved by our users": "محبوب کاربران ما", "From {0}": "ساخت {0}", "{0} titles": "{0} عنوان", "All": "همه", "Movies": "فیلم‌ها", "Shows": "سریال‌ها", "Back to home": "بازگشت به خانه", "Newest first": "جدیدترین‌ها", "Highest rated": "بالاترین امتیاز", "Release year": "سال ساخت", "Order": "ترتیب", "Nothing here.": "چیزی نیست.", "Not available right now.": "در حال حاضر در دسترس نیست." };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  function t(s, x) { s = farsi() && FA[s] || s; return x === undefined ? s : s.replace("{0}", x); }
  function el(tag, name, text) { var e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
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
    mark(a, i); a.href = link(i); a.setAttribute("data-action", channel ? "play" : kind === "wide" ? "resume" : "link");
    if (place) { var n = el("span", "moonRank", place); n.setAttribute("aria-hidden", "true"); a.appendChild(n); }
    var src = kind === "wide" ? wide(i) : poster(i), title = ep && i.SeriesName || i.Name, more;
    p.appendChild(el("span", "noArt", title)); if (src) { var x = img(src); x.onload = function () { p.firstChild.textContent = ""; }; p.appendChild(x); }
    if (u.PlayedPercentage > 0 && u.PlayedPercentage < 100) { var b = el("span", "bar"), f = el("i"); f.style.width = u.PlayedPercentage + "%"; b.appendChild(f); p.appendChild(b); }
    if (u.Played && !channel) { var s = el("span", "seen"); s.appendChild(icon("check")); s.setAttribute("aria-label", t("Watched")); s.setAttribute("role", "img"); p.appendChild(s); }
    else if (u.UnplayedItemCount) p.appendChild(el("span", "seen", u.UnplayedItemCount > 99 ? "99+" : u.UnplayedItemCount));
    a.appendChild(p); a.appendChild(el("span", "moonName", title));
    if (ep) more = "S" + i.ParentIndexNumber + " E" + i.IndexNumber + (kind === "wide" && i.Name ? " · " + i.Name : "");
    else if (u.PlaybackPositionTicks && i.RunTimeTicks) more = t("{0} min left", Math.max(1, Math.round((i.RunTimeTicks - u.PlaybackPositionTicks) / 6e8)));
    else more = i.ProductionYear || "";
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
    if (kind === "country") l.appendChild(names.flag(g.name)); b.textContent = kind === "country" ? names.country(g.name) : names.genre(g.name); l.appendChild(b); l.appendChild(el("span", "", t("{0} titles", count(g.count)))); p.appendChild(l); a.appendChild(p); return a;
  }

  function facts(i, r, more) {
    var o = [i.ProductionYear, (more && more.genres || i.Genres || []).slice(0, 2).map(names.genre).join(farsi() ? "، " : ", ")];
    if (more && more.countries.length) { var c = el("span"); c.appendChild(names.flag(more.countries[0])); c.appendChild(document.createTextNode(" " + names.country(more.countries[0]))); o.push(c); }
    if (i.Type === "Movie" && i.RunTimeTicks) { var m = Math.round(i.RunTimeTicks / 6e8); o.push(farsi() ? m + " دقیقه" : m >= 60 ? Math.floor(m / 60) + "h " + m % 60 + "m" : m + "m"); }
    if (i.OfficialRating) o.push(el("span", "cert", i.OfficialRating)); if (r) { if (r.imdb) o.push("IMDb " + r.imdb.toFixed(1)); if (r.tomatoes !== null) o.push("Rotten Tomatoes " + r.tomatoes + "%"); }
    if (!r && i.CommunityRating) o.push("★ " + i.CommunityRating.toFixed(1));
    var p = el("p", "moonFacts"); o.filter(Boolean).forEach(function (x, n) { if (n) p.appendChild(document.createTextNode(" ")); var b = el("bdi"); b.append(x); p.appendChild(b); }); return p;
  }
  function hero(home, found) {
    var box = list("moonHero"), dots = el("div", "moonDots"), slides = [], at = -1, timer, still = matchMedia("(prefers-reduced-motion: reduce)").matches, stop = still, hold = false;
    box.setAttribute("role", "region"); box.setAttribute("aria-label", t("Featured"));
    found.forEach(function (i, n) {
      var s = el("div", "moonSlide"), a = el("div", "moonAbout"), tags = i.ImageTags || {}, h = el("h2"), b = el("div", "moonButtons"), play = el("button", "moonButton play itemAction"), info = el("a", "moonButton", t("More info"));
      mark(s, i);
      if (tags.Logo) { var l = img(picture(i.Id, "Logo", tags.Logo, 380), n < 2); l.className = "moonLogo"; l.alt = i.Name; l.onerror = function () { h.textContent = i.Name; }; h.appendChild(l); } else h.textContent = i.Name;
      a.appendChild(h); a.appendChild(facts(i)); if (i.Overview) { var o = el("p", "moonText", i.Overview); o.dir = "auto"; a.appendChild(o); }
      play.type = "button"; play.setAttribute("data-action", "resume"); play.appendChild(icon("play_arrow")); play.appendChild(document.createTextNode(t(i.UserData && i.UserData.PlaybackPositionTicks ? "Resume" : "Play")));
      info.href = link(i); b.appendChild(play); b.appendChild(info); a.appendChild(b); s.appendChild(a); box.appendChild(s); slides.push(s);
      var d = el("button"); d.type = "button"; d.setAttribute("aria-label", t("Show {0}", i.Name)); d.appendChild(el("i")); d.onclick = function () { show(n); }; dots.appendChild(d);
    });
    function art(n) { var s = slides[n], i = found[n]; if (s && !s.art) { s.art = true; s.insertBefore(img(picture(i.Id, "Backdrop/0", i.BackdropImageTags[0], Math.max(innerWidth, innerHeight * 1.4)), true), s.firstChild); } }
    function show(n) {
      at = (n + slides.length) % slides.length; art(at);
      slides.forEach(function (s, k) { s.classList.toggle("on", k === at); dots.children[k].setAttribute("aria-current", k === at); });
      clearTimeout(timer); timer = setTimeout(tick, EVERY);
    }
    function tick() {
      if (!box.isConnected) return;
      if (stop || hold || document.hidden || !box.offsetWidth || scrollY > box.offsetHeight / 2) { timer = setTimeout(tick, 2000); return; }
      art((at + 1) % slides.length); show(at + 1);
    }
    if (slides.length > 1) {
      var p = el("button"); p.type = "button"; var draw = function () { p.textContent = ""; p.appendChild(icon(stop ? "play_arrow" : "pause")); p.setAttribute("aria-label", t(stop ? "Continue" : "Pause")); };
      p.onclick = function () { stop = !stop; draw(); }; draw(); dots.appendChild(p); box.appendChild(dots);
      box.addEventListener("focusin", function (e) { hold = e.target.matches(":focus-visible"); }); box.addEventListener("focusout", function () { hold = false; });
      var x = null; box.addEventListener("touchstart", function (e) { x = e.touches[0].clientX; }, { passive: true });
      box.addEventListener("touchend", function (e) { var d = e.changedTouches[0].clientX - x; if (x !== null && Math.abs(d) > 60) show(at + (d < 0 ? 1 : -1) * (getComputedStyle(box).direction === "rtl" ? -1 : 1)); x = null; });
    }
    home.insertBefore(box, home.firstChild); box.style.marginTop = -Math.max(0, box.getBoundingClientRect().top + scrollY) + "px"; show(0); rated(box, found);
  }

  /* Ratings, clean genres and countries from our own server, see customize/comments.py and customize/browse.py */
  function rated(box, found) {
    var ids = found.map(function (i) { return (i.ProviderIds || {}).Imdb; }), none = function () { return {}; };
    Promise.all([own("ratings?ids=" + ids.filter(Boolean).join(",")).catch(none), own("browse?items=" + found.map(function (i) { return i.Id; }).join(",")).catch(none)]).then(function (r) {
      box.querySelectorAll(".moonFacts").forEach(function (p, n) { p.replaceWith(facts(found[n], r[0][ids[n]], r[1][found[n].Id])); });
    });
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = a[i]; a[i] = a[j]; a[j] = x; } return a; }
  /* The answer is kept for five minutes, so that going back to the home page is immediate. */
  function kept(user, path, query) {
    var k = user + path + JSON.stringify(query), c = cache[k];
    if (c && Date.now() - c.at < KEEP) return c.answer;
    var p = get(path, query); cache[k] = { at: Date.now(), answer: p }; p.catch(function () { delete cache[k]; }); return p;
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
    var next = row(home, "wide", t("Up Next"), upNext); home.next = next;
    Promise.all([kept(user, "UserViews", { userId: user }),
      find({ includeItemTypes: "Movie", sortBy: "DateCreated", sortOrder: "Descending", imageTypes: "Backdrop", limit: 5, fields: "Overview,Genres,ProviderIds" }),
      find({ includeItemTypes: "Series", sortBy: "DateLastContentAdded", sortOrder: "Descending", imageTypes: "Backdrop", limit: 5, fields: "Overview,Genres,ProviderIds" }), next.fill()]).then(function (r) {
      var views = items(r[0]), movies = items(r[1]), shows = items(r[2]), top = [];
      if (!home.isConnected) return;
      for (var n = 0; n < 5; n++) { if (movies[n]) top.push(movies[n]); if (shows[n]) top.push(shows[n]); }
      top = top.slice(0, 8);
      if (!views.length) throw new Error("no libraries");
      if (top.length) hero(home, top); else home.classList.add("noHero");
      root.classList.toggle("moonTop", !!top.length && !home.browsing); scrolled();
      function url(v) { return v.CollectionType === "livetv" ? "#/livetv" : v.CollectionType === "movies" ? "#/movies?topParentId=" + v.Id + "&collectionType=movies" : v.CollectionType === "tvshows" ? "#/tv?topParentId=" + v.Id + "&collectionType=tvshows" : "#/list?parentId=" + v.Id + "&serverId=" + v.ServerId; }
      var media = views.filter(function (v) { return v.CollectionType === "movies" || v.CollectionType === "tvshows" || v.CollectionType === "homevideos" || !v.CollectionType; });
      var live = views.filter(function (v) { return v.CollectionType === "livetv"; })[0];
      media.forEach(function (v) { later(row(home, "", t("New in {0}", v.Name), function () { return kept(user, "Items/Latest", { userId: user, parentId: v.Id, limit: 20, imageTypeLimit: 1, enableImageTypes: "Primary" }); }, { href: url(v) })); });
      later(row(home, "tiles", t("Libraries"), function () { return views; }, { card: function (v) {
        var a = el("a", "moonCard"), p = el("span", "moonPicture"), tag = (v.ImageTags || {}).Primary; a.href = url(v);
        if (tag) p.appendChild(img(picture(v.Id, "Primary", tag, 270))); else p.appendChild(el("span", "noArt", v.Name)); a.appendChild(p); a.appendChild(el("span", "moonName", v.Name)); return a; } }));
      later(row(home, "", t("Just released"), function () { return find({ includeItemTypes: "Movie", sortBy: "PremiereDate", sortOrder: "Descending", maxPremiereDate: new Date(Math.floor(Date.now() / 864e5) * 864e5).toISOString(), limit: 20 }); }));
      if (live) later(row(home, "channels", t("Live TV"), function () { return kept(user, "LiveTv/Channels", { userId: user, limit: 24, addCurrentProgram: false, enableTotalRecordCount: false, enableFavoriteSorting: true }); }, { href: "#/livetv" }));
      later(row(home, "top", t("Top 10 rated movies"), function () { return find({ includeItemTypes: "Movie", sortBy: "CommunityRating", sortOrder: "Descending", limit: 10 }); }, { rank: true }));
      var because = later(row(home, "", "", function () {
        return get("Items", Object.assign({}, base, { includeItemTypes: "Movie,Episode", filters: "IsPlayed", sortBy: "DatePlayed", sortOrder: "Descending", limit: 1 })).then(function (x) {
          var last = items(x)[0]; if (!last) return [];
          because.querySelector("h2 span").textContent = t("Because you watched {0}", last.SeriesName || last.Name);
          return kept(user, "Items/" + (last.SeriesId || last.Id) + "/Similar", { userId: user, limit: 20 });
        });
      }));
      later(row(home, "top", t("Top 10 rated shows"), function () { return find({ includeItemTypes: "Series", sortBy: "CommunityRating", sortOrder: "Descending", limit: 10 }); }, { rank: true }));
      later(row(home, "", t("Loved by our users"), function () { return names.ask("browse?liked=1").then(function (r) { return byId(r.ids.slice(0, 20)); }); }));
      later(row(home, "", t("My favorites"), function () { return get("Items", Object.assign({}, base, { includeItemTypes: "Movie,Series", filters: "IsFavorite", sortBy: "SortName", limit: 30 })); }));
      later(row(home, "wide", t("Something different tonight"), function () { return find({ includeItemTypes: "Movie", filters: "IsUnplayed", sortBy: "Random", imageTypes: "Backdrop", limit: 20 }); }));
      later(row(home, "tiles", t("Genres"), function () { return own("browse").then(function (b) { return b.genres; }); }, { card: function (g) { return tile("genre", g); } }));
      later(row(home, "tiles", t("Countries"), function () { return own("browse").then(function (b) { return b.countries; }); }, { card: function (g) { return tile("country", g); } }));
      later(row(home, "", "", function () {   /* Not a row itself: chooses genres and countries for the rows below, others each time */
        return own("browse").then(function (b) {
          var big = function (l) { return shuffle(l.filter(function (g) { return g.count >= 8; })); };
          var g = big(b.genres).slice(0, 4).map(function (x) { return ["genre", x.name, names.genre(x.name)]; }), c = big(b.countries.slice(1)).slice(0, 2).map(function (x) { return ["country", x.name, t("From {0}", names.country(x.name))]; });
          [g[0], c[0], g[1], g[2], c[1], g[3]].filter(Boolean).forEach(function (x) { watch(row(home, "", x[2], function () { return names.ask("browse?sort=random&" + x[0] + "=" + encodeURIComponent(x[1])).then(function (r) { return byId(r.ids.slice(0, 20)); }); }, { href: names.link(x[0], x[1]) })); }); return [];
        });
      }));
      soon.forEach(watch);
    }).catch(function (e) { console.warn("home page: Jellyfin's own page is used", e); home.remove(); root.classList.remove("moonOn", "moonTop"); });

    /* A hidden row has no place on the page, so rows are loaded in order, a few at a time, while the end of the page is near. */
    var queue = [], busy = 0;
    function watch(r) { queue.push(r); pump(); }
    function near() { return home.offsetWidth && !home.browsing && home.getBoundingClientRect().bottom < innerHeight * 2.5; }
    function pump() { while (queue.length && busy < 3 && near()) { busy++; queue.shift().fill().then(function () { busy--; pump(); }); } }
    home.pump = pump;
  }

  /* All titles of one genre or country, on the address #/home?moon=country.KR */
  function asked() { var m = /^#\/home\?(?:.*&)?moon=(genre|country)\.([^&]+)/.exec(location.hash); try { return m && [m[1], decodeURIComponent(m[2])]; } catch (e) { return null; } }
  function browse(home) {
    var want = asked(), key = want ? want.join(".") : "", old = home.querySelector(".moonBrowse");
    if ((home.browsing || "") === key) return;
    if (!home.browsing) home.place = scrollY;
    home.browsing = key; if (old) old.remove(); home.classList.toggle("browsing", !!want);
    if (!want) { requestAnimationFrame(function () { scrollTo(0, home.place || 0); home.pump(); }); return; }
    var s = el("section", "moonBrowse"), h = el("h1"), many = el("p", "moonMore"), bar = el("div", "moonBar"), grid = list("moonGrid"), note = el("p", "moonNote"), back = el("a", "moonBackLink", t("Back to home")), kind = "", sort = "", start = 0, total = 1, busy = false, turn = 0;
    back.href = "#/home"; back.insertBefore(icon("arrow_back"), back.firstChild); note.setAttribute("role", "status");
    if (want[0] === "country") { h.appendChild(names.flag(want[1])); h.appendChild(document.createTextNode(" " + names.country(want[1]))); } else h.textContent = names.genre(want[1]);
    var kinds = el("div", "moonKinds"); [["", "All"], ["Movie", "Movies"], ["Series", "Shows"]].forEach(function (x) { var b = el("button", "", t(x[1])); b.type = "button"; b.setAttribute("aria-pressed", x[0] === ""); b.onclick = function () { kind = x[0]; [].forEach.call(kinds.children, function (y) { y.setAttribute("aria-pressed", y === b); }); again(); }; kinds.appendChild(b); });
    var order = el("select"); order.setAttribute("aria-label", t("Order")); [["", "Newest first"], ["rating", "Highest rated"], ["year", "Release year"]].forEach(function (x) { var o = el("option", "", t(x[1])); o.value = x[0]; order.appendChild(o); }); order.onchange = function () { sort = order.value; again(); };
    bar.appendChild(kinds); bar.appendChild(order); [back, h, many, bar, grid, note].forEach(function (x) { s.appendChild(x); });
    function again() { turn++; start = 0; total = 1; busy = false; grid.textContent = ""; note.textContent = ""; more(); }
    function more() {
      if (busy || start >= total || !s.isConnected || !s.offsetWidth || s.getBoundingClientRect().bottom > innerHeight * 2.5) return;
      busy = true; var now = turn;
      own("browse?" + want[0] + "=" + encodeURIComponent(want[1]) + "&kind=" + kind + "&sort=" + sort + "&start=" + start).then(function (r) { return byId(r.ids).then(function (l) { if (now !== turn) return; total = r.total; start += 40; many.textContent = t("{0} titles", count(total)); l.forEach(function (i) { grid.appendChild(card(i, "")); }); if (!total) note.textContent = t("Nothing here."); busy = false; more(); }); }).catch(function (e) { console.warn("browse:", e); if (now === turn) { note.textContent = t("Not available right now."); start = total; busy = false; } });
    }
    s.more = more; home.appendChild(s); scrollTo(0, 0);
    var head = [].filter.call(document.querySelectorAll(".MuiAppBar-root, .skinHeader"), function (x) { return x.offsetHeight; }).reduce(function (n, x) { return Math.max(n, x.getBoundingClientRect().bottom); }, 0);
    s.style.paddingTop = Math.max(0, head - s.getBoundingClientRect().top) + 20 + "px"; again();
  }

  function current() { var tab = document.querySelector(".page:not(.hide) #homeTab"); return tab && tab.offsetWidth ? tab : null; }
  function scrolled() { root.classList.toggle("moonScrolled", scrollY > 60); }
  function update() {
    var tab = current(), home = tab && tab.querySelector(".moonHome");
    if (tab && !home && root.classList.contains("moonOn") && api() && api().getCurrentUserId()) build(tab);
    else if (home && api() && home.user !== api().getCurrentUserId()) { home.remove(); return update(); }
    home = tab && tab.querySelector(".moonHome"); if (home) browse(home);
    root.classList.toggle("moonTop", !!(home && home.querySelector(".moonHero") && !home.browsing));
  }
  addEventListener("scroll", function () { scrolled(); var tab = current(), home = tab && tab.querySelector(".moonHome"); if (home) { home.pump(); var s = home.querySelector(".moonBrowse"); if (s) s.more(); } }, { passive: true });
  addEventListener("hashchange", function () { setTimeout(update, 0); });
  /* Back from a movie or the player: the row with the things to continue is read again. */
  document.addEventListener("viewshow", function () { setTimeout(function () { update(); scrolled(); var tab = current(), home = tab && tab.querySelector(".moonHome"); if (home) { if (home.shown) home.next.fill(); home.shown = true; home.pump(); } }, 0); }, true);
  document.addEventListener("DOMContentLoaded", function () { var asked; new MutationObserver(function () { if (!asked) asked = requestAnimationFrame(function () { asked = 0; update(); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] }); });
})();
