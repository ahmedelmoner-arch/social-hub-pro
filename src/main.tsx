import {createRoot} from 'react-dom/client';
import {App} from './app';
import {Portal} from './portal';
import '@fontsource-variable/cairo';
import './style.css';
import './visual.css';
const hosted=!window.hub&&location.hostname==='ahmedelmoner-arch.github.io';
createRoot(document.getElementById('root')!).render(hosted?<Portal/>:<App/>);
if (!window.hub && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
}
