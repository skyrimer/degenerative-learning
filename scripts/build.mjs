import { cp, mkdir, rename, rm, writeFile } from 'node:fs/promises';
const temporaryDirectory=`dist-build-${process.pid}`;
await mkdir(temporaryDirectory,{recursive:true});
await cp('public',temporaryDirectory,{recursive:true});
await writeFile(`${temporaryDirectory}/.nojekyll`,'');
await rm('dist',{recursive:true,force:true});
await rename(temporaryDirectory,'dist');
console.log('Built static GitHub Pages site in dist/.');
