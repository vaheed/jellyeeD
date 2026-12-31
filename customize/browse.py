"""Genres and countries of the movies and shows, cleaned up, for the home page and the page of a title.

Jellyfin gets genres and countries from several places, so one genre has several names and one movie has the same country twice,
and shows have no country at all. This puts them together. The countries of shows come from Jellyfin's own OMDb data.
The list of titles is read with the visitor's own token, so nobody gets a title or a number from a library that is closed for them.
"""
import json, os, random, re, threading, time
KEEP = 600   # seconds the list of one visitor is used again
BUSY = threading.Lock()
LISTS = {}   # user -> (time, titles)
SAME = {"science-fiction": ["Science Fiction"], "sci-fi": ["Science Fiction"], "sci-fi & fantasy": ["Science Fiction", "Fantasy"], "action & adventure": ["Action", "Adventure"], "war & politics": ["War"], "suspense": ["Thriller"],
        "children": ["Family"], "kids": ["Family"], "musical": ["Music"], "reality-tv": ["Reality"], "talk-show": ["Talk"], "game-show": ["Reality"], "tv movie": [], "short": [], "special interest": [], "persian": [], "soap": ["Drama"]}
CODES = {}
for line in """US United States|United States of America|USA;GB United Kingdom|UK|England;FR France;CA Canada;IR Iran|Iran, Islamic Republic of|Islamic Republic of Iran;DE Germany|West Germany|East Germany;AU Australia;CN China;JP Japan;ES Spain;IN India
HK Hong Kong|Hong Kong SAR China;KR South Korea|Korea, Republic of|Republic of Korea|Korea;KP North Korea;IE Ireland;BE Belgium;SE Sweden;IT Italy;NZ New Zealand;FI Finland;NL Netherlands|The Netherlands;DK Denmark;GR Greece;RS Serbia;TR Turkey|Türkiye|Turkiye
HU Hungary;MX Mexico;AE United Arab Emirates;CZ Czech Republic|Czechia|Czechoslovakia;SK Slovakia;RU Russia|Russian Federation|Soviet Union;BR Brazil;ZA South Africa;LU Luxembourg;CH Switzerland;BG Bulgaria;SA Saudi Arabia;UA Ukraine;CL Chile;IS Iceland
LB Lebanon;JO Jordan;PL Poland;IL Israel;NO Norway;ID Indonesia;AR Argentina;AT Austria;GP Guadeloupe;SY Syria|Syrian Arab Republic;IQ Iraq;CY Cyprus;BS Bahamas|The Bahamas;SG Singapore;TH Thailand;PT Portugal;CO Colombia;PS Palestine|Palestinian Territories|Palestinian Territory|State of Palestine|Occupied Palestinian Territory
HR Croatia;GE Georgia;QA Qatar;MT Malta;BY Belarus;LI Liechtenstein;RO Romania;MY Malaysia;DO Dominican Republic;LT Lithuania;LV Latvia;EE Estonia;SI Slovenia;BA Bosnia and Herzegovina|Bosnia & Herzegovina;MK North Macedonia|Macedonia;ME Montenegro;AL Albania;XK Kosovo;MD Moldova
AM Armenia;AZ Azerbaijan;KZ Kazakhstan;UZ Uzbekistan;KG Kyrgyzstan;TJ Tajikistan;TM Turkmenistan;AF Afghanistan;PK Pakistan;BD Bangladesh;LK Sri Lanka;NP Nepal;BT Bhutan;MM Myanmar|Burma;KH Cambodia;LA Laos;VN Vietnam|Viet Nam;PH Philippines;TW Taiwan;MO Macao|Macau|Macao SAR China;MN Mongolia
KW Kuwait;BH Bahrain;OM Oman;YE Yemen;EG Egypt;MA Morocco;DZ Algeria;TN Tunisia;LY Libya;SD Sudan;ET Ethiopia;KE Kenya;UG Uganda;TZ Tanzania;RW Rwanda;NG Nigeria;GH Ghana;SN Senegal;CI Ivory Coast|Côte d'Ivoire|Côte d’Ivoire;CM Cameroon;CD Congo - Kinshasa|Democratic Republic of the Congo;ZW Zimbabwe;ZM Zambia;NA Namibia;SZ Eswatini|Swaziland;BW Botswana;MZ Mozambique;MG Madagascar;MU Mauritius
PE Peru;VE Venezuela;EC Ecuador;BO Bolivia;PY Paraguay;UY Uruguay;CU Cuba;JM Jamaica;HT Haiti;PR Puerto Rico;CR Costa Rica;PA Panama;GT Guatemala;HN Honduras;NI Nicaragua;SV El Salvador;TT Trinidad and Tobago|Trinidad & Tobago;MC Monaco;AD Andorra;VA Vatican City;GL Greenland;FO Faroe Islands;FJ Fiji;PG Papua New Guinea""".replace("\n", ";").split(";"):
    for n in line[3:].split("|"): CODES[n.lower()] = line[:2]

def countries(names):
    out = []
    for n in names or []:
        c = CODES.get(str(n).strip().lower())
        if c and c not in out: out.append(c)
    return out

def genres(names):
    out = []
    for n in names or []:
        for g in SAME.get(n.strip().lower(), [n.strip()]):
            if g and g not in out: out.append(g)
    return out

def titles(db, token, user, ask):
    """All movies and shows this visitor may see, newest first."""
    with BUSY:
        v = LISTS.get(user["id"])
        if v and v[0] > time.time() - KEEP: return v[1]
        r = ask("/Items?userId=%s&recursive=true&includeItemTypes=Movie,Series&sortBy=DateCreated&sortOrder=Descending&fields=ProductionLocations,Genres,ProviderIds&enableImageTypes=Backdrop&imageTypeLimit=1&enableUserData=false&enableTotalRecordCount=false" % user["id"], token)
        c = db()
        try: origins = dict(c.execute("select id,countries from origins"))
        finally: c.close()
        out = []
        for i in r.get("Items", []):
            p = {k.lower(): str(x) for k, x in (i.get("ProviderIds") or {}).items() if x}; imdb = p.get("imdb", "")
            out.append({"id": i["Id"], "kind": i["Type"], "genres": genres(i.get("Genres")), "countries": countries(i.get("ProductionLocations")) or countries(origins.get(imdb, "").split(",")),
                        "year": i.get("ProductionYear") or 0, "rating": i.get("CommunityRating") or 0, "art": (i.get("BackdropImageTags") or [None])[0], "key": "imdb:" + imdb if imdb else "tmdb:%s:%s" % (i["Type"], p["tmdb"]) if "tmdb" in p else "item:" + i["Id"]})
        if len(LISTS) > 200: LISTS.clear()
        LISTS[user["id"]] = (time.time(), out); return out

def groups(all, field):
    """[{name, count, item, art}], the largest first. Each group gets the picture of a different title."""
    found, used = {}, set()
    for t in all:
        for g in t[field]: found.setdefault(g, []).append(t)
    out = []
    for g, l in sorted(found.items(), key=lambda x: (-len(x[1]), x[0])):
        good = sorted((t for t in l if t["art"] and t["id"] not in used), key=lambda t: (t[field][0] == g, t["rating"] if t["rating"] < 9.5 else 0), reverse=True)[:12]
        best = good[int(time.time() // 86400) % len(good)] if good else None   # another picture every day
        if best: used.add(best["id"])
        out.append({"name": g, "count": len(l), "item": best and best["id"], "art": best and best["art"]})
    return out

KINDS = {"news": "News", "business": "News", "weather": "News", "legislative": "News", "movies": "Movies & series", "series": "Movies & series", "classic": "Movies & series", "music": "Music", "sports": "Sports", "kids": "Kids", "animation": "Kids", "family": "Kids",
         "documentary": "Documentary", "education": "Documentary", "science": "Documentary", "travel": "Documentary", "outdoor": "Documentary", "entertainment": "Entertainment", "comedy": "Entertainment", "lifestyle": "Entertainment", "cooking": "Entertainment", "culture": "Culture", "general": "General"}
def live(db, token, user, ask):
    """What is known about the channels, the ones people watch most and the last ones of this visitor. No names of other users."""
    if not ask("/LiveTv/Channels?userId=%s&limit=1&addCurrentProgram=false" % user["id"], token).get("Items"): return {"channels": [], "popular": [], "recent": []}
    try: known = json.load(open(os.environ.get("SIGNUP_DATA", "/data") + "/tv.json"))["channels"].values()
    except (OSError, ValueError, KeyError): known = []
    c = db()
    try:
        since = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400))
        popular = [r[0] for r in c.execute("select item from plays where kind='TvChannel' and day>=? group by item order by sum(minutes) desc limit 30", (since,))]
        recent = [r[0] for r in c.execute("select item from plays where kind='TvChannel' and user=? group by item order by max(last) desc limit 12", (user["id"],))]
    finally: c.close()
    return {"channels": [{"name": x["name"], "number": x["number"], "group": x["group"], "country": x.get("country", ""), "lang": x.get("lang", ""), "kinds": list(dict.fromkeys(KINDS[k] for k in x.get("kinds", []) if k in KINDS))} for x in known], "popular": popular, "recent": recent}

def answer(db, query, token, user, ask):
    if "live" in query: return live(db, token, user, ask)
    all = titles(db, token, user, ask)
    if query.get("items"):   # genres and countries of these titles
        want = set(query["items"].split(",")[:60]); return {t["id"]: {"genres": t["genres"], "countries": t["countries"]} for t in all if t["id"] in want}
    if not any(k in query for k in ("genre", "country", "liked")): return {"genres": groups(all, "genres"), "countries": groups(all, "countries")}
    if "liked" in query:   # what the users of this server like most
        c = db()
        try: stars = {r[0]: r[1:] for r in c.execute("select item,avg(stars),count(*) from scores group by item having avg(stars)>=3.5")}
        finally: c.close()
        found = sorted((t for t in all if t["key"] in stars), key=lambda t: (-stars[t["key"]][0], -stars[t["key"]][1]))
    else: found = [t for t in all if (query["genre"] in t["genres"] if "genre" in query else query["country"] in t["countries"])]
    if query.get("kind") in ("Movie", "Series"): found = [t for t in found if t["kind"] == query["kind"]]
    sort = query.get("sort")
    if sort in ("rating", "year"): found = sorted(found, key=lambda t: -t[sort])
    if sort == "daily":   # the same until tomorrow, and every title gets its turn before one comes back
        day = int(time.time() // 86400); turns = max(1, len(found) // 20); found = sorted(found, key=lambda t: t["id"]); random.Random(day // turns).shuffle(found); cut = day % turns * 20; found = found[cut:] + found[:cut]
    start = int(query["start"]) if re.match(r"^\d{1,6}\Z", query.get("start", "")) else 0
    return {"total": len(found), "ids": [t["id"] for t in found[start:start + 40]]}
