# Swipe versus grid: running the test

The question (board step 18, `fznq864`): do people find and play games faster, and play more of them, when the next game is one swipe away than when they pick from a grid of thumbnails like Poki or CrazyGames? This build has both homes. Each tester gets one: the **swipe** feed or the **grid**. Both arms show the same 13 games in the same order and play them in the same full-screen card with the same Play button. The only difference is how a game is found. Since v1.1 step 2 both arms see the same bottom tab bar (Feed, Discover, + Create, Activity, Profile): Discover IS the grid, for every player. The arm decides only the tab a tester LANDS on (swipe: the Feed, grid: Discover) and the home the phone's back returns to; a tester may still open the other tab, and their session keeps counting in the arm they landed in (each tab move is logged as `nav`, so how often that happens can be read). Ask testers to stay on the screen they get.

What the build measures on each phone:

- **Time to first play**: seconds from the moment the feed or the grid appears (after the welcome) to the first tap on Play.
- **Games per session**: how many different games got a Play in one visit.
- **Held past 20 s**: the share of plays that lasted 20 seconds or more.
- **Quick exits under 5 s**: the share of plays left before the game ended, inside 5 seconds.

Retention (do they come back the next day, D1/D7) is read on the server since step 27, per arm, for every player of the live site: `docs/metrics.md` ("Comparing swipe and grid"). The table below is each phone's own sessions.

## 1. Put the build on your Wi-Fi (once, about 10 minutes)

Since step 42 the app is online (`docs/deploy.md`): testers can use `https://swipeandplay.pages.dev/?variant=swipe` and `https://swipeandplay.pages.dev/?variant=grid` from anywhere, and `https://swipeandplay.pages.dev/?results=1` on their phone for step 5; then skip this section and read `http://192.168.1.20:5173` below as `https://swipeandplay.pages.dev`. The live site sends its events to the Supabase dev project and keeps a copy on the phone for the results page. The Wi-Fi setup stays for a build you have not deployed.

The phones load the app from your PC over your Wi-Fi. Use the production build: it keeps every event on the phone for the results page. (The dev build sends them to the console every 10 seconds, so the results page would miss most of them.)

1. Put the PC and the phones on the same Wi-Fi.
2. Find the PC's address: run `ipconfig` in PowerShell and read the IPv4 address, for example `192.168.1.20`. Below, replace `192.168.1.20` with yours.
3. In PowerShell, from `C:\SwipeAndPlay`:

   ```powershell
   $env:VITE_GAMES_ORIGIN = 'http://192.168.1.20:5174'
   $env:VITE_HOST_ORIGINS = 'http://192.168.1.20:5173'
   npm run build
   npm run preview -w @sap/web -- --host
   ```

4. Open a second PowerShell window, set the same two `$env:` lines again, then run:

   ```powershell
   npm run preview -w @sap/games -- --host
   ```

   Both windows must stay open during the test. The two `$env:` lines are needed in both windows, for the build and for each server; without them the games will not load on a phone.
5. If Windows asks whether Node.js may use private networks, allow it.
6. Check it on your own phone: open `http://192.168.1.20:5173/?variant=grid`, tap Play as guest, open a game and play it. Your phone now has test data of its own, so do not count it (or clear the site's data in the browser settings).

Over plain `http` on a local network the app cannot install itself for offline use. That does not matter for the test.

## 2. Who to recruit

- 5 to 10 people who play quick browser or phone games now and then (anyone who has used Poki, CrazyGames or a similar site, or plays short games on their phone). Not people who worked on this project.
- Each tester uses their own phone, in their usual browser, in a normal tab. **Not a private or incognito tab**: those may keep the events in memory only, and they are gone when the tab closes.
- Android phones with Chrome are the tested setup. iPhones work but have not been tried on a real device yet; note which testers used one.

## 3. Put each tester on an arm

Give every tester one arm and alternate, so the two groups end up the same size (4 and 4, or 5 and 5):

- Swipe: `http://192.168.1.20:5173/?variant=swipe`
- Grid: `http://192.168.1.20:5173/?variant=grid`

Send the link by message or show it as a QR code. The arm sticks on that phone: if the tester leaves and comes back without the `?variant=` part, they get the same home again. A link without `?variant=` puts a phone on a random arm, so always use one of the two links above. Each tester sees one arm only; do not show them the other one.

## 4. The task (10 minutes per tester)

Say this, and nothing more about how the app works:

> "This is a new way to find quick games. Open the link and play whatever you like, for up to 10 minutes. Stop when you would normally stop. You can talk out loud while you play if you like."

- Do not explain swiping, the grid, or the buttons. If a tester is stuck for more than 30 seconds, help, and write down where they got stuck.
- Ask them not to reload the page or close the tab. Leaving and coming back is fine, but it starts a new session (it shows in the table).
- Take notes: the first reaction, any confusion, anything they say about finding games.
- At the end ask two questions and write down the answers: "How easy was it to find something you wanted to play, from 1 (hard) to 5 (easy)?" and "Would you open this again tomorrow?"

## 5. Collect each phone's numbers

Right after a tester finishes, on **their** phone:

1. Open `http://192.168.1.20:5173/?results=1`. Do not open the app itself again first: every app open counts as a session.
2. Check the table: one arm has a session (the tester's), the other has none.
3. Tap **Export summary**. The page copies the summary. If it says to copy it by hand, press and hold the text box under the button, choose Select all, then Copy.
4. Paste it into a message or a note to yourself (email, chat), or tap **Download** and send yourself the file. The summary is a few lines of text with no name, no guest id and no list of games played; you can ask the tester first.

## 6. Combine and read the results

On your PC, open `http://localhost:5173/?results=1` (while the servers run), paste every phone's summary into **Summaries** one after another, and tap **Combine**. A summary pasted twice counts once. The table has one row per arm:

| Column | What it means |
| --- | --- |
| Sessions | Visits that reached the feed or the grid. |
| With a play | Of those, how many had at least one Play. |
| First play, median and mean | Seconds from the home appearing to the first Play. The median is the one to compare: one slow tester cannot skew it. |
| Games per session | Different games played per visit, on average (visits without a play count as 0). |
| Plays | Every Play and Play again. |
| Held past 20 s | Plays that reached 20 seconds, and their share of all plays. |
| Quick exits under 5 s | Plays left within 5 seconds before the game ended, and their share. |

## 7. What counts as swipe winning

Decide this before the test and do not move it afterwards. With 5 to 10 people this shows a direction, not proof. **Swipe wins** when all three hold:

1. **Games per session**: swipe's average is at least 1.5 times the grid's (for example 6 against 4).
2. **Time to first play**: swipe's median is lower than the grid's.
3. **The plays are real**: swipe's "Held past 20 s" share is no more than 10 points below the grid's. More games that are all quick exits would mean people sample and leave, not that they found games they like.

**The grid wins**, or the result is unclear, when the grid matches or beats swipe on games per session, or when swipe wins on numbers only through quick exits. Then look at the notes for the reason (the previews, the welcome, the games themselves) before building the ranked feed on top of the swipe.

Use the notes and the two questions to explain the numbers, not to replace them: if the swipe testers rate "finding a game" higher and say they would come back, that supports a numeric win.

Two things to keep in mind when reading:

- A grid of 13 games is much easier to scan than a real portal with thousands of games, so this test favours the grid. A swipe win here is a strong result; a narrow grid win is not a reason to drop the swipe.
- Both arms see the same welcome, whose tagline is about swiping. That is the product's promise; on the grid the promise is not kept, which is part of what is being tested.
