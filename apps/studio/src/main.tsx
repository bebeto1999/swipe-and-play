import './studio/theme.css';
import { startStudio } from './i18n/start';

// 2026-12-22: the maker's language first, then the studio (`boot.tsx`): its words are read as its modules load.
void startStudio(() => import('./boot'));
