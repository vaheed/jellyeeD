"""Live TV list for Jellyfin: takes public channels from iptv-org, tests that video really arrives, and keeps only working ones.

Jellyfin reads http://127.0.0.1:18098/tv/channels.m3u. Each channel has a fixed address (/tv/ID.m3u8) that leads to the
link that works now, so favourites survive when a link changes. These addresses are not public: nginx does not pass /tv/.
"""
import json, os, re, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
SRC = "https://iptv-org.github.io/api/"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
EVERY = 6 * 3600
# Hosts that re-stream other people's channels. Only the broadcasters' own addresses are used.
SKIP = re.compile(r"^https?://([^/]*\.)?(antik\.sk|jmp2\.uk|freem3u\.xyz|onrender\.com|protv\.ro|dens\.tv|smartplaytv\.in|tangotv\.in|pishow\.tv|ektv\.in|mjh\.nz|githubusercontent\.com|omxx\.net|playstop\.me|livetvstream\.co\.uk|bonus-tv\.ru|cdn-redge\.media|iptvperu\.tv|\d+\.\d+\.\d+\.\d+)[:/]")

def get(url, limit=4_000_000, timeout=10):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=timeout) as r:
        return r.geturl(), r.read(limit)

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
    """True when the newest piece of video can really be downloaded."""
    try:
        for _ in range(3):  # master list, quality list, video
            base, d = get(url); t = d.decode("utf-8", "replace")
            if not t.lstrip("\ufeff \r\n").startswith("#EXTM3U"): return False
            if re.search(r"#EXT-X-(SESSION-)?KEY:.*(SAMPLE-AES|skd:|widevine)", t): return False
            lines = [x.strip() for x in t.splitlines() if x.strip()]; urls = [x for x in lines if x[0] != "#"]
            if not urls: return False
            if "#EXT-X-STREAM-INF" in t: to, small = one_quality(t, base); url = to or (small and small.split()[-1]) or urllib.parse.urljoin(base, urls[0]); continue
            _, seg = get(urllib.parse.urljoin(base, urls[-1]), 60_000)
            return len(seg) >= 8_000 and b"<html" not in seg[:500].lower()
    except Exception: return False
    return False

def config(path):
    out = {"persian": [], "world": [], "hide": []}; part = None
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line[0] == "#": continue
        if line[0] == "[": part = line.strip("[]"); continue
        out[part].append(line)
    return out

def build(data, conf):
    f = data + "/tv.json"
    try: old = json.load(open(f))
    except (OSError, ValueError): old = {"channels": {}, "next": {"fa": 1, "world": 501}}
    load = lambda n: json.loads(get(SRC + n + ".json", 60_000_000, 60)[1].decode())
    channels = {c["id"]: c for c in load("channels")}; feeds = load("feeds"); streams = {}; blocked = {b["channel"] for b in load("blocklist")}
    logos = {}
    for l in load("logos"):
        if l["in_use"] and l["format"] in ("PNG", "JPEG", "WebP"): logos.setdefault(l["channel"], l["url"])
    for s in load("streams"):
        if s["channel"] and ".m3u8" in s["url"] and not SKIP.match(s["url"]) and not s["referrer"] and not s["user_agent"] and "Geo-blocked" not in s["labels"]: streams.setdefault(s["channel"], []).append(s)
    size = lambda s: -min(int(re.sub(r"\D", "", s["quality"] or "") or 0), 1080)
    c = config(conf); hide = set(c["hide"]) | blocked; want = []
    fa = {x["channel"] for x in feeds if "fas" in x["languages"]}
    rest = sorted((i for i in fa if i in channels and i not in c["persian"]), key=lambda i: ("religious" in channels[i]["categories"], channels[i]["name"].lower()))
    for i in c["persian"] + rest:
        if i in channels and i not in hide and not channels[i]["is_nsfw"]: want.append((i, channels[i]["name"], "fa", i, [s["url"] for s in sorted(streams.get(i, []), key=size)]))
    for line in c["world"]:
        name, _, src = (x.strip() for x in line.partition("|"))
        if src.startswith("http"): want.append((re.sub(r"\W", "", name), name, "world", None, [src])); continue
        i, _, feed = src.partition("@")
        if i in hide: continue
        want.append((src.replace("@", "-"), name, "world", i, [s["url"] for s in sorted(streams.get(i, []), key=size) if not feed or (s["feed"] or "").startswith(feed)]))
    def test(w):
        key, name, group, logo, urls = w; was = old["channels"].get(key, {})
        for u in dict.fromkeys(([was["url"]] if was.get("url") in urls else []) + urls[:6]):
            if works(u) or (time.sleep(2) or works(u)): return key, u
        return key, None
    with ThreadPoolExecutor(16) as pool: found = dict(pool.map(test, want))
    if sum(bool(u) for u in found.values()) < len(old["channels"]) / 3: raise OSError("too few channels answered, keeping the old list")
    new = {"next": old["next"], "channels": {}}
    for key, name, group, logo, urls in want:
        was = old["channels"].get(key); url = found[key]; missed = 0 if url else (was["missed"] + 1 if was else 9)
        if missed >= 3: continue  # gone after three failed checks (18 hours)
        if was and was["group"] == group: number = was["number"]
        else: number = new["next"][group]; new["next"][group] += 1
        new["channels"][key] = {"name": name, "group": group, "number": number, "logo": logos.get(logo, ""), "url": url or was["url"], "missed": missed}
    with open(f + ".tmp", "w") as h: json.dump(new, h)
    os.replace(f + ".tmp", f)
    return set(new["channels"]) != set(old["channels"]), len(want), new["channels"]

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

def link(data, key):
    try: return json.load(open(data + "/tv.json"))["channels"][key]["url"]
    except (OSError, ValueError, KeyError): return None

if __name__ == "__main__":
    t = time.time(); changed, n, ch = build(sys.argv[1], sys.argv[2])
    print("tested", n, "working", len(ch), "persian", sum(c["group"] == "fa" for c in ch.values()), "seconds", int(time.time() - t))
    print("logos", logos(sys.argv[1], 40))
    for g in ("fa", "world"): print(g, ", ".join(c["name"] for c in ch.values() if c["group"] == g))
