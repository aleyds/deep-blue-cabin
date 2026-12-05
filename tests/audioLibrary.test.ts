import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { build } from 'vite'
import { audioLibrary, audioMiddleware, listAudioFiles } from '../server/audioLibrary'

describe('the cabin music library', ()=>{
  let workspace:string, source:string, built:string, address:string
  let server:ReturnType<typeof createServer>
  const morning='bgm_future_bossa.mp3', night='bgm_night_lofi.ogg'
  beforeAll(async()=>{
    workspace=await mkdtemp(join(tmpdir(),'cabin-audio-library-'))
    source=join(workspace,'public','assets','audio')
    built=join(workspace,'dist','assets','audio')
    await mkdir(source,{recursive:true})
    await writeFile(join(workspace,'index.html'),'<html><title>Audio fixture</title></html>')
    await writeFile(join(source,'unrelated.mp3'),'ignored')
    await writeFile(join(source,morning),'abcdefghij')
    await build({root:workspace,configFile:false,plugins:[audioLibrary()],logLevel:'silent'})
    const handle=audioMiddleware(source,built)
    server=createServer((req,res)=>{void handle(req,res,()=>res.writeHead(404).end())})
    server.listen(0,'127.0.0.1');await once(server,'listening')
    const listener=server.address()
    if(!listener||typeof listener==='string')throw Error('Missing test server port')
    address='http://127.0.0.1:'+listener.port+'/assets/audio/'
  })
  afterAll(async()=>{
    if(server){server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
    if(workspace)await rm(workspace,{recursive:true,force:true})
  })

  it('emits a static list at build time and discovers a later addition on the next request',async()=>{
    expect(JSON.parse(await readFile(join(built,'manifest.json'),'utf8'))).toEqual([morning])
    const initial=await fetch(address+'manifest.json')
    expect(initial.headers.get('cache-control')).toBe('no-store')
    expect(await initial.json()).toEqual([morning])
    await writeFile(join(source,night),'post-build-track')
    expect(await (await fetch(address+'manifest.json')).json()).toEqual([morning,night])
    expect(await (await fetch(address+night)).text()).toBe('post-build-track')
    await rm(join(source,night))
    expect(await (await fetch(address+'manifest.json')).json()).toEqual([morning])
  })

  it('supports seek, suffix ranges, empty HEAD responses and unsatisfiable ranges',async()=>{
    const explicit=await fetch(address+morning,{headers:{Range:'bytes=2-6'}})
    expect(explicit.status).toBe(206)
    expect(explicit.headers.get('content-range')).toBe('bytes 2-6/10')
    expect(explicit.headers.get('content-type')).toBe('audio/mpeg')
    expect(await explicit.text()).toBe('cdefg')
    const suffix=await fetch(address+morning,{headers:{Range:'bytes=-3'}})
    expect(await suffix.text()).toBe('hij')
    const rest=await fetch(address+morning,{headers:{Range:'bytes=7-'}})
    expect(await rest.text()).toBe('hij')
    const head=await fetch(address+morning,{method:'HEAD'})
    expect(head.headers.get('content-length')).toBe('10')
    expect(head.headers.get('accept-ranges')).toBe('bytes')
    expect(await head.text()).toBe('')
    const bad=await fetch(address+morning,{headers:{Range:'bytes=20-30'}})
    expect(bad.status).toBe(416)
    expect(bad.headers.get('content-range')).toBe('bytes */10')
  })

  it('treats a missing audio directory as an empty collection',async()=>{
    expect(await listAudioFiles(join(workspace,'absent'))).toEqual([])
  })
})
