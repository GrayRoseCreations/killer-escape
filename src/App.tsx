import { useState } from 'react';
import { Lobby } from './ui/Lobby';
import { SettingsPanel } from './ui/Panels';
import { useSettings } from './ui/settings';
import { Table } from './ui/Table';
import { useMatch } from './ui/useMatch';

export default function App() {
  const [settings, change] = useSettings();
  const [showSettings, setShowSettings] = useState(false);
  const match = useMatch(settings.botSpeed);
  const openSettings = () => setShowSettings(true);

  return (
    <main>
      {match.state ? (
        <Table
          state={match.state}
          toasts={match.toasts}
          error={match.error}
          settings={settings}
          botTurn={match.botTurn}
          onPlay={match.play}
          onSkip={() => match.skip('Skipped by host', 'none')}
          onDismiss={match.dismiss}
          onLeave={match.leave}
          onSettings={openSettings}
        />
      ) : (
        <Lobby settings={settings} change={change} onStart={match.start} onSettings={openSettings} />
      )}
      {showSettings && <SettingsPanel settings={settings} change={change} onClose={() => setShowSettings(false)} />}
    </main>
  );
}
