import { Group, Mesh, Texture, type Material, type Object3D } from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js'
import type { FurnitureKind } from '../../core/types'
import { makeFurniture } from './furnitureFactory'

const discovered=Object.keys(import.meta.glob('/public/assets/models/furniture/*.glb',{query:'?url',import:'default'}))
const furnitureFiles=new Set(discovered.map(k=>k.slice(k.lastIndexOf('/')+1,-4)))
const required=new Set(['whale_bed','oak_desk','cloud_chair','oak_nightstand','amber_lamp','sleeping_quilt'])
const loader=new GLTFLoader()
const sources=new Map<string,Promise<GLTF>>()
let users=0
let revision=0

function source(path:string) {
  let promise=sources.get(path)
  if(!promise){
    promise=loader.loadAsync(import.meta.env.BASE_URL+'assets/models/'+path+'.glb')
    sources.set(path,promise)
    promise.catch(()=>{if(sources.get(path)===promise)sources.delete(path)})
  }
  return promise
}

function markShadows(root:Object3D) {
  root.traverse(obj=>{
    const mesh=obj as Mesh
    if(mesh.isMesh){
      mesh.castShadow=true;mesh.receiveShadow=true
    }
  })
}

export async function loadCharacter():Promise<GLTF>{
  const file=await source('character/dafeiyu')
  const root=cloneSkeleton(file.scene) as Group
  markShadows(root)
  return {...file,scene:root,scenes:[root]}
}

export async function loadFurnitureGLB(name:string):Promise<Group>{
  const data=await source('furniture/'+name)
  const root=data.scene.clone(true)
  markShadows(root)
  return root
}

function disposeSource(file:GLTF) {
  const materials=new Set<Material>(),textures=new Set<Texture>()
  file.scene.traverse(o=>{
    const mesh=o as Mesh
    if(!mesh.isMesh)return
    mesh.geometry.dispose()
    const list=Array.isArray(mesh.material)?mesh.material:[mesh.material]
    for(const mat of list){
      if(materials.has(mat))continue
      materials.add(mat)
      for(const entry of Object.values(mat))if(entry instanceof Texture)textures.add(entry)
    }
  })
  for(const mat of materials)mat.dispose()
  for(const t of textures)t.dispose()
}

export class AssetRegistry {
  constructor(){users++;revision++}

  isModel(kind:FurnitureKind){return required.has(kind)||furnitureFiles.has(kind)}

  create(kind:FurnitureKind):Group|Promise<Group>{
    if(!this.isModel(kind))return makeFurniture(kind)
    const glb=loadFurnitureGLB(kind)
    // An optional replacement can fall back to its illustrated original while the file is repaired.
    return required.has(kind)?glb:glb.catch(()=>makeFurniture(kind))
  }

  dispose(){
    users--
    const stamp=++revision
    queueMicrotask(()=>{
      if(users!==0 || revision!==stamp)return
      const prior=Array.from(sources.values());sources.clear()
      for(const file of prior)void file.then(disposeSource,()=>{})
    })
  }
}
