# jellyeeD: Jellyfin with signup, live TV and safe upgrades

A ready-to-run [Jellyfin](https://jellyfin.org) server in one folder. Jellyfin itself is the official image and is never modified, so you can upgrade it at any time and keep every customization.

![Home page](screenshots/home.jpg)

| Movie page | Show page |
|---|---|
| ![Movie page](screenshots/movie.jpg) | ![Show page](screenshots/show.jpg) |
| **Live TV** | **Genres and countries** |
| ![Live TV](screenshots/channels.jpg) | ![Genres and countries](screenshots/genres.jpg) |
| **Comments, with spoilers blurred** | **Login page** |
| ![Comments](screenshots/comments.jpg) | ![Login page](screenshots/sign-in.jpg) |

<img src="screenshots/home-phone.jpg" alt="Home page on a phone" width="260"> <img src="screenshots/movie-phone.jpg" alt="Movie page on a phone" width="260"> <img src="screenshots/channels-phone.jpg" alt="Live TV on a phone" width="260">

The pictures come from a test server with test users.

**What it adds**

- Signup page with email and mobile number
- Admin pages: who is watching now, watch time by day, title and user, logins and failed logins, comments, and a page for each user. Disable or delete users, set a new password or close signup
- Forgot password by email
- A dark theme in the style of Plex for every page, the player and the signup pages: large artwork, a background in the colors of the picture, a slim menu with icons and gold accents
- A home page with new suggestions every day for every user: large pictures of titles added in the last month, Up Next, new in each library, just released, live TV, top 10, because you watched, favorites, genres and countries
- All movies and shows of a genre or a country on one page, with flags, filter and order
- Ratings of IMDb, Rotten Tomatoes and Metacritic on each movie and show, and 1 to 5 stars from your own users
- Comments on every movie, show, season and episode, with spoilers blurred until somebody chooses to see them
- Everything of the theme, the home page and the comments comes from your own server, nothing from other sites
- More than one language, with a language button on the login page and support for right-to-left pages
- Own login page text, buttons and colors
- Login page with wallpapers of the latest TV shows, a new one every 30 seconds, and the same look on the signup, forgot password and apps pages
- Your domain name on the loading screen, in the browser tab and as the name of the installed web app, with an own icon in place of the Jellyfin logo
- Apps page with the server address and links to the TV and phone apps
- A page for live TV with languages, categories, search, favorites, recently watched and popular channels
- Popular channels in English, Arabic, Turkish, Kurdish, German, French, Spanish, Italian, Russian, Hindi and more. Religious channels are never shown
- Live TV from the public [iptv-org](https://github.com/iptv-org/iptv) list, tested every hour so only working channels stay, with a relay that makes them start faster
- HTTPS through nginx, with Jellyfin's own password reset page blocked
- Upgrade with one command, with a backup and an automatic way back
- Playback settings for a server without a graphics card

## How it works

| Container | What it does | Listens on |
|---|---|---|
| `nginx` | HTTPS, and adds the theme and scripts to Jellyfin's web page | 80, 443, 8096, 8920 |
| `jellyfin` | The official Jellyfin image | 127.0.0.1:18097 |
| `customize` | Signup, forgot password, login page, comments, ratings, live TV list | 127.0.0.1:18098 |

## Files

| Path | What it is |
|---|---|
| `.env` | Your settings. Private, made from `.env.example` |
| `docker-compose.yml` | The three containers |
| `install.sh`, `upgrade.sh` | Install, and upgrade Jellyfin |
| `config/` | First settings for a new Jellyfin: network and playback |
| `customize/` | Signup, languages, font, login page look, comments, live TV |
| `customize/web/` | Theme, home page, and the page of a movie or show |
| `nginx/` | Addresses, HTTPS, blocked paths |
| `host/` | Start at boot, and optional network tuning |
| `data/`, `backups/` | Users, passwords, posters, database. Private |

## Install

You need a Linux server with Docker and Docker Compose v2, a domain name that points to it, and free ports 80, 443, 8096 and 8920.

1. Get the files and make your settings:

       git clone https://github.com/vaheed/jellyeeD.git /opt/jellyfin
       cd /opt/jellyfin
       cp .env.example .env
       nano .env

2. Get a certificate (see [Certificate](#certificate)).
3. Run `./install.sh`. It starts Jellyfin for the server itself only, so nobody else can take the admin account.
4. On your computer run `ssh -L 18097:127.0.0.1:18097 root@your-server`, open http://127.0.0.1:18097 and finish the setup.
5. In Jellyfin open Dashboard, API Keys, and make a key named `signup`. Paste it into `install.sh`. If you closed it, run it again.

`install.sh` is safe to run again. It does not replace your data, settings or channel list.

### Certificate

With [certbot](https://certbot.eff.org), before nginx runs for the first time:

    certbot certonly --standalone -d jellyfin.example.com \
      --pre-hook "docker stop nginx || true" --post-hook "docker start nginx || true"

Certbot remembers the two commands and uses them for each renewal. nginx stops for a few seconds while a certificate is renewed.

### Movies on a network share

Mount the share on the server, for example in `/etc/fstab`, and keep the password in a separate file that only root can read:

    //nas.example.com/media  /media  cifs  credentials=/root/.smb-media,ro,_netdev,nofail  0  0

Set `MEDIA_CHECK` in `.env` to a folder inside the share. Jellyfin waits until it exists, because a library scan without the share would remove every movie.

## Upgrade

**Jellyfin.** Find the newest version in the [releases](https://github.com/jellyfin/jellyfin/releases), then:

    ./upgrade.sh 12.5

It downloads the version, makes a backup, starts the new version and checks it. If it does not start, the old version and its data come back. Then check the home page, the New account button, the language button, one login and one movie. Delete old files in `backups/` when the disk gets full.

**These customizations.**

    git pull
    ./install.sh
    docker compose restart customize nginx

## Customize

| Change | File | Then run |
|---|---|---|
| Domain, media folder, login text, Telegram name | `.env` | `docker compose up -d` |
| Texts of signup and forgot password (all languages) | `customize/signup.py` | `docker compose restart customize` |
| Buttons and colors of the login page | `customize/login.txt`, `customize/login.css` | `docker compose restart customize` |
| Links on the Apps page | `customize/signup.py` | `docker compose restart customize` |
| Live TV channels: order, add, hide | `customize/tv-channels.txt` | `docker compose restart customize` |
| Language button and font | `customize/web/live.js` | nothing, refresh the page |
| Colors of the theme | `customize/web/theme.css` | nothing, refresh the page |
| Rows of the home page | `customize/web/home.js`, `customize/web/home.css` | nothing, refresh the page |
| Comments and ratings | `customize/comments.py`, `customize/browse.py`, `customize/web/details.js` | `docker compose restart customize` |
| nginx | `nginx/` | `docker compose restart nginx` |

`{SITE}` and `{LOGIN_TEXT}` in `login.txt` are filled in from `.env`. Login text and CSS typed in the Jellyfin dashboard are replaced by these files when `customize` starts.

Common library names, for example Movies or TV shows, are shown in the language of the user, also in the title of the browser tab. For another name, add it to `LIBRARIES` in `customize/web/names.js`.

To add another language, add a word list like `FA` in `customize/signup.py` and the matching words in `customize/web/live.js`.

### Theme, home page and comments

nginx adds these files to Jellyfin's page. Jellyfin itself is not changed and no plugin is needed, so an upgrade keeps them. `upgrade.sh` checks that they are still there. If the home page cannot load, Jellyfin's own home page is shown.

They work in web browsers and in apps that show the web page of the server. TV apps with their own screens, for example on Android TV, keep their own look.

**Theme.** The look follows Plex: charcoal and gold, sharp corners, a white frame around the selected poster, and a background that takes its colors from the artwork on the page. The menu with icons is at the side on large screens and at the bottom on phones. The colors are at the top of `customize/web/theme.css`, the background and the menu are in `customize/web/look.js`. The theme is used for everybody, also for people who chose another theme in their settings.

**Icon.** `customize/web/icon.png` is shown in the browser tab and on the home screen of a phone. Put your own square picture there, 512 by 512 pixels, to change it.

**Home page.** The large pictures at the top are only titles that were added in the last month and came out in the last year. When there are fewer than 8, it looks back two or three months, and then also at older titles. A show counts from the day its newest episode was added, not from the date of its folder, so copying a disk does not make old shows new. An older show with new episodes has the label "New episodes". Below them come the new titles of each library, Up Next and the live TV channels that people watch most. The large pictures, the top 10, the other suggestions and their order change every day. The "New in" rows start with titles that came out in the last year, last added first. When there are fewer than 12, the next newest titles of the library fill the row. A card for a new season or episode opens its show. "Loved by our users" is shown when at least 10 titles have a good rating, and countries with the most titles come first. Each user sees only the libraries they may see. The home sections in the user's settings are not used. To change or remove a row, look for its title in `customize/web/home.js`.

**Photos of people.** Jellyfin gets the photo of an actor only when somebody opens that person. The page of a movie or show asks for the missing photos by itself, so they can take some seconds the first time. People without a photo on TMDB keep the plain icon.

**Ratings.** They are the ones that Jellyfin's own OMDb plugin downloaded for your library, so keep that plugin on. Shows usually have only the IMDb rating. A new title gets its ratings about 15 minutes after Jellyfin added it.

**Genres and countries.** Jellyfin can have several names for one genre and no country for shows. `customize/browse.py` puts the names together and takes the countries of shows from the same OMDb data. New titles appear in these lists after up to 10 minutes.

**Stars.** Each user can give a title 1 to 5 stars, change them and take them back. The average is shown next to the other ratings as "Our users", and titles with 3.5 or more are in the home page row "Loved by our users".

**Comments.** Only people who can open a title can read and write its comments, and the username is shown. The writer has to say if the comment gives away the story. Other people can mark a comment as a spoiler too, and then it is blurred for everybody. Writers can delete their own comments and Jellyfin admins can delete all. The limits are 1000 characters and 5 comments a minute. Comments are in `data/signup/signups.db`.

To turn a part off, remove its file from the two `sub_filter` lines in `nginx/jellyfin.conf.template` and run `docker compose restart nginx`. Keep `names.js`, the other scripts need it.

The only thing that the pages load from another site is Jellyfin's own Google Cast script, for the Cast button in Chrome.

### Login page wallpapers

The login page shows wallpapers of the 15 TV shows that got new episodes last. People can see them without logging in. Each refresh starts with a different one. Change the time in `customize/web/live.js` (`EVERY`), the look in `customize/login.css`, and which shows in `customize/signup.py` (`wallpapers`).

### Password emails

    docker compose exec customize python setup-mail.py

It asks for a mailbox, sends a test email, and saves it only if the test works. For Gmail use an App password. Until this is done, the Forgot password page asks people to contact you.

### Live TV

Live TV opens a page with all channels. It has languages, categories, a search, the favorites of the user, the channels they watched last and the popular ones. Languages, categories and countries come from the iptv-org list.

To hide a channel, put its id under `[hide]` in `customize/tv-channels.txt`. The ids are in `data/signup/tv.json`.

Religious channels are never shown, in any language. The list of iptv-org does not mark all of them, so names are checked too. To change this, look for `FAITH` in `customize/livetv.py`.

To add a channel, write `Name | channel id` under `[world]`. A channel is shown only while it plays well on your server, so with a slow connection to other countries fewer channels appear. `customize/tv-channels.example.txt` has the full list; copy new lines from it to your own file after an update.

Every hour each channel is tested: the video must arrive faster than it plays, and new video must keep coming. A channel that fails is removed at once and comes back after two good checks in a row.

The most watched channels come first, counted in minutes over the last 30 days. Channels that nobody watched keep the order of `tv-channels.txt`. The order changes once a day.

`customize/relay.py` downloads the video of a channel ahead of the player and shares it between viewers. It works only while somebody watches.

There is no TV guide. Live TV uses the server's internet connection, about 1 to 3 GB per hour for each viewer. Check that you may show these channels in your country. To turn live TV off for a user, use Users in the Jellyfin dashboard.

## Playback settings

`config/encoding.xml` is for a server that converts video with the processor only:

| Setting | Value | Why |
|---|---|---|
| Encoder preset | veryfast | Almost the quality of medium for less processor time |
| H.264 CRF | 20 | High quality, about 2.4 Mbps for a 1080p series in our test |
| Stereo volume boost | 2 | 5.1 sound played in stereo is loud enough with less distortion than 3 |
| Tone mapping | on | Right colors when HDR is shown on a normal screen |
| Throttling, delete old segments | on | Saves processor time and disk space |

On a 16-core Xeon E5-2670 (2012), 6 conversions from 1080p HEVC to H.264 at the same time ran at 1.4 times real time. With an Intel, AMD or NVIDIA graphics card, give it to the `jellyfin` container and turn on hardware acceleration in Dashboard, Playback.

The files in `config/` are used only for a new installation. Later, change settings in the Jellyfin dashboard.

Optional, for viewers far away (BBR and larger network buffers):

    cp host/90-jellyfin-streaming.conf /etc/sysctl.d/
    sysctl --system

## Backup

This repository has the setup, **not** your users or passwords. Also back up `.env`, `customize/tv-channels.txt`, `data/` and `/etc/letsencrypt`, and keep that copy private:

    systemctl stop jellyfin
    (umask 077; tar czf /root/jellyfin-private.tar.gz --exclude=data/cache .env customize/tv-channels.txt data)
    systemctl start jellyfin

To move to a new server: clone this repository, unpack the file in the folder, restore the certificate and run `./install.sh`.

## Keep it private

`.gitignore` ignores everything except a short list of files. A new file in the main folder stays private until you add it there. Before a commit, look at `git status` and `git diff --cached`.

## Useful commands

    systemctl restart jellyfin          # all three
    docker compose ps
    docker compose logs --tail 50 jellyfin

## Good to know

- The admin pages are at `https://your-domain/signup/admin`. Log in with a Jellyfin admin account. Watch time is counted once a minute from the day this version was installed, without pauses, and kept for 180 days. Logins and playback come from Jellyfin's own log, which keeps 30 days. Tell your users that you can see this. Deleting a user on these pages also deletes their activity, comments and ratings.
- Existing passwords cannot be shown, because Jellyfin does not store them in readable form. **New password** sets a new one and shows it once.
- Signup allows 5 new accounts per visitor address each hour and 200 per day. If your router replaces visitor addresses with its own, all visitors share a limit of 60 per hour.
- Jellyfin's own Forgot Password is blocked in nginx. Keep it blocked.
- Password guessing is slowed down. Login allows 10 tries at once and then 10 a minute for each visitor address, for users and admins (`login` in `nginx/jellyfin.conf.template`). The admin pages block an address for 15 minutes after 5 wrong passwords (30 for a private address, because all visitors behind one router share it), and `docker compose restart customize` ends a block. New users are also locked after 20 wrong passwords in a row; **Enable** on the admin pages unlocks them. Jellyfin does not lock admins, so use a long password that you use nowhere else.

## Credits

[Jellyfin](https://jellyfin.org), [iptv-org](https://github.com/iptv-org/iptv) and the [Vazirmatn](https://github.com/rastikerdar/vazirmatn) font (SIL Open Font License, in `customize/web/vazirmatn-OFL.txt`) and the [Inter](https://github.com/rsms/inter) font (SIL Open Font License, in `customize/web/inter-OFL.txt`). The flags are from [Twemoji](https://github.com/twitter/twemoji) (CC-BY 4.0), as the font of [country-flag-emoji-polyfill](https://github.com/talkjs/country-flag-emoji-polyfill) (MIT). This project is not part of Jellyfin or Plex.

## License

[MIT](LICENSE). The Vazirmatn and Inter fonts keep their own license, the SIL Open Font License.
