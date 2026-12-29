import { useEffect } from 'react';
import { setSong } from './engine';
import { MATCH_SONG, MENU_SONG } from './songs';

setSong(MENU_SONG);

/** Plays the match music while a match is on screen. */
export function useMatchMusic(): void {
  useEffect(() => {
    setSong(MATCH_SONG);
    return () => setSong(MENU_SONG);
  }, []);
}
