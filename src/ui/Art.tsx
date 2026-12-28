import { useEffect, useState } from 'react';
import type { Card, CardType, ObjectiveKey } from '../types/game';

const file = (name: string) => `${import.meta.env.BASE_URL}art/${name}.png`;

/** Picture name for a card. Each Killer card has its own Killer. */
export const artName = (card: { type: CardType; id?: string }): string =>
  card.type === 'KILLER' ? `killer_${card.id?.split('_')[1] ?? 1}` : card.type.toLowerCase();

/** Two pictures that take turns, to make movement. */
export function Art({ name, size }: { name: string; size?: string }) {
  return (
    <span className="art" style={size ? { width: size } : undefined} aria-hidden="true">
      <img src={file(`${name}_1`)} alt="" />
      <img src={file(`${name}_2`)} alt="" />
    </span>
  );
}

export const CardArt = ({ card, size }: { card: Card | { type: CardType }; size?: string }) => (
  <Art name={artName(card)} size={size} />
);

/** Board picture for a goal: cycles through the stages built so far. */
export function GoalArt({ goal, filled, still }: { goal: ObjectiveKey; filled: number; still: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (still || filled < 2) return;
    const timer = setInterval(() => setTick((t) => t + 1), 600);
    return () => clearInterval(timer);
  }, [filled, still]);
  if (filled === 0) return <img className="goal-img empty" src={file(`goal_${goal.toLowerCase()}_1`)} alt="" />;
  const stage = still ? filled : (tick % filled) + 1;
  return <img className="goal-img" src={file(`goal_${goal.toLowerCase()}_${stage}`)} alt="" />;
}
