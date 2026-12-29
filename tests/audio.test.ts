import { describe, expect, it } from 'vitest';
import { chordOf, pitchOf, readLine } from '../src/audio/engine';
import { MATCH_SONG, MENU_SONG } from '../src/audio/songs';
import { createMatch } from '../src/engine/setup';
import { cuesBetween } from '../src/ui/tableSounds';

describe('sound', () => {
  it('every line of the music can be played', () => {
    for (const song of [MENU_SONG, MATCH_SONG]) {
      expect(song.lead.length).toBe(song.chords.length);
      song.chords.forEach(chordOf);
      for (const line of song.lead) for (const { word } of readLine(line)) pitchOf(word);
      for (const line of [...song.bass, ...song.chime]) for (const { word } of readLine(line)) expect(word).toMatch(/^\d$/);
      for (const line of song.drums) for (const { word } of readLine(line)) expect(word).toMatch(/^[ksh]+$/);
    }
  });

  it('hears cards, draws and the end of a match', () => {
    const before = createMatch(['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, isBot: false }))).public;
    const after = { ...before, log: [...before.log, 'a played Run.', 'b drew a card.'] };
    expect(cuesBetween(before, after, 'a').map((cue) => cue[0])).toEqual(['card', 'draw']);
    expect(cuesBetween(before, { ...before, status: 'ENDED' }, 'a')).toEqual([['defeat']]);
  });
});
