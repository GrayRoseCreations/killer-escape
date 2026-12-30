// The counter every GrayRose Creations game shares. It is loaded from the Game Hub, and the game works the same without it.
type Data = Record<string, string | number>;
export type Row = readonly [tab: string, id: string, data: Data];
interface Play {
  id: string;
  /** Seconds already played, for a match that is picked up again. */
  before: number;
  /** What goes on the "Log Plays" tab. */
  sum: (result: string) => Data;
  rows: (result: string, extra: { minutes: number; player: string }) => Row[];
}
interface Tracker {
  code: () => string;
  begin: (play: Play) => string;
  /** Ends the play and sends it. */
  end: (result: string) => void;
}
declare global { interface Window { Track?: Tracker } }

export const tracker = (): Tracker | undefined => window.Track;

export interface Use { [count: string]: number }
/** Adds to one count of one card, hero or monster. */
export function add(uses: Record<string, Use>, name: string, count: string, amount = 1) {
  const use = (uses[name] ??= {});
  use[count] = (use[count] ?? 0) + amount;
}
