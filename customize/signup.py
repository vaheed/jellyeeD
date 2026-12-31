"""Signup, forgot password and signup admin pages for Jellyfin. Listens on 127.0.0.1:18098 behind nginx."""
import html, ipaddress, json, os, re, secrets, smtplib, sqlite3, ssl, sys, threading, time, unicodedata, urllib.error, urllib.parse, urllib.request
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import activity, comments, livetv, relay
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
API = "http://127.0.0.1:18097"
DATA = os.environ.get("SIGNUP_DATA", "/data")
HERE = os.path.dirname(os.path.abspath(__file__))
KEY = open(DATA + "/jellyfin.key").read().strip()
DB = DATA + "/signups.db"
SITE = os.environ.get("SIGNUP_SITE", "https://jellyfin.example.com")
TELEGRAM = os.environ.get("TELEGRAM", "").strip().lstrip("@")
LOGIN_TEXT = os.environ.get("LOGIN_TEXT", "").strip()
PER_IP_HOUR, PER_DAY = 5, 200
def per_hour(ip):
    """5 for one visitor. While the router shows everybody as one private address, that address stands for all visitors."""
    try: return 60 if ipaddress.ip_address(ip).is_private else PER_IP_HOUR
    except ValueError: return PER_IP_HOUR
RESERVED = {"jellyfin", "admin", "administrator", "root", "support", "emby"}
LOCK = threading.Lock()

def db():
    c = sqlite3.connect(DB, timeout=20)
    c.execute("create table if not exists signups(id integer primary key, created integer, email text unique, mobile text, username text, ip text)")
    c.execute("create table if not exists settings(k text primary key, v text)")
    c.execute("create table if not exists watched(day text, channel text, minutes integer, primary key(day, channel))")
    c.execute("create table if not exists resets(created integer, email text, ip text)")
    comments.tables(c); activity.tables(c)
    return c

def is_open():
    c = db()
    try: r = c.execute("select v from settings where k='open'").fetchone(); return r is None or r[0] == "1"
    finally: c.close()

def api(method, path, body=None):
    r = urllib.request.Request(API + path, method=method, data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": 'MediaBrowser Token="%s"' % KEY, "Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=30) as x: d = x.read()
    return json.loads(d.decode()) if d else None

def password():
    s = "".join(secrets.choice("bdfgkmnprstvz") + secrets.choice("aeiou") for _ in range(3))
    return s + "".join(secrets.choice("23456789") for _ in range(4))

def clean(form):
    email = unicodedata.normalize("NFKC", form.get("email", "")).strip().lower()
    mobile = "".join(str(unicodedata.digit(c)) if c.isdigit() else c for c in form.get("mobile", ""))
    mobile = re.sub(r"[\s().-]", "", mobile)
    if len(email) > 200 or not re.match(r"^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+\Z", email): return None, "Please enter a correct email address."
    if not re.match(r"^\+?[0-9]{8,15}\Z", mobile): return None, "Please enter a correct mobile number."
    return (email, mobile), None

def register(email, mobile, ip):
    """Returns (username, password, error)."""
    with LOCK:
        c = db(); now = int(time.time())
        try:
            if not is_open(): return None, None, "Signup is closed."
            if c.execute("select 1 from signups where email=?", (email,)).fetchone(): return None, None, "This email already has an account."
            if c.execute("select count(*) from signups where ip=? and created>?", (ip, now - 3600)).fetchone()[0] >= per_hour(ip) or \
               c.execute("select count(*) from signups where created>?", (now - 86400,)).fetchone()[0] >= PER_DAY: return None, None, "Too many signups right now. Please try again later."
            base = re.sub(r"[^a-z0-9._-]", "", email.split("@")[0].split("+")[0]).strip("._-")[:30] or "user"
            taken = {u["Name"].lower() for u in api("GET", "/Users")} | RESERVED
            name, n = base, 1
            while name in taken: n += 1; name = base + str(n)
            pw = password(); user = api("POST", "/Users/New", {"Name": name, "Password": pw})
            try:
                p = user["Policy"]
                p.update(IsAdministrator=False, IsHidden=True, EnableAllFolders=True, EnableRemoteAccess=True, EnableContentDeletion=False,
                         EnableCollectionManagement=False, EnableSubtitleManagement=False, EnableLiveTvManagement=False, LoginAttemptsBeforeLockout=20, MaxActiveSessions=5)
                api("POST", "/Users/%s/Policy" % user["Id"], p)
                with c: c.execute("insert into signups(created,email,mobile,username,ip) values(?,?,?,?,?)", (now, email, mobile, name, ip))
            except Exception:
                api("DELETE", "/Users/%s" % user["Id"]); raise
            return name, pw, None
        finally: c.close()

FA = {
 "Apps": "برنامه‌ها", "Install the app, then enter this server address:": "برنامه را نصب کنید و این آدرس سرور را وارد کنید:",
 "Android TV, Google TV": "اندروید تی‌وی و گوگل تی‌وی", "Android TV without Google Play (APK file)": "اندروید تی‌وی بدون گوگل پلی (فایل APK)",
 "Apple TV, iPhone, iPad (Swiftfin)": "اپل تی‌وی، آیفون و آیپد (Swiftfin)", "Android phone and tablet": "گوشی و تبلت اندروید", "iPhone and iPad": "آیفون و آیپد",
 "Easy login on TV": "ورود آسان در تلویزیون", "On the TV choose Quick Connect. Then on your phone log in here, open your user menu, choose Quick Connect and type the code from the TV.": "در تلویزیون گزینه Quick Connect را انتخاب کنید. بعد در گوشی وارد همین سایت شوید، منوی کاربر را باز کنید، «اتصال سریع» را بزنید و کد روی تلویزیون را وارد کنید.",
 "Create account": "ساخت حساب", "Email": "ایمیل", "Mobile number": "شماره موبایل", "I already have an account": "حساب دارم، ورود",
 "Account ready": "حساب شما آماده است", "Write these down now. The password is shown only once.": "این اطلاعات را همین حالا یادداشت کنید. رمز عبور فقط یک بار نمایش داده می‌شود.",
 "Server": "سرور", "Username": "نام کاربری", "Password": "رمز عبور", "Go to login": "رفتن به صفحه ورود", "Back to login": "بازگشت به صفحه ورود",
 "Signup is closed": "ثبت‌نام بسته است", "New accounts are not open right now.": "در حال حاضر ثبت‌نام جدید امکان‌پذیر نیست.", "Signup is closed.": "ثبت‌نام بسته است.",
 "Forgot password": "فراموشی رمز عبور", "Enter the email you signed up with. We will send a new password to it.": "ایمیلی را که با آن ثبت‌نام کرده‌اید وارد کنید. رمز عبور جدید به آن فرستاده می‌شود.",
 "Email is not ready yet. For a new password, open our Telegram, tap the message button and send your email and mobile number.": "ارسال ایمیل هنوز آماده نیست. برای رمز عبور جدید تلگرام ما را باز کنید، دکمه پیام را بزنید و ایمیل و شماره موبایل خود را بفرستید.",
 "Email is not ready yet. For a new password, ask the person who runs this server.": "ارسال ایمیل هنوز آماده نیست. برای رمز عبور جدید با مدیر سرور تماس بگیرید.",
 "Help on Telegram:": "راهنمایی در تلگرام:",
 "Send new password": "ارسال رمز عبور جدید", "Check your email": "ایمیل خود را ببینید",
 "If this email has an account, a new password is on its way. Look in the spam folder too.": "اگر این ایمیل حساب داشته باشد، رمز عبور جدید برای آن فرستاده می‌شود. پوشه اسپم را هم ببینید.",
 "Please enter a correct email address.": "لطفاً یک ایمیل درست وارد کنید.", "Please enter a correct mobile number.": "لطفاً یک شماره موبایل درست وارد کنید.",
 "This email already has an account.": "این ایمیل قبلاً حساب ساخته است.", "Too many signups right now. Please try again later.": "تعداد ثبت‌نام‌ها زیاد است. لطفاً بعداً دوباره امتحان کنید.",
 "Too many requests right now. Please try again later.": "تعداد درخواست‌ها زیاد است. لطفاً بعداً دوباره امتحان کنید.", "Please fill in the form.": "لطفاً فرم را پر کنید.",
 "Please use the form on this page.": "لطفاً از فرم همین صفحه استفاده کنید.", "Signup is not available right now. Please try again in a few minutes.": "ثبت‌نام در حال حاضر در دسترس نیست. چند دقیقه دیگر دوباره امتحان کنید.",
 "The email could not be sent. Please try again later.": "ایمیل فرستاده نشد. لطفاً بعداً دوباره امتحان کنید.", "Your new password": "رمز عبور جدید شما", "Your new password is ready.": "رمز عبور جدید شما آماده است.",
 "Your old password no longer works, and your devices need to log in again.": "رمز عبور قبلی دیگر کار نمی‌کند و باید در دستگاه‌های خود دوباره وارد شوید."}
REQ = threading.local()  # .fa: this visitor chose Farsi
def tr(s): return FA.get(s, s) if getattr(REQ, "fa", False) else s

CSS = """@font-face{font-family:Vazirmatn;src:url(/custom/vazirmatn.woff2) format("woff2");font-weight:100 900;font-display:swap}
html{font-size:93%;background:#0e161a}*{box-sizing:border-box}body{margin:0;background:#0e161a;color:#d1d1d1;font:1rem/1.5 "Noto Sans",system-ui,sans-serif}:lang(fa),:lang(fa) input,:lang(fa) button{font-family:Vazirmatn,"Noto Sans",sans-serif}
main{max-width:25rem;margin:0 auto;padding:2rem 1.5rem}h1{margin:0 0 1rem;font-size:1.5rem;font-weight:600;color:#fff}h2{margin:1.5rem 0 .5rem;font-size:1.1rem;font-weight:600;color:#fff}p{margin:0 0 1rem}
label{display:block;margin:0 0 .25rem}input{display:block;width:100%;margin:0 0 .9rem;padding:.6em .75em;font:inherit;color:#fff;background:#18242b;border:1px solid #5f7885;border-radius:.25em}input[type=email],input[type=tel]{direction:ltr}input:focus{outline:0;border-color:#57b8e0;box-shadow:0 0 0 1px #57b8e0}
button,.b{display:block;width:100%;margin:.65rem 0 0;padding:.7em 1em;font:inherit;font-weight:600;text-align:center;text-decoration:none;color:#06131b;background:#57b8e0;border:1px solid #57b8e0;border-radius:.25em;cursor:pointer}button:hover,.b:hover{background:#96d3ee}.b.g{color:#fff;background:none;border-color:#5f7885}.b.g:hover{background:#22323b}
:focus-visible{outline:2px solid #96d3ee;outline-offset:2px}a{color:#96d3ee}.f{margin:1rem 0 0;display:flex;flex-wrap:wrap;justify-content:center;gap:.4rem 1.25rem;font-size:.9em;color:#a8a8a8}.f a{color:#d1d1d1;text-decoration:none}.f a:hover{color:#fff;text-decoration:underline}.f{margin-top:.5rem;gap:.5rem}.f>a{flex:1 1 auto;padding:.55em .8em;font-size:.97em;text-align:center;white-space:nowrap;background:#18242b;border:1px solid #314550;border-radius:.25em}.f>a:hover{background:#22323b;border-color:#5f7885;text-decoration:none}
.e{padding:.6rem .75rem;border:1px solid #ff8a80;border-radius:.25em;color:#ffb4ab}dl{margin:0 0 1rem}dt{color:#a8a8a8}dd{direction:ltr;text-align:start;margin:0 0 .75rem;font:600 1.2rem monospace;color:#fff;overflow-wrap:anywhere}
.logo{display:block;border-radius:.25em;width:2rem;height:2rem;margin:0 0 1.5rem}.art .wall{position:absolute;top:0;left:0;right:0;height:28vh;background:center 25%/cover}.art .wall::after{content:"";position:absolute;top:0;right:0;bottom:0;left:0;background:linear-gradient(to bottom,rgba(14,22,26,.35),rgba(14,22,26,.1) 40%,#0e161a)}.art main{position:relative;padding-top:23vh}.art .logo{position:absolute;top:1rem}
@media(min-width:48em) and (min-aspect-ratio:1/1){.art main{position:fixed;top:0;bottom:0;inset-inline-start:0;width:25rem;max-width:none;margin:0;padding:1.5rem 2rem;display:flex;flex-direction:column;overflow-y:auto}.art main>*{flex-shrink:0}.art main::after{content:"";margin-bottom:auto}.art .logo{position:static;margin:0 0 auto}.art h1{margin-top:1.5rem}
.art .wall{position:fixed;height:auto;bottom:0;left:auto;right:auto;inset-inline-start:25rem;inset-inline-end:0;background-position:center}.art .wall::after{background:linear-gradient(to right,#0e161a,rgba(14,22,26,0) 14rem)}[dir=rtl] .art .wall::after{background:linear-gradient(to left,#0e161a,rgba(14,22,26,0) 14rem)}}"""

def page(title, body, switch=None, help=False, art=True):
    """One look for all pages, the same as the login page (login.css): a panel, and the wallpaper of a random TV show beside it."""
    fa = getattr(REQ, "fa", False); foot = ""; e = html.escape
    if switch: foot += '<a href="%s?lang=%s" lang="%s">%s</a>' % (switch, "en" if fa else "fa", "en" if fa else "fa", "English" if fa else "فارسی")
    if help and TELEGRAM: foot += '<a class="h" href="https://t.me/%s">%s <bdi dir="ltr">@%s</bdi></a>' % (e(TELEGRAM, True), tr("Help on Telegram:"), e(TELEGRAM))
    walls = wallpapers() if art else []
    return ('<!doctype html><html lang="%s" dir="%s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%s</title><style>%s</style></head><body%s>%s<main>%s<h1>%s</h1>%s%s</main></body></html>' % (
        "fa" if fa else "en", "rtl" if fa else "ltr", tr(title), CSS, ' class="art"' if walls else "", '<div class="wall" style="background-image:url(%s&amp;maxWidth=1600)"></div>' % e(secrets.choice(walls), True) if walls else "", '<img class="logo" src="/web/%s" alt="">' % LOGO[0] if LOGO else "", tr(title), body, '<div class="f">%s</div>' % foot if foot else "")).encode()

def form(err="", email="", mobile=""):
    e = html.escape
    if not is_open(): return page("Signup is closed", '<p>%s</p><a class="b g" href="/web/">%s</a>' % (tr("New accounts are not open right now."), tr("Go to login")), "/signup")
    return page("Create account", (('<p class="e" role="alert">%s</p>' % e(tr(err))) if err else "") +
      '<form method="post" action="/signup"><label for="email">%s</label><input id="email" name="email" type="email" autocomplete="email" maxlength="200" required value="%s">'
      '<label for="mobile">%s</label><input id="mobile" name="mobile" type="tel" autocomplete="tel" maxlength="25" required value="%s"><button>%s</button></form>'
      '<a class="b g" href="/web/">%s</a>' % (tr("Email"), e(email, True), tr("Mobile number"), e(mobile, True), tr("Create account"), tr("I already have an account")), "/signup", True)

MAIL = DATA + "/mail.json"
F = "/forgot"

def send_mail(to, subject, text):
    m = json.load(open(MAIL)); e = EmailMessage()
    e["From"] = "%s <%s>" % (m.get("name", "Live"), m["from"]); e["To"] = to; e["Subject"] = subject; e["Date"] = formatdate(); e["Message-ID"] = make_msgid(domain=m["from"].split("@")[1]); e.set_content(text)
    ctx = ssl.create_default_context()
    for left in (2, 1, 0):  # the line to the mail server sometimes drops while connecting
        try:
            if m["port"] == 465: s = smtplib.SMTP_SSL(m["host"], 465, timeout=8, context=ctx)
            else: s = smtplib.SMTP(m["host"], m["port"], timeout=8); s.starttls(context=ctx)
            break
        except OSError:
            if not left: raise
            time.sleep(1)
    with s: s.login(m["user"], m["password"]); s.send_message(e)

def forgot(email, ip):
    """Mails a new password. The visitor gets the same answer whether or not the email has an account."""
    now = int(time.time())
    with LOCK:
        c = db()
        try:
            n = lambda q, *a: c.execute("select count(*) from resets where " + q, a).fetchone()[0]
            if n("ip=? and created>?", ip, now - 3600) >= per_hour(ip) or n("created>?", now - 86400) >= 200: return "Too many requests right now. Please try again later."
            quiet = n("email=? and created>?", email, now - 600) >= 1 or n("email=? and created>?", email, now - 86400) >= 3
            with c: c.execute("delete from resets where created<?", (now - 172800,)); c.execute("insert into resets values(?,?,?)", (now, email, ip))
            r = c.execute("select username from signups where email=?", (email,)).fetchone()
        finally: c.close()
    if quiet or not r: return None
    u = next((u for u in api("GET", "/Users") if u["Name"].lower() == r[0].lower()), None)
    if not u or u["Policy"]["IsAdministrator"] or u["Policy"]["IsDisabled"]: return None
    pw = password()
    # Mail first: if it cannot be sent, the old password keeps working.
    send_mail(email, tr("Your new password"), "%s\n\n%s: %s\n%s: %s\n%s: %s\n\n%s\n" % (tr("Your new password is ready."), tr("Server"), SITE, tr("Username"), u["Name"], tr("Password"), pw, tr("Your old password no longer works, and your devices need to log in again.")))
    api("POST", "/Users/Password?userId=" + u["Id"], {"NewPw": pw})

def forgot_form(err="", email=""):
    e = html.escape
    if not os.path.exists(MAIL):
        button = '<a class="b" href="https://t.me/%s"><bdi dir="ltr">Telegram: @%s</bdi></a>' % (e(TELEGRAM, True), e(TELEGRAM)) if TELEGRAM else ""
        text = "Email is not ready yet. For a new password, open our Telegram, tap the message button and send your email and mobile number." if TELEGRAM else "Email is not ready yet. For a new password, ask the person who runs this server."
        return page("Forgot password", '<p>%s</p>%s<a class="b g" href="/web/">%s</a>' % (tr(text), button, tr("Back to login")), F)
    return page("Forgot password", ('<p class="e" role="alert">%s</p>' % e(tr(err)) if err else "") + '<p>%s</p><form method="post" action="/forgot"><label for="email">%s</label><input id="email" name="email" type="email" autocomplete="email" maxlength="200" required value="%s"><button>%s</button></form><a class="b g" href="/web/">%s</a>' % (
        tr("Enter the email you signed up with. We will send a new password to it."), tr("Email"), e(email, True), tr("Send new password"), tr("Back to login")), F, True)

APPS = (("Android TV, Google TV", "https://play.google.com/store/apps/details?id=org.jellyfin.androidtv"), ("Android TV without Google Play (APK file)", "https://github.com/jellyfin/jellyfin-androidtv/releases/latest"),
        ("Apple TV, iPhone, iPad (Swiftfin)", "https://apps.apple.com/app/swiftfin/id1604098728"), ("Android phone and tablet", "https://play.google.com/store/apps/details?id=org.jellyfin.mobile"), ("iPhone and iPad", "https://apps.apple.com/app/jellyfin-mobile/id1480192618"))

def apps_page():
    return page("Apps", '<p>%s</p><dl><dd>%s</dd></dl>%s<h2>%s</h2><p>%s</p><a class="b" href="/web/">%s</a>' % (tr("Install the app, then enter this server address:"), html.escape(SITE),
        "".join('<a class="b g" href="%s">%s</a>' % (u, tr(n)) for n, u in APPS), tr("Easy login on TV"), tr("On the TV choose Quick Connect. Then on your phone log in here, open your user menu, choose Quick Connect and type the code from the TV."), tr("Back to login")), "/apps")

SESSIONS = {}  # cookie -> (expires, form token)
A = "/signup/admin"

def check_admin(name, pw):
    r = urllib.request.Request(API + "/Users/AuthenticateByName", data=json.dumps({"Username": name, "Pw": pw}).encode(),
        headers={"Authorization": 'MediaBrowser Client="Signup admin", Device="Signup admin", DeviceId="signup-admin", Version="1"', "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r, timeout=30) as x: d = json.loads(x.read().decode())
    except urllib.error.HTTPError: return False
    urllib.request.urlopen(urllib.request.Request(API + "/Sessions/Logout", data=b"", headers={"Authorization": 'MediaBrowser Token="%s"' % d["AccessToken"]}), timeout=30).close()
    return d["User"]["Policy"]["IsAdministrator"]

FAILED = {}  # visitor address -> [wrong passwords, time when they are forgotten]
BLOCK = 900
def tries(ip):
    """5 wrong passwords for one visitor. A private address stands for everybody behind that router, see per_hour."""
    return 30 if per_hour(ip) > PER_IP_HOUR else 5
def may_try(ip):
    """Counts a login before the password is checked, so many at the same moment do not get more tries. False while the address is blocked."""
    with LOCK:
        now = time.time()
        for k in [k for k, v in FAILED.items() if v[1] <= now]: del FAILED[k]
        v = FAILED.setdefault(ip, [0, 0])
        if v[0] >= tries(ip): return False
        v[0] += 1; v[1] = now + BLOCK
        if v[0] == tries(ip): print("admin login: last try for", ip, flush=True)
        return True
def not_wrong(ip, right):
    """The password was right, or Jellyfin did not answer and the try does not count."""
    with LOCK:
        if right: FAILED.pop(ip, None)
        elif ip in FAILED: FAILED[ip][0] -= 1

def admin_login(err=""):
    return page("Signup admin", ('<p class="e" role="alert">%s</p>' % html.escape(err) if err else "") + '<form method="post" action="%s"><input type="hidden" name="do" value="login"><label for="u">Jellyfin admin username</label><input id="u" name="u" autocomplete="username" required>'
      '<label for="p">Password</label><input id="p" name="p" type="password" autocomplete="current-password" required><button>Log in</button></form>' % A)

ADMIN_CSS = """main{max-width:72rem;padding:2rem 1rem}h1{margin:0 0 1.5rem}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:.75rem;margin-bottom:1.5rem;padding:.75rem 1rem;background:#18242b;border-radius:4px}.bar p{margin:0;flex:1 1 auto}
.tag{display:inline-block;padding:.1rem .6rem;border-radius:1rem;font-size:.875rem;font-weight:600;white-space:nowrap;background:#12391f;color:#8fe3a8}.tag.off{background:#3d2a10;color:#ffcf8a}
form{margin:0}form button{width:auto;margin:0;padding:.45rem .8rem;font-size:.875rem;white-space:nowrap;color:#fff;background:#22323b;border:1px solid #5f7885;cursor:pointer}form button:hover{background:#314550}form .red{background:transparent;border-color:#c9665f;color:#ffb4ab}form .red:hover{background:#4a1512}
table{border-collapse:collapse;width:100%}th{color:#bbb;font-size:.875rem;font-weight:600}td,th{text-align:left;padding:.7rem .75rem;border-bottom:1px solid #263842}tbody tr:hover{background:#142026}td.n{white-space:nowrap}td.m{overflow-wrap:anywhere}.none{color:#a0a0a0}
.acts{display:flex;gap:.4rem;justify-content:flex-end}th:last-child{text-align:right}
@media(max-width:62rem){table,tbody,tr,td{display:block}thead{display:none}tr{margin-bottom:1rem;padding:.5rem .25rem;border:1px solid #314550;border-radius:4px}td{display:flex;gap:1rem;padding:.35rem .75rem;border:0}td::before{content:attr(data-l);flex:0 0 5.5rem;color:#bbb}td.a::before{display:none}.acts{flex-wrap:wrap;justify-content:flex-start;padding-top:.4rem}form button{padding:.65rem .9rem}}"""

def admin_page(tok, query={}):
    """The admin pages. Overview, activity and the page of one user are in activity.py."""
    e = html.escape; view = query.get("view", ""); view = view if view in ("users", "activity", "comments", "user") else ""; c = db()
    btn = lambda do, uid, text, red=False: '<form method="post" action="%s"><input type="hidden" name="t" value="%s"><input type="hidden" name="do" value="%s"><input type="hidden" name="id" value="%s"><button%s>%s</button></form>' % (A, tok, do, uid, ' class="red"' if red else "", text)
    out = lambda title, body: page(title, '<style>%s%s</style>%s%s<div class="acts" style="margin-top:2rem">%s</div>' % (ADMIN_CSS, activity.CSS, activity.tabs("users" if view == "user" else view), body, btn("logout", "", "Log out")), art=False)
    try:
        if view == "": return out("Overview", activity.overview(c, api))
        if view == "activity": return out("Activity", activity.activity(api, query))
        if view == "user" and re.match(r"^[0-9a-f]{32}\Z", query.get("id", "")): name, body = activity.user_page(c, api, query["id"], btn); return out(e(name), body)
        if view == "comments": return out("Comments", activity.comment_feed(c.execute(activity.COMMENTS + "order by c.id desc limit 200").fetchall(), btn, {u["Id"] for u in api("GET", "/Users")}))
        info = {r[0].lower(): r[1:] for r in c.execute("select username,email,mobile,created from signups")}
        time30 = dict(c.execute("select user,sum(minutes) from plays where day>? group by user", (time.strftime("%Y-%m-%d", time.gmtime(time.time() - 30 * 86400)),)))
    finally: c.close()
    cell = lambda label, text, kind="m": '<td class="%s" data-l="%s">%s</td>' % (kind, label, text or '<span class="none">None</span>')
    users = sorted((u for u in api("GET", "/Users") if not u["Policy"]["IsAdministrator"]), key=lambda u: -(info.get(u["Name"].lower(), ("", "", 0))[2])); rows = ""
    for u in users:
        i = info.get(u["Name"].lower(), ("", "", 0)); off = u["Policy"]["IsDisabled"]
        rows += "<tr>" + cell("Username", "<b>%s</b>" % activity.user_link(u["Id"], u["Name"])) + cell("Email", e(i[0])) + cell("Mobile", e(i[1]), "n") + cell("Joined", time.strftime("%Y-%m-%d", time.gmtime(i[2])) if i[2] else "", "n") + \
            cell("Last seen", activity.ago(u.get("LastActivityDate")), "n") + cell("30 days", activity.long(time30.get(u["Id"], 0)), "n") + cell("Status", '<span class="tag%s">%s</span>' % (" off" if off else "", "Disabled" if off else "Active"), "n") + \
            '<td class="a"><div class="acts">%s%s%s</div></td></tr>' % (btn("password", u["Id"], "New password"), btn("enable" if off else "disable", u["Id"], "Enable" if off else "Disable"), btn("delete", u["Id"], "Delete", True))
    o = is_open()
    table = '<table><thead><tr><th>Username</th><th>Email</th><th>Mobile</th><th>Joined</th><th>Last seen</th><th>30 days</th><th>Status</th><th>Actions</th></tr></thead><tbody>%s</tbody></table>' % rows if rows else "<p>No users yet. New accounts appear here after signup.</p>"
    return out("Users (%d)" % len(users), '<div class="bar"><p>Signup <span class="tag%s">%s</span></p>%s</div>%s' % ("" if o else " off", "Open" if o else "Closed", btn("close" if o else "open", "", "Close signup" if o else "Open signup"), table))

def admin_ask(tok, do, u):
    """Asks before something that cannot be undone. Pages have no scripts, so this is a page of its own."""
    text, button = {"delete": ("The account, its watch history, its activity, comments and ratings and its email and mobile number are removed. This cannot be undone.", "Delete user"),
                    "password": ("The old password stops working and the user has to log in again on every device.", "Set new password")}[do]
    return page(button, '<dl><dt>Username</dt><dd>%s</dd></dl><p>%s</p><form method="post" action="%s"><input type="hidden" name="t" value="%s"><input type="hidden" name="do" value="%s"><input type="hidden" name="id" value="%s"><input type="hidden" name="sure" value="1"><button%s>%s</button></form><a class="b g" href="%s?view=users">Cancel</a>' % (
        html.escape(u["Name"]), text, A, tok, do, u["Id"], ' style="background:#b3261e"' if do == "delete" else "", button, A))

class H(BaseHTTPRequestHandler):
    timeout = 15
    def session(self):
        m = re.search(r"(?:^|; )sa=([\w-]+)", self.headers.get("Cookie", "")); v = SESSIONS.get(m.group(1)) if m else None
        return (m.group(1), v[1]) if v and v[0] > time.time() else None
    def go(self, cookie=None, view=""):
        self.send_response(303); self.send_header("Location", A + ("?view=" + view if view else "")); self.send_header("Content-Length", "0"); self.send_header("Cache-Control", "no-store")
        if cookie: self.send_header("Set-Cookie", "sa=%s; Path=%s; Max-Age=7200; HttpOnly; Secure; SameSite=Strict" % (cookie, A))
        self.end_headers()
    def admin(self, f):
        s = self.session(); do = f.get("do")
        if do == "login":
            ip = self.headers.get("X-Real-IP", "?")
            if not may_try(ip): return self.send(429, admin_login("Too many wrong passwords. Please wait 15 minutes."))
            try: ok = check_admin(f.get("u", ""), f.get("p", ""))
            except (OSError, ValueError): not_wrong(ip, False); raise
            if not ok: return self.send(401, admin_login("Wrong username or password, or not an admin."))
            not_wrong(ip, True)
            now = time.time()
            for k in [k for k, v in list(SESSIONS.items()) if v[0] < now]: SESSIONS.pop(k, None)
            k = secrets.token_urlsafe(32); SESSIONS[k] = (now + 7200, secrets.token_urlsafe(32)); return self.go(k)
        if not s or not secrets.compare_digest(s[1].encode(), f.get("t", "").encode()): return self.send(403, admin_login("Please log in again."))
        if do == "logout": SESSIONS.pop(s[0], None)
        elif do in ("open", "close"):
            c = db()
            with c: c.execute("insert or replace into settings values('open',?)", ("1" if do == "open" else "0",))
            c.close(); return self.go(view="users")
        elif do == "uncomment" and re.match(r"^[0-9]{1,15}\Z", f.get("id", "")):
            c = db()
            with c: c.execute("delete from comments where id=?", (int(f["id"]),))
            c.close(); return self.go(view="comments")
        elif do in ("enable", "disable") and re.match(r"^[0-9a-f]{32}\Z", f.get("id", "")):
            p = api("GET", "/Users/" + f["id"])["Policy"]
            if p["IsAdministrator"]: return self.send(403, page("Not allowed", ""))
            p["IsDisabled"] = do == "disable"; api("POST", "/Users/%s/Policy" % f["id"], p)
        elif do in ("delete", "password") and re.match(r"^[0-9a-f]{32}\Z", f.get("id", "")):
            u = api("GET", "/Users/" + f["id"])
            if u["Policy"]["IsAdministrator"]: return self.send(403, page("Not allowed", ""))
            if f.get("sure") != "1": return self.send(200, admin_ask(s[1], do, u))
            if do == "password":
                pw = password(); api("POST", "/Users/Password?userId=" + u["Id"], {"NewPw": pw})
                return self.send(200, page("New password", '<p>Write this down now. It is shown only once.</p><dl><dt>Username</dt><dd>%s</dd><dt>Password</dt><dd>%s</dd></dl><a class="b" href="%s?view=users">Back to users</a>' % (html.escape(u["Name"]), pw, A)))
            api("DELETE", "/Users/" + u["Id"]); comments.forget(db, u["Id"])
            c = db()
            with c:
                c.execute("delete from resets where email in (select email from signups where lower(username)=lower(?))", (u["Name"],))
                c.execute("delete from signups where lower(username)=lower(?)", (u["Name"],))
            c.close()
        self.go(view="" if do == "logout" else "users")
    def send(self, code, body):
        self.send_response(code)
        for k, v in (("Content-Type", "text/html; charset=utf-8"), ("Content-Length", str(len(body))), ("Cache-Control", "no-store"), ("X-Frame-Options", "DENY"), ("Referrer-Policy", "no-referrer"),
                     ("Content-Security-Policy", "default-src 'none'; font-src 'self'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")): self.send_header(k, v)
        if self.new_lang: self.send_header("Set-Cookie", "lang=%s; Path=/; Max-Age=31536000; Secure; SameSite=Lax" % self.new_lang)
        self.end_headers(); self.wfile.write(body)
    def language(self):
        """English unless the visitor chose Farsi (?lang=fa, remembered in the lang cookie). The admin page stays English."""
        path, _, query = self.path.partition("?"); q = urllib.parse.parse_qs(query).get("lang", [""])[0]
        self.new_lang = q if q in ("fa", "en") else None
        REQ.fa = path != A and (self.new_lang or ("fa" if re.search(r"(?:^|; )lang=fa(?:;|$)", self.headers.get("Cookie", "")) else "en")) == "fa"
    def do_DELETE(self): comments.handle(self, db, "DELETE")
    def do_GET(self):
        if self.path.startswith(("/custom/comments", "/custom/ratings", "/custom/browse")): return comments.handle(self, db, "GET")
        self.language()
        p = self.path.split("?")[0]
        if p == "/custom/wallpapers.json":
            body = json.dumps(wallpapers()).encode(); self.send_response(200)
            for k, v in (("Content-Type", "application/json"), ("Content-Length", str(len(body))), ("Cache-Control", "public, max-age=300")): self.send_header(k, v)
            self.end_headers(); return self.wfile.write(body)
        if p == "/apps": return self.send(200, apps_page())
        if p.startswith("/tv/"):  # only Jellyfin on this server asks for these
            try: body = livetv.m3u(DATA, "http://127.0.0.1:18098").encode() if p == "/tv/channels.m3u" else None
            except OSError: body = b"#EXTM3U\n"
            kind = "application/x-mpegurl"
            if p.startswith("/tv/logo/"): body = livetv.logo(DATA, p[9:]); kind = "image/png" if body and body[:1] == b"\x89" else "image/webp" if body and body[8:12] == b"WEBP" else "image/jpeg"
            if not body and not p.startswith("/tv/logo/"):
                try:
                    if p.startswith("/tv/s/"): body, kind = relay.get_piece(p[6:]) or (None, kind)
                    else: body = relay.viewer_list(DATA, p[6:-5], watched) if p.startswith("/tv/m/") else relay.open_channel(DATA, p[4:-5]); body = body and body.encode()
                except Exception as x: print("live tv: %s %s" % (p[:40], type(x).__name__), flush=True)
            self.send_response(200 if body else 404)
            self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body or b""))); self.end_headers(); return self.wfile.write(body or b"")
        if self.path.split("?")[0] == F: return self.send(200, forgot_form())
        if self.path.split("?")[0] == A:
            s = self.session()
            try: return self.send(200, admin_page(s[1], dict(urllib.parse.parse_qsl(self.path.partition("?")[2]))) if s else admin_login())
            except (OSError, ValueError): return self.send(503, page("Not available", "<p>Jellyfin is not answering. Try again in a minute.</p>"))
        self.send(200, form()) if self.path.split("?")[0] == "/signup" else self.send(404, page("Not found", ""))
    def do_HEAD(self): self.do_GET()
    def do_POST(self):
        if self.path.startswith(("/custom/comments", "/custom/scores")): return comments.handle(self, db, "POST")
        self.language()
        try: n = int(self.headers.get("Content-Length", "0"))
        except ValueError: n = -1
        if self.path not in ("/signup", A, F) or not 0 < n <= 4096: return self.send(400, form("Please fill in the form."))
        f = dict(urllib.parse.parse_qsl(self.rfile.read(n).decode("utf-8", "replace")))
        if self.headers.get("Sec-Fetch-Site", "same-origin") not in ("same-origin", "none"): return self.send(403, form("Please use the form on this page."))
        if self.path == A:
            try: return self.admin(f)
            except (OSError, ValueError): return self.send(503, page("Not available", "<p>Jellyfin is not answering. Try again in a minute.</p>"))
        if self.path == F:
            if not os.path.exists(MAIL): return self.send(503, forgot_form())
            e = unicodedata.normalize("NFKC", f.get("email", "")).strip().lower()
            if len(e) > 200 or not re.match(r"^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+\Z", e): return self.send(400, forgot_form("Please enter a correct email address."))
            try: err = forgot(e, self.headers.get("X-Real-IP", "?"))
            except Exception as x:
                print("password mail failed:", type(x).__name__, getattr(x, "code", getattr(x, "smtp_code", "")), flush=True)
                return self.send(503, forgot_form("The email could not be sent. Please try again later.", e))
            if err: return self.send(400, forgot_form(err, e))
            return self.send(200, page("Check your email", '<p>%s</p><a class="b" href="/web/">%s</a>' % (tr("If this email has an account, a new password is on its way. Look in the spam folder too."), tr("Go to login"))))
        ok, err = clean(f)
        if not err:
            try: name, pw, err = register(ok[0], ok[1], self.headers.get("X-Real-IP", "?"))
            except Exception as x:
                print("signup failed:", type(x).__name__, getattr(x, "code", ""), flush=True)
                return self.send(503, form("Signup is not available right now. Please try again in a few minutes.", f.get("email", ""), f.get("mobile", "")))
        if err: return self.send(400, form(err, f.get("email", ""), f.get("mobile", "")))
        self.send(200, page("Account ready", '<p>%s</p><dl><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd></dl><a class="b" href="/web/">%s</a>' % (tr("Write these down now. The password is shown only once."), tr("Server"), html.escape(SITE), tr("Username"), html.escape(name), tr("Password"), pw, tr("Go to login"))))
    def log_message(self, *a): pass

class S(ThreadingMixIn, HTTPServer): daemon_threads = True
def login_page():
    """Puts login.txt and login.css on Jellyfin's login page each time this container starts."""
    read = lambda n: open(os.path.join(HERE, n), encoding="utf-8").read()
    for _ in range(360):
        try:
            b = api("GET", "/System/Configuration/branding"); new = dict(b, LoginDisclaimer=read("login.txt").replace("{SITE}", SITE).replace("{LOGIN_TEXT}", LOGIN_TEXT).strip(), CustomCss=read("login.css"))
            if new != b: api("POST", "/System/Configuration/Branding", new)
            wallpapers(); return print("login page ready", flush=True)
        except (OSError, ValueError): time.sleep(5)

WALLPAPERS = {"at": 0, "list": []}
LOGO = []  # Jellyfin's icon; its file name changes with each version
def load_wallpapers():
    try:
        with urllib.request.urlopen(API + "/web/index.html", timeout=10) as x: LOGO[:] = re.findall(r"touchicon\.[0-9a-f]+\.png", x.read().decode())[:1]
        shows = api("GET", "/Items?recursive=true&includeItemTypes=Series&imageTypes=Backdrop&sortBy=DateLastContentAdded&sortOrder=Descending&limit=15&enableUserData=false")["Items"]
        WALLPAPERS["list"] = ["/Items/%s/Images/Backdrop?quality=80&tag=%s" % (i["Id"], i["BackdropImageTags"][0]) for i in shows if i.get("BackdropImageTags")]
    except (OSError, ValueError) as x: print("wallpapers:", type(x).__name__, flush=True)

def wallpapers():
    """Addresses of the wallpapers of the TV shows that got new episodes last. A new list is loaded in the background, so no page waits for it."""
    if time.time() - WALLPAPERS["at"] > 600:
        WALLPAPERS["at"] = time.time(); threading.Thread(target=load_wallpapers, daemon=True).start()
    return WALLPAPERS["list"]

def refresh_guide():
    t = next(t for t in api("GET", "/ScheduledTasks") if t["Key"] == "RefreshGuide")
    if t["State"] == "Idle": api("POST", "/ScheduledTasks/Running/" + t["Id"])

def watched(channel):
    """One more minute of this channel was watched."""
    c = db()
    try:
        with c: c.execute("insert or ignore into watched values(date('now'),?,0)", (channel,)); c.execute("update watched set minutes=minutes+1 where day=date('now') and channel=?", (channel,))
    except sqlite3.Error: pass
    finally: c.close()

def popular():
    """Minutes watched in the last 30 days, for each channel."""
    c = db()
    try:
        with c: c.execute("delete from watched where day<date('now','-60 days')")
        return dict(c.execute("select channel,sum(minutes) from watched where day>date('now','-30 days') group by channel"))
    finally: c.close()

def warm():
    """Opens each new channel once. Jellyfin examines a channel the first time, which takes 6 to 8 seconds, and remembers the result."""
    f = DATA + "/warm.json"; now = time.time()
    try: done = {k: v for k, v in json.load(open(f)).items() if now - v < 20 * 86400}
    except (OSError, ValueError): done = {}
    u = next(u["Id"] for u in api("GET", "/Users") if u["Policy"]["IsAdministrator"]); names = livetv.numbers(DATA); name = lambda c: names.get((c.get("ChannelNumber"), c["Name"]))
    for _ in range(60):  # a new list must have arrived in Jellyfin first
        if next(t for t in api("GET", "/ScheduledTasks") if t["Key"] == "RefreshGuide")["State"] == "Idle": break
        time.sleep(5)
    todo = [c for c in api("GET", "/LiveTv/Channels?userId=%s&limit=1000" % u)["Items"] if name(c) and name(c) not in done]
    def one(c):
        try:
            s = api("POST", "/Items/%s/PlaybackInfo?userId=%s&autoOpenLiveStream=true" % (c["Id"], u), {"UserId": u, "AutoOpenLiveStream": True, "DeviceProfile": {"MaxStreamingBitrate": 60000000, "TranscodingProfiles": [{"Container": "ts", "Type": "Video", "VideoCodec": "h264", "AudioCodec": "aac", "Protocol": "hls", "Context": "Streaming"}]}})["MediaSources"][0]
            if s.get("LiveStreamId"): api("POST", "/LiveStreams/Close?liveStreamId=" + urllib.parse.quote(s["LiveStreamId"]))
            done[name(c)] = now
        except Exception as x: print("live tv: could not prepare", c["Name"], type(x).__name__, flush=True)
    with livetv.ThreadPoolExecutor(4) as pool: list(pool.map(one, todo))
    with open(f + ".tmp", "w") as h: json.dump(done, h)
    os.replace(f + ".tmp", f)
    if todo: print("live tv: prepared %d channels" % len(todo), flush=True)

def live_tv():
    """Every hour: test the channels, save the working ones, tell Jellyfin when the list changed."""
    f = DATA + "/tv.json"
    while True:
        try: wait = livetv.EVERY - (time.time() - max(os.path.getmtime(f), 0)) if os.path.getmtime(f) > os.path.getmtime(HERE + "/tv-channels.txt") else 0
        except OSError: wait = 0
        try:
            if wait > 0: changed = False
            else: changed, n, ch = livetv.build(DATA, HERE + "/tv-channels.txt", popular()); wait = livetv.EVERY; print("live tv: %d of %d channels work" % (len(ch), n), flush=True)
            hosts = api("GET", "/System/Configuration/livetv")["TunerHosts"]
            if not any(h["Url"] == TUNER for h in hosts):
                api("POST", "/LiveTv/TunerHosts", {"Type": "m3u", "Url": TUNER, "FriendlyName": "Live TV", "TunerCount": 0, "UserAgent": livetv.UA, "AllowHWTranscoding": True, "AllowStreamSharing": True, "EnableStreamLooping": False, "IgnoreDts": True}); changed = True
            if changed: refresh_guide()
            if livetv.logos(DATA): refresh_guide()
            warm()
        except Exception as x: print("live tv:", type(x).__name__, x, flush=True); wait = 600
        time.sleep(max(wait, 60))

TUNER = "http://127.0.0.1:18098/tv/channels.m3u"

if __name__ == "__main__":
    db().close()
    threading.Thread(target=live_tv, daemon=True).start()
    threading.Thread(target=login_page, daemon=True).start()
    threading.Thread(target=activity.count, args=(db, api), daemon=True).start()
    threading.Thread(target=comments.keep_ratings, args=(db,), daemon=True).start()
    S(("127.0.0.1", 18098), H).serve_forever()
