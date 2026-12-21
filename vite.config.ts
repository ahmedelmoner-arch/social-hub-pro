import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';
import tailwind from '@tailwindcss/vite';

export default defineConfig({
  base:'./',
  plugins:[
    tailwind(),
    {
      name:'version-offline-shell',
      apply:'build',
      generateBundle(_options,bundle){
        const source=readFileSync(new URL('./scripts/offline.js',import.meta.url),'utf8');
        const files=Object.keys(bundle).sort();
        const version=createHash('sha256').update(files.join('\n')).update(source).digest('hex').slice(0,16);
        const assets=JSON.stringify(files.filter(file=>file.startsWith('assets/')));
        this.emitFile({type:'asset',fileName:'sw.js',source:source.replace('SHELL_VERSION',version).replace('SHELL_ASSETS',assets)});
      }
    }
  ],
  server:{host:'127.0.0.1',port:5173,strictPort:true,watch:{ignored:['**/release/**']}}
});
