# sholagames.com: the main site's pages

The files served at https://sholagames.com, as they are live. The owner asked for them on 2026-12-08 ("Yes, put them up"). This folder is a copy kept in the repository: the server serves its own files, and nothing deploys this folder by itself.

| File | What it is |
| --- | --- |
| `index.html` | The homepage: Shola Games, and Swipe And Play with a Play now button to play.sholagames.com (live since the cutover, 2026-12-09). |
| `about.html`, `contact.html` | About the studio (Senegal); the contact address sholagames@gmail.com. |
| `privacy.html` | The privacy policy for this site and for Swipe And Play, written for launch with ads only. |
| `site.css` | The four pages' shared style. |
| `ads.txt` | Google AdSense's line for publisher `pub-5658004124209467`. |

## Where they live

On the owner's server (`ssh sholagames-server`), `~/sites/hello/html/`: the `hello-web-1` container (nginx, `127.0.0.1:8080`, the folder mounted read-only) serves it behind the Cloudflare Tunnel. A changed file is served at once; no restart. This is not Swipe And Play's own server (`docs/server.md`, port 8081).

## Changing a page

1. Edit the file here.
2. Back up the live folder outside the served one, then copy:

```bash
ssh sholagames-server 'cp -a ~/sites/hello/html ~/sites/hello/backup-html-$(date +%Y%m%d-%H%M)'
scp infra/sholagames-site/<file> sholagames-server:sites/hello/html/
ssh sholagames-server 'chmod 644 ~/sites/hello/html/*'
```

3. Check: `curl -sI https://sholagames.com/<file>` answers 200.

Backups so far: `~/sites/hello/index.html.bak-20261208` (the first placeholder), `~/sites/hello/backup-html-20261208-pages/` (before these pages) and `~/sites/hello/backup-html-20261209-playnow/` (before the Play now button).

## What must hold

- **Every page keeps the AdSense code** in its `<head>`, and **`ads.txt` stays as it is**. AdSense's Auto ads stay off.
- **The privacy policy describes the app as it is.** A change that collects, keeps or shares data differently, adds an ad network, or changes the ages, also changes `privacy.html` and its "Last updated" date. The policy promises:
  - contextual, non-personalized ads for every player in the app (`docs/ads.md`);
  - raw play events deleted after 14 days (`docs/events.md`);
  - accounts for 13 and over only, keeping just an age band (`docs/safety.md`);
  - an answer to data requests within 30 days;
  - Senegal's Law No. 2008-12 and its regulator, the CDP.
- **The money features in the business plan** (creator earnings, the Magic currency) are not in these pages. When they are built, the privacy policy changes, and terms of use are needed.
- Cloudflare's Email Address Obfuscation rewrites the `mailto:` links in the served HTML, which is why the live pages are larger than these files. The address still shows and works in a browser.
