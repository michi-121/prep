import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './styles/index.css';

import { createRoot } from 'react-dom/client';

import { App } from './App';
import { startBackgroundJobs } from './lib/app/background';
import { installLinkGuard } from './lib/app/guard';
import { keepSelectKeys } from './lib/app/selectKeys';
import { applyCachedTheme } from './lib/app/theme';
import { startSite } from './lib/site/site';

applyCachedTheme();
installLinkGuard();
keepSelectKeys();
startBackgroundJobs();
// The browser's chat needs this window. When it fails, opening the browser tries again.
startSite().catch(() => {});

createRoot(document.getElementById('root')!).render(<App />);
