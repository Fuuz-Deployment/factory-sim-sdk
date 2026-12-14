import React from 'react';
import { createRoot } from 'react-dom/client';
/* Fonts are bundled, not fetched: the simulators run on plant networks with no internet.
   Fuuz brand faces (the launch panel's): Inter body, Space Grotesk titles and numerals, JetBrains Mono values. */
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
/* Roboto stays for the device drawings (./views), whose panel lettering is drawn in it */
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
import '@fontsource/roboto-mono/latin-400.css';
import '@fontsource/roboto-mono/latin-700.css';
import './theme/fuuzBrand.js';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(<App />);
