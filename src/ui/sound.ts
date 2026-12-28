let context: AudioContext | null = null;

export function beep(kind: 'BAD' | 'WARN' | 'GOOD', volume: number) {
  if (volume <= 0 || typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  const notes = { BAD: [220, 130], WARN: [330, 260], GOOD: [440, 660] }[kind];
  notes.forEach((hz, i) => {
    const osc = context!.createOscillator();
    const gain = context!.createGain();
    const at = context!.currentTime + i * 0.14;
    osc.type = 'square';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(volume * 0.12, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.13);
    osc.connect(gain).connect(context!.destination);
    osc.start(at);
    osc.stop(at + 0.14);
  });
}
