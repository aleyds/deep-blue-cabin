import { Bone, Euler, Group, MathUtils, Quaternion, Vector3 } from 'three'
import { HeldSnack } from './heldSnack'
import { SleeveWeights } from './sleeveWeights'
import type { PoseTimeline } from './poseTimeline'

interface Arm { upper:Bone; lower:Bone; hand:Bone }
const radians = Math.PI / 180

export class StandingPose {
  readonly held:HeldSnack
  private sleeves:SleeveWeights
  private bones=new Map<string,Bone>()
  private bases=new Map<Bone,Quaternion>()
  private touched:Bone[]=[]
  private arms:Arm[]
  private euler=new Euler()
  private rotation=new Quaternion()
  private parentQ=new Quaternion()
  private worldQ=new Quaternion()
  private origin=new Vector3()
  private from=new Vector3()
  private to=new Vector3()
  private axis=new Vector3()
  private bend=new Vector3()
  private elbow=new Vector3()
  private wrist=new Vector3()
  private upperPosition=new Vector3()

  constructor(private root:Group){
    root.traverse(node=>{if(node instanceof Bone)this.bones.set(node.name.replace(/[._]/g,''),node)})
    const required=(name:string)=>{
      const bone=this.bones.get(name)
      if(!bone)throw Error('Missing character bone '+name)
      return bone
    }
    this.arms=['R','L'].map(s=>({upper:required('UpperArm'+s),lower:required('Forearm'+s),hand:required('Hand'+s)}))
    this.held=new HeldSnack(this.arms[0].hand)
    this.sleeves=new SleeveWeights(root)
  }

  // Restore exact mixer samples before its next tick, including bones with constant or missing tracks.
  restore():void{for(const bone of this.touched)bone.quaternion.copy(this.bases.get(bone)!);this.touched.length=0}

  private remember(bone:Bone){let q=this.bases.get(bone);if(!q){q=new Quaternion();this.bases.set(bone,q)}q.copy(bone.quaternion);this.touched.push(bone)}

  private offset(name:string,x:number,y:number,z:number){
    const bone=this.bones.get(name)
    if(!bone)return
    this.remember(bone)
    bone.quaternion.multiply(this.rotation.setFromEuler(this.euler.set(x*radians,y*radians,z*radians,'YXZ')))
  }

  private aim(bone:Bone,child:Bone,point:Vector3){
    bone.getWorldPosition(this.origin)
    child.getWorldPosition(this.from).sub(this.origin).normalize()
    this.to.copy(point).sub(this.origin).normalize()
    this.rotation.setFromUnitVectors(this.from,this.to)
    bone.getWorldQuaternion(this.worldQ)
    bone.parent!.getWorldQuaternion(this.parentQ).invert()
    this.remember(bone)
    bone.quaternion.copy(this.parentQ).multiply(this.rotation).multiply(this.worldQ).normalize()
    bone.updateWorldMatrix(false,false)
  }

  private cradle(arm:Arm,side:number,lift:number){
    const upper=arm.upper.getWorldPosition(this.upperPosition)
    this.wrist.set(side*(side<0?.041:.036),.490+.032*lift,.138+.016*lift)
    this.root.localToWorld(this.wrist)
    const a=arm.lower.position.length(),b=arm.hand.position.length()
    this.axis.copy(this.wrist).sub(upper)
    const distance=MathUtils.clamp(this.axis.length(),Math.abs(a-b)+.0001,a+b-.0001)
    this.axis.normalize()
    this.wrist.copy(upper).addScaledVector(this.axis,distance)
    // Both elbows stay below and outside the wrists, without flipping at the top of a sip.
    this.bend.set(side*.76,-1,.14).applyQuaternion(this.root.getWorldQuaternion(this.worldQ))
    this.bend.addScaledVector(this.axis,-this.bend.dot(this.axis)).normalize()
    const along=(a*a-b*b+distance*distance)/(2*distance)
    this.elbow.copy(upper).addScaledVector(this.axis,along).addScaledVector(this.bend,Math.sqrt(Math.max(0,a*a-along*along)))
    this.aim(arm.upper,arm.lower,this.elbow)
    this.aim(arm.lower,arm.hand,this.wrist)
  }

  update(timeline:PoseTimeline,time:number) {
    const {state,age}=timeline
    this.held.show(state.snack)
    this.sleeves.setActive(state.gesture==='taste')
    const gesture=state.gesture
    if(gesture==='taste'){
      const lift=.5-.5*Math.cos(age*3.8)
      this.offset('Chest',3+lift*2,Math.sin(age*3)*2,Math.sin(age*3)*4.0)
      this.offset('Head',3+lift*7,Math.sin(age*2.1)*2,-Math.sin(age*3)*4.2)
      this.offset('Tail',Math.sin(age*8.5)*7,Math.sin(age*7.5)*7.5,Math.sin(age*7.8)*10)
      this.offset('Flukes',Math.sin(age*8.5+.65)*8,0,Math.sin(age*8+.8)*14)
      this.cradle(this.arms[0],-1,lift);this.cradle(this.arms[1],1,lift)
      // Upright food follows the actual right wrist, with a small forward offset for the palm.
      const hand=this.arms[0].hand, anchor=this.held.anchor
      this.bend.set(.036,-.022,.047).applyQuaternion(this.root.getWorldQuaternion(this.worldQ))
      hand.getWorldPosition(this.to).add(this.bend)
      anchor.position.copy(hand.worldToLocal(this.to))
      hand.getWorldQuaternion(this.parentQ).invert()
      anchor.quaternion.copy(this.parentQ).multiply(this.worldQ)
      anchor.rotateZ(Math.sin(age*3)*.055);anchor.rotateX(-.085-lift*.06)
    }else if(gesture==='nuzzle'){
      const rub=.5-.5*Math.cos(age*4.1)
      this.offset('Head',4+rub*6,-5+rub*9,7+rub*9)
      this.offset('Chest',5+rub*5,0,-3-rub*3)
      this.offset('Tail',3,Math.sin(age*7)*13,Math.sin(age*7)*14)
      this.offset('Flukes',Math.sin(age*7+.6)*12,0,Math.sin(age*7+.4)*19)
    }else if(gesture==='read'||gesture==='think'){
      const tilt=gesture==='think'?Math.sin((age%7-5.6)/1.4*Math.PI)**2:0
      this.offset('Head',3+tilt*4,Math.sin(age*1.42)*5,tilt*11)
      this.offset('Chest',tilt*2,0,tilt*-2)
    }else if(gesture==='drowsy'){
      const nod=Math.max(0,Math.sin(time*1.65))**3
      this.offset('Head',4+nod*13,0,Math.sin(time*.52)*3.0)
      this.offset('Chest',2+nod*4,0,0)
    }else if(gesture==='bossa'||gesture==='celebrate'){
      const joy=gesture==='celebrate'?1.65:1
      this.offset('Chest',0,Math.sin(time*3.3)*2.4*joy,Math.sin(time*3.3)*3.5*joy)
      this.offset('Head',Math.sin(time*6.6)*1.4*joy,0,-Math.sin(time*3.3)*2.6*joy)
      this.offset('Tail',0,Math.sin(time*3.3)*3.5*joy,0)
    }
  }

  dispose(){this.restore();this.held.dispose();this.sleeves.dispose();this.bases.clear()}
}
