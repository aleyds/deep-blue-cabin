import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial,
  Object3D, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry,
  type Material, type Texture
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { woodTexture } from '../textures/textureFactory'

const geometries = new Map<string, BufferGeometry>()
const materials = new Map<string, MeshStandardMaterial>()
export type Finish = string | Material
export type V3 = [number, number, number]

export function matte(color: string, texture?: Texture) {
  const key = color + (texture?.uuid ?? '')
  let value = materials.get(key)
  if (!value) {
    value = new MeshStandardMaterial({ color, map: texture ?? null, roughness: .88, metalness: 0 })
    materials.set(key, value)
  }
  return value
}

export function wood(tone: 'honey'|'light'|'dark' = 'honey', seed = 0) {
  return matte('#ffffff', woodTexture(tone,seed))
}

function cached(key: string, make: () => BufferGeometry) {
  let a = geometries.get(key)
  if (!a) { a = make(); geometries.set(key,a) }
  return a
}

export function piece(parent: Object3D, geometry: BufferGeometry, surface: Finish, x: number,y: number,z: number) {
  const m = new Mesh(geometry, typeof surface==='string'?matte(surface):surface)
  m.position.set(x,y,z); m.castShadow = true; m.receiveShadow=true
  parent.add(m)
  return m
}

export function box(parent:Object3D, x:number,y:number,z:number,w:number,h:number,d:number,finish:Finish,r=.014) {
  const rad=Math.min(r,w*.46,h*.46,d*.46)
  const geom=cached(['box',w,h,d,rad].join('/'),()=>rad>0?new RoundedBoxGeometry(w,h,d,2,rad):new BoxGeometry(w,h,d))
  return piece(parent,geom,finish,x,y,z)
}

export function cylinder(parent:Object3D,x:number,y:number,z:number,top:number,bottom:number,h:number,finish:Finish,segments=24) {
  return piece(parent,cached(['c',top,bottom,h,segments].join('/'),()=>new CylinderGeometry(top,bottom,h,segments)),finish,x,y,z)
}

export function ellipsoid(parent:Object3D,x:number,y:number,z:number,rx:number,ry:number,rz:number,finish:Finish) {
  const mesh=piece(parent,cached('sphere',()=>new SphereGeometry(1,20,12)),finish,x,y,z)
  mesh.scale.set(rx,ry,rz);return mesh
}

export function rod(parent:Object3D,a:V3,b:V3,r:number,finish:Finish,r2=r,segments=12) {
  const start=new Vector3(...a), end=new Vector3(...b)
  const length=end.distanceTo(start)
  const mesh=cylinder(parent,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r2,r,length,finish,segments)
  mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),end.sub(start).normalize())
  return mesh
}

export function hoop(parent:Object3D,x:number,y:number,z:number,r:number,tube:number,finish:Finish) {
  return piece(parent,cached(['hoop',r,tube].join('/'),()=>new TorusGeometry(r,tube,7,32)),finish,x,y,z)
}

export function plane(parent:Object3D,x:number,y:number,z:number,w:number,h:number,finish:Finish) {
  const mesh=piece(parent,cached(['plane',w,h].join('/'),()=>new PlaneGeometry(w,h)),finish,x,y,z)
  mesh.castShadow=false
  return mesh
}

export function labelPlane(parent:Object3D,x:number,y:number,z:number,w:number,h:number,map:Texture,cutout=false) {
  const key='illustration-'+map.uuid+(cutout?' cut':'')
  let m=materials.get(key)
  if(!m){m=new MeshStandardMaterial({map,roughness:.93,metalness:0,alphaTest:cutout?.25:0,side:DoubleSide});materials.set(key,m)}
  return plane(parent,x,y,z,w,h,m)
}

// A static furnishing is a handful of draws regardless of how many carved details it has.
export function batch(group: Group) {
  group.updateWorldMatrix(true,true)
  const inverse=group.matrixWorld.clone().invert()
  const buckets=new Map<Material,{geoms:BufferGeometry[];cast:boolean;receive:boolean}>()
  const leaves:Mesh[]=[]
  group.traverse(obj=>{
    const m=obj as Mesh
    if(!m.isMesh||Array.isArray(m.material)||m.userData.animated||m.material.transparent)return
    const key=m.material
    let bucket=buckets.get(key)
    if(!bucket){bucket={geoms:[],cast:false,receive:false};buckets.set(key,bucket)}
    const geom=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()
    geom.applyMatrix4(inverse.clone().multiply(m.matrixWorld))
    for(const attribute of Object.keys(geom.attributes))if(!['position','normal','uv'].includes(attribute))geom.deleteAttribute(attribute)
    bucket.geoms.push(geom);bucket.cast ||= m.castShadow;bucket.receive ||= m.receiveShadow;leaves.push(m)
  })
  for(const item of leaves)item.removeFromParent()
  for(const [material,set] of buckets){
    const merged=mergeGeometries(set.geoms)
    for(const g of set.geoms)g.dispose()
    if(!merged)continue
    const mesh=new Mesh(merged,material);mesh.castShadow=set.cast;mesh.receiveShadow=set.receive
    mesh.userData.ownedGeometry=true
    group.add(mesh)
  }
  return group
}

export function releaseInstance(root:Object3D) {
  root.traverse(o=>{
    const m=o as Mesh
    if(m.isMesh && m.userData.ownedGeometry)m.geometry.dispose()
    if(m.isMesh && m.userData.ownedMaterial){
      const surfaces=Array.isArray(m.material)?m.material:[m.material]
      for(const material of surfaces)material.dispose()
    }
  })
  root.removeFromParent()
}

export function releasePrimitives() {
  for(const v of geometries.values())v.dispose()
  for(const m of materials.values())m.dispose()
  geometries.clear();materials.clear()
}

