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
        const version=createHash('sha256').update(Object.keys(bundle).sort().join('\n')).update(source).digest('hex').slice(0,16);
        this.emitFile({type:'asset',fileName:'sw.js',source:source.replace('SHELL_VERSION',version)});
      }
    }
  ],
  server:{host:'127.0.0.1',port:5173,strictPort:true,watch:{ignored:['**/release/**']}}
});
