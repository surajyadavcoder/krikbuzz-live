import { useEffect, useState } from 'react';
import { api } from './api';

// Keeps balls, chat and leaderboard live. On disconnect it reconnects and sends the last seq it has.
export function useLiveMatch() {
  const [balls, setBalls] = useState([]);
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
      api('/matches/demo/chat').then((d) => setChat(d.messages)).catch(() => {});
      api('/matches/demo/leaderboard').then((d) => setLeaderboard(d.leaderboard)).catch(() => {});
    };

    async function connect() {
      try {
        if (lastSeq === null) {
          const { matches } = await api('/matches');
          lastSeq = Math.max(0, matches[0].seq - 30); // show the recent overs, not the whole history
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

  return { balls, chat, leaderboard, status };
}
