import type { CardCategory, CardType } from '../types/game';
import { canPlay, note, rush, tune } from './engine';

const shine = () => { note(300, 1200, 0, 0.12, 0.16, 'sine'); note(1200, 1200, 0.12, 0.25, 0.1, 'sine'); };
const rummage = () => { for (let i = 0; i < 5; i++) rush(900 + (i % 2) * 700, 500, i * 0.08, 0.06, 0.4); };
const keys = () => { tune([2100, 2500, 1900, 2700], 0.07, 0.1, 0.12, 'triangle'); note(400, 300, 0.36, 0.1, 0.3); };
const draw = () => rush(1500, 3500, 0, 0.09, 0.35);
const CARD_SOUNDS: Partial<Record<CardType, () => void>> = {
  FLASHLIGHT: () => { note(1800, 1800, 0, 0.02, 0.25); shine(); },
  FLOODLIGHT: () => { note(90, 90, 0, 0.4, 0.2, 'sawtooth'); shine(); },
  EXPLORE: () => { [0, 0.2, 0.4].forEach((at) => rush(350, 150, at, 0.08, 0.6)); },
  HIDE: () => { rush(600, 200, 0, 0.3, 0.3); note(130, 98, 0.2, 0.3, 0.2, 'triangle'); },
  RUN: () => { for (let i = 0; i < 6; i++) rush(500, 180, i * 0.09, 0.05, 0.6); },
  YOU_GO_FIRST: () => { note(330, 330, 0, 0.09, 0.2); note(440, 554, 0.12, 0.2, 0.2); },
  STEAL: () => { note(500, 1400, 0, 0.12, 0.2); rush(2000, 4000, 0.05, 0.1, 0.3); },
  SEARCH_DEAD: rummage,
  SALVAGE: rummage,
  BUILD_TRAP: () => [0, 0.18, 0.36].forEach((at) => { rush(2500, 700, at, 0.05, 0.6); note(700, 500, at, 0.06, 0.2); }),
  REPAIR_RADIO: () => { rush(2500, 3500, 0, 0.35, 0.3); note(900, 1500, 0.1, 0.12, 0.12); note(1300, 700, 0.24, 0.12, 0.12); },
  REPAIR_CAR: () => { [0, 0.12, 0.24].forEach((at) => note(90, 70, at, 0.1, 0.3, 'sawtooth')); note(70, 130, 0.38, 0.4, 0.3, 'sawtooth'); }
};

const SOUNDS = {
  tap: () => note(520, 400, 0, 0.05, 0.12),
  yourTurn: () => { note(330, 330, 0, 0.12, 0.2); note(494, 494, 0.13, 0.22, 0.2); },
  card: (type: CardType, category: CardCategory) => (CARD_SOUNDS[type] ?? (category === 'SOLO_OBJECTIVE' ? keys : draw))(),
  keys,
  draw,
  shuffle: () => { for (let i = 0; i < 7; i++) rush(1800 + i * 200, 3500, i * 0.05, 0.04, 0.3); },
  /** The killer strikes. */
  eliminated: () => { [0, 0.16, 0.32].forEach((at) => { note(1480, 1400, at, 0.14, 0.13, 'sawtooth'); note(1568, 1480, at, 0.14, 0.13, 'sawtooth'); }); rush(2500, 300, 0.5, 0.25, 0.7); note(180, 45, 0.5, 0.7, 0.35, 'sawtooth'); },
  trap: () => { rush(4000, 1200, 0, 0.05, 0.9); note(900, 250, 0, 0.12, 0.35); note(140, 90, 0.1, 0.3, 0.3, 'triangle'); },
  blocked: () => { rush(900, 120, 0, 0.16, 0.8); note(620, 580, 0.02, 0.35, 0.22); note(930, 900, 0.02, 0.28, 0.12); },
  goal: () => { tune([392, 494, 587, 784], 0.1, 0.18, 0.24); note(196, 196, 0.4, 0.5, 0.25, 'triangle'); },
  escaped: () => { for (let i = 0; i < 4; i++) rush(500, 180, i * 0.08, 0.05, 0.5); tune([523, 659, 784, 1047], 0.09, 0.2, 0.22, 'square', 0.3); },
  lastRound: () => { note(220, 220, 0, 0.3, 0.25, 'sawtooth'); note(208, 208, 0.32, 0.6, 0.25, 'sawtooth'); },
  victory: () => { tune([392, 494, 587, 784], 0.13, 0.18, 0.24); tune([587, 784, 988], 0.13, 0.35, 0.22, 'square', 0.6); },
  defeat: () => { tune([330, 311, 294], 0.26, 0.24, 0.2, 'sawtooth'); note(262, 131, 0.78, 0.9, 0.25, 'sawtooth'); }
};
export type Sounds = typeof SOUNDS;

export function play<K extends keyof Sounds>(name: K, ...args: Parameters<Sounds[K]>): void {
  if (canPlay()) (SOUNDS[name] as (...values: unknown[]) => void)(...args);
}
