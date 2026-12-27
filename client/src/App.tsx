import { useEffect } from 'react';

import { ui } from './i18n';
import MapPage from './pages/MapPage';
import SettingsPage from './pages/SettingsPage';
import { getInitData, initTelegramWebApp } from './utils/telegram';

export default function App() {
  useEffect(() => {
    initTelegramWebApp();
  }, []);

  if (!getInitData()) {
    return (
      <div className="screen screen-centered">
        <h1>Meetup</h1>
        <p>{ui.auth.noInitData}</p>
      </div>
    );
  }

  const path = window.location.pathname.replace(/\/+$/, '');

  return path.endsWith('/settings') ? <SettingsPage /> : <MapPage />;
}
