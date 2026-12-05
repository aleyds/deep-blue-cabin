import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { AnimationMixer, Bone, BufferGeometry, SkinnedMesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { StandingPose } from '../src/engine/character/standingPose'
import { PoseTimeline } from '../src/engine/character/poseTimeline'
import { createGame } from '../src/core/simulation'

async function productionRig() {
  const file=await readFile(resolve('public/assets/models/character/dafeiyu.glb'))
  const count=file.readUInt32LE(12)
  const document=JSON.parse(file.subarray(20,20+count).toString())
  // The geometry, original skin and all four clips stay unchanged. Node needs no image decoder.
  document.materials=[{}]
  delete document.images;delete document.textures;delete document.samplers
  const json=Buffer.from(JSON.stringify(document))
  const length=Math.ceil(json.length/4)*4
  const packed=Buffer.concat([file.subarray(0,20),json,Buffer.alloc(length-json.length,32),file.subarray(20+count)])
  packed.writeUInt32LE(packed.length,8);packed.writeUInt32LE(length,12)
  const asset=await new GLTFLoader().parseAsync(packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength),'')
  let body:SkinnedMesh|undefined
  asset.scene.traverse(o=>{if(o instanceof SkinnedMesh)body=o})
  if(!body)throw Error('The production character is missing its skin')
  return {asset,body}
}

describe('hand-held snacks on the production rig',()=>{
  it('keeps both palms together throughout a bite without stretched finger triangles or drift',async()=>{
    const {asset,body}=await productionRig()
    const pose=new StandingPose(asset.scene),clock=new PoseTimeline(()=>.60)
    const mixer=new AnimationMixer(asset.scene)
    mixer.clipAction(asset.animations.find(a=>a.name==='Idle')!).play()
    const original=body.geometry,game=createGame()
    game.character.mode='Eating'
    const food=new Vector3()
    const tip=(id:number)=>{
      const pos=body.geometry.getAttribute('position'),x=Math.abs(pos.getX(id))
      return x>.265&&x<.345&&pos.getY(id)>.395&&pos.getY(id)<.465&&pos.getZ(id)>-.05&&pos.getZ(id)<.05
    }
    for(const dt of [0,.22,.42,.37,.38]){
      pose.restore();mixer.update(dt);clock.update(dt,game,{id:1,kind:'feed',food:'whale_cake'})
      pose.update(clock,clock.time);asset.scene.updateMatrixWorld(true);body.skeleton.update()
      pose.held.anchor.getWorldPosition(food)
      const a=new Vector3(),b=new Vector3(),bindA=new Vector3(),bindB=new Vector3()
      const near=[Infinity,Infinity],tested=[0,0],worst=[0,0]
      const positions=body.geometry.getAttribute('position'),index=body.geometry.index!
      for(let i=0;i<index.count;i+=3){
        for(let k=0;k<3;k++){
          const j=index.getX(i+k),l=index.getX(i+(k+1)%3)
          if(!tip(j)||!tip(l))continue
          bindA.fromBufferAttribute(positions,j);bindB.fromBufferAttribute(positions,l)
          body.getVertexPosition(j,a);body.getVertexPosition(l,b)
          const side=Number(bindA.x>0)
          tested[side]++
          near[side]=Math.min(near[side],food.distanceTo(a))
          worst[side]=Math.max(worst[side],a.distanceTo(b)-bindA.distanceTo(bindB))
        }
      }
      for(const side of [0,1]){
        expect(tested[side]).toBeGreaterThan(150)
        expect(worst[side]).toBeLessThan(.003)
        expect(near[side]).toBeLessThan(.080)
      }
    }
    const right=pose.held.anchor.parent as Bone
    const grip=pose.held.anchor.getWorldPosition(new Vector3()),q=right.quaternion.clone()
    for(let i=0;i<75;i++){pose.restore();mixer.update(0);clock.update(0,game,null);pose.update(clock,clock.time)}
    expect(right.quaternion.angleTo(q)).toBeLessThan(1e-5)
    expect(grip.distanceTo(pose.held.anchor.getWorldPosition(new Vector3()))).toBeLessThan(1e-5)
    // Leaving Eating without an expression change restores the source mesh.
    game.character.mode='Petting';clock.update(.01,game,null);pose.restore();mixer.update(.01);pose.update(clock,clock.time)
    expect(body.geometry).toBe(original)
    expect(pose.held.current).toBeNull()
    // A later focus face can own a closed-mouth mesh without the sleeve logic overwriting it.
    const closed=original.clone() as BufferGeometry
    body.geometry=closed
    pose.restore();mixer.update(.01);pose.update(clock,clock.time)
    expect(body.geometry).toBe(closed)
    pose.dispose();closed.dispose();mixer.stopAllAction()
  })
})
