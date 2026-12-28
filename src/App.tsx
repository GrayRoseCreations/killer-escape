import { useCallback, useState } from 'react';
import { cleanKey, createRoom, joinRoom } from './net/rooms';
import { onlineAvailable } from './net/store';
import { GuestRoom } from './ui/GuestRoom';
import { Home } from './ui/Home';
import { HostRoom } from './ui/HostRoom';
import { SettingsPanel } from './ui/Panels';
import { useSettings } from './ui/settings';
import { ME } from './ui/useMatch';

type Screen =
  | { at: 'HOME' }
  | { at: 'HOST'; key: string; uid: string }
  | { at: 'GUEST'; key: string; uid: string };

export default function App() {
  const [settings, change] = useSettings();
  const [showSettings, setShowSettings] = useState(false);
  const [screen, setScreen] = useState<Screen>({ at: 'HOME' });
  const [busy, setBusy] = useState(false);
  // An invite link fills in the lobby to join.
  const [invite, setInvite] = useState(() => cleanKey(new URLSearchParams(location.search).get('lobby') ?? ''));
  const [notice, setNotice] = useState('');
  const openSettings = () => setShowSettings(true);
  const name = settings.name.trim() || 'Player';

  const home = useCallback((message = '') => {
    setNotice(message);
    setScreen({ at: 'HOME' });
  }, []);

  async function create() {
    setNotice('');
    setBusy(true);
    let made = { key: '', uid: ME };
    if (onlineAvailable) {
      try {
        made = await createRoom();
      } catch {
        // Still open a lobby on this device so bots can be played.
      }
    }
    setBusy(false);
    setScreen({ at: 'HOST', ...made });
  }

  async function join(key: string) {
    setNotice('');
    setInvite('');
    setBusy(true);
    try {
      const uid = await joinRoom(key, name.slice(0, 24));
      setScreen({ at: 'GUEST', key, uid });
    } catch {
      setNotice('Could not join that lobby. Check the key and try again.');
    }
    setBusy(false);
  }

  const shared = { settings, change, onSettings: openSettings };
  return (
    <main>
      {screen.at === 'HOME' && (
        <>
          {invite && (
            <p className="banner">
              You were invited to lobby {invite}. <button className="ghost" disabled={busy} onClick={() => join(invite)}>Join</button>
            </p>
          )}
          <Home {...shared} busy={busy} notice={notice} onCreate={create} onJoin={join} />
        </>
      )}
      {screen.at === 'HOST' && <HostRoom {...shared} roomKey={screen.key} uid={screen.uid} onExit={home} />}
      {screen.at === 'GUEST' && <GuestRoom {...shared} roomKey={screen.key} uid={screen.uid} onExit={home} />}
      {showSettings && <SettingsPanel settings={settings} change={change} onClose={() => setShowSettings(false)} />}
    </main>
  );
}
