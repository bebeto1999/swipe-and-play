# sholagames.com: the main site's pages

The files served at https://sholagames.com, as they are live or ready to go live. The owner asked for them on 2026-12-08 ("Yes, put them up"). This folder is a copy kept in the repository: the server serves its own files, and nothing deploys this folder by itself.

The pages are BUILT: `infra/sholagames-site-build/` holds their words and the script that writes them here. Don't edit an `.html` file, `sitemap.xml` or `robots.txt` in this folder by hand; the next build writes over it.

| File | What it is | Built from |
| --- | --- | --- |
| `index.html`, `about.html`, `contact.html`, `privacy.html`, `terms.html` | The homepage, the studio, the contact address (sholagames@gmail.com), the privacy policy and the terms of use, both for this site and for Swipe And Play. | `pages/*.html` |
| `games/index.html`, `games/<id>.html` | The list of game guides, and one guide a game (39): rules, scoring, tips and a Play button to `https://play.sholagames.com/?g=<id>`. | `games.txt` |
| `sitemap.xml`, `robots.txt` | For search engines. Cloudflare adds its own lines above `robots.txt`. | `build.ps1` |
| `site.css` | The shared style: the app's colours, fonts and radii (`design.md`, "Tokens"). | by hand |
| `img/<id>.webp` | Each guide's picture, a copy of `apps/web/public/catalog/assets/<id>/preview.webp`. | copied |
| `fonts/`, `icon.svg`, `icon-192.png`, `favicon.ico` | The app's two fonts and its icon. | copied |
| `ads.txt` | Google AdSense's line for publisher `pub-5658004124209467`. | by hand |

**A guide describes the game as it plays INSIDE the feed**, which is often shorter than the full game or has other controls. Its numbers were read from the game's source on 2026-12-21, and on 2026-12-26 for the Unity games (`unity-games/Assets/Games/`). A remake in Unity needs its guide and picture made anew when it goes live, and a game that leaves the app loses its page. When one of these games changes, check its block in `games.txt`. To add a guide: add a block, copy the picture, build.
## Where they live

On the owner's server (`ssh sholagames-server`), `~/sites/hello/html/`: the `hello-web-1` container (nginx, `127.0.0.1:8080`, the folder mounted read-only) serves it behind the Cloudflare Tunnel. A changed file is served at once; no restart. This is not Swipe And Play's own server (`docs/server.md`, port 8081).

## Changing a page

1. Edit the words in `infra/sholagames-site-build/`, then build and look (http://localhost:8090, the `site` entry of `.claude/launch.json`, leaves the ad and statistics codes out):

```powershell
powershell -ExecutionPolicy Bypass -File infra/sholagames-site-build/build.ps1
powershell -ExecutionPolicy Bypass -File infra/sholagames-site-build/serve.ps1
```

2. Back up the live folder outside the served one, then copy everything but this README:

```bash
ssh sholagames-server 'cp -a ~/sites/hello/html ~/sites/hello/backup-html-$(date +%Y%m%d-%H%M)'
cd infra/sholagames-site && scp -r *.html site.css ads.txt robots.txt sitemap.xml icon.svg icon-192.png favicon.ico games img fonts sholagames-server:sites/hello/html/
ssh sholagames-server 'find ~/sites/hello/html -type d -exec chmod 755 {} + ; find ~/sites/hello/html -type f -exec chmod 644 {} +'
```

3. Check: `curl -sI https://sholagames.com/<file>` answers 200.

Cloudflare keeps `site.css` for up to 4 hours, so the pages ask for `site.css?v=<mark>` and the build changes the mark when the style changes. After editing `site.css`, build again and copy the pages too.
Backups so far: `~/sites/hello/index.html.bak-20261208` (the first placeholder), `~/sites/hello/backup-html-20261208-pages/` (before these pages), `~/sites/hello/backup-html-20261209-playnow/` (before the Play now button), and others since. The latest: `~/sites/hello/backup-html-20261226-0750-group2/` (before the guides of Crown Swap's remake, Quartetto and Bopalong), `~/sites/hello/backup-html-20261226-1722-group4/` (before the third group of remakes).

## What must hold

- **Every page keeps the AdSense code** in its `<head>`, and **`ads.txt` stays as it is**. AdSense's Auto ads stay off.
- **The privacy policy describes the app as it is.** A change that collects, keeps or shares data differently, adds an ad network, or changes the ages, also changes `privacy.html` and its "Last updated" date. The policy promises:
  - contextual, non-personalized ads for every player in the app (`docs/ads.md`);
  - raw play events deleted after 14 days (`docs/events.md`);
  - accounts for 13 and over only, keeping just an age band (`docs/safety.md`);
  - an answer to data requests within 30 days;
  - Senegal's Law No. 2008-12 and its regulator, the CDP.
- **The money features in the business plan** (creator earnings, the Magic currency) are not in these pages. When they are built, the privacy policy and the terms of use change.
- Cloudflare's Email Address Obfuscation rewrites the `mailto:` links in the served HTML, which is why the live pages are larger than these files. The address still shows and works in a browser.
