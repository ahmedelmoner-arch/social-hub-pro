import {createRoot} from 'react-dom/client';
import {App} from './app';
import './style.css';
createRoot(document.getElementById('root')!).render(<App/>);
if (!window.hub && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
}
