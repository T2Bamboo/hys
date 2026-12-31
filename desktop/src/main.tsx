import './app/terminal.css';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import App from './app/app';
import {startTerminal} from './app/start-terminal';

void startTerminal(() => {
  const root = createRoot(document.getElementById('root')!);
  // Subscribe to the store before a fast shell can send its first PTY chunk.
  flushSync(() => root.render(<App />));
});
