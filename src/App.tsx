import { FeedbackFooter } from './components/FeedbackFooter';

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-4xl font-black tracking-widest">KILLER ESCAPE</h1>
        <p className="text-slate-400">Version 5.7 rebuild: project setup complete.</p>
      </main>
      <FeedbackFooter pageView="LOBBY" roomCode="" playerName="" />
    </div>
  );
}
