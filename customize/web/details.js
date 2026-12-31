/* Ratings, comments and the picture behind the page of a movie, show, season or episode. Loaded by nginx, not part of Jellyfin.
   The data comes from customize/comments.py on this server. Without it the page is Jellyfin's own page. */
(function () {
  "use strict";
  var root = document.documentElement, names = window.moonNames, KINDS = ["Movie", "Series", "Season", "Episode", "Video", "MusicVideo"];
  var FA = { "Comments": "دیدگاه‌ها", "Write a comment": "دیدگاه خود را بنویسید", "Does it give away the story?": "دیدگاه شما داستان را لو می‌دهد؟", "No spoilers": "لو نمی‌دهد", "Contains a spoiler": "داستان را لو می‌دهد", "Post comment": "فرستادن دیدگاه",
    "No comments yet. Write the first one.": "هنوز دیدگاهی نیست. اولین دیدگاه را بنویسید.", "Spoiler. Show anyway": "داستان را لو می‌دهد. نمایش بده", "Spoiler": "داستان را لو می‌دهد", "Hide": "پنهان کردن", "Mark as spoiler": "داستان را لو می‌دهد؟ گزارش کنید", "Delete": "حذف", "Really delete?": "واقعاً حذف شود؟", "{0} votes": "{0} رأی", "Ratings": "امتیازها", "Genres and countries": "ژانرها و کشورها", "Our users": "کاربران ما", "{0} rating": "{0} امتیاز", "{0} ratings": "{0} امتیاز", "Your rating": "امتیاز شما", "{0} of 5 stars": "{0} از ۵ ستاره", "Remove my rating": "حذف امتیاز من", "Please choose 1 to 5 stars.": "لطفاً ۱ تا ۵ ستاره انتخاب کنید.",
    "Please write something.": "لطفاً چیزی بنویسید.", "Please choose if this is a spoiler.": "لطفاً مشخص کنید که داستان را لو می‌دهد یا نه.", "This comment is too long.": "این دیدگاه خیلی طولانی است.", "Too many comments. Please wait a minute.": "دیدگاه‌ها زیاد است. لطفاً یک دقیقه صبر کنید.",
    "Please log in again.": "لطفاً دوباره وارد شوید.", "Not available right now.": "در حال حاضر در دسترس نیست.", "This is not your comment.": "این دیدگاه شما نیست.", "Not found.": "پیدا نشد." };
  function farsi() { return /^fa/i.test(root.lang || root.getAttribute("data-culture") || ""); }
  function t(s, x) { s = farsi() && FA[s] || s; return x === undefined ? s : s.replace("{0}", x); }
  function el(tag, name, text) { var e = document.createElement(tag); if (name) e.className = name; if (text !== undefined) e.textContent = text; return e; }
  function call(method, path, body) {
    return fetch("/custom/" + path, { method: method, headers: { Authorization: 'MediaBrowser Token="' + window.ApiClient.accessToken() + '"', "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "Not available right now."); return d; });
    });
  }
  function count(n) { return new Intl.NumberFormat(farsi() ? "fa" : "en").format(n); }
  /* On phones under the title. On wide screens the title line has a fixed height, so they start the part below it. */
  function spot(page) { return !root.classList.contains("layout-mobile") && page.querySelector(".detailPagePrimaryContent") || page.querySelector(".itemMiscInfo-primary"); }
  function put(place, list) { if (place.classList.contains("detailPagePrimaryContent")) place.insertBefore(list, place.firstChild); else place.parentNode.insertBefore(list, place.nextSibling); }
  /* The ratings of the platforms, then the average of the users of this server */
  function ratings(page, r, score) {
    var place = spot(page), list = el("ul", "moonRatings"), old = page.querySelector(".moonRatings");
    if (old) old.remove(); if (!place) return; var platforms = !!r; r = r || { imdb: null, tomatoes: null, metacritic: null };
    function add(name, value, more, kind, sign) { if (value === null || value === undefined) return; var li = el("li", kind), x = el("span", "sign", sign); x.setAttribute("aria-hidden", "true"); li.appendChild(x); li.title = name; li.appendChild(el("span", kind === "users" ? "" : "moonHidden", name)); var b = el("b", "", value); b.dir = "ltr"; li.appendChild(b); if (more) li.appendChild(el("span", "", more)); list.appendChild(li); }
    add("IMDb", r.imdb && r.imdb.toFixed(1) + " / 10", r.votes ? t("{0} votes", new Intl.NumberFormat(farsi() ? "fa" : "en", { notation: "compact" }).format(r.votes)) : "", "imdb", "IMDb");
    add("Rotten Tomatoes", r.tomatoes === null ? null : r.tomatoes + "%", "", "tomato", "🍅"); add("Metacritic", r.metacritic === null ? null : r.metacritic + " / 100", "", "meta", "MC");
    if (score && score.count) add(t("Our users"), score.average.toFixed(1) + " / 5", t(score.count === 1 ? "{0} rating" : "{0} ratings", count(score.count)), "users", "★");
    if (!list.children.length) return;
    list.setAttribute("aria-label", t("Ratings")); put(place, list); page.classList.toggle("moonRated", platforms);
  }
  /* Genres and countries under the ratings. Each opens all its titles. */
  function tags(page, d) {
    var place = page.querySelector(".moonRatings") || spot(page), list = el("ul", "moonTags"); if (!place || !d) return;
    function add(kind, name) { var li = el("li"), a = el("a"); a.href = names.link(kind, name); if (kind === "country") { a.appendChild(names.flag(name)); a.appendChild(document.createTextNode(names.country(name))); } else a.textContent = names.genre(name); li.appendChild(a); list.appendChild(li); }
    d.countries.slice(0, 4).forEach(function (x) { add("country", x); }); d.genres.slice(0, 6).forEach(function (x) { add("genre", x); });
    if (!list.children.length) return; list.setAttribute("aria-label", t("Genres and countries")); put(place, list); if (d.genres.length) page.classList.add("moonTagged");
  }
  function comment(c, item, again) {
    var li = el("li"), by = el("div", "by"), time = el("time", "", new Date(c.created * 1000).toLocaleDateString(farsi() ? "fa" : root.lang || undefined, { year: "numeric", month: "short", day: "numeric" })), said = el("div", "said"), p = el("p", "", c.text), acts = el("div", "acts");
    time.dateTime = new Date(c.created * 1000).toISOString(); p.dir = "auto"; var name = el("b", "", c.name); name.dir = "auto"; by.appendChild(name); by.appendChild(time); if (c.stars) { var st = el("span", "stars", "★ " + c.stars + " / 5"); st.dir = "ltr"; by.appendChild(st); } if (c.spoiler) by.appendChild(el("span", "tag", t("Spoiler")));
    said.appendChild(p); li.appendChild(by); li.appendChild(said);
    function act(text, run) { var b = el("button", "", t(text)); b.type = "button"; b.onclick = function () { run(b); }; acts.appendChild(b); return b; }
    if (c.spoiler) {
      var show = el("button", "show", t("Spoiler. Show anyway")), hide = act("Hide", function () { cover(true); show.focus(); }); show.type = "button";
      var cover = function (on) { said.classList.toggle("hidden", on); if (on) { p.setAttribute("aria-hidden", "true"); said.appendChild(show); } else { p.removeAttribute("aria-hidden"); show.remove(); } hide.hidden = !on ? false : true; };
      show.onclick = function () { cover(false); hide.focus(); }; cover(true);
    } else act("Mark as spoiler", function (b) { b.disabled = true; call("POST", "comments/" + c.id + "/spoiler", { item: item }).then(again, again); });
    if (c.remove) act("Delete", function (b) { if (!b.sure) { b.sure = true; b.textContent = t("Really delete?"); return; } b.disabled = true; call("DELETE", "comments/" + c.id).then(again, again); });
    li.appendChild(acts); return li;
  }
  function box(page, item) {
    var s = el("section", "moonComments"), h = el("h2"), f = el("form"), text = el("textarea"), set = el("fieldset"), wrong = el("p", "wrong"), send = el("button", "send", t("Post comment")), list = el("ol"), group = "spoiler" + Date.now();
    h.id = "moonComments" + Date.now(); s.setAttribute("aria-labelledby", h.id);
    text.maxLength = 1000; text.placeholder = t("Write a comment"); text.setAttribute("aria-label", t("Write a comment")); text.dir = "auto";
    set.appendChild(el("legend", "", t("Does it give away the story?")));
    ["No spoilers", "Contains a spoiler"].forEach(function (x, n) { var l = el("label"), i = el("input"); i.type = "radio"; i.name = group; i.value = n; l.appendChild(i); l.appendChild(document.createTextNode(t(x))); set.appendChild(l); });
    wrong.setAttribute("role", "alert"); send.type = "submit"; f.noValidate = true;
    var rate = el("div", "rate"), off = el("button", "off", t("Remove my rating")), stars = []; rate.setAttribute("role", "group"); rate.setAttribute("aria-label", t("Your rating")); rate.appendChild(el("span", "", t("Your rating"))); off.type = "button";
    [1, 2, 3, 4, 5].forEach(function (n) { var b = el("button", "star", "★"); b.type = "button"; b.setAttribute("aria-label", t("{0} of 5 stars", count(n))); b.onclick = function () { give(n); }; stars.push(b); rate.appendChild(b); }); rate.appendChild(off); off.onclick = function () { give(0); };
    function give(n) { wrong.textContent = ""; call("POST", "scores", { item: item, stars: n }).then(load).catch(function (x) { wrong.textContent = t(x.message); }); }
    f.appendChild(rate); f.appendChild(text); f.appendChild(set); f.appendChild(wrong); f.appendChild(send); s.appendChild(h); s.appendChild(f); s.appendChild(list);
    /* Jellyfin's shortcuts must not react to letters typed here. */
    text.addEventListener("keydown", function (e) { if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation(); });
    f.onsubmit = function (e) {
      e.preventDefault(); var pick = set.querySelector("input:checked"); wrong.textContent = "";
      if (!text.value.trim()) { wrong.textContent = t("Please write something."); text.focus(); return; }
      if (!pick) { wrong.textContent = t("Please choose if this is a spoiler."); set.querySelector("input").focus(); return; }
      send.disabled = true;
      call("POST", "comments", { item: item, text: text.value, spoiler: pick.value === "1" }).then(function () { text.value = ""; pick.checked = false; return load(); }).catch(function (x) { wrong.textContent = t(x.message); }).then(function () { send.disabled = false; });
    };
    function draw(d) {
      ratings(page, d.ratings, d.score); stars.forEach(function (b, n) { b.classList.toggle("on", n < d.score.mine); b.setAttribute("aria-pressed", n + 1 === d.score.mine); }); off.hidden = !d.score.mine;
      h.textContent = t("Comments") + (d.comments.length ? " (" + count(d.comments.length) + ")" : ""); list.textContent = "";
      d.comments.forEach(function (c) { list.appendChild(comment(c, item, load)); }); if (!d.comments.length) list.appendChild(el("li", "none", t("No comments yet. Write the first one.")));
    }
    function load() { return call("GET", "comments?item=" + item).then(draw); }
    s.draw = draw; return s;
  }
  /* Jellyfin gets the photo of a person only when somebody opens that person. So ask for the people on the screen that have no photo, two at a time. */
  var people = {}, line = [], asking = 0, seen = window.IntersectionObserver && new IntersectionObserver(function (l) {
    l.forEach(function (x) { if (!x.isIntersecting) return; seen.unobserve(x.target); line.push(x.target); }); next();
  }, { rootMargin: "200px" });
  function next() {
    while (asking < 2 && line.length) (function (card) {
      if (!card.isConnected) return; var api = window.ApiClient, id = card.dataset.id; asking++;
      (people[id] = people[id] || api.getItem(api.getCurrentUserId(), id)).then(function (p) {
        var tag = (p.ImageTags || {}).Primary, at = card.querySelector(".cardImageContainer"), sign = card.querySelector(".cardImageIcon"); if (!tag || !at || !sign) return;
        var src = api.getUrl("Items/" + id + "/Images/Primary", { maxHeight: 400, quality: 90, tag: tag }), x = new Image();
        x.onload = function () { at.style.backgroundImage = 'url("' + src + '")'; sign.remove(); }; x.src = src;
      }).catch(function () { delete people[id]; }).then(function () { asking--; next(); });
    })(line.shift());
  }
  function photos(page) { if (seen) page.querySelectorAll(".personCard[data-id]:not([data-photo])").forEach(function (c) { c.dataset.photo = "1"; if (c.querySelector(".cardImageIcon")) seen.observe(c); }); }

  function clean(page) { page.querySelectorAll(".moonBack,.moonTitle,.moonRatings,.moonTags,.moonComments").forEach(function (x) { x.remove(); }); page.classList.remove("moonRated", "moonTagged", "moonLogoOn"); }
  function update() {
    var page = document.querySelector("#itemDetailPage:not(.hide)"), m = /[?&]id=([0-9a-f]{32})/.exec(location.hash.replace(/([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})/i, "$1$2$3$4$5"));
    if (!page || !m || !/^#\/details/.test(location.hash) || !window.ApiClient || page.moonItem === m[1]) { if (page && m && page.moonItem === m[1] && page.moonPaint) page.moonPaint(); return; }
    var item = m[1], api = window.ApiClient; page.moonItem = item; clean(page); page.classList.add("moonPlex");
    function here() { return page.moonItem === item && page.isConnected; }
    [600, 1500, 3000, 6000].forEach(function (ms) { setTimeout(function () { if (here()) photos(page); }, ms); });
    api.getItem(api.getCurrentUserId(), item).then(function (i) {
      if (!here()) return;
      var own = (i.BackdropImageTags || [])[0], up = (i.ParentBackdropImageTags || [])[0];
      var plex = (KINDS.indexOf(i.Type) >= 0 || i.Type === "BoxSet") && !!(own || up), logo = (i.ImageTags || {}).Logo || i.ParentLogoImageTag, tag = (i.ImageTags || {}).Primary;
      page.classList.toggle("moonPlex", plex);
      page.moonPaint = function () { window.moonLook.paint(own || up ? api.getUrl("Items/" + (own ? i.Id : i.ParentBackdropItemId) + "/Images/Backdrop/0", { maxWidth: 240, quality: 92, tag: own || up }) : tag ? api.getUrl("Items/" + i.Id + "/Images/Primary", { maxWidth: 240, quality: 92, tag: tag }) : ""); }; page.moonPaint();
      if (plex && logo && (i.Type === "Movie" || i.Type === "Series")) {
        var m2 = el("div", "moonTitle"), g = new Image(), place = page.querySelector(".detailPageWrapperContainer"); g.alt = ""; g.onload = function () { if (here() && place) { m2.appendChild(g); place.insertBefore(m2, place.firstChild); page.classList.add("moonLogoOn"); } };
        g.src = api.getUrl("Items/" + ((i.ImageTags || {}).Logo ? i.Id : i.ParentLogoItemId) + "/Images/Logo", { maxWidth: 640, quality: 92, tag: logo });
      }
      page.querySelectorAll(".btnPlay, .btnReplay").forEach(function (b) { var c = b.querySelector(".detailButton-content"); if (c) c.dataset.name = b.title; });
      if (own || up) {
        var b = el("div", "moonBack"), x = new Image(), w = Math.max(innerWidth, innerHeight * 1.4) * Math.min(devicePixelRatio || 1, 2) > 1300 ? 1920 : 1280;
        x.onload = function () { if (here()) { b.style.backgroundImage = 'url("' + x.src + '")'; page.insertBefore(b, page.firstChild); b.offsetWidth; b.classList.add("on"); } };
        x.src = api.getUrl("Items/" + (own ? i.Id : i.ParentBackdropItemId) + "/Images/Backdrop/0", { maxWidth: w, quality: 92, tag: own || up });
      }
      if (KINDS.indexOf(i.Type) < 0) return;
      var of = i.SeriesId || item, about = names.ask("browse?items=" + of).catch(function () { return {}; });
      return Promise.all([call("GET", "comments?item=" + item), about]).then(function (r) {
        var d = r[0]; var end = page.querySelector(".detailPageSecondaryContainer"); if (!here()) return;
        page.moonTries = 0; ratings(page, d.ratings, d.score); tags(page, r[1][of]); if (!end) return;
        var s = box(page, item), cast = end.querySelector("#castCollapsible"); s.draw(d); (cast ? cast.parentNode : end).insertBefore(s, cast ? cast.nextSibling : null);
      });
    }).catch(function (e) { console.warn("details:", e); if (!here()) return; page.moonItem = null; page.moonTries = (page.moonTries || 0) + 1; if (page.moonTries < 4) setTimeout(update, 2000); });
  }
  document.addEventListener("viewshow", function () { setTimeout(update, 0); }, true); addEventListener("hashchange", function () { setTimeout(update, 0); });
})();
