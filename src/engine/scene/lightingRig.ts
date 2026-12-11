import {
  Color, DirectionalLight, Group, HemisphereLight, Mesh,
  MeshStandardMaterial, PointLight, Scene, Vector3, type Object3D
} from 'three'
import type { GameState, Phase, WeatherKind } from '../../core/types'
import { terminalTexture } from '../textures/textureFactory'
import { setWindowSky } from './window'

const phases:Phase[]=['day','dusk','night']
type Palette = {sky: string; ground: string; sun: string; fill:string; hemi:number; key:number; rim:number; bounce:number; lamp:number}
const presets:Record<Phase,Palette>={
  day:{sky:'#fff2d1',ground:'#c1d5df',sun:'#ffe2b3',fill:'#e7f7ff',hemi:1.64,key:2.05,rim:.52,bounce:0,lamp:0},
  dusk:{sky:'#d7b9cc',ground:'#8c9ebf',sun:'#ffba81',fill:'#b4bde8',hemi:1.22,key:1.59,rim:.50,bounce:.65,lamp:.072},
  night:{sky:'#b0bded',ground:'#7585b3',sun:'#92b8f0',fill:'#b3c7ff',hemi:.75,key:.93,rim:.42,bounce:1.4,lamp:.115},
}
type WeatherLight = {sky: string; sun: string; fill: string; tint: number; hemi: number; key: number; rim: number}
const weatherKinds = ['rain', 'mist', 'starfall'] as const
const weatherLights: Record<Exclude<WeatherKind, 'clear'>, WeatherLight> = {
  rain: {sky:'#c4e5ff', sun:'#d4e2f4', fill:'#bce6ff', tint:.34, hemi:.09, key:-.20, rim:.07},
  mist: {sky:'#e7f6ef', sun:'#e6f0ed', fill:'#d7f8ed', tint:.40, hemi:.14, key:-.23, rim:.05},
  starfall: {sky:'#a9c9fd', sun:'#b0caff', fill:'#b4d8ff', tint:.49, hemi:-.07, key:-.23, rim:.16},
}
const hues=new Map<string,Color>()
function color(value:string){let rgb=hues.get(value);if(!rgb){rgb=new Color(value);hues.set(value,rgb)}return rgb}

export interface VisualBinding {
  window?:Group
  lamp?:PointLight
  shade?:MeshStandardMaterial
  screen?:MeshStandardMaterial
}

export function bindingFor(group:Group, kind:string):VisualBinding {
  const binding:VisualBinding={}
  if(kind==='window')binding.window=group
  if(kind==='amber_lamp'){
    group.traverse(object=>{
      if((object as PointLight).isPointLight)binding.lamp=object as PointLight
      const mesh=object as Mesh
      if(!mesh.isMesh || Array.isArray(mesh.material))return
      const mat=mesh.material as MeshStandardMaterial
      if(mat.name==='Lampshade_AmberGlow'){
        const local=mat.clone()
        mesh.material=local;mesh.userData.ownedMaterial=true
        binding.shade=local
      }
    })
    if(!binding.lamp){
      const light=new PointLight('#ffc88a',.11,.90,2)
      light.name='WarmBedsideLight';light.position.set(0,.178,.032);group.add(light);binding.lamp=light
    }
  }
  if(kind==='computer'){
    const screen=group.getObjectByName('OceanTerminal') as Mesh|undefined
    if(screen && (screen.material as MeshStandardMaterial).isMeshStandardMaterial){
      binding.screen=screen.material as MeshStandardMaterial
    }
  }
  return binding
}

function value(key:'hemi'|'key'|'rim'|'bounce'|'lamp',w:Record<Phase,number>){
  return presets.day[key]*w.day+presets.dusk[key]*w.dusk+presets.night[key]*w.night
}

function tint(output:Color,key:'sky'|'ground'|'sun'|'fill',w:Record<Phase,number>){
  output.setRGB(0,0,0)
  for(const phase of phases){
    const rgb=color(presets[phase][key]),weight=w[phase]
    output.r+=rgb.r*weight;output.g+=rgb.g*weight;output.b+=rgb.b*weight
  }
}

export class LightingRig {
  private readonly group=new Group()
  private readonly sky=new HemisphereLight(0xffedcb,0xb6cee0,1.4)
  private readonly sun=new DirectionalLight(0xffe2b8,2.05)
  private readonly rim=new DirectionalLight(0xc4d8ec,.50)
  private readonly bounce=new PointLight(0xffbc79,0,2.75,0)
  private readonly weight={day:1,dusk:0,night:0}
  private readonly weatherWeight={rain:0,mist:0,starfall:0}
  private initialized=false
  private readonly location=new Vector3()
  private readonly lightVec=new Vector3()

  constructor(scene:Scene){
    this.group.name='CabinLighting'
    this.sun.name='MorningSunOrMoon';this.sun.castShadow=true
    this.sun.shadow.mapSize.set(1024,1024)
    Object.assign(this.sun.shadow.camera,{left:-4.7,right:4.7,top:4.6,bottom:-4.6,near:.3,far:22})
    this.sun.shadow.camera.updateProjectionMatrix()
    this.sun.shadow.normalBias=.018;this.sun.shadow.bias=-.00018;this.sun.shadow.radius=2
    this.sun.target.position.set(2.8,0,2.55)
    this.rim.position.set(5,5,8);this.rim.target.position.set(2.5,1,2)
    this.bounce.name='LamplightWallBounce'
    this.group.add(this.sky,this.sun,this.sun.target,this.rim,this.rim.target,this.bounce)
    scene.add(this.group)
  }

  update(dt:number,time:number,phase:Phase,state:GameState,bindings:Iterable<VisualBinding>){
    const mix=this.initialized?1-Math.exp(-Math.max(0,dt)*3.8):1
    this.initialized=true
    for(const p of phases)this.weight[p]+=(Number(p===phase)-this.weight[p])*mix
    const w=this.weight
    tint(this.sky.color,'sky',w);tint(this.sky.groundColor,'ground',w)
    tint(this.sun.color,'sun',w);tint(this.rim.color,'fill',w)
    this.sky.intensity=value('hemi',w);this.sun.intensity=value('key',w);this.rim.intensity=value('rim',w)
    for (const kind of weatherKinds) {
      const target = Number(state.prefs.weather === kind)
      const next = this.weatherWeight[kind] + (target - this.weatherWeight[kind]) * mix
      const weight = this.weatherWeight[kind] = next < .001 ? 0 : next > .999 ? 1 : next
      if (!weight) continue
      const look = weatherLights[kind]
      this.sky.color.lerp(color(look.sky), look.tint * weight)
      this.sun.color.lerp(color(look.sun), look.tint * weight)
      this.rim.color.lerp(color(look.fill), look.tint * weight)
      this.sky.intensity += look.hemi * weight
      this.sun.intensity *= 1 + look.key * weight
      this.rim.intensity += look.rim * weight
    }
    const starfall = this.weatherWeight.starfall
    const windowPhase = starfall ? {day:w.day*(1-starfall), dusk:w.dusk*(1-starfall), night:w.night*(1-starfall)+starfall} : w
    this.lightVec.set(5.9*w.day+7.7*w.dusk+5.2*w.night,8.3*w.day+5.0*w.dusk+7.1*w.night,-2.3*w.day-2.3*w.dusk+.5*w.night)
    this.sun.position.copy(this.lightVec)
    const manual=state.prefs.lamp
    const brightness=manual==='off'?0:manual==='on'?.115:value('lamp',w)
    const halo=manual==='off'?0:manual==='on'?1.1:value('bounce',w)
    const working=state.character.mode==='Focusing'||state.character.mode==='Working'
    let firstLamp:Object3D|undefined
    for(const b of bindings){
      if(b.window)setWindowSky(b.window,windowPhase)
      if(b.lamp){
        b.lamp.intensity=brightness;b.lamp.distance=.9;b.lamp.decay=2
        firstLamp??=b.lamp
      }
      if(b.shade)b.shade.emissiveIntensity=brightness*16
      if(b.screen){
        const texture=terminalTexture(working)
        if(b.screen.map!==texture){b.screen.map=texture;b.screen.emissiveMap=texture;b.screen.needsUpdate=true}
        b.screen.emissiveIntensity=working?1.15+.075*Math.sin(time*3.4):.35+.34*w.night
      }
    }
    this.bounce.intensity=firstLamp?halo:0
    if(firstLamp){firstLamp.getWorldPosition(this.location);this.bounce.position.copy(this.location);this.bounce.position.y+=.20}
  }

  dispose(){
    this.sun.shadow.dispose();this.group.removeFromParent()
  }
}
