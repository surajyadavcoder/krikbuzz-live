import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// Offline support (PWA). Only in the built app, not during development.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

createRoot(document.getElementById('root')).render(<App />);
