// The seating screen for one lobby, for the host and for guests.
import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../data/cards';
import { CardsPanel, RulesPanel } from './Panels';
import type { ChangeSettings, Settings } from './settings';

export interface Seat {
  id: string;
  name: string;
}

export function Lobby({ settings, change, roomKey, isPublic, seats, host, seated, onPublic, onSeat, onBot, onStart, onBack, onSettings }: {
  settings: Settings;
  change: ChangeSettings;
  /** Empty when the lobby is only on this device. */
  roomKey: string;
  isPublic: boolean;
  seats: Seat[];
  host: boolean;
  seated: boolean;
  onPublic: (value: boolean) => void;
  onSeat: () => void;
  onBot: (add: boolean) => void;
  onStart: () => void;
  onBack: () => void;
  onSettings: () => void;
}) {
  const [panel, setPanel] = useState<'rules' | 'cards' | null>(null);
  const [copied, setCopied] = useState(false);
  const total = seats.filter((s) => s.id).length;
  const bots = seats.filter((s) => s.id === 'bot').length;
  const copy = () => {
    const link = `${location.origin}${location.pathname}?lobby=${roomKey}`;
    navigator.clipboard?.writeText(link).then(() => setCopied(true), () => {});
  };

  return (
    <div className="lobby">
      <nav className="hub-link"><button className="ghost" onClick={onBack}>Back</button></nav>
      <h1>{host ? 'Your lobby' : 'Lobby'}</h1>

      {roomKey && (
        <div className="key">
          <span className="muted">Lobby key</span>
          <strong>{roomKey}</strong>
          <button className="ghost" onClick={copy}>{copied ? 'Copied' : 'Copy invite link'}</button>
          {host && (
            <div className="buttons">
              <button className={isPublic ? 'ghost' : ''} onClick={() => onPublic(false)}>Private</button>
              <button className={isPublic ? '' : 'ghost'} onClick={() => onPublic(true)}>Public</button>
            </div>
          )}
        </div>
      )}

      <ol className="seats">
        {seats.map((seat, i) => (
          <li key={i} className={seat.id ? 'filled' : ''}>
            <span>{seat.id === 'bot' ? 'Bot' : seat.id ? seat.name : 'Empty seat'}</span>
            {host && seat.id === 'bot' && <button className="ghost" onClick={() => onBot(false)}>Remove</button>}
            {host && !seat.id && <button className="ghost" onClick={() => onBot(true)}>Add bot</button>}
          </li>
        ))}
      </ol>

      {host && (
        <>
          <button className="ghost" onClick={onSeat}>{seated ? 'Leave seat and watch' : 'Take a seat'}</button>
          {bots > 0 && (
            <label className="row">Bot turn speed
              <select value={settings.botSpeed} onChange={(e) => change({ botSpeed: e.target.value as Settings['botSpeed'] })}>
                <option value="SLOW">Slow</option>
                <option value="NORMAL">Normal</option>
                <option value="FAST">Fast</option>
              </select>
            </label>
          )}
          <button className="start" disabled={total < MIN_PLAYERS || total > MAX_PLAYERS} onClick={onStart}>
            {total < MIN_PLAYERS ? `Need ${MIN_PLAYERS - total} more` : `Start with ${total} players`}
          </button>
        </>
      )}
      {!host && <p className="muted">Waiting for the host to start.</p>}

      <div className="buttons">
        <button className="ghost" onClick={() => setPanel('rules')}>Show game rules</button>
        <button className="ghost" onClick={() => setPanel('cards')}>Show all cards</button>
        <button className="ghost" onClick={onSettings}>Settings</button>
      </div>
      {panel === 'rules' && <RulesPanel onClose={() => setPanel(null)} />}
      {panel === 'cards' && <CardsPanel onClose={() => setPanel(null)} />}
    </div>
  );
}
