import type { ReactNode } from 'react';
import { cardDef } from '../data/cards';
import type { Card, CardType } from '../types/game';
import { CardArt } from './Art';

export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <section className="modal" role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          {onClose && <button className="ghost" onClick={onClose}>Close</button>}
        </header>
        {children}
      </section>
    </div>
  );
}

/** Upright card: name on top, picture, then the description. */
export function CardFace({ card, onClick, selected, large, badge }: {
  card: Card | { type: CardType };
  onClick?: () => void;
  selected?: boolean;
  large?: boolean;
  badge?: string;
}) {
  const def = cardDef(card.type);
  const long = def.description.length > 110 ? 'long' : '';
  return (
    <button className={`card ${def.category.toLowerCase()} ${large ? 'large' : ''} ${selected ? 'selected' : ''}`} onClick={onClick}>
      <strong>{def.name}</strong>
      <CardArt card={card} />
      <span className={`text ${long}`}>{def.description}</span>
      {badge && <em>{badge}</em>}
    </button>
  );
}
