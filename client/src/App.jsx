import { useState } from 'react';
import { api } from './api';
import { useLiveMatch } from './useLiveMatch';

const load = () => {
  try {
    return JSON.parse(localStorage.getItem('session'));
  } catch {
    return null;
  }
};

export default function App() {
  const [session, setSession] = useState(load);
  const [tab, setTab] = useState('feed');
  const { summary, balls, chat, leaderboard, status } = useLiveMatch();

  const saveSession = (s) => {
    setSession(s);
    try {
      if (s) localStorage.setItem('session', JSON.stringify(s));
      else localStorage.removeItem('session');
    } catch {
      /* private mode: stay logged in for this tab only */
    }
  };

  const tabs = { feed: 'Ball by ball', predict: 'Predict', chat: 'Fan chat', ask: 'Ask', account: session ? session.user.name : 'Log in' };

  return (
    <main>
      <header>
        <h1>Krikbuzz Live</h1>
        <span role="status" className={status}>{status === 'live' ? '● Live' : status === 'loading' ? 'Connecting…' : 'Reconnecting…'}</span>
      </header>
      <Scoreboard ball={balls[0]} />
      {summary && <Summary summary={summary} />}
      <nav>
        {Object.entries(tabs).map(([key, label]) => (
          <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>{label}</button>
        ))}
      </nav>
      {tab === 'feed' && <Feed balls={balls} />}
      {tab === 'predict' && <Predict session={session} ball={balls[0]} leaderboard={leaderboard} />}
      {tab === 'chat' && <Chat session={session} messages={chat} />}
      {tab === 'ask' && <Ask session={session} />}
      {tab === 'account' && <Account session={session} onChange={saveSession} />}
    </main>
  );
}

function Scoreboard({ ball }) {
  if (!ball) return <section className="score">Waiting for the first ball…</section>;
  const s = ball.score;
  return (
    <section className="score" aria-label="Scoreboard">
      <div>{s.batting} · innings {ball.innings}</div>
      <strong aria-live="polite">{s.runs}/{s.wickets}</strong>
      <div>Overs {s.overs} · Run rate {s.runRate}{s.target ? ` · Target ${s.target}` : ''}</div>
    </section>
  );
}

function Summary({ summary }) {
  const s = summary.score;
  return (
    <details className="summary">
      <summary>Last innings: {s.batting} {s.runs}/{s.wickets} in {s.overs} overs</summary>
      <ul>{summary.highlights.map((h) => <li key={h}>{h}</li>)}</ul>
    </details>
  );
}

// Browser speech recognition (Chrome, Edge, Safari). The button is hidden where it is missing.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

function VoiceButton({ onHeard, onError }) {
  const [listening, setListening] = useState(false);
  if (!Speech) return null;

  function listen() {
    const recognition = new Speech();
    recognition.lang = 'en-IN';
    recognition.onresult = (e) => onHeard(e.results[0][0].transcript);
    recognition.onerror = () => onError('Could not hear you. Allow the microphone and try again.');
    recognition.onend = () => setListening(false);
    setListening(true);
    recognition.start();
  }

  return <button type="button" onClick={listen} disabled={listening}>{listening ? 'Listening…' : '🎤 Ask by voice'}</button>;
}

function Feed({ balls }) {
  if (!balls.length) return <p>No balls yet.</p>;
  return (
    <ol className="feed">
      {balls.map((b) => (
        <li key={b.seq}>
          <span className={`chip ${b.wicket ? 'out' : b.runs >= 4 ? 'big' : ''}`}>
            {b.wicket ? 'W' : b.extra === 'wide' ? 'Wd' : b.extra === 'noball' ? 'Nb' : b.runs}
          </span>
          <div>
            <small>Over {b.over - 1}.{b.ballInOver}</small>
            <div>{b.commentary}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

// Same rule as the server: only the next over that has not started is open.
function nextOver(ball) {
  if (!ball) return null;
  const s = ball.score;
  const ended = s.wickets === 10 || s.overs === '20.0' || (s.target !== null && s.runs >= s.target);
  if (ended) return { innings: ball.innings === 1 ? 2 : 1, over: 1 };
  return ball.over < 20 ? { innings: ball.innings, over: ball.over + 1 } : null;
}

function Predict({ session, ball, leaderboard }) {
  const [message, setMessage] = useState('');
  const open = nextOver(ball);

  async function predict(bucket) {
    try {
      await api('/matches/demo/predictions', { token: session.token, body: { ...open, bucket } });
      setMessage(`Saved: ${bucket} runs in over ${open.over}`);
    } catch (e) {
      setMessage(e.message);
    }
  }

  return (
    <section>
      {!session && <p>Log in to predict.</p>}
      {session && open && (
        <>
          <h2>Runs in over {open.over}?</h2>
          <div className="row">
            {['0-5', '6-10', '11+'].map((b) => <button key={b} onClick={() => predict(b)}>{b}</button>)}
          </div>
        </>
      )}
      <p role="status">{message}</p>
      <h2>Leaderboard</h2>
      {leaderboard.length === 0 && <p>No points yet. They appear after an over is completed.</p>}
      <ol>
        {leaderboard.map((r, i) => <li key={i}>{r.name}: {r.points} points</li>)}
      </ol>
    </section>
  );
}

function TextForm({ label, onSend, button }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSend(value);
      setValue('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <label>{label}<input value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} required /></label>
      <button disabled={busy}>{busy ? 'Please wait…' : button}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Chat({ session, messages }) {
  return (
    <section>
      {messages.length === 0 && <p>No messages yet. Say hello.</p>}
      <ul className="chat" aria-live="polite">
        {messages.map((m) => <li key={m.id}><b>{m.name}:</b> {m.text}</li>)}
      </ul>
      {session ? (
        <TextForm label="Message" button="Send" onSend={(text) => api('/matches/demo/chat', { token: session.token, body: { text } })} />
      ) : <p>Log in to chat.</p>}
    </section>
  );
}

function Ask({ session }) {
  const [answer, setAnswer] = useState('');
  if (!session) return <p>Log in to ask the match.</p>;
  const ask = async (question) => setAnswer((await api('/matches/demo/ask', { token: session.token, body: { question } })).answer);
  return (
    <section>
      <TextForm
        label="Ask the match, e.g. who is the top scorer?"
        button="Ask"
        onSend={ask}
      />
      <VoiceButton
        onHeard={(question) => ask(question).then(() => {}, (e) => setAnswer(e.message))}
        onError={setAnswer}
      />
      <p aria-live="polite">{answer}</p>
    </section>
  );
}

function Account({ session, onChange }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');

  if (session) {
    return (
      <section>
        <p>{session.user.email} ({session.user.role})</p>
        {session.user.role === 'admin' && (
          <button onClick={() => api('/matches/demo/simulate', { token: session.token, body: {} }).catch((e) => setError(e.message))}>Bowl one ball now</button>
        )}
        <button onClick={() => onChange(null)}>Log out</button>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const body = Object.fromEntries(new FormData(e.target));
    try {
      onChange(await api(signup ? '/auth/signup' : '/auth/login', { body }));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2>{signup ? 'Sign up' : 'Log in'}</h2>
      {signup && <label>Name<input name="name" required maxLength={50} /></label>}
      <label>Email<input name="email" type="email" required /></label>
      <label>Password<input name="password" type="password" required minLength={6} /></label>
      <button>{signup ? 'Create account' : 'Log in'}</button>
      <button type="button" onClick={() => setSignup(!signup)}>{signup ? 'I have an account' : 'New here? Sign up'}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
