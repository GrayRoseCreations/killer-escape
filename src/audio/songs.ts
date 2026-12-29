import type { Song } from './engine';

/** Slow and creeping, over a heartbeat. */
export const MENU_SONG: Song = {
  bar: 2.75,
  chords: [
    'Am', 'Am', 'F', 'E7', 'Am', 'Am', 'F', 'E7',
    'Dm', 'Am', 'Bdim', 'E7', 'Dm', 'Am', 'E7', 'Am'
  ],
  lead: [
    'A4 - - C5 B4 - A4 -',
    'E5 - - - D#5 - E5 -',
    'F5 - E5 - C5 - A4 -',
    'G#4 - - - B4 - - -',
    'A4 - - C5 B4 - A4 -',
    'E5 - - - A5 - G#5 -',
    'F5 - E5 - D5 - C5 -',
    'B4 - - - - - . .',
    'D5 - F5 - A5 - F5 -',
    'E5 - C5 - A4 - . .',
    'D5 - F5 - B5 - A5 -',
    'G#5 - - - E5 - - -',
    'F5 - D5 - A4 - D5 -',
    'C5 - A4 - E4 - A4 -',
    'B4 - D5 - G#4 - B4 -',
    'A4 - - - - - . .'
  ],
  bass: ['1 - - . 1 . 5 .'],
  chime: ['0 . 2 . 1 . 2 .', '. . 3 . 2 . 1 .'],
  drums: ['k . . k . . . . . . . . . . . .', 'k . . k . . . . h . . . h . . .']
};

/** Fast and tense, like being chased. */
export const MATCH_SONG: Song = {
  bar: 1.8,
  chords: [
    'Em', 'Em', 'C', 'B7', 'Em', 'Em', 'F', 'B7',
    'Am', 'Em', 'F#dim', 'B7', 'C', 'D', 'B7', 'Em'
  ],
  lead: [
    'E4 . E4 G4 - E4 B4 -',
    'A#4 - B4 - G4 - E4 -',
    'C5 - B4 - G4 - E4 -',
    'D#4 - F#4 - A4 - B4 -',
    'E4 . E4 G4 - E4 B4 -',
    'D5 - C#5 - B4 - G4 -',
    'F5 - E5 - C5 - A4 -',
    'B4 - - - D#5 - F#5 -',
    'E5 - E5 D5 C5 - A4 -',
    'B4 - G4 - E4 - G4 -',
    'A4 - C5 - F#5 - E5 -',
    'D#5 - - - B4 - - -',
    'E5 - G5 - E5 - C5 -',
    'F#5 - A5 - F#5 - D5 -',
    'D#5 - B4 - A4 - F#4 -',
    'E4 - - - . . . .'
  ],
  bass: ['1 1 8 1 1 1 8 5'],
  chime: ['0 . 1 . 2 . 1 . 3 . 2 . 1 . 2 .'],
  drums: ['k . h . s . h k . k h . s . h h']
};
