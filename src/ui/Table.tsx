import { useEffect, useRef, useState } from 'react';
import { play, type Sounds } from '../audio/sounds';
import { useMatchMusic } from '../audio/useMatchMusic';
import { cardDef } from '../data/cards';
import { isPair, NO_DRAW_CARDS } from '../engine/actions';
import type { Card, GameState, MoveRequest, ObjectiveKey, PublicPlayer } from '../types/game';
import { Art, artName, GoalArt } from './Art';
import { CardFace, Modal } from './Common';
import type { ChangeSettings, Settings } from './settings';
import type { Toast } from './useMatch';
import { useStats } from './useStats';
import { useTableSounds } from './useTableSounds';

const TOAST_SOUNDS = {
  ELIMINATED: 'eliminated', TRAP: 'trap', BLOCKED: 'blocked', OBJECTIVE: 'goal', ESCAPED: 'escaped', MATCH_ENDED: 'tap'
} as const satisfies Record<Toast['type'], keyof Sounds>;

const GOALS: [ObjectiveKey, string, string][] = [
  ['TRAP', 'Trap', 'At 4: Traps are removed'],
  ['RADIO', 'Radio', 'At 4: blocked Killers go to the bottom'],
  ['CAR', 'Car', 'At 4: last piece reveals 3'],
];

/** Point i of n around the table. Seat 0 is at the bottom. */
const point = (i: number, n: number, radius: number) => {
  const angle = Math.PI / 2 + (i * 2 * Math.PI) / n;
  return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle) };
};

function Plaque({ player, turn, style }: { player: PublicPlayer; turn: boolean; style: React.CSSProperties }) {
  return (
    <div className={`plaque ${turn ? 'turn' : ''} ${player.status.toLowerCase()}`} style={style}>
      <strong>{player.name}</strong>
      <span>
        {player.status === 'ALIVE' ? `${player.handCount} cards` : player.status === 'ESCAPED' ? 'Escaped' : `Out · pile ${player.corpseCount}`}
        {player.isHidden && ' · Hidden'}
      </span>
    </div>
  );
}

function ToastView({ toast, onDone }: { toast: Toast; onDone: () => void }) {
  useEffect(() => {
    play(TOAST_SOUNDS[toast.type]);
    const timer = setTimeout(onDone, 2600);
    return () => clearTimeout(timer);
  }, [toast.key]);
  const [art, message] = {
    ELIMINATED: [artName({ type: 'KILLER', id: toast.cardId }), `${toast.name} was eliminated!`],
    TRAP: ['trap', `${toast.name} pulled a Trap!`],
    BLOCKED: ['heavy_object', `${toast.name} blocked a Killer!`],
    OBJECTIVE: [{ TRAP: 'build_trap', RADIO: 'repair_radio', CAR: 'repair_car' }[toast.objective ?? 'TRAP'], 'Objective complete! Survive one more draw.'],
    ESCAPED: ['run', `${toast.name} escaped!`],
    MATCH_ENDED: ['run', 'The match is over.'],
  }[toast.type];
  return (
    <button className={`toast ${toast.type.toLowerCase()}`} role="status" onClick={onDone}>
      <Art name={art} size="4rem" />
      <span>{message}</span>
    </button>
  );
}

/** The pop-up where a player looks at or picks cards. */
function ChoiceModal({ state, onPick }: { state: GameState; onPick: (ids: string[]) => void }) {
  const choice = state.secret.choice!;
  const [order, setOrder] = useState<string[]>([]);
  const flood = choice.kind === 'FLOODLIGHT';
  const view = choice.kind === 'VIEW';
  const title = {
    VIEW: 'You see these cards',
    EXPLORE: 'Keep 1 card',
    SEARCH_DEAD: 'Take 1 card. The rest are discarded.',
    SALVAGE: 'Keep 1 card. The rest go in the deck.',
    FLOODLIGHT: 'Tap the cards to keep on top, first one first',
  }[choice.kind];
  const tap = (card: Card) => {
    if (view || card.type === 'KILLER') return;
    if (flood) setOrder(order.includes(card.id) ? order.filter((id) => id !== card.id) : [...order, card.id]);
    else setOrder([card.id]);
  };
  return (
    <Modal title={title}>
      <div className="grid">
        {choice.cards.map((card, i) => (
          <CardFace
            key={card.id}
            card={card}
            selected={order.includes(card.id)}
            onClick={() => tap(card)}
            badge={flood && order.includes(card.id) ? `#${order.indexOf(card.id) + 1} on top` : view ? `${i + 1}` : undefined}
          />
        ))}
      </div>
      {choice.cards.length === 0 && <p>There are no cards there.</p>}
      {flood && <p className="muted">Cards you do not tap go to the bottom.</p>}
      <div className="buttons">
        <button disabled={!view && !flood && order.length !== 1} onClick={() => onPick(view ? [] : order)}>Done</button>
      </div>
    </Modal>
  );
}

/** A card opened up, with the buttons to play it. */
function PlayModal({ state, myId, card, settings, onPlay, onClose }: {
  state: GameState;
  myId: string;
  card: Card;
  settings: Settings;
  onPlay: (move: MoveRequest) => void;
  onClose: () => void;
}) {
  const pub = state.public;
  const hand = state.hands[myId];
  const myTurn = pub.turnPlayerId === myId && !state.secret.choice;
  const [confirm, setConfirm] = useState<{ label: string; move: MoveRequest } | null>(null);
  const survivors = pub.players.filter((p) => p.id !== myId && p.status === 'ALIVE' && !p.isHidden);
  const corpses = pub.players.filter((p) => p.status === 'ELIMINATED' && p.corpseCount > 0);
  const base = { type: 'PLAY_CARD', playerId: myId, cardId: card.id } as const;

  const options: { label: string; move: MoveRequest }[] = [];
  let why = '';
  if (card.type === 'HEAVY_OBJECT') why = 'This is used for you when a Killer appears.';
  else if (card.type.startsWith('KEY_')) {
    const mate = hand.find((c) => isPair(card.type, c.type));
    if (mate) options.push({ label: 'Play key set', move: { type: 'PLAY_KEYS', playerId: myId, cardIds: [card.id, mate.id] } });
    else why = 'You need the matching half.';
  } else if (pub.lastRound && NO_DRAW_CARDS.includes(card.type)) why = 'This cannot be played in the Last Round.';
  else if (card.type === 'YOU_GO_FIRST' || card.type === 'STEAL') {
    for (const p of survivors) {
      if (card.type === 'STEAL' && p.handCount === 0) continue;
      options.push({ label: `${card.type === 'STEAL' ? 'Steal from' : 'Choose'} ${p.name}`, move: { ...base, targetPlayerId: p.id } });
    }
    why = options.length ? '' : 'No survivor can be chosen right now.';
  } else if (card.type === 'FLASHLIGHT' || card.type === 'FLOODLIGHT') {
    options.push({ label: card.type === 'FLASHLIGHT' ? 'Peek at top 3' : 'Arrange top 4', move: { ...base, look: 'DECK' } });
    if (pub.discardCount > 0) options.push({ label: 'View discards', move: { ...base, look: 'DISCARD' } });
    for (const p of corpses) options.push({ label: `Search ${p.name}'s pile`, move: { ...base, look: 'CORPSE', targetPlayerId: p.id } });
  } else if (card.type === 'SEARCH_DEAD') {
    for (const p of corpses) options.push({ label: `Search ${p.name}'s pile`, move: { ...base, targetPlayerId: p.id } });
    why = options.length ? '' : 'Nobody has a pile to search yet.';
  } else if (card.type === 'SALVAGE' && pub.discardCount === 0) why = 'The discard pile is empty.';
  else options.push({ label: 'Play', move: base });

  const run = (option: { label: string; move: MoveRequest }) => {
    if (settings.confirmPlay && !confirm) return setConfirm(option);
    onPlay(option.move);
    onClose();
  };

  return (
    <Modal title={cardDef(card.type).name} onClose={onClose}>
      <div className="zoom"><CardFace card={card} large /></div>
      {!myTurn && <p className="muted">Wait for your turn to play.</p>}
      {myTurn && why && <p className="muted">{why}</p>}
      {myTurn && (
        <div className="buttons">
          {confirm
            ? <button onClick={() => run(confirm)}>Confirm: {confirm.label}</button>
            : options.map((o) => <button key={o.label} onClick={() => run(o)}>{o.label}</button>)}
        </div>
      )}
    </Modal>
  );
}

export function Table({ state, myId, isHost = false, toasts, error, settings, change, botTurn, onPlay, onSkip, onDismiss, onLeave }: {
  state: GameState;
  myId: string;
  /** True where the rules run. Bots are counted there. */
  isHost?: boolean;
  toasts: Toast[];
  error: string;
  settings: Settings;
  change: ChangeSettings;
  botTurn: boolean;
  onPlay: (move: MoveRequest) => void;
  onSkip: () => void;
  onDismiss: () => void;
  onLeave: () => void;
}) {
  const pub = state.public;
  const n = pub.players.length;
  const mySeat = Math.max(0, pub.players.findIndex((p) => p.id === myId));
  const playing = pub.players.some((p) => p.id === myId);
  const me = pub.players.find((p) => p.id === myId);
  const hand = state.hands[myId] ?? [];
  const current = pub.players.find((p) => p.id === pub.turnPlayerId)!;
  const myTurn = pub.turnPlayerId === myId && pub.status === 'PLAYING';
  const [open, setOpen] = useState<Card | null>(null);
  const [stuck, setStuck] = useState(false);
  const logBox = useRef<HTMLOListElement>(null);

  useMatchMusic();
  useStats(state, myId, isHost);
  useTableSounds(pub, myId);

  useEffect(() => {
    if (settings.autoScrollLog && logBox.current) logBox.current.scrollTop = logBox.current.scrollHeight;
  }, [pub.log.length, settings.autoScrollLog]);

  useEffect(() => {
    setStuck(false);
    if (!botTurn || toasts.length > 0) return;
    const timer = setTimeout(() => setStuck(true), 10000);
    return () => clearTimeout(timer);
  }, [botTurn, pub.turnNumber, toasts.length]);

  const tapCard = (card: Card) => {
    // Cards that need no choices can be played straight from the hand when zoom is off.
    const simple = ['HIDE', 'RUN', 'EXPLORE', 'SALVAGE', 'BUILD_TRAP', 'REPAIR_RADIO', 'REPAIR_CAR'].includes(card.type);
    const allowed = myTurn && !state.secret.choice && !(pub.lastRound && NO_DRAW_CARDS.includes(card.type));
    if (!settings.zoomOnTap && !settings.confirmPlay && simple && allowed) {
      onPlay({ type: 'PLAY_CARD', playerId: myId, cardId: card.id });
    } else setOpen(card);
  };

  const polygon = pub.players.map((_, i) => point(i - 0.5, n, 39)).map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="game">
      <header className="bar">
        <button className="ghost" onClick={onLeave}>Leave</button>
        <span>{pub.status === 'ENDED' ? 'Match over' : myTurn ? 'Your turn' : `${current.name}'s turn`}{pub.turnDirection === -1 ? ' ↺' : ' ↻'}</span>
        <button className="ghost" aria-pressed={!settings.muted} onClick={() => change({ muted: !settings.muted })}>{settings.muted ? 'Sound off' : 'Sound on'}</button>
      </header>
      {pub.lastRound && pub.status === 'PLAYING' && <p className="banner">Last Round: one turn each to survive.</p>}

      <div className="table">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points={polygon} /></svg>
        <div className="center">
          <div className="goals">
            {GOALS.map(([key, label, bonus]) => (
              <div key={key} className={`hex ${pub.objectives[key] >= 4 ? 'bonus' : ''}`} title={bonus}>
                <GoalArt goal={key} filled={pub.objectives[key]} still={settings.reducedMotion} />
                <span>{label} {pub.objectives[key]}/6</span>
              </div>
            ))}
          </div>
          <div className="piles">
            <div className="pile">Draw<b>{pub.drawDeckCount}</b></div>
            <div className="pile">Discard<b>{pub.discardCount}</b></div>
          </div>
        </div>
        {pub.players.map((player, i) => {
          const at = point((i - mySeat + n) % n, n, 39);
          return <Plaque key={player.id} player={player} turn={player.id === pub.turnPlayerId && pub.status === 'PLAYING'} style={{ left: `${at.x}%`, top: `${at.y}%` }} />;
        })}
      </div>

      {error && <p className="error">{error}</p>}
      {stuck && <div className="buttons"><button onClick={onSkip}>Skip stuck bot</button></div>}

      {pub.status === 'ENDED' && (
        <div className="result">
          <h2>Match over</h2>
          {pub.players.map((p) => <p key={p.id}>{p.name}: {p.status === 'ESCAPED' ? 'escaped' : 'eliminated'}</p>)}
          <div className="buttons"><button onClick={onLeave}>Back to lobby</button></div>
        </div>
      )}

      {playing && pub.status === 'PLAYING' && (
        <section className="mine">
          {me?.status === 'ALIVE' ? (
            <>
              <div className="hand">
                {hand.map((card) => <CardFace key={card.id} card={card} onClick={() => tapCard(card)} />)}
                {hand.length === 0 && <p className="muted">Your hand is empty.</p>}
              </div>
              <button className="draw" disabled={!myTurn || Boolean(state.secret.choice)} onClick={() => onPlay({ type: 'DRAW', playerId: myId })}>
                Draw and end turn
              </button>
            </>
          ) : (
            <p className="muted">{me?.status === 'ESCAPED' ? 'You escaped! Watch the others.' : 'You are out. Watch the others.'}</p>
          )}
        </section>
      )}

      <ol className="log" ref={logBox}>
        {pub.log.map((line, i) => <li key={i}>{line}</li>)}
      </ol>

      {open && hand.some((c) => c.id === open.id) && (
        <PlayModal state={state} myId={myId} card={open} settings={settings} onPlay={onPlay} onClose={() => setOpen(null)} />
      )}
      {toasts.length === 0 && state.secret.choice?.playerId === myId && (
        <ChoiceModal state={state} onPick={(cardIds) => onPlay({ type: 'CHOOSE', playerId: myId, cardIds })} />
      )}
      {toasts[0] && <ToastView key={toasts[0].key} toast={toasts[0]} onDone={onDismiss} />}
    </div>
  );
}
