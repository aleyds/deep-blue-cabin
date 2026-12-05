import { readdir, open, stat, type FileHandle } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ResolvedConfig } from 'vite'
import { audioFolder, audioManifest, audioNames } from '../src/engine/audio/catalog'

export async function listAudioFiles(directory:string):Promise<string[]> {
  try {
    const entries=await readdir(directory,{withFileTypes:true})
    const names=new Set(entries.filter(entry=>entry.isFile()).map(entry=>entry.name))
    return audioNames.filter(name=>names.has(name))
  } catch (error) {
    if((error as NodeJS.ErrnoException).code==='ENOENT')return []
    throw error
  }
}

function byteRange(header:string,size:number):[number,number]|null {
  const match=/^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if(!match||(!match[1]&&!match[2]))return null
  const first=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
  const last=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first>last||first>=size)return null
  return [first,last]
}

async function serve(request:IncomingMessage,response:ServerResponse,path:string) {
  let file:FileHandle|undefined
  try {
    file=await open(path,'r')
    const info=await file.stat()
    if(!info.isFile()){response.writeHead(404).end();return}
    const size=info.size
    response.setHeader('Content-Type',path.endsWith('.ogg')?'audio/ogg':'audio/mpeg')
    response.setHeader('Accept-Ranges','bytes')
    response.setHeader('Cache-Control','no-cache')
    response.setHeader('Last-Modified',info.mtime.toUTCString())
    let start=0,end=size-1
    if(request.headers.range){
      const range=byteRange(request.headers.range,size)
      if(!range){response.writeHead(416,{'Content-Range':'bytes */'+size}).end();return}
      ;[start,end]=range
      response.statusCode=206
      response.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
    }
    response.setHeader('Content-Length',Math.max(0,end-start+1))
    if(request.method==='HEAD'||size===0){response.end();return}
    await pipeline(file.createReadStream({start,end,autoClose:false}),response)
  }catch(error){
    if(!response.headersSent&&!response.destroyed)response.writeHead((error as NodeJS.ErrnoException).code==='ENOENT'?404:500).end()
  }finally{await file?.close()}
}

export function audioMiddleware(publicFolder:string,distFolder?:string,base='/'){
  const prefix=(base.startsWith('/')?base:'./').replace(/^\.\/$/,'/').replace(/\/?$/,'/')
  return async(req:IncomingMessage,res:ServerResponse,next:()=>void)=>{
    const pathname=(req.url??'').split('?')[0]
    const urlRoot=prefix+audioFolder
    if(!pathname.startsWith(urlRoot)){next();return}
    const name=pathname.slice(urlRoot.length)
    const manifest=pathname===prefix+audioManifest
    if(!manifest&&!audioNames.includes(name)){next();return}
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'}).end();return}
    try{
      // Source files take precedence in local preview, even when they changed after the build.
      const directory=distFolder && !(await stat(publicFolder).catch(()=>null))?.isDirectory()?distFolder:publicFolder
      if(!manifest){await serve(req,res,join(directory,name));return}
      const data=JSON.stringify(await listAudioFiles(directory))
      res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':Buffer.byteLength(data)})
      res.end(req.method==='HEAD'?undefined:data)
    }catch{if(!res.headersSent&&!res.destroyed)res.writeHead(500).end()}
  }
}

export function audioLibrary():Plugin {
  let config:ResolvedConfig
  const source=()=>resolve(config.publicDir,audioFolder)
  return {
    name:'cabin-audio-library',
    configResolved(value){config=value},
    configureServer(server){server.middlewares.use(audioMiddleware(source(),undefined,config.base))},
    configurePreviewServer(server){
      const built=resolve(config.root,config.build.outDir,audioFolder)
      server.middlewares.use(audioMiddleware(source(),built,config.base))
    },
    async generateBundle(){
      this.emitFile({type:'asset',fileName:audioManifest,source:JSON.stringify(await listAudioFiles(source()))})
    },
  }
}
