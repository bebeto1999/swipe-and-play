/**
 * Publish-elsewhere guides shown under Help › Publish. mMiner hosts nothing: the exported file is
 * the creator's, and these are the places people usually put it.
 */
export interface Guide {
  id: string;
  title: string;
  blurb: string;
  steps: string[];
  note?: string;
  link?: { label: string; href: string };
}

export const GUIDES: Guide[] = [
  {
    id: 'itch',
    title: 'itch.io',
    blurb: 'Free, made for small games, works on phones. The usual first stop.',
    steps: [
      'Make an itch.io account and open Dashboard › Create new project.',
      'Give the game a name and pick the kind of project: HTML.',
      'Upload your exported file (for example shuttle-rush.html) and tick "This file will be played in the browser".',
      'Set the viewport to 390 × 844 for a phone-shaped frame, or tick Fullscreen button so players can go full screen.',
      'Tick Mobile friendly, then Save and view the page: the game runs inside it.',
      'Set the visibility to Public when you are happy, and share the page link.',
    ],
    note: 'One file is all itch.io needs. If you later export again, upload the new file over the old one.',
    link: { label: 'itch.io', href: 'https://itch.io' },
  },
  {
    id: 'site',
    title: 'Your own site',
    blurb: 'Any static host works: the file has no server part.',
    steps: [
      'Upload the HTML file to your site like any other page (FTP, your host\'s file manager, GitHub Pages, Netlify, Cloudflare Pages, Vercel).',
      'Link to it from a page, or rename it to index.html inside a folder so it opens at a short address.',
      'Open the address on your phone once to check it: the game loads with no other files.',
      'Add it to your home screen from the browser menu; the title and icon come from the export.',
    ],
    note: 'Nothing is uploaded by mMiner. If you move the file, the game moves with it.',
  },
  {
    id: 'portals',
    title: 'Game portals',
    blurb: 'Sites that list HTML5 games and bring players to you.',
    steps: [
      'Pick a portal that accepts HTML5 uploads (Newgrounds, GameJolt, CrazyGames, Poki and similar; some only take games they invite).',
      'Read their submission rules: most want a zip, a cover image and a description.',
      'Put the exported HTML file in a zip as index.html if they ask for a zip.',
      'Set the embed size they ask for: portrait games usually fit 390 × 844 or 450 × 800; the game scales to the frame it gets.',
      'Submit and wait for their review; portals check for crashes, sound on start and broken links.',
    ],
    note: 'Portals may require an embed size, their own splash or an SDK. The file is yours to adapt.',
  },
  {
    id: 'stores',
    title: 'App stores',
    blurb: 'Google Play and the App Store take a wrapped app, not a web page. The store package does the wrapping.',
    steps: [
      'In Export, turn on "Also make a store package" (creator plan) and download it next to the HTML file.',
      'Unzip it on a computer with Node.js. Run: npm install, then npx cap add android (and npx cap add ios on a Mac).',
      'Run npx cap sync, then npx cap open android to open Android Studio, or npx cap open ios for Xcode.',
      'Build a signed release there: Android Studio › Build › Generate Signed Bundle (an .aab), Xcode › Product › Archive.',
      'Upload the build in Google Play Console or App Store Connect, with the icon, screenshots and a privacy answer (the game stores nothing and sends nothing).',
    ],
    note: 'Store rules apply: a developer account costs money (Google once, Apple yearly), reviews take days, and each update is a new build.',
  },
];

export function guideById(id: string | undefined): Guide {
  return GUIDES.find((g) => g.id === id) ?? GUIDES[0];
}
