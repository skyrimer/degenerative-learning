import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { spawnSync } from 'node:child_process';
const build=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});
if(build.status!==0)process.exit(build.status??1);
const root=resolve('dist');
const prefix='/degenerative-learning/';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost:4173');
  if(url.pathname==='/'){response.writeHead(302,{Location:prefix});response.end();return;}
  if(!url.pathname.startsWith(prefix)){response.writeHead(404);response.end();return;}
  const file=resolve(root,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html');
  if(!file.startsWith(root+'/')){response.writeHead(404);response.end();return;}
  try{
    const contents=await readFile(file);
    response.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-cache'});
    response.end(contents);
  }catch(error){
    if(error.code!=='ENOENT'){console.error(error);response.writeHead(500);}else response.writeHead(404);
    response.end();
  }
}).listen(4173,'127.0.0.1',()=>console.log(`Local: http://localhost:4173${prefix}`));
