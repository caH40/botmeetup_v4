import { useEffect } from 'react';

import { ui } from './i18n';
import MapPage from './pages/MapPage';
import RepostsPage from './pages/RepostsPage';
import SettingsPage from './pages/SettingsPage';
import TrackPage from './pages/TrackPage';
import { getInitData, initTelegramWebApp } from './utils/telegram';

export default function App() {
  useEffect(() => {
    initTelegramWebApp();
  }, []);

  const path = window.location.pathname.replace(/\/+$/, '');

  if (path === '/track' || path.startsWith('/track/')) {
    return <TrackPage />;
  }

  if (!getInitData()) {
    return (
      <div className="screen screen-centered">
        <h1>Meetup</h1>
        <p>{ui.auth.noInitData}</p>
      </div>
    );
  }

  if (path.endsWith('/settings')) {
    return <SettingsPage />;
  }

  if (path.endsWith('/reposts')) {
    return <RepostsPage />;
  }

  return <MapPage />;
}
