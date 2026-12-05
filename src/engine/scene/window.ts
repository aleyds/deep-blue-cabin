import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, type Object3D
} from 'three'
import type { Phase } from '../../core/types'
import { box, batch, cylinder, hoop, matte, plane, rod, wood } from '../assets/primitives'
import { fabricTexture, skyTexture } from '../textures/textureFactory'

export const WINDOW_OPENING = { width: 1.40, bottom: .15, top: 1.34 }
const TAU=Math.PI*2

function drape(parent: Group, side: number, sheer: boolean) {
  const nx=27,ny=19, pos:number[]=[], uv:number[]=[], idx:number[]=[]
  const upper=1.49, lower=.058
  for(let j=0;j<=ny;j++){
    const v=j/ny
    const tie=Math.exp(-Math.pow((v-.57)/.16,2))
    const width=(sheer?.295:.382)*(1-.58*tie)+v*.071
    const inner=sheer?.54:.68
    const center=inner+.108*tie+(sheer?-.026:.03)*Math.sin(Math.PI*v)
    for(let i=0;i<=nx;i++){
      const u=i/nx, wave=Math.sin(u*TAU*(sheer?3:4.4)+v*.65)
      const x=side*(center+(u-.5)*width)
      const y=upper-(upper-lower)*v+v*v*(.025*wave+.022*(u-.5))+(sheer?-.035:.018)
      const z=(sheer?.128:.170)+(.026+.012*v)*(1-.62*tie)*wave+.03*Math.sin(Math.PI*v)
      pos.push(x,y,z);uv.push(u,v)
      if(i<nx && j<ny){const a=j*(nx+1)+i;idx.push(a,a+1,a+nx+1,a+1,a+nx+2,a+nx+1)}
    }
  }
  const geo=new BufferGeometry()
  geo.setAttribute('position',new Float32BufferAttribute(pos,3));geo.setAttribute('uv',new Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals()
  const m=new MeshStandardMaterial({color:sheer?'#e0e7df':'#85a9b9',map:fabricTexture(),side:DoubleSide,roughness:.96,metalness:0,transparent:sheer,opacity:sheer?.79:1})
  const mesh=new Mesh(geo,m);mesh.castShadow=!sheer;mesh.receiveShadow=true;mesh.userData.ownedGeometry=true;mesh.userData.ownedMaterial=true;mesh.userData.animated=true
  parent.add(mesh)
  if(!sheer){
    const cx=side*.80
    rod(parent,[cx-.062,.653,.198],[cx+.062,.671,.205],.008,'#d5b77c',.008,8)
    rod(parent,[cx,.654,.20],[cx+side*.045,.51,.215],.005,'#c6a167')
    const tassel=cylinder(parent,cx+side*.046,.491,.216,.008,.017,.037,'#d1ae72',10)
    tassel.rotation.z=side*.15
  }
}

export function buildWindow(){
  const g=new Group(), frame=wood('light',3), inner=matte('#eff0dc')
  const h=WINDOW_OPENING.top-WINDOW_OPENING.bottom, y=WINDOW_OPENING.bottom+h/2
  const maps:Phase[]=['day','dusk','night']
  for(const [i,phase] of maps.entries()){
    const surface=new MeshBasicMaterial({map:skyTexture(phase),transparent:true,opacity:i===0?1:0,depthWrite:false,toneMapped:false})
    const sky=plane(g,0,y,-.055+i*.001,1.43,h+.025,surface)
    sky.name='WindowSky_'+phase;sky.userData.animated=true;sky.userData.ownedMaterial=true;sky.receiveShadow=false;sky.renderOrder=i
  }
  for(const x of [-.721,.721]){
    box(g,x,y,.015,.085,h+.10,.160,frame,.009)
    box(g,x*.924,y,.053,.045,h+.008,.052,inner,.005)
  }
  for(const yy of [WINDOW_OPENING.bottom-.027,WINDOW_OPENING.top+.025]){
    box(g,0,yy,.018,1.503,.070,.165,frame,.010)
    box(g,0,yy+(yy<y?.052:-.048),.054,1.400,.031,.051,inner,.006)
  }
  box(g,0,.126,.054,1.674,.076,.283,frame,.019)
  box(g,0,.077,.052,1.51,.037,.164,wood('honey',2),.008)
  box(g,0,y,.057,.055,h,.065,inner,.005)
  box(g,0,y-.027,.068,1.37,.039,.061,inner,.004)
  for(const x of [-.048,.048]){
    box(g,x,y-.006,.099,.010,.056,.014,'#a28256',.003)
    box(g,x,y,.113,.010,.037,.013,'#d3ab73',.004)
  }
  rod(g,[-.985,1.535,.167],[.985,1.535,.167],.015,'#9f7955',.015)
  for(const x of [-.987,.987]){
    const knob=cylinder(g,x,1.535,.167,.029,.024,.045,'#c69e69',14);knob.rotation.z=Math.PI/2
    rod(g,[x*.85,1.534,.018],[x*.85,1.534,.174],.013,'#ab855e')
  }
  for(const s of [-1,1]){
    for(let j=0;j<5;j++) {
      const ring=hoop(g,s*(.52+j*.08),1.521,.165,.023,.0044,'#b29b75');ring.rotation.y=Math.PI/2
    }
    drape(g,s,true);drape(g,s,false)
  }
  return batch(g)
}

export function setWindowSky(root:Object3D,phaseWeights:Record<Phase,number>){
  // The three sky plates overlap. Conditional alpha produces a true weighted crossfade.
  const d=phaseWeights.day, u=phaseWeights.dusk, n=phaseWeights.night
  const weights={day:1,dusk:u/Math.max(1e-6,d+u),night:n}
  for(const k of ['day','dusk','night'] as const){
    const pane=root.getObjectByName('WindowSky_'+k) as Mesh<BufferGeometry,MeshBasicMaterial>|undefined
    if(pane){pane.material.opacity=weights[k];pane.visible=k==='day'||weights[k]>.001}
  }
}
