import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { play } from './audio/sounds';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('The application root element was not found.');

// Every button and link clicks.
document.addEventListener('click', (event) => {
  if (event.target instanceof Element && event.target.closest('button, a, [role="button"]')) play('tap');
});

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
