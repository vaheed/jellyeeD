/* Ratings, comments and the picture behind the page of a movie, show, season or episode. Loaded by nginx, not part of Jellyfin.
   The data comes from customize/comments.py on this server. Without it the page is Jellyfin's own page. */
(function () {
  "use strict";
  var root = document.documentElement, KINDS = ["Movie", "Series", "Season", "Episode", "Video", "MusicVideo"];
  var FA = { "Comments": "دیدگاه‌ها", "Write a comment": "دیدگاه خود را بنویسید", "Does it give away the story?": "آیا داستان را لو می‌دهد؟", "No spoilers": "لو نمی‌دهد", "Contains a spoiler": "داستان را لو می‌دهد", "Post comment": "فرستادن دیدگاه",
    "No comments yet. Write the first one.": "هنوز دیدگاهی نیست. اولین دیدگاه را بنویسید.", "Spoiler. Show anyway": "داستان را لو می‌دهد. نمایش بده", "Spoiler": "داستان را لو می‌دهد", "Hide": "پنهان کردن", "Mark as spoiler": "داستان را لو می‌دهد؟ گزارش کنید", "Delete": "حذف", "Really delete?": "واقعاً حذف شود؟", "{0} votes": "{0} رأی", "Ratings": "امتیازها",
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
  function ratings(page, r) {
    var place = page.querySelector(".itemMiscInfo-primary"), list = el("ul", "moonRatings");
    if (!place || !r) return;
    function add(name, value, more) { if (value === null || value === undefined) return; var li = el("li"); li.appendChild(el("span", "", name)); var b = el("b", "", value); b.dir = "ltr"; li.appendChild(b); if (more) li.appendChild(el("span", "", more)); list.appendChild(li); }
    add("IMDb", r.imdb && r.imdb.toFixed(1) + " / 10", r.votes ? t("{0} votes", new Intl.NumberFormat(farsi() ? "fa" : "en", { notation: "compact" }).format(r.votes)) : "");
    add("Rotten Tomatoes", r.tomatoes === null ? null : r.tomatoes + "%"); add("Metacritic", r.metacritic === null ? null : r.metacritic + " / 100");
    if (!list.children.length) return;
    list.setAttribute("aria-label", t("Ratings")); place.parentNode.insertBefore(list, place.nextSibling); page.classList.add("moonRated");
  }
  function comment(c, item, again) {
    var li = el("li"), by = el("div", "by"), time = el("time", "", new Date(c.created * 1000).toLocaleDateString(farsi() ? "fa" : root.lang || undefined, { year: "numeric", month: "short", day: "numeric" })), said = el("div", "said"), p = el("p", "", c.text), acts = el("div", "acts");
    time.dateTime = new Date(c.created * 1000).toISOString(); p.dir = "auto"; var name = el("b", "", c.name); name.dir = "auto"; by.appendChild(name); by.appendChild(time); if (c.spoiler) by.appendChild(el("span", "tag", t("Spoiler")));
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
    f.appendChild(text); f.appendChild(set); f.appendChild(wrong); f.appendChild(send); s.appendChild(h); s.appendChild(f); s.appendChild(list);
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
      h.textContent = t("Comments") + (d.comments.length ? " (" + new Intl.NumberFormat(farsi() ? "fa" : "en").format(d.comments.length) + ")" : ""); list.textContent = "";
      d.comments.forEach(function (c) { list.appendChild(comment(c, item, load)); }); if (!d.comments.length) list.appendChild(el("li", "none", t("No comments yet. Write the first one.")));
    }
    function load() { return call("GET", "comments?item=" + item).then(draw); }
    s.draw = draw; return s;
  }
  function clean(page) { page.querySelectorAll(".moonBack,.moonRatings,.moonComments").forEach(function (x) { x.remove(); }); page.classList.remove("moonRated"); }
  function update() {
    var page = document.querySelector("#itemDetailPage:not(.hide)"), m = /[?&]id=([0-9a-f]{32})/.exec(location.hash.replace(/([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})/i, "$1$2$3$4$5"));
    if (!page || !m || !/^#\/details/.test(location.hash) || !window.ApiClient || page.moonItem === m[1]) return;
    var item = m[1], api = window.ApiClient; page.moonItem = item; clean(page);
    function here() { return page.moonItem === item && page.isConnected; }
    api.getItem(api.getCurrentUserId(), item).then(function (i) {
      if (!here()) return;
      var own = (i.BackdropImageTags || [])[0], up = (i.ParentBackdropImageTags || [])[0];
      if (own || up) {
        var b = el("div", "moonBack"), x = new Image(), w = Math.max(innerWidth, innerHeight * 1.4) * Math.min(devicePixelRatio || 1, 2) > 1300 ? 1920 : 1280;
        x.onload = function () { if (here()) { b.style.backgroundImage = 'url("' + x.src + '")'; page.insertBefore(b, page.firstChild); b.offsetWidth; b.classList.add("on"); } };
        x.src = api.getUrl("Items/" + (own ? i.Id : i.ParentBackdropItemId) + "/Images/Backdrop/0", { maxWidth: w, quality: 85, tag: own || up });
      }
      if (KINDS.indexOf(i.Type) < 0) return;
      return call("GET", "comments?item=" + item).then(function (d) {
        var end = page.querySelector(".detailPageSecondaryContainer"); if (!here()) return;
        page.moonTries = 0; ratings(page, d.ratings); if (!end) return;
        var s = box(page, item), cast = end.querySelector("#castCollapsible"); s.draw(d); (cast ? cast.parentNode : end).insertBefore(s, cast ? cast.nextSibling : null);
      });
    }).catch(function (e) { console.warn("details:", e); if (!here()) return; page.moonItem = null; page.moonTries = (page.moonTries || 0) + 1; if (page.moonTries < 4) setTimeout(update, 2000); });
  }
  document.addEventListener("viewshow", function () { setTimeout(update, 0); }, true); addEventListener("hashchange", function () { setTimeout(update, 0); });
})();
