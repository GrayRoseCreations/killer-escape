import { useEffect, useState } from 'react';
import { CARD_DEFS } from '../data/cards';
import { auth, firebaseConfigured } from '../lib/firebase';
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { CardFace, Modal } from './Common';
import { APP_VERSION, fetchBotRecords, reportsConnected, type BotRecord } from './reports';
import { DEFAULT_SETTINGS, type ChangeSettings, type Settings } from './settings';

const signedIn = () => Boolean(auth?.currentUser && !auth.currentUser.isAnonymous);

export function SettingsPanel({ settings, change, onClose }: { settings: Settings; change: ChangeSettings; onClose: () => void }) {
  const [account, setAccount] = useState(auth?.currentUser?.email ?? '');
  const [problem, setProblem] = useState('');
  const toggle = (key: 'muted' | 'reducedMotion' | 'highContrast' | 'autoScrollLog' | 'confirmPlay' | 'zoomOnTap', label: string) => (
    <label className="row">{label}
      <input type="checkbox" checked={settings[key]} onChange={(e) => change({ [key]: e.target.checked })} />
    </label>
  );
  async function signIn() {
    if (!auth) return;
    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      setAccount(result.user.email ?? 'Signed in');
      setProblem('');
    } catch {
      setProblem('Sign in did not finish.');
    }
  }
  return (
    <Modal title="Settings" onClose={onClose}>
      <label className="row">Your name
        <input maxLength={24} value={settings.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      <label className="row">Text size
        <input type="range" min={13} max={22} value={settings.fontSize} onChange={(e) => change({ fontSize: Number(e.target.value) })} />
      </label>
      <label className="row">Text color
        <input type="color" value={settings.fontColor} onChange={(e) => change({ fontColor: e.target.value })} />
      </label>
      <label className="row">Page background
        <input type="color" value={settings.background} onChange={(e) => change({ background: e.target.value })} />
      </label>
      <label className="row">Sound effects volume
        <input type="range" min={0} max={1} step={0.1} value={settings.volume} onChange={(e) => change({ volume: Number(e.target.value) })} />
      </label>
      <label className="row">Music volume
        <input type="range" min={0} max={1} step={0.1} value={settings.musicVolume} onChange={(e) => change({ musicVolume: Number(e.target.value) })} />
      </label>
      {toggle('muted', 'Mute all sound')}
      {toggle('reducedMotion', 'Reduced motion')}
      {toggle('highContrast', 'High contrast')}
      {toggle('autoScrollLog', 'Auto-scroll game log')}
      {toggle('confirmPlay', 'Confirm before playing a card')}
      {toggle('zoomOnTap', 'Tap a card to zoom it first')}
      <div className="buttons">
        <button className="ghost" onClick={() => change(DEFAULT_SETTINGS)}>Reset settings</button>
        {account ? (
          <button onClick={() => auth && signOut(auth).then(() => setAccount(''))}>Sign out</button>
        ) : (
          <button onClick={signIn} disabled={!firebaseConfigured}>Sign in with Google</button>
        )}
      </div>
      {account && <p className="muted">Signed in as {account}</p>}
      {!firebaseConfigured && <p className="muted">Sign in is not set up yet.</p>}
      {problem && <p className="error">{problem}</p>}
    </Modal>
  );
}

const RULES: [string, string[]][] = [
  ['Goal', ['Survive by escaping. Complete a goal, or play a matching key set.', 'The last player alive does not win by default. They still have to escape.']],
  ['Setup', ['4 to 8 players. 74 cards, with 3 Traps and 1 Killer for each player.', 'Everyone gets 3 safe cards. Turn order is shuffled.']],
  ['Your turn', ['Play any number of cards, then draw 1.', 'Hide, Run and You go first! end your turn without drawing.']],
  ['Hazards', ['A Killer eliminates you unless you hold a Random Heavy Object. It is used for you.', 'A Trap makes you draw 2. Three Traps cannot eliminate you.']],
  ['Goals', ['Build a Trap, Repair Radio and Repair Car each need 6 pieces.', 'Playing a piece reveals 2 cards. At 4 pieces each goal gives a bonus.', 'The player who places piece 6 escapes. Then every survivor gets one Last Round turn.']],
  ['Key sets', ['Play a matching Top and Base, then draw 2. Survive and you escape.']],
];

export function RulesPanel({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Game rules" onClose={onClose}>
      {RULES.map(([title, lines]) => (
        <div key={title}>
          <h3>{title}</h3>
          {lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      ))}
    </Modal>
  );
}

export function CardsPanel({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="All cards" onClose={onClose}>
      <div className="grid">
        {CARD_DEFS.map((def) => <CardFace key={def.type} card={def} badge={`×${def.count === 0 ? 1 : def.count}`} />)}
      </div>
    </Modal>
  );
}

export function RecordsPanel({ onClose }: { onClose: () => void }) {
  const [records, setRecords] = useState<BotRecord[] | null>(null);
  const [problem, setProblem] = useState(reportsConnected() ? '' : 'Bot records are not connected yet.');
  useEffect(() => {
    if (reportsConnected()) fetchBotRecords().then(setRecords, () => setProblem('Could not load records.'));
  }, []);
  return (
    <Modal title="Bot records" onClose={onClose}>
      {problem && <p>{problem}</p>}
      {!problem && !records && <p>Loading…</p>}
      {records && (
        <table>
          <thead><tr><th>Name</th><th>Games</th><th>Survived</th><th>Out</th><th>Rate</th></tr></thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.name}>
                <td>{r.name}</td><td>{r.games}</td><td>{r.survived}</td><td>{r.eliminated}</td>
                <td>{r.games ? `${Math.round((r.survived / r.games) * 100)}%` : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Modal>
  );
}

export function SuggestPanel({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [topic, setTopic] = useState('killer-escape');
  const [note, setNote] = useState('');
  const [sentAt, setSentAt] = useState(0);
  const ready = reportsConnected() && signedIn();
  async function send() {
    if (Date.now() - sentAt < 60000) return setNote('Please wait a minute between suggestions.');
    try {
      const idToken = await auth!.currentUser!.getIdToken();
      // The sheet's script does not know this newer game. A formula in the sheet copies these to its own tab.
      const about = topic === 'scorchsworn' ? { game: 'general', text: `[Scorchsworn] ${text.trim()}` } : { game: topic, text: text.trim() };
      await fetch(import.meta.env.VITE_ERROR_WEBHOOK_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ type: 'SUGGESTION', ...about, idToken, appVersion: APP_VERSION }),
      });
      setSentAt(Date.now());
      setText('');
      setNote('Sent. Thank you!');
    } catch {
      setNote('Could not send. Try again later.');
    }
  }
  return (
    <Modal title="Suggestion" onClose={onClose}>
      {!ready && <p>{reportsConnected() ? 'Sign in from Settings to send a suggestion.' : 'Suggestions are not connected yet.'}</p>}
      <label className="row">About
        <select value={topic} onChange={(e) => setTopic(e.target.value)} disabled={!ready}>
          <option value="killer-escape">Killer Escape</option>
          <option value="summoning-circles">Summoning Circles</option>
          <option value="battle-of-the-bards">Battle of the Bards</option>
          <option value="wizards-gamble">Wizard's Gamble</option>
          <option value="zoomies-simulator">Zoomies Simulator</option>
          <option value="scorchsworn">Scorchsworn</option>
          <option value="beware-the-pungeon">Beware the Pungeon</option>
          <option value="general">General suggestion</option>
        </select>
      </label>
      <textarea maxLength={1980} rows={5} value={text} onChange={(e) => setText(e.target.value)} disabled={!ready} />
      <div className="buttons"><button onClick={send} disabled={!ready || !text.trim()}>Send</button></div>
      {note && <p>{note}</p>}
    </Modal>
  );
}
