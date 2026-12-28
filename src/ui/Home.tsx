// The Killer Escape main page: create a lobby or join an open one.
import { useEffect, useState } from 'react';
import { MAX_PLAYERS } from '../data/cards';
import { cleanKey, watchListings, type Listing } from '../net/rooms';
import { onlineAvailable } from '../net/store';
import { Art } from './Art';
import { CardsPanel, RecordsPanel, RulesPanel, SuggestPanel } from './Panels';
import type { ChangeSettings, Settings } from './settings';

export function Home({ settings, change, busy, notice, onCreate, onJoin, onSettings }: {
  settings: Settings;
  change: ChangeSettings;
  busy: boolean;
  notice: string;
  onCreate: () => void;
  onJoin: (key: string) => void;
  onSettings: () => void;
}) {
  const [lobbies, setLobbies] = useState<Listing[] | null>(null);
  const [offline, setOffline] = useState(!onlineAvailable);
  const [key, setKey] = useState('');
  const [panel, setPanel] = useState<'rules' | 'cards' | 'records' | 'suggest' | null>(null);
  const close = () => setPanel(null);

  useEffect(() => {
    if (!onlineAvailable) return;
    return watchListings((list) => {
      setOffline(false);
      setLobbies(list);
    }, () => setOffline(true));
  }, []);

  return (
    <div className="lobby">
      <nav className="hub-link"><a className="button ghost" href="https://grayrosecreations.github.io/game-hub/">Game Hub</a></nav>
      <header>
        <Art name="killer_1" size="4rem" />
        <h1>KILLER ESCAPE</h1>
        <p className="muted">Outsmart the slasher. Outlive your friends.</p>
      </header>

      <label className="row">Your name
        <input maxLength={24} value={settings.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      <button className="start" disabled={busy} onClick={onCreate}>{busy ? 'Please wait…' : 'Create lobby'}</button>
      {notice && <p className="error" role="alert">{notice}</p>}

      <section className="open-lobbies">
        <h2>Open lobbies</h2>
        {offline && <p className="muted">Online lobbies are not switched on yet. You can still create a lobby and play with bots.</p>}
        {!offline && !lobbies && <p className="muted">Looking for lobbies…</p>}
        {!offline && lobbies?.length === 0 && <p className="muted">No open lobbies right now. Create one.</p>}
        <ul>
          {!offline && lobbies?.map((l) => (
            <li key={l.key}>
              <span><strong>{l.hostName}</strong>'s lobby<br /><small>{l.players} of {MAX_PLAYERS} seats filled</small></span>
              <button disabled={busy || l.players >= MAX_PLAYERS} onClick={() => onJoin(l.key)}>{l.players >= MAX_PLAYERS ? 'Full' : 'Join'}</button>
            </li>
          ))}
        </ul>
        {!offline && (
          <form className="row" onSubmit={(e) => { e.preventDefault(); onJoin(cleanKey(key)); }}>
            <input aria-label="Lobby key" placeholder="Lobby key" value={key} onChange={(e) => setKey(e.target.value)} />
            <button disabled={busy || !cleanKey(key)}>Join by key</button>
          </form>
        )}
      </section>

      <div className="buttons">
        <button className="ghost" onClick={() => setPanel('rules')}>Show game rules</button>
        <button className="ghost" onClick={() => setPanel('cards')}>Show all cards</button>
        <button className="ghost" onClick={() => setPanel('records')}>Bot records</button>
        <button className="ghost" onClick={() => setPanel('suggest')}>Suggestion</button>
        <button className="ghost" onClick={onSettings}>Settings</button>
      </div>

      {panel === 'rules' && <RulesPanel onClose={close} />}
      {panel === 'cards' && <CardsPanel onClose={close} />}
      {panel === 'records' && <RecordsPanel onClose={close} />}
      {panel === 'suggest' && <SuggestPanel onClose={close} />}
    </div>
  );
}
