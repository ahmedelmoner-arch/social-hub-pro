import {createRoot} from 'react-dom/client';
import {App} from './app';
import {Portal} from './portal';
import {StudioPreview} from './studio-preview';
import '@fontsource-variable/cairo';
import './style.css';
import './visual.css';
import './aurora.css';
const hosted=!window.hub&&location.hostname==='ahmedelmoner-arch.github.io';
const preview=!window.hub&&new URLSearchParams(location.search).get('preview')==='studio';
createRoot(document.getElementById('root')!).render(preview?<StudioPreview/>:hosted?<Portal/>:<App/>);
if (!window.hub && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
}
