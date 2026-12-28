import { useState } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS } from '../data/cards';
import { Art } from './Art';
import { CardsPanel, RecordsPanel, RulesPanel, SuggestPanel } from './Panels';
import type { ChangeSettings, Settings } from './settings';

export function Lobby({ settings, change, onStart, onSettings }: {
  settings: Settings;
  change: ChangeSettings;
  onStart: (name: string | null, bots: number) => void;
  onSettings: () => void;
}) {
  const [seated, setSeated] = useState(true);
  const [seats, setSeats] = useState<boolean[]>([true, true, true, false, false, false, false]);
  const [panel, setPanel] = useState<'rules' | 'cards' | 'records' | 'suggest' | null>(null);
  const bots = seats.filter(Boolean).length;
  const total = bots + (seated ? 1 : 0);
  const close = () => setPanel(null);
  return (
    <div className="lobby">
      <nav className="hub-link"><a className="button ghost" href="https://grayrosecreations.github.io/game-hub/">Game Hub</a></nav>
      <header>
        <Art name="killer_1" size="4rem" />
        <h1>KILLER ESCAPE</h1>
        <p className="muted">Outsmart the slasher. Outlive your friends.</p>
      </header>

      <ol className="seats">
        <li className="filled">
          <span>{seated ? settings.name || 'You' : 'Watching'}</span>
          <button className="ghost" onClick={() => setSeated(!seated)}>{seated ? 'Leave seat' : 'Take seat'}</button>
        </li>
        {seats.map((filled, i) => (
          <li key={i} className={filled ? 'filled' : ''}>
            <span>{filled ? 'Bot' : 'Empty seat'}</span>
            <button className="ghost" onClick={() => setSeats(seats.map((s, j) => (j === i ? !s : s)))}>{filled ? 'Remove' : 'Add bot'}</button>
          </li>
        ))}
      </ol>

      {bots > 0 && (
        <label className="row">Bot turn speed
          <select value={settings.botSpeed} onChange={(e) => change({ botSpeed: e.target.value as Settings['botSpeed'] })}>
            <option value="SLOW">Slow</option>
            <option value="NORMAL">Normal</option>
            <option value="FAST">Fast</option>
          </select>
        </label>
      )}

      <button className="start" disabled={total < MIN_PLAYERS || total > MAX_PLAYERS} onClick={() => onStart(seated ? settings.name.trim() || 'You' : null, bots)}>
        {total < MIN_PLAYERS ? `Need ${MIN_PLAYERS - total} more` : seated ? `Start with ${total} players` : `Watch ${total} bots`}
      </button>
      <p className="muted">Online play with friends is coming soon.</p>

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
