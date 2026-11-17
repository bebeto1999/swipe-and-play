import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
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
