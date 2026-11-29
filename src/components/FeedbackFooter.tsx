import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Lightbulb, MessageSquarePlus, Send, X } from 'lucide-react';

type PageView = 'STUDIO' | 'LOBBY' | 'GAME';

export function FeedbackFooter({ pageView, roomCode, playerName }: {
  pageView: PageView;
  roomCode: string;
  playerName: string;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'BUG' | 'IDEA'>('BUG');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = import.meta.env.VITE_FEEDBACK_WEBHOOK_URL;
    if (!url) {
      setStatus('error');
      setMessage('Feedback is not configured for this deployment.');
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          timestamp: new Date().toISOString(),
          type: kind,
          pageView,
          roomCode,
          playerName,
          summary: summary.trim(),
          details: details.trim(),
          appVersion: '5.7.0',
        }),
      });
      if (response.type === 'opaque') {
        setStatus('success');
        setMessage('Request sent. This endpoint does not confirm delivery to the browser.');
        return;
      }
      if (!response.ok) throw new Error(`Feedback endpoint returned ${response.status}.`);
      setStatus('success');
      setMessage('Thanks. Your feedback was submitted.');
      setSummary('');
      setDetails('');
    } catch (error) {
      console.error('Feedback submission failed:', error);
      setStatus('error');
      setMessage('Could not verify delivery. Please try again later.');
    }
  }

  return (
    <>
      <footer className="sticky bottom-0 z-30 flex items-center justify-between border-t border-slate-800 bg-slate-950/95 px-4 py-3 backdrop-blur">
        <span className="text-xs text-slate-500">Killer Escape - GrayRose Creations</span>
        <button onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20">
          <MessageSquarePlus size={15} /> Feedback
        </button>
      </footer>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOpen(false);
        }}>
          <section aria-labelledby="feedback-title" className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 id="feedback-title" className="text-lg font-bold">Player feedback</h2>
                <p className="mt-1 text-sm text-slate-400">Share a bug report or an idea.</p>
              </div>
              <button aria-label="Close feedback" onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setKind('BUG')} className={`rounded-lg px-3 py-2 text-sm font-semibold ${kind === 'BUG' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}`}>Bug report</button>
                <button type="button" onClick={() => setKind('IDEA')} className={`rounded-lg px-3 py-2 text-sm font-semibold ${kind === 'IDEA' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'}`}><Lightbulb className="mr-1 inline" size={14} />Idea</button>
              </div>
              <label className="block text-sm text-slate-300">Summary
                <input required maxLength={120} value={summary} onChange={(event) => setSummary(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
              </label>
              <label className="block text-sm text-slate-300">Details
                <textarea required maxLength={3000} rows={4} value={details} onChange={(event) => setDetails(event.target.value)} className="mt-1 w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" />
              </label>
              {message && (
                <p role="status" className={`flex items-center gap-2 text-sm ${status === 'success' ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {status === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}{message}
                </p>
              )}
              <button disabled={status === 'sending'} className="flex w-full items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-3 font-semibold text-white hover:bg-rose-500 disabled:opacity-50">
                <Send size={16} />{status === 'sending' ? 'Sending...' : 'Send feedback'}
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
