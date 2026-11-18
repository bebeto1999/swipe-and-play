import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { appReports } from './moderation/reports';
import { appReactions } from './social/reactions';
import { appCloud, startCloud } from './supabase/cloud';
// Self-hosted faces (latin subsets) so the PWA keeps the theme offline. See design.md.
import '@fontsource/bowlby-one-sc/latin-400.css';
import '@fontsource/sofia-sans/latin-400.css';
import '@fontsource/sofia-sans/latin-600.css';
import '@fontsource/sofia-sans/latin-700.css';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Step 23: with Supabase configured, the guest's anonymous session, then the likes and saves'
// two-way merge and any reports left queued. Never blocks the first paint; offline, it all waits.
const cloud = appCloud();
if (cloud) {
  void startCloud(cloud, { reactions: appReactions(), reports: appReports() }).then((result) => {
    if (import.meta.env.DEV && result.error) console.info(`[sap:cloud] start: ${result.error}`);
  });
}
