import type { FoodId, GameState, Mode } from '../../core/types'
import type { PresentationEvent } from '../../bridge/scenePort'
import { foodCatalog } from '../../data/foodCatalog'
import type { FaceExpression } from './faceExpressions'

export type Gesture = 'idle'|'walk'|'bossa'|'drowsy'|'taste'|'nuzzle'|'read'|'think'|'sleep'|'dream'|'celebrate'
export interface Presentation {
  expression: FaceExpression
  sleepExpression: 'sleep'|'happy'
  snack: FoodId|null
  dreaming: boolean
  blinking: boolean
  celebrating: boolean
  gesture: Gesture
}

export function recentFood(notes:readonly string[]):FoodId {
  const foods=Object.values(foodCatalog)
  for(let i=notes.length-1;i>=0;i--){
    const note=notes[i]
    if(!note.includes('吃到了'))continue
    const found=foods.find(food=>note.includes(food.name))
    if(found)return found.id
  }
  return 'dried_fish'
}

export class PoseTimeline {
  readonly state:Presentation={expression:'open',sleepExpression:'sleep',snack:null,dreaming:false,blinking:false,celebrating:false,gesture:'idle'}
  age=0
  time=0
  dreamAge=0
  private lastMode?:Mode
  private eventId:number|null=null
  private sleepPetAt=-Infinity
  private focusAt=-Infinity
  private nuzzleAt=-Infinity
  private wallTime=0
  private blinkAt:number
  private nextTap=false
  constructor(private random= Math.random){this.blinkAt=3.2+this.random()*2.6}

  update(dt:number,game:GameState,event:PresentationEvent|null,realDt=dt){
    this.wallTime+=realDt
    this.time+=dt
    const mode=game.character.mode,changed=mode!==this.lastMode
    this.age=changed?0:this.age+dt
    if(changed){this.lastMode=mode;this.state.snack=mode==='Eating'?recentFood(game.recent):null}
    if(mode!=='Sleeping')this.sleepPetAt=-Infinity
    if(event&&event.id!==this.eventId){
      this.eventId=event.id
      if(event.kind==='feed'&&mode==='Eating'){this.state.snack=event.food;this.age=0}
      if(event.kind==='shyNuzzle')this.nuzzleAt=this.wallTime
      if(event.kind==='sleepPet'&&mode==='Sleeping')this.sleepPetAt=this.wallTime
      if(event.kind==='focusComplete'||event.kind==='jobComplete'||event.kind==='happyCelebrate')this.focusAt=this.wallTime
    }
    this.dreamAge=this.wallTime-this.sleepPetAt
    this.state.dreaming=mode==='Sleeping'&&this.dreamAge<1.6
    this.state.celebrating=mode!=='Sleeping'&&this.wallTime-this.focusAt<2.0
    this.state.sleepExpression=this.state.dreaming?'happy':'sleep'
    const seated=mode==='Working'||mode==='Focusing'
    const nuzzling=mode!=='Sleeping'&&this.wallTime-this.nuzzleAt<1.8
    const happy=mode==='Petting'||mode==='Eating'||this.state.celebrating||nuzzling
    const tired=Math.min(game.stats.energy,game.stats.hunger)<28
    const moving=mode==='Roaming'&&game.character.path.length>0
    let expression:FaceExpression=happy?'happy':tired?'tired':seated?'focus':'open'
    this.state.blinking=false
    if(this.time>=this.blinkAt+.130){
      if(!this.nextTap && this.random()<.16){this.blinkAt+=.31;this.nextTap=true}
      else {this.blinkAt=this.time+3.2+this.random()*2.6;this.nextTap=false}
    }
    if(!happy&&mode!=='Sleeping'&&this.time>=this.blinkAt&&this.time<this.blinkAt+.130){
      expression='sleep';this.state.blinking=true
    }
    this.state.expression=mode==='Sleeping'?this.state.sleepExpression:expression
    if(mode==='Sleeping')this.state.gesture=this.state.dreaming?'dream':'sleep'
    else if(mode==='Eating')this.state.gesture='taste'
    else if(mode==='Petting'||nuzzling)this.state.gesture='nuzzle'
    else if(this.state.celebrating)this.state.gesture='celebrate'
    else if(seated)this.state.gesture=this.age%7>=5.6?'think':'read'
    else if(moving)this.state.gesture='walk'
    else this.state.gesture=game.stats.energy<28?'drowsy':game.stats.mood>=85?'bossa':'idle'
  }
}
