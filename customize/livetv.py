"""Live TV list for Jellyfin: takes public channels from iptv-org, tests that video really arrives, and keeps only working ones.

Jellyfin reads http://127.0.0.1:18098/tv/channels.m3u. Each channel has a fixed address (/tv/ID.m3u8), so
favourites survive when the link of the broadcaster changes. relay.py answers there. These addresses are not public: nginx does not pass /tv/.
"""
import http.client, json, os, re, ssl, sys, threading, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
SRC = "https://iptv-org.github.io/api/"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
EVERY = 3600
SLOW = 0.9  # a channel is removed when a piece of video takes longer than this part of its playing time to arrive
# Hosts that re-stream other people's channels. Only the broadcasters' own addresses are used.
SKIP = re.compile(r"^https?://([^/]*\.)?(antik\.sk|jmp2\.uk|freem3u\.xyz|onrender\.com|protv\.ro|dens\.tv|smartplaytv\.in|tangotv\.in|pishow\.tv|ektv\.in|mjh\.nz|githubusercontent\.com|omxx\.net|playstop\.me|livetvstream\.co\.uk|bonus-tv\.ru|cdn-redge\.media|iptvperu\.tv|\d+\.\d+\.\d+\.\d+)[:/]")

TLS = ssl.create_default_context()
IDLE = {}  # (scheme, host) -> open connections; a new one costs about half a second to a far broadcaster
IDLE_LOCK = threading.Lock()

def get(url, limit=4_000_000, timeout=10):
    """Downloads over an open connection when there is one. Returns (final address, bytes)."""
    for _ in range(6):  # redirects
        u = urllib.parse.urlsplit(url); where = (u.scheme, u.netloc)
        if u.scheme not in ("http", "https"): raise OSError("not a web address")
        path = urllib.parse.quote(u.path or "/", safe="/%:=&;@+$,!~*'()[]") + ("?" + urllib.parse.quote(u.query, safe="/%:=&;@+$,!~*'()[]?") if u.query else "")
        while True:
            with IDLE_LOCK:
                old = [x for x in IDLE.pop(where, []) if time.time() - x[1] < 20]; c = old.pop()[0] if old else None
                if old: IDLE[where] = old
            used = c is not None
            if not used: c = http.client.HTTPSConnection(u.netloc, timeout=timeout, context=TLS) if u.scheme == "https" else http.client.HTTPConnection(u.netloc, timeout=timeout)
            try:
                if used: c.sock.settimeout(timeout)
                c.request("GET", path, headers={"User-Agent": UA, "Accept": "*/*"}); r = c.getresponse(); break
            except (OSError, http.client.HTTPException, AttributeError):
                c.close()
                if not used: raise  # an old connection may have been closed by the other side: try the next one
        try: d = r.read(limit)
        except BaseException: c.close(); raise
        if r.isclosed() and not r.will_close:
            with IDLE_LOCK: IDLE.setdefault(where, []).append((c, time.time()))
        else: c.close()
        if r.status in (301, 302, 303, 307, 308) and r.headers.get("Location"): url = urllib.parse.urljoin(url, r.headers["Location"]); continue
        if r.status not in (200, 206): raise urllib.error.HTTPError(url, r.status, r.reason, r.headers, None)
        return url, d
    raise OSError("too many redirects")

def one_quality(text, base):
    """From a list of quality levels keeps one: the best up to 720p, H.264 if there is a choice. Jellyfin would open all of them
    first and start slowly, and it re-encodes 1080p for many players. Returns (address, None) or (None, small list with its sound track)."""
    lines = [x.strip() for x in text.splitlines() if x.strip()]; levels = []
    for n, x in enumerate(lines[:-1]):
        if x.startswith("#EXT-X-STREAM-INF:"):
            a = {k: v.strip('"') for k, v in re.findall(r'([A-Z0-9-]+)=("[^"]*"|[^,]*)', x)}
            u = next((y for y in lines[n + 1:] if y[0] != "#"), None); h = int((a.get("RESOLUTION", "0x0").lower().split("x") + ["0"])[1] or 0); c = a.get("CODECS", "")
            if u and not (c and not re.search(r"avc|hvc|hev|vp|av0", c)): levels.append((not re.search(r"hvc|hev|vp|av0", c), h <= 720, h if h <= 720 else -h, int(a.get("BANDWIDTH", 0)), u, x, a.get("AUDIO")))
    if not levels: return None, None
    *_, u, info, audio = max(levels); u = urllib.parse.urljoin(base, u)
    tracks = [x for x in lines if x.startswith("#EXT-X-MEDIA:") and "TYPE=AUDIO" in x and audio and 'GROUP-ID="%s"' % audio in x and "URI=" in x]
    if not tracks: return u, None
    t = next((x for x in tracks if "DEFAULT=YES" in x), tracks[0]); t = re.sub(r'URI="([^"]*)"', lambda m: 'URI="%s"' % urllib.parse.urljoin(base, m.group(1)), t)
    info = re.sub(r',(SUBTITLES|CLOSED-CAPTIONS|VIDEO)=("[^"]*"|[^,]*)', "", info)
    return None, "#EXTM3U\n%s\n%s\n%s\n" % (t, info, u)

def play(url):
    """What Jellyfin gets for a channel: (address to go to, None) or (None, list)."""
    try:
        base, d = get(url, timeout=6); to, body = one_quality(d.decode("utf-8", "replace"), base)
        return (to, body) if to or body else (url, None)
    except Exception: return url, None

def works(url):
    """True when the channel really plays: the newest piece of video arrives faster than it plays, and new pieces keep coming."""
    try:
        to, small = play(url); url = to or small.split()[-1]
        def newest():
            base, d = get(url); t = d.decode("utf-8", "replace")
            if not t.lstrip("\ufeff \r\n").startswith("#EXTM3U") or re.search(r"#EXT-X-(SESSION-)?KEY:.*(SAMPLE-AES|skd:|widevine)", t): return None
            lines = [x.strip() for x in t.splitlines() if x.strip()]; urls = [x for x in lines if x[0] != "#"]; secs = re.findall(r"#EXTINF:\s*([\d.]+)", t)
            return urls and secs and (urllib.parse.urljoin(base, urls[-1]), float(secs[-1]) or 1, re.findall(r"#EXT-X-MEDIA-SEQUENCE:\s*(\d+)", t), len(urls), "#EXT-X-ENDLIST" in t)
        one = newest()
        if not one: return False
        start = time.time()
        with urllib.request.urlopen(urllib.request.Request(one[0], headers={"User-Agent": UA}), timeout=10) as r:
            seg = b""; size = int(r.headers.get("Content-Length") or 0)
            while len(seg) < 1_500_000 and time.time() - start < 15:
                d = r.read(65536)
                if not d: break
                seg += d
        if len(seg) < 8_000 or b"<html" in seg[:500].lower(): return False
        if (time.time() - start) * max(size, len(seg)) / len(seg) > one[1] * SLOW: return False
        if one[4]: return True  # a finished list, it does not grow
        for _ in range(3):
            time.sleep(min(one[1] + 1, 12)); two = newest()
            if two and (two[0], two[2], two[3]) != (one[0], one[2], one[3]): return True
    except Exception: return False
    return False

# Religious channels are never shown. The list of iptv-org does not mark all of them, so names and a few ids are checked too.
FAITH = re.compile(r"quran|islam|imam ?hus|\bchrist(ian)?\b|church|gospel|jesus|bible|catholic|\bGod\b|\ballah|rasoulallah|velayat|valiasr|marjaeyat|nejat|labbayk|tekye|hadi ?tv|salaa?m ?tv|jannatul|mahfel|diyanet|ramadan|makkah|madinah|\bTBN|\bEWTN", re.I)
FAITH_IDS = {"RazaviTV.ir", "SemerkandTV.tr", "MeltemTV.tr"}
def religious(c): return "religious" in c["categories"] or c["id"] in FAITH_IDS or any(FAITH.search(n) for n in [c["name"]] + c["alt_names"])

LANGUAGES = {"fas": "fa", "eng": "en", "ara": "ar", "tur": "tr", "deu": "de", "fra": "fr", "spa": "es", "ita": "it", "rus": "ru", "por": "pt", "hin": "hi", "urd": "ur", "pus": "ps", "prs": "fa-AF", "aze": "az", "hye": "hy", "kat": "ka", "kor": "ko", "jpn": "ja", "zho": "zh", "ukr": "uk", "kur": "ku", "ckb": "ku", "kmr": "ku", "sdh": "ku"}

def config(path):
    out = {"persian": [], "world": [], "hide": []}; part = None
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line[0] == "#": continue
        if line[0] == "[": part = line.strip("[]"); continue
        out[part].append(line)
    return out

def pick_logos(all, feeds):
    """channel, or channel-feed -> address. A logo of another feed can be the one of a local station, so it is never used for the channel."""
    main = {(x["channel"], x["id"]) for x in feeds if x["is_main"]}; out = {}
    for l in sorted(all, key=lambda l: bool(l["feed"])):
        if not l["in_use"] or l["format"] not in ("PNG", "JPEG", "WebP"): continue
        if l["feed"]: out.setdefault(l["channel"] + "-" + l["feed"], l["url"])
        if not l["feed"] or (l["channel"], l["feed"]) in main: out.setdefault(l["channel"], l["url"])
    return out

def build(data, conf, minutes=None):
    """minutes: how long each channel was watched lately. The most watched come first, then the order of tv-channels.txt."""
    minutes = minutes or {}; f = data + "/tv.json"
    try: old = json.load(open(f))
    except (OSError, ValueError): old = {"channels": {}, "next": {"fa": 1, "world": 501}}
    load = lambda n: json.loads(get(SRC + n + ".json", 60_000_000, 60)[1].decode())
    channels = {c["id"]: c for c in load("channels")}; feeds = load("feeds"); streams = {}; blocked = {b["channel"] for b in load("blocklist")}
    logos = pick_logos(load("logos"), feeds)
    for s in load("streams"):
        if s["channel"] and ".m3u8" in s["url"] and not SKIP.match(s["url"]) and not s["referrer"] and not s["user_agent"] and "Geo-blocked" not in s["labels"]: streams.setdefault(s["channel"], []).append(s)
    size = lambda s: -min(int(re.sub(r"\D", "", s["quality"] or "") or 0), 1080)
    c = config(conf); hide = set(c["hide"]) | blocked | {i for i, x in channels.items() if religious(x)}; want = []
    spoken = {}   # channel, and channel with feed -> language
    for x in sorted(feeds, key=lambda x: not x["is_main"]):
        l = next((LANGUAGES[l] for l in x["languages"] if l in LANGUAGES), "")
        spoken.setdefault(x["channel"], l); spoken[x["channel"] + "-" + x["id"]] = l
    fa = {x["channel"] for x in feeds if "fas" in x["languages"]}
    rest = sorted((i for i in fa if i in channels and i not in c["persian"]), key=lambda i: channels[i]["name"].lower())
    for i in c["persian"] + rest:
        if i in channels and i not in hide and not channels[i]["is_nsfw"]: want.append((i, channels[i]["name"], "fa", i, [s["url"] for s in sorted(streams.get(i, []), key=size)]))
    for line in c["world"]:
        name, src, said = ([x.strip() for x in line.split("|")] + ["", ""])[:3]
        if FAITH.search(name): continue
        if src.startswith("http"): spoken[re.sub(r"\W", "", name)] = said; want.append((re.sub(r"\W", "", name), name, "world", None, [src])); continue
        i, _, feed = src.partition("@")
        if i in hide: continue
        want.append((src.replace("@", "-"), name, "world", i, [s["url"] for s in sorted(streams.get(i, []), key=size) if not feed or (s["feed"] or "").startswith(feed)]))
    def test(w):
        key, name, group, logo, urls = w; was = old["channels"].get(key, {})
        for u in dict.fromkeys(([was["url"]] if was.get("url") in urls else []) + urls[:6]):
            if works(u) or (time.sleep(2) or works(u)): return key, u
        return key, None
    with ThreadPoolExecutor(16) as pool: found = dict(pool.map(test, want))
    if sum(bool(u) for u in found.values()) < len(old["channels"]) / 2: raise OSError("too few channels answered, keeping the old list")
    today = time.strftime("%Y-%m-%d"); rank = old.get("ranked") != today  # once a day, so the numbers do not jump while people watch
    new = {"next": {"fa": 1, "world": 501} if rank else old["next"], "ranked": today, "channels": {}, "out": {}}; out = old.get("out", {})
    if rank: want.sort(key=lambda w: -minutes.get(w[0], 0))  # keeps the order of equal ones
    for key, name, group, logo, urls in want:
        was = old["channels"].get(key); url = found[key]
        # A channel that does not play is removed at once. It comes back after two good checks in a row.
        if not url: new["out"][key] = 0; continue
        if key in out and out[key] < 1: new["out"][key] = 1; continue
        if was and was["group"] == group and not rank: number = was["number"]
        else: number = new["next"][group]; new["next"][group] += 1
        new["channels"][key] = {"name": name, "group": group, "number": number, "logo": logos.get(key) or logos.get(logo, ""), "url": url, "kinds": channels.get(logo, {}).get("categories", []), "lang": "fa" if group == "fa" else spoken.get(key) or spoken.get(logo) or "", "country": channels.get(logo, {}).get("country", "").replace("UK", "GB")}
    with open(f + ".tmp", "w") as h: json.dump(new, h)
    os.replace(f + ".tmp", f)
    return {k: c["number"] for k, c in new["channels"].items()} != {k: c["number"] for k, c in old["channels"].items()}, len(want), new["channels"]

def logos(data, seconds=900):
    """Keeps a copy of each logo. The logo hosts refuse fast downloads, so this goes slowly. Returns how many are new."""
    os.makedirs(data + "/logos", exist_ok=True); end = time.time() + seconds; new = 0; refused = {}
    for k, c in json.load(open(data + "/tv.json"))["channels"].items():
        host = urllib.parse.urlsplit(c["logo"]).netloc; f = data + "/logos/" + k
        if not c["logo"] or os.path.exists(f) or refused.get(host, 0) >= 4: continue
        if time.time() > end: break
        try:
            _, d = get(c["logo"], 3_000_000, 15)
            if d[:4] == b"\x89PNG" or d[:3] == b"\xff\xd8\xff" or d[8:12] == b"WEBP":
                with open(f, "wb") as h: h.write(d)
                new += 1
            time.sleep(1)
        except Exception as x:
            if getattr(x, "code", 0) == 429: refused[host] = refused.get(host, 0) + 1; time.sleep(20)
    return new

def logo(data, key):
    if not re.match(r"^[\w.-]+\Z", key) or key[0] == ".": return None
    try: return open(data + "/logos/" + key, "rb").read()
    except OSError: return None

def m3u(data, base):
    out = ["#EXTM3U"]
    for k, c in sorted(json.load(open(data + "/tv.json"))["channels"].items(), key=lambda x: x[1]["number"]):
        out.append('#EXTINF:-1 tvg-id="%s" tvg-chno="%d" %s group-title="%s",%s\n%s/tv/%s.m3u8' % (k, c["number"], ('tvg-logo="%s/tv/logo/%s"' % (base, k)) if os.path.exists(data + "/logos/" + k) else "", "Persian" if c["group"] == "fa" else "World", c["name"].replace("\n", " "), base, k))
    return "\n".join(out) + "\n"

def numbers(data):
    """(number, name) as Jellyfin shows them -> channel"""
    return {(str(c["number"]), c["name"]): k for k, c in json.load(open(data + "/tv.json"))["channels"].items()}

def link(data, key):
    try: return json.load(open(data + "/tv.json"))["channels"][key]["url"]
    except (OSError, ValueError, KeyError): return None

if __name__ == "__main__":
    t = time.time(); changed, n, ch = build(sys.argv[1], sys.argv[2])
    print("tested", n, "working", len(ch), "persian", sum(c["group"] == "fa" for c in ch.values()), "seconds", int(time.time() - t))
    print("logos", logos(sys.argv[1], 40))
    for g in ("fa", "world"): print(g, ", ".join(c["name"] for c in ch.values() if c["group"] == g))
