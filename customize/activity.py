"""What happens on this server, for the admin page: who is watching, watch time, logins, comments. Only admins can open it.

Jellyfin keeps its own log for 30 days (Dashboard, Activity). It has no watch time, so this asks Jellyfin once a minute what is
playing and counts the minutes of each user and title. The minutes are kept for 180 days and removed together with the user.
"""
import html, re, time, urllib.parse
A = "/signup/admin"
KEEP_DAYS = 180
E = lambda s: html.escape(str(s if s is not None else ""), True)
TABS = (("", "Overview"), ("users", "Users"), ("activity", "Activity"), ("comments", "Comments"))
KINDS = {"playing": ("Playing", ("VideoPlayback", "VideoPlaybackStopped", "AudioPlayback", "AudioPlaybackStopped")), "logins": ("Logins", ("AuthenticationSucceeded", "AuthenticationFailed", "UserLockedOut")),
         "failed": ("Failed logins", ("AuthenticationFailed", "UserLockedOut")), "accounts": ("Accounts", ("UserCreated", "UserDeleted", "UserPasswordChanged", "UserPolicyUpdated")), "connections": ("Connections", ("SessionStarted", "SessionEnded"))}

CSS = """.tabs{display:flex;flex-wrap:wrap;gap:.4rem;margin:0 0 1.5rem}.tabs a{padding:.55rem 1rem;border-radius:.25em;background:#262625;border:1px solid #454441;color:#d1d1d1;text-decoration:none}.tabs a[aria-current]{background:#e5a00d;border-color:#e5a00d;color:#1a1300;font-weight:600}
.nums{display:grid;grid-template-columns:repeat(auto-fit,minmax(9.5rem,1fr));gap:.75rem;margin:0 0 1rem}.nums div{padding:.8rem 1rem;border-radius:.25em;background:#262625}.nums dt{color:#b5b3af;font-size:.9rem}.nums dd{direction:ltr;margin:.1rem 0 0;font:600 1.6rem/1.2 "Noto Sans",system-ui,sans-serif;color:#fff}
.days{display:flex;align-items:flex-end;gap:.35rem;height:11rem;margin:0 0 1rem;padding:0;list-style:none}.days li{flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%;min-width:0;text-align:center;font-size:.75rem;color:#b5b3af}.days i{display:block;min-height:2px;margin:.2rem 0;border-radius:.25em .25em 0 0;background:#e5a00d}.days b{font-weight:500;color:#fff}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr));gap:0 2.5rem}.feed{margin:0 0 1rem;padding:0;list-style:none}.feed li{padding:.6rem 0;border-bottom:1px solid #383735;overflow-wrap:anywhere}.feed small{display:block;color:#b5b3af}.feed .bad{color:#ffb4ab}.feed .acts{justify-content:flex-start;margin-top:.4rem}
.soft{color:#b5b3af}td a{color:#f6c14b}.plain th:last-child{text-align:left}@media(max-width:62rem){.days li:nth-child(odd) span{display:none}}"""

def tables(c):
    c.execute("create table if not exists plays(day text, user text, item text, name text, kind text, minutes integer, last integer, primary key(day, user, item))")
    c.execute("create table if not exists titles(item text primary key, name text)")

def ago(t):
    """t is a time in seconds or a date of Jellyfin."""
    if isinstance(t, str):
        try: t = time.mktime(time.strptime(t[:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
        except ValueError: t = 0
    if not t or t < 1e6: return "Never"
    s = max(0, time.time() - t)
    if s < 90: return "Just now"
    for size, word in ((86400, "day"), (3600, "hour"), (60, "minute")):
        if s >= size: n = int(s // size); text = "%d %s%s ago" % (n, word, "" if n == 1 else "s"); break
    return text if s < 86400 * 7 else time.strftime("%Y-%m-%d", time.gmtime(t))

def seconds(t):
    try: return time.mktime(time.strptime((t or "")[:19], "%Y-%m-%dT%H:%M:%S")) - time.timezone
    except ValueError: return 0

def long(m): return "%d min" % m if m < 60 else "%dh %02dm" % (m // 60, m % 60)

def called(i):
    if i.get("Type") == "Episode": return "%s S%s E%s" % (i.get("SeriesName") or i.get("Name"), i.get("ParentIndexNumber", "?"), i.get("IndexNumber", "?"))
    return i.get("Name") or "?"

def count(db, api):
    """Once a minute, for ever: adds one minute to each title that is playing now."""
    cleaned = 0
    while True:
        begin = time.time()
        try:
            now = int(begin); rows = {}
            for s in api("GET", "/Sessions?activeWithinSeconds=180"):
                i = s.get("NowPlayingItem"); u = (s.get("UserId") or "").replace("-", "")
                if i and u and not (s.get("PlayState") or {}).get("IsPaused"): rows[u, i["Id"]] = (time.strftime("%Y-%m-%d", time.gmtime()), u, i["Id"], called(i), i.get("Type"), 1, now)
            if rows or now - cleaned > 86400:
                c = db()
                try:
                    with c:
                        c.executemany("insert into plays values(?,?,?,?,?,?,?) on conflict(day,user,item) do update set minutes=minutes+1, last=excluded.last, name=excluded.name", rows.values())
                        if now - cleaned > 86400: c.execute("delete from plays where day<?", (time.strftime("%Y-%m-%d", time.gmtime(now - KEEP_DAYS * 86400)),)); cleaned = now
                finally: c.close()
        except Exception as x: print("activity:", type(x).__name__, flush=True)
        time.sleep(max(5, 60 - (time.time() - begin)))

def tabs(view): return '<nav class="tabs" aria-label="Admin pages">%s</nav>' % "".join('<a href="%s"%s>%s</a>' % (A + ("?view=" + v if v else ""), ' aria-current="page"' if v == view else "", n) for v, n in TABS)
def user_link(uid, name): return '<a href="%s?view=user&amp;id=%s">%s</a>' % (A, E(uid), E(name))
def table(heads, rows, empty):
    if not rows: return '<p class="soft">%s</p>' % empty
    return "<table class=\"plain\"><thead><tr>%s</tr></thead><tbody>%s</tbody></table>" % ("".join("<th>%s</th>" % h for h in heads), "".join("<tr>%s</tr>" % "".join('<td data-l="%s">%s</td>' % (h, x if x != "" else '<span class="none">None</span>') for h, x in zip(heads, r)) for r in rows))

def log(api, kinds=None, user=None, most=1000):
    q = {"limit": most}
    e = api("GET", "/System/ActivityLog/Entries?" + urllib.parse.urlencode(q)).get("Items", [])
    return [x for x in e if (x["Type"] in kinds if kinds else x["Type"] not in KINDS["connections"][1]) and (not user or (x.get("UserId") or "").replace("-", "") == user)]
def feed(entries):
    if not entries: return '<p class="soft">Nothing in the last 30 days.</p>'
    return '<ul class="feed">%s</ul>' % "".join('<li%s>%s<small>%s%s</small></li>' % (' class="bad"' if x.get("Severity") in ("Error", "Warning") else "", E(x["Name"]), ago(x["Date"]), " · " + E(x["ShortOverview"]) if x.get("ShortOverview") else "") for x in entries)

def comment_feed(rows, button, names, who=True):
    """rows: id, item, user, name, text, spoiler, created, title"""
    if not rows: return '<p class="soft">No comments.</p>'
    return '<ul class="feed">%s</ul>' % "".join('<li>%s<b>%s</b>%s<br><span dir="auto" style="white-space:pre-wrap">%s</span><small>%s</small><div class="acts">%s</div></li>' % (
        (user_link(r[2], r[3]) if r[2] in names else E(r[3])) + " on " if who else "", E(r[7] or r[1]), ' <span class="tag off">Spoiler</span>' if r[5] else "", E(r[4]), ago(r[6]), button("uncomment", r[0], "Delete", True)) for r in rows)
COMMENTS = "select c.id,c.item,c.user,c.name,c.text,c.spoiler or c.marked,c.created,t.name from comments c left join titles t on t.item=c.item "

def overview(c, api):
    now = time.time(); day = lambda n: time.strftime("%Y-%m-%d", time.gmtime(now - n * 86400)); users = {u["Id"]: u for u in api("GET", "/Users")}; one = lambda q, *a: c.execute(q, a).fetchone()[0] or 0
    playing = [s for s in api("GET", "/Sessions?activeWithinSeconds=180") if s.get("NowPlayingItem")]; entries = log(api); seen = [seconds(u.get("LastActivityDate")) for u in users.values()]
    failed = sum(1 for x in entries if x["Type"] == "AuthenticationFailed" and seconds(x["Date"]) > now - 86400)
    nums = (("Watching now", len(playing)), ("Active in 24 hours", sum(t > now - 86400 for t in seen)), ("Active in 7 days", sum(t > now - 7 * 86400 for t in seen)), ("All users", len(users)), ("Watch time, 7 days", long(one("select sum(minutes) from plays where day>?", day(7)))),
            ("New accounts, 7 days", one("select count(*) from signups where created>?", now - 7 * 86400)), ("Comments, 7 days", one("select count(*) from comments where created>?", now - 7 * 86400)), ("Ratings, 7 days", one("select count(*) from scores where created>?", now - 7 * 86400)), ("Failed logins, 24 hours", failed))
    rows = []
    for s in playing:
        i, p = s["NowPlayingItem"], s.get("PlayState") or {}; at, all = p.get("PositionTicks") or 0, i.get("RunTimeTicks") or 0
        state = "Paused" if p.get("IsPaused") else {"DirectPlay": "Direct", "DirectStream": "Direct stream", "Transcode": "Converting"}.get(p.get("PlayMethod"), "Playing")
        rows.append((user_link((s.get("UserId") or "").replace("-", ""), s.get("UserName") or "?"), E(called(i)), "%d%%" % (100 * at / all) if all else "Live", state, E("%s, %s" % (s.get("DeviceName") or "?", s.get("Client") or "?")), E(s.get("RemoteEndPoint") or "")))
    days = {r[0]: r[1] for r in c.execute("select day,sum(minutes) from plays where day>? group by day", (day(14),))}; most = max(list(days.values()) + [1]); since = one("select min(day) from plays")
    bars = "".join('<li><b>%s</b><i style="height:%d%%"></i><span>%s</span></li>' % ("%.1f" % (days.get(d, 0) / 60), 78 * days.get(d, 0) / most, d[5:]) for d in (day(n) for n in range(13, -1, -1)))
    top = c.execute("select max(name),sum(minutes) m,count(distinct user) from plays where day>? and kind<>'TvChannel' group by name order by m desc limit 10", (day(30),)).fetchall()
    fans = c.execute("select user,sum(minutes) m,count(distinct item),max(last) from plays where day>? group by user order by m desc limit 10", (day(30),)).fetchall()
    live = c.execute("select name,sum(minutes) m,count(distinct user) from plays where day>? and kind='TvChannel' group by name order by m desc limit 10", (day(30),)).fetchall()
    return '<meta http-equiv="refresh" content="60"><dl class="nums">%s</dl><h2>Watching now</h2>%s<h2>Hours watched each day</h2>%s<div class="two"><section><h2>Most watched, 30 days</h2>%s</section><section><h2>Most active users, 30 days</h2>%s</section><section><h2>Live TV, 30 days</h2>%s</section><section><h2>Latest activity</h2>%s</section></div>' % (
        "".join("<div><dt>%s</dt><dd>%s</dd></div>" % n for n in nums), table(("User", "Title", "Progress", "Playback", "Device", "Address"), rows, "Nobody is watching right now."),
        '<ol class="days">%s</ol><p class="soft">Counted since %s. Dates are UTC.</p>' % (bars, since) if since else '<p class="soft">Watch time is counted from now on. The first minutes appear when somebody plays something.</p>',
        table(("Title", "Time", "Users"), [(E(r[0]), long(r[1]), r[2]) for r in top], "Nothing yet."), table(("User", "Time", "Titles", "Last played"), [(user_link(r[0], users[r[0]]["Name"]) if r[0] in users else "Deleted user", long(r[1]), r[2], ago(r[3])) for r in fans], "Nothing yet."),
        table(("Channel", "Time", "Users"), [(E(r[0]), long(r[1]), r[2]) for r in live], "Nothing yet."), feed(entries[:10]))

def activity(api, query):
    kind = query.get("kind", ""); kind = kind if kind in KINDS else ""; start = int(query["start"]) if re.match(r"^\d{1,5}\Z", query.get("start", "")) else 0; e = log(api, KINDS[kind][1] if kind else None, most=5000)
    link = lambda k, s, text, cur=False: '<a href="%s?view=activity&amp;kind=%s&amp;start=%d"%s>%s</a>' % (A, k, s, ' aria-current="true"' if cur else "", text)
    return '<nav class="tabs" aria-label="Filter">%s</nav>%s<div class="tabs">%s%s</div>' % ("".join(link(k, 0, n, k == kind) for k, n in [("", "Everything")] + [(k, v[0]) for k, v in KINDS.items()]), feed(e[start:start + 50]), link(kind, max(0, start - 50), "Newer") if start else "", link(kind, start + 50, "Older") if len(e) > start + 50 else "")

def user_page(c, api, uid, button):
    u = api("GET", "/Users/" + uid); s = c.execute("select email,mobile,created from signups where lower(username)=lower(?)", (u["Name"],)).fetchone() or ("", "", 0); admin = u["Policy"]["IsAdministrator"]; day = lambda n: time.strftime("%Y-%m-%d", time.gmtime(time.time() - n * 86400))
    minutes = lambda n: c.execute("select sum(minutes) from plays where user=? and day>?", (uid, day(n))).fetchone()[0] or 0
    try: devices = api("GET", "/Devices?userId=" + uid).get("Items", [])
    except (OSError, ValueError): devices = []
    plays = c.execute("select name,sum(minutes),max(last) l from plays where user=? group by item order by l desc limit 30", (uid,)).fetchall(); scores = c.execute("select t.name,s.item,s.stars,s.created from scores s left join titles t on t.item=s.item where s.user=? order by s.created desc limit 50", (uid,)).fetchall()
    nums = (("Last seen", ago(u.get("LastActivityDate"))), ("Last login", ago(u.get("LastLoginDate"))), ("Watch time, 7 days", long(minutes(7))), ("Watch time, 30 days", long(minutes(30))))
    off = u["Policy"]["IsDisabled"]; acts = "" if admin else '<div class="acts" style="justify-content:flex-start;margin-bottom:1rem">%s%s%s</div>' % (button("password", uid, "New password"), button("enable" if off else "disable", uid, "Enable" if off else "Disable"), button("delete", uid, "Delete", True))
    return u["Name"], '<p><span class="tag%s">%s</span> %s</p><dl class="nums">%s</dl>%s<div class="two"><section><h2>Watched</h2>%s</section><section><h2>Devices</h2>%s</section><section><h2>Comments</h2>%s</section><section><h2>Ratings</h2>%s</section></div><h2>Activity</h2>%s' % (
        " off" if off else "", "Disabled" if off else "Admin" if admin else "Active", E(" · ".join(x for x in (s[0], s[1], "joined " + time.strftime("%Y-%m-%d", time.gmtime(s[2])) if s[2] else "") if x)), "".join("<div><dt>%s</dt><dd>%s</dd></div>" % n for n in nums), acts,
        table(("Title", "Time", "Last played"), [(E(r[0]), long(r[1]), ago(r[2])) for r in plays], "Nothing counted yet."), table(("Device", "App", "Last used"), [(E(d.get("CustomName") or d.get("Name")), E(d.get("AppName")), ago(d.get("DateLastActivity"))) for d in sorted(devices, key=lambda d: d.get("DateLastActivity") or "", reverse=True)[:20]], "None."),
        comment_feed(c.execute(COMMENTS + "where c.user=? order by c.id desc limit 50", (uid,)).fetchall(), button, (), False), table(("Title", "Stars", "When"), [(E(r[0] or r[1]), "%d / 5" % r[2], ago(r[3])) for r in scores], "No ratings."), feed(log(api, None, uid)[:50]))
