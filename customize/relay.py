"""Makes live TV start fast. Jellyfin reads each channel from here instead of from the far away broadcaster.

ffmpeg downloads the pieces of a channel one after another, with a new connection for each. This relay downloads them at the
same time and ahead of ffmpeg, tries again when one fails, and keeps them in memory so that all viewers of a channel share
one download. Nothing is downloaded for a channel that nobody watches. nginx does not pass /tv/, so only Jellyfin can use it.
"""
import collections, hashlib, os, re, secrets, threading, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor
import livetv
BASE = "http://127.0.0.1:18098"
MEMORY = 200_000_000   # bytes of video kept, for all channels together
RESOLVED = 3600        # seconds a channel address is used before it is looked up again
POOL = ThreadPoolExecutor(48)
LOCK = threading.RLock()
PIECES = collections.OrderedDict()   # name -> download (a Future)
ADDRESS = collections.OrderedDict()  # name -> broadcaster address
SAME = collections.OrderedDict()     # (path, number) -> name, because some broadcasters sign the same piece again each time
LISTS = {}      # list address -> {"at", "text", "base", "lock", "last"}
CHANNELS = {}   # channel -> (time, address, small list)
VIEWERS = {}    # id -> one open player
PIECE_TYPES = {".ts": "video/mp2t", ".aac": "audio/aac", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".m4s": "video/mp4", ".m4a": "audio/mp4", ".m4v": "video/mp4"}

def download(url):
    for left in (2, 1, 0):
        try: return livetv.get(url, 40_000_000, 10)[1]
        except Exception as x:
            if not left or getattr(x, "code", 0) in (403, 404, 410): raise
            time.sleep(0.3)

def piece(name):
    """The download with this name. It starts now if it is not there yet."""
    with LOCK:
        f = PIECES.get(name)
        if f and f.done() and f.exception(): f = None
        if f: PIECES.move_to_end(name); return f
        url = ADDRESS.get(name)
        if not url: return None
        size = 0
        for k in reversed(list(PIECES)):
            g = PIECES[k]
            if g.done():
                size += 0 if g.exception() else len(g.result())
                if size > MEMORY or g.exception(): del PIECES[k]
        f = PIECES[name] = POOL.submit(download, url); return f

def name_of(url, number, default=".ts"):
    path = url.split("?")[0]
    with LOCK:
        if (path, number) in SAME: return SAME[path, number]
        ext = os.path.splitext(path)[1].lower(); name = hashlib.sha1(url.encode()).hexdigest()[:24] + (ext if ext in PIECE_TYPES else default)
        ADDRESS[name] = url; SAME[path, number] = name
        while len(ADDRESS) > 8000: ADDRESS.popitem(last=False)
        while len(SAME) > 8000: SAME.popitem(last=False)
        return name

def read_list(url):
    """The broadcaster's list of pieces, at most one second old. If it cannot be read, the last good one for up to 20 seconds."""
    with LOCK: l = LISTS.setdefault(url, {"at": 0, "text": None, "base": url, "lock": threading.Lock(), "last": -1})
    with l["lock"]:
        if time.time() - l["at"] < 1: return l
        try:
            base, d = livetv.get(url, timeout=6); t = d.decode("utf-8", "replace")
            if "#EXTINF" not in t: raise OSError("not a list of pieces")
            l.update(at=time.time(), text=t, base=base)
        except Exception:
            if not l["text"] or time.time() - l["at"] > 20: raise
        return l

def rewrite(l, first):
    """Same list with our addresses. A player that has just opened gets only the newest pieces, so it starts close to live."""
    text, base = l["text"], l["base"]; head, items, tags = [], [], []; number = 0; key = part = None; length = []
    full = lambda x: re.sub(r'URI="([^"]*)"', lambda m: 'URI="%s"' % urllib.parse.urljoin(base, m.group(1)), x)
    for x in (y.strip() for y in text.splitlines()):
        if not x or re.match(r"#EXT-X-(PART|PRELOAD-HINT|SERVER-CONTROL|RENDITION-REPORT|DATERANGE|SKIP)|#(?!EXT)", x): continue
        if x.startswith("#EXT-X-MEDIA-SEQUENCE:"): number = int(x.split(":")[1]); continue
        if re.match(r"#EXT(M3U|-X-(VERSION|TARGETDURATION|DISCONTINUITY-SEQUENCE|PLAYLIST-TYPE|INDEPENDENT-SEGMENTS|START|ALLOW-CACHE|ENDLIST))", x): head.append(x); continue
        if x[0] == "#":
            if x.startswith("#EXT-X-KEY"): key = x = full(x)
            if x.startswith("#EXT-X-MAP"): part = x = full(x)
            if x.startswith("#EXTINF:"): length.append(float(re.match(r"#EXTINF:\s*([\d.]+)", x).group(1)))
            tags.append(x)
        else: items.append((tags, urllib.parse.urljoin(base, x), key, part)); tags = []
    ended = any(x.startswith("#EXT-X-ENDLIST") for x in head); direct = "#EXT-X-BYTERANGE" in text or ended; skip = 0
    if first and not ended:
        keep, total = 0, 0.0   # at least two pieces and about 8 seconds
        while keep < len(items) and (keep < 2 or total < 8): keep += 1; total += length[-keep]
        skip = len(items) - keep
    out = [x for x in head if not (skip and "DISCONTINUITY-SEQUENCE" in x) and "ENDLIST" not in x]
    if skip:
        d = next((int(x.split(":")[1]) for x in head if "DISCONTINUITY-SEQUENCE" in x), 0) + sum("#EXT-X-DISCONTINUITY" in i[0] for i in items[:skip])
        if d: out.append("#EXT-X-DISCONTINUITY-SEQUENCE:%d" % d)
    out.append("#EXT-X-MEDIA-SEQUENCE:%d" % (number + skip)); default = ".m4s" if part else ".ts"
    for n, (tags, url, key, part) in enumerate(items[skip:]):
        if n == 0 and skip: tags = [x for x in (key, part) if x and x not in tags] + tags
        if direct: out += tags + [url]; continue
        name = name_of(url, number + skip + n, default); out += tags + ["%s/tv/s/%s" % (BASE, name)]
        if number + skip + n > l["last"] or first: piece(name)
    if not direct: l["last"] = number + len(items) - 1
    if ended: out.append("#EXT-X-ENDLIST")
    return "\n".join(out) + "\n"

def resolve(data, key, again=False):
    """(address of the list of pieces, small list if the sound is separate)"""
    c = CHANNELS.get(key)
    if c and not again and time.time() - c[0] < RESOLVED: return c[1:]
    url = livetv.link(data, key)
    if not url: return None, None
    to, body = livetv.play(url); CHANNELS[key] = (time.time(), to, body); return to, body

def open_channel(data, key):
    """What a player gets first: a list with one entry that belongs to this player only."""
    for again in (False, True):
        to, body = resolve(data, key, again)
        if not to and not body: return None
        url = to or body.split()[-1]
        try: read_list(url); break
        except Exception:
            if again: raise
    now = time.time(); info = "#EXT-X-STREAM-INF:BANDWIDTH=4000000"; out = ["#EXTM3U"]
    with LOCK:
        for k in [k for k, v in VIEWERS.items() if now - v["seen"] > 300]: del VIEWERS[k]
        for k in [k for k, v in LISTS.items() if now - v["at"] > 300 and v["at"]]: del LISTS[k]
    def viewer(url, main):
        i = secrets.token_hex(8); VIEWERS[i] = {"key": key, "url": url, "main": main, "first": True, "start": now, "seen": now, "minutes": 0}; return "%s/tv/m/%s.m3u8" % (BASE, i)
    if body:
        lines = body.splitlines(); sound = re.search(r'URI="([^"]*)"', lines[1]).group(1)
        out.append(lines[1].replace(sound, viewer(sound, False))); info = lines[2]
        POOL.submit(lambda: rewrite(read_list(sound), True))
    POOL.submit(lambda: rewrite(read_list(url), True))   # start the downloads before the player asks
    return "\n".join(out + [info, viewer(url, True)]) + "\n"

def viewer_list(data, i, watched):
    """The list for one open player. Calls watched(channel) for each full minute."""
    v = VIEWERS.get(i)
    if not v: return None
    now = time.time(); v["seen"] = now
    if v["main"] and now - v["start"] >= 60 * (v["minutes"] + 1): v["minutes"] += 1; watched(v["key"])
    try: l = read_list(v["url"])
    except Exception:
        to, body = resolve(data, v["key"], True)   # the address may have expired
        if not to or not v["main"]: raise
        v["url"] = to; l = read_list(to)
    first, v["first"] = v["first"], False
    return rewrite(l, first)

def get_piece(name):
    f = piece(name)
    return f and (f.result(30), PIECE_TYPES.get(os.path.splitext(name)[1], "video/mp2t"))
