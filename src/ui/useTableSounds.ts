import { useEffect, useRef } from 'react';
import { play } from '../audio/sounds';
import type { PublicState } from '../types/game';
import { cuesBetween } from './tableSounds';

const GAP = 260;

/** Plays the sounds for each change on the table, one after another. */
export function useTableSounds(pub: PublicState, myId: string): void {
  const last = useRef(pub);
  const freeAt = useRef(0);
  useEffect(() => {
    const cues = cuesBetween(last.current, pub, myId);
    last.current = pub;
    for (const [name, ...args] of cues) {
      const at = Math.max(Date.now(), freeAt.current);
      freeAt.current = at + GAP;
      setTimeout(() => (play as (...values: unknown[]) => void)(name, ...args), at - Date.now());
    }
  }, [pub, myId]);
}
