"""Comments and stars of the users, and the ratings of IMDb, Rotten Tomatoes and Metacritic, for the page of each movie, show, season and episode.

Every request carries the visitor's Jellyfin token. Jellyfin itself says who that is and whether this person may see the title,
so nobody can read or write comments without an account or in a library that is closed for them.
The ratings are the ones Jellyfin already downloaded from OMDb. Nothing is loaded from the internet here or in the browser.
"""
import collections, glob, hashlib, json, os, re, threading, time, urllib.error, urllib.parse, urllib.request
import browse
API = "http://127.0.0.1:18097"
OMDB = os.environ.get("OMDB_CACHE", "/omdb")   # Jellyfin's folder with the answers of OMDb, read only
KINDS = ("Movie", "Series", "Season", "Episode", "Video", "MusicVideo")
LONGEST, PER_MINUTE, SHOWN = 1000, 5, 300
LOCK = threading.Lock()
KNOWN = {}   # short memory: (token) -> user, (token, item) -> key
RECENT = collections.defaultdict(collections.deque)   # user -> times of the last comments

class Refused(Exception):
    def __init__(self, code, text): self.code, self.text = code, text

def tables(c):
    c.execute("create table if not exists comments(id integer primary key, item text, user text, name text, text text, spoiler integer, marked integer default 0, created integer)")
    c.execute("create index if not exists comments_item on comments(item, id)")
    c.execute("create table if not exists ratings(id text primary key, imdb real, votes integer, tomatoes integer, metacritic integer)")
    c.execute("create table if not exists origins(id text primary key, countries text)")
    c.execute("create table if not exists scores(item text, user text, stars integer, created integer, primary key(item, user))")

def ask(path, token):
    r = urllib.request.Request(API + path, headers={"Authorization": 'MediaBrowser Token="%s"' % token})
    try:
        with urllib.request.urlopen(r, timeout=15) as x: return json.loads(x.read().decode())
    except urllib.error.HTTPError as x:
        if x.code in (401, 403): raise Refused(401, "Please log in again.")
        if x.code in (400, 404): raise Refused(404, "Not found.")
        raise

def remember(name, load):
    now = time.time(); v = KNOWN.get(name)
    if v and v[0] > now: return v[1]
    v = load()
    if len(KNOWN) > 2000: KNOWN.clear()
    KNOWN[name] = (now + 60, v); return v

def who(header):
    m = re.search(r'Token="?([0-9A-Za-z]{16,128})"?', header or "")
    if not m: raise Refused(401, "Please log in again.")
    token = m.group(1); secret = hashlib.sha256(token.encode()).hexdigest()
    u = remember(secret, lambda: ask("/Users/Me", token))   # an API key has no user and is refused here
    return token, secret, {"id": u["Id"], "name": u["Name"], "admin": bool(u["Policy"]["IsAdministrator"])}

def title(item, token, secret, user):
    """The name under which comments are kept. It is the IMDb or TMDB number if there is one, so comments stay when a file is replaced."""
    if not re.match(r"^[0-9a-f]{32}\Z", item or ""): raise Refused(400, "Not found.")
    def load():
        i = ask("/Items/%s?userId=%s" % (item, user["id"]), token)
        if i.get("Type") not in KINDS: raise Refused(404, "Not found.")
        p = {k.lower(): str(v) for k, v in (i.get("ProviderIds") or {}).items() if v}; imdb = p.get("imdb", "")
        return ("imdb:" + imdb if imdb else "tmdb:%s:%s" % (i["Type"], p["tmdb"]) if "tmdb" in p and i["Type"] != "Season" else "item:" + item), imdb, ("%s S%s E%s" % (i.get("SeriesName"), i.get("ParentIndexNumber", "?"), i.get("IndexNumber", "?")) if i["Type"] == "Episode" else "%s, %s" % (i.get("SeriesName"), i.get("Name")) if i["Type"] == "Season" else i.get("Name") or "?")
    return remember((secret, item), load)

def rating(c, ids):
    out = {}
    for i in ids:
        r = c.execute("select imdb,votes,tomatoes,metacritic from ratings where id=?", (i,)).fetchone()
        if r: out[i] = dict(zip(("imdb", "votes", "tomatoes", "metacritic"), r))
    return out

def score(c, key, user):
    """The average of the users of this server, and what this user gave."""
    a, n = c.execute("select avg(stars),count(*) from scores where item=?", (key,)).fetchone(); m = c.execute("select stars from scores where item=? and user=?", (key, user["id"])).fetchone()
    return {"average": a, "count": n, "mine": m[0] if m else 0}

def answer(db, method, path, query, header, body):
    """Returns the answer as data. Raises Refused."""
    token, secret, user = who(header); c = db()
    try:
        if path == "/custom/ratings" and method == "GET":
            return rating(c, [i for i in query.get("ids", "").split(",")[:50] if re.match(r"^tt\d{5,12}\Z", i)])
        if path == "/custom/browse" and method == "GET": return browse.answer(db, query, token, user, ask)
        if path == "/custom/scores" and method == "POST":   # one rating for each user and title, 0 takes it back
            stars = body.get("stars")
            if type(stars) is not int or not 0 <= stars <= 5: raise Refused(400, "Please choose 1 to 5 stars.")
            key, _, name = title(body.get("item"), token, secret, user)
            with LOCK, c:
                c.execute("insert or replace into titles values(?,?)", (key, name))
                if stars: c.execute("insert or replace into scores values(?,?,?,?)", (key, user["id"], stars, int(time.time())))
                else: c.execute("delete from scores where item=? and user=?", (key, user["id"]))
            return score(c, key, user)
        m = re.match(r"^/custom/comments/(\d{1,15})(/spoiler)?\Z", path)
        if m:
            r = c.execute("select item,user from comments where id=?", (int(m.group(1)),)).fetchone()
            if not r: raise Refused(404, "Not found.")
            if method == "DELETE" and not m.group(2):
                if r[1] != user["id"] and not user["admin"]: raise Refused(403, "This is not your comment.")
                with LOCK, c: c.execute("delete from comments where id=?", (int(m.group(1)),))
                return {}
            if method == "POST" and m.group(2):   # only somebody who can open the title may mark a comment there
                if title(body.get("item"), token, secret, user)[0] != r[0]: raise Refused(404, "Not found.")
                with LOCK, c: c.execute("update comments set marked=1 where id=?", (int(m.group(1)),))
                return {}
            raise Refused(405, "Not found.")
        if path != "/custom/comments": raise Refused(404, "Not found.")
        if method == "GET":
            key, imdb, _ = title(query.get("item"), token, secret, user)
            rows = c.execute("select id,user,name,text,spoiler or marked,created,(select stars from scores s where s.item=c.item and s.user=c.user) from comments c where item=? order by id desc limit ?", (key, SHOWN)).fetchall()
            return {"score": score(c, key, user), "ratings": rating(c, [imdb]).get(imdb) if imdb else None, "comments": [
                {"id": r[0], "name": r[2], "text": r[3], "spoiler": bool(r[4]), "created": r[5], "stars": r[6], "mine": r[1] == user["id"], "remove": r[1] == user["id"] or user["admin"]} for r in rows]}
        if method == "POST":
            text, spoiler = body.get("text"), body.get("spoiler")
            if not isinstance(text, str) or not text.strip(): raise Refused(400, "Please write something.")
            if not isinstance(spoiler, bool): raise Refused(400, "Please choose if this is a spoiler.")
            text = re.sub(r"\n{3,}", "\n\n", re.sub(r"[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]", "", text.replace("\r\n", "\n"))).strip()
            if not text: raise Refused(400, "Please write something.")
            if len(text) > LONGEST: raise Refused(400, "This comment is too long.")
            key, _, name = title(body.get("item"), token, secret, user); now = time.time()
            with LOCK:
                q = RECENT[user["id"]]
                while q and q[0] < now - 60: q.popleft()
                if len(q) >= PER_MINUTE: raise Refused(429, "Too many comments. Please wait a minute.")
                q.append(now)
                with c: c.execute("insert or replace into titles values(?,?)", (key, name)); c.execute("insert into comments(item,user,name,text,spoiler,created) values(?,?,?,?,?,?)", (key, user["id"], user["name"], text, int(spoiler), int(now)))
            return {}
        raise Refused(405, "Not found.")
    finally: c.close()

def handle(h, db, method):
    """Answers one request of the web server in signup.py."""
    path, _, query = h.path.partition("?"); code, data = 200, {}
    try:
        body = {}
        if method == "POST":
            try: n = int(h.headers.get("Content-Length", "0"))
            except ValueError: n = -1
            if not 0 < n <= 8192: raise Refused(400, "This comment is too long.")
            try: body = json.loads(h.rfile.read(n).decode())
            except ValueError: raise Refused(400, "Not found.")
            if not isinstance(body, dict): raise Refused(400, "Not found.")
        data = answer(db, method, path, dict(urllib.parse.parse_qsl(query)), h.headers.get("Authorization"), body)
    except Refused as x: code, data = x.code, {"error": x.text}
    except Exception as x: print("comments:", type(x).__name__, flush=True); code, data = 503, {"error": "Not available right now."}
    d = json.dumps(data).encode(); h.send_response(code)
    for k, v in (("Content-Type", "application/json"), ("Content-Length", str(len(d))), ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff")): h.send_header(k, v)
    h.end_headers(); h.wfile.write(d)

def forget(db, user):
    """After a user is deleted."""
    c = db()
    try:
        with c: c.execute("delete from comments where user=?", (user,)); c.execute("delete from scores where user=?", (user,)); c.execute("delete from plays where user=?", (user,))
    finally: c.close()

def number(text, most):
    m = re.match(r"^\s*([\d,.]+)", str(text or ""))
    try: n = float(m.group(1).replace(",", ""))
    except (AttributeError, ValueError): return None
    return n if 0 <= n <= most else None

def read_ratings(db, since=0):
    """Copies new answers of OMDb to our database, because Jellyfin empties its folder from time to time."""
    found, places, newest = [], [], since
    for f in glob.glob(OMDB + "/tt*.json"):
        i = os.path.basename(f)[:-5]
        try:
            at = os.path.getmtime(f)
            if at <= since or not re.match(r"^tt\d+\Z", i): continue
            d = json.load(open(f, encoding="utf-8-sig"))
        except (OSError, ValueError): continue
        newest = max(newest, at); r = {x.get("Source"): x.get("Value") for x in d.get("Ratings") or []}
        row = (number(d.get("imdbRating") or r.get("Internet Movie Database"), 10), number(d.get("imdbVotes"), 1e10), number(r.get("Rotten Tomatoes"), 100), number(r.get("Metacritic") or d.get("Metascore"), 100))
        if d.get("Country") not in (None, "", "N/A"): places.append((i, d["Country"]))
        if any(x is not None for x in row): found.append((i,) + row)
    if found or places:
        c = db()
        try:
            with c: c.executemany("insert or replace into ratings values(?,?,?,?,?)", found); c.executemany("insert or replace into origins values(?,?)", places)
        finally: c.close()
    return newest, len(found)

def keep_ratings(db):
    since = 0
    while True:
        try:
            since, n = read_ratings(db, since)
            if n: print("ratings: %d titles" % n, flush=True)
        except Exception as x: print("ratings:", type(x).__name__, flush=True)
        time.sleep(900)
