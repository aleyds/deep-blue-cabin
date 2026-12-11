import { Group, MeshBasicMaterial, Scene } from 'three'
import type { FurnitureKind, GameState, Phase, Placement, RoomThemeId } from '../../core/types'
import { footprint } from '../../core/gridSystem'
import { furnitureCatalog } from '../../data/furnitureCatalog'
import { AssetRegistry } from '../assets/modelRegistry'
import { plane, releaseInstance, releasePrimitives } from '../assets/primitives'
import { contactTexture, disposePaints } from '../textures/textureFactory'
import { buildArchitecture } from './architecture'
import { bindingFor, LightingRig, type VisualBinding } from './lightingRig'
import { WeatherEffects } from './weatherEffects'

let worlds=0

function position(root:Group,item:Placement,entries:Map<string,Group>,room:Map<string,Placement>,parent:Group){
  const def=furnitureCatalog[item.kind], angle=item.rot*Math.PI/2
  root.rotation.set(0,0,0)
  if(def.layer==='surface'){
    const base=item.parentId?room.get(item.parentId):undefined
    const anchor=base?entries.get(base.id):undefined
    const slot=base?furnitureCatalog[base.kind].slots?.find(s=>s.id===item.slot):undefined
    if(!anchor||!slot){root.visible=false;return}
    root.visible=true
    if(root.parent!==anchor)anchor.add(root)
    root.position.set(slot.x,slot.y,slot.z);root.rotation.y=angle
    return
  }
  root.visible=true
  if(root.parent!==parent)parent.add(root)
  const [width,depth]=footprint(item.kind,item.rot)
  if(def.layer==='floor'){
    root.position.set((item.x+width/2)*.5,0,(item.z+depth/2)*.5)
    root.rotation.y=angle
    return
  }
  // Wall roots are authored about the bottom centre; rotate about the full grid footprint centre.
  const h=def.size[1]*.5
  const along=(item.x+width/2)*.5
  const y=(item.z+depth/2)*.5-Math.cos(angle)*h/2
  const offset=Math.sin(angle)*h/2
  const thickness=item.kind==='shelf'?.137:.003
  if(item.wall==='left'){
    root.position.set(thickness,y,along-offset);root.rotation.y=Math.PI/2
  }else root.position.set(along+offset,y,thickness)
  root.rotateZ(angle)
}

const shadowSize:Partial<Record<FurnitureKind,[number,number]>>={
  whale_bed:[1.30,2.06],oak_desk:[1.44,.81],cloud_chair:[.66,.57],
  oak_nightstand:[.67,.58],wardrobe:[1.03,.76],tea_table:[.98,.79]
}

function addContact(root:Group,kind:FurnitureKind){
  const size=shadowSize[kind]
  if(!size)return
  const m=new MeshBasicMaterial({map:contactTexture(),opacity:.34,transparent:true,depthWrite:false,toneMapped:false})
  const shape=plane(root,0,.004,0,size[0],size[1],m)
  shape.rotation.x=-Math.PI/2;shape.name='FurnitureContactShadow'
  shape.receiveShadow=false;shape.userData.ownedMaterial=true;shape.raycast=()=>{}
}

export class RoomWorld {
  readonly objects=new Map<string,Group>()
  private readonly registry=new AssetRegistry()
  private readonly roomObjects=new Group()
  private readonly bindings=new Map<string,VisualBinding>()
  private readonly kinds=new Map<string,FurnitureKind>()
  private readonly pending=new Set<Promise<void>>()
  private readonly failures=new Map<string,Error>()
  private readonly rig:LightingRig
  private readonly weatherEffects:WeatherEffects
  private shell?:Group
  private shellKey?:string
  private lastTheme?:RoomThemeId
  private windowId?:string
  private lastRoom?:GameState['room']
  private closed=false

  constructor(private readonly scene:Scene){
    worlds++
    this.rig=new LightingRig(scene)
    this.weatherEffects=new WeatherEffects(scene)
    this.roomObjects.name='CabinContents'
    scene.add(this.roomObjects)
  }

  get(id:string){return this.objects.get(id)}

  async ready():Promise<void>{
    await Promise.all([...this.pending])
    const error=this.failures.values().next().value
    if(error)throw error
  }

  private install(id:string,kind:FurnitureKind){
    const root=new Group()
    root.name=kind+'_'+id;root.userData.placementId=id;root.userData.kind=kind
    this.roomObjects.add(root);this.objects.set(id,root);this.kinds.set(id,kind)
    addContact(root,kind)
    const attach=(asset:Group)=>{
      if(this.closed||this.objects.get(id)!==root){releaseInstance(asset);return}
      root.add(asset)
      this.bindings.set(id,bindingFor(asset,kind))
    }
    const result=this.registry.create(kind)
    if(result instanceof Group)attach(result)
    else{
      const job=result.then(attach).catch((err:unknown)=>{
        if(!this.closed && this.objects.get(id)===root)this.failures.set(id,err instanceof Error?err:new Error(String(err)))
      })
      this.pending.add(job)
      void job.then(()=>this.pending.delete(job))
    }
  }

  sync(state:GameState){
    const theme=state.prefs.roomTheme??'classic'
    const roomChanged=this.lastRoom!==state.room
    if(this.closed||(!roomChanged&&this.lastTheme===theme))return
    const window=state.room.find(p=>p.kind==='window')
    const key=window?[theme,window.wall,window.x,window.z,window.rot].join(':'):theme
    if(this.shellKey!==key){
      if(this.shell)releaseInstance(this.shell)
      this.shell=buildArchitecture(window,theme);this.scene.add(this.shell);this.shellKey=key
    }
    this.lastTheme=theme
    if(!roomChanged)return
    this.lastRoom=state.room;this.windowId=window?.id
    const room=new Map(state.room.map(p=>[p.id,p]))
    // Detach inter-object links first. Removing a table must not release a child reused in this update.
    for(const [id,root] of this.objects){
      const item=room.get(id)
      if(item && this.kinds.get(id)===item.kind)continue
      for(const child of [...root.children])if(child.userData.placementId)this.roomObjects.add(child)
      releaseInstance(root)
      this.objects.delete(id);this.kinds.delete(id);this.bindings.delete(id);this.failures.delete(id)
    }
    for(const item of state.room)if(!this.objects.has(item.id))this.install(item.id,item.kind)
    for(const item of state.room)position(this.objects.get(item.id)!,item,this.objects,room,this.roomObjects)
    this.roomObjects.updateMatrixWorld(true)
  }

  update(dtSeconds:number,elapsedSeconds:number,phase:Phase,state:GameState){
    this.sync(state)
    this.weatherEffects.update(elapsedSeconds,state.prefs.weather??'clear',this.windowId===undefined?undefined:this.objects.get(this.windowId))
    this.rig.update(dtSeconds,elapsedSeconds,phase,state,this.bindings.values())
  }

  dispose(){
    if(this.closed)return
    this.closed=true
    if(this.shell)releaseInstance(this.shell)
    releaseInstance(this.roomObjects);this.weatherEffects.dispose();this.rig.dispose()
    this.objects.clear();this.bindings.clear();this.failures.clear();this.kinds.clear()
    this.registry.dispose()
    worlds--
    if(worlds===0){releasePrimitives();disposePaints()}
  }
}
