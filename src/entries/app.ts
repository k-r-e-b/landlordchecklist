import '../styles/main.css';
import { registerServiceWorker } from '../lib/register-sw.ts';
import { startBrowserApp } from '../app/app.ts';

const root = document.getElementById('app');
if (root) startBrowserApp(root);
registerServiceWorker();
