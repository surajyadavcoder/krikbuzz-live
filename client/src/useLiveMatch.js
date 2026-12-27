import { useEffect, useState } from 'react';
import { api } from './api';

// The last scorecard is kept on the phone, so it still shows without a network.
function savedBalls() {
  try {
    return JSON.parse(localStorage.getItem('balls')) || [];
  } catch {
    return [];
  }
}

// Keeps balls, chat and leaderboard live. On disconnect it reconnects and sends the last seq it has.
export function useLiveMatch() {
  const [balls, setBalls] = useState(savedBalls);
  const [summary, setSummary] = useState(null);
  const [chat, setChat] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let ws;
    let timer;
    let stopped = false;
    let lastSeq = null;
    let retry = 1000;

    const refresh = () => {
      api('/matches/demo/summary').then((d) => setSummary(d.summary)).catch(() => {});
      api('/matches/demo/chat').then((d) => setChat(d.messages)).catch(() => {});
      api('/matches/demo/leaderboard').then((d) => setLeaderboard(d.leaderboard)).catch(() => {});
    };

    async function connect() {
      try {
        if (lastSeq === null) {
          const { matches } = await api('/matches');
          lastSeq = Math.max(0, matches[0].seq - 30); // show the recent overs, not the whole history
          setBalls([]); // fresh balls replace the saved ones
        }
      } catch {
        return again();
      }
      if (stopped) return;
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${scheme}://${window.location.host}/ws?matchId=demo&since=${lastSeq}`);
      ws.onopen = () => {
        retry = 1000;
        setStatus('live');
        refresh();
      };
      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ball') {
          lastSeq = msg.seq;
          setBalls((old) => [msg, ...old].slice(0, 60));
        } else if (msg.type === 'commentary') {
          setBalls((old) => old.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b)));
        } else if (msg.type === 'summary') {
          setSummary(msg);
        } else if (msg.type === 'chat') {
          setChat((old) => [...old, msg].slice(-50));
        } else if (msg.type === 'leaderboard') {
          setLeaderboard(msg.leaderboard);
        }
      };
      ws.onclose = again;
    }

    function again() {
      if (stopped) return;
      setStatus('reconnecting');
      timer = setTimeout(connect, retry);
      retry = Math.min(retry * 2, 10000);
    }

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    try {
      if (balls.length) localStorage.setItem('balls', JSON.stringify(balls.slice(0, 30)));
    } catch {
      /* storage full or blocked: offline view is skipped */
    }
  }, [balls]);

  return { summary, balls, chat, leaderboard, status };
}
