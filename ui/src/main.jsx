import React from 'react';
import { createRoot } from 'react-dom/client';
/* Fonts are bundled, not fetched: the simulators run on plant networks with no internet. */
import '@fontsource/roboto/latin-300.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
/* 600, 700 and 800 are used across the UI; without a real 700 face the browser fakes bold from 500 and it blurs */
import '@fontsource/roboto/latin-700.css';
import '@fontsource/roboto-mono/latin-400.css';
import '@fontsource/roboto-mono/latin-700.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
