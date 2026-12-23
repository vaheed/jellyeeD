"""Sets the mailbox that sends new passwords. Run in this folder: docker compose exec customize python setup-mail.py"""
import getpass, json, os, smtplib, ssl, sys, time
from email.message import EmailMessage
ask = lambda q, d="": input(q + (" [%s]" % d if d else "") + ": ").strip() or d
m = {"host": ask("Mail server", "smtp.gmail.com"), "port": int(ask("Port", "465"))}
m["user"] = ask("Mailbox login (full email address)"); m["password"] = getpass.getpass("Mailbox password (Gmail: use an App password; it stays hidden): ").strip()
if m["host"] == "smtp.gmail.com": m["password"] = m["password"].replace(" ", "")
m["from"] = ask("Send from", m["user"]); m["name"] = ask("Sender name", "Live"); to = ask("Send a test email to", m["user"])
e = EmailMessage(); e["From"] = "%s <%s>" % (m["name"], m["from"]); e["To"] = to; e["Subject"] = "Mail test"; e.set_content("Mail from your Jellyfin server works.\n")
try:
    c = ssl.create_default_context()
    for left in (2, 1, 0):
        try:
            if m["port"] == 465: s = smtplib.SMTP_SSL(m["host"], 465, timeout=8, context=c)
            else: s = smtplib.SMTP(m["host"], m["port"], timeout=8); s.starttls(context=c)
            break
        except OSError:
            if not left: raise
            time.sleep(1)
    with s: s.login(m["user"], m["password"]); s.send_message(e)
except Exception as x: sys.exit("Not saved. The test email failed: %s %s" % (type(x).__name__, x))
f = os.environ.get("SIGNUP_DATA", "/data") + "/mail.json"; t = f + ".tmp"
if os.path.exists(t): os.remove(t)
fd = os.open(t, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o400); os.write(fd, json.dumps(m).encode()); os.close(fd)
os.replace(t, f)
print("Done. Test email sent to %s, and Forgot password now sends new passwords." % to)
