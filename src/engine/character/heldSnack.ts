import { Group, Shape, ExtrudeGeometry, Mesh, type Object3D } from 'three'
import { batch, box, cylinder, ellipsoid, hoop, matte, releaseInstance, rod } from '../assets/primitives'
import type { FoodId } from '../../core/types'

const berry='#434b8c', cream='#fff0c8', gold='#dd9551', ocean='#55bfd1'

export function makeSnack(id:FoodId):Group {
  const food=new Group()
  food.name='Snack_'+id
  if(id==='dried_fish'){
    const shape=new Shape()
    shape.moveTo(-.070,.014);shape.bezierCurveTo(-.063,.049,-.019,.059,.013,.035)
    shape.quadraticCurveTo(.033,.018,.056,.049);shape.lineTo(.050,.027);shape.lineTo(.061,.003)
    shape.quadraticCurveTo(.040,.004,.023,.016);shape.bezierCurveTo(-.006,-.006,-.052,-.014,-.070,.014)
    const shapeGeometry=new ExtrudeGeometry(shape,{depth:.010,bevelEnabled:true,bevelThickness:.003,bevelSize:.003,bevelSegments:2,curveSegments:9})
    const fish=new Mesh(shapeGeometry,matte(gold));fish.position.z=-.005;food.add(fish)
    ellipsoid(food,-.047,.028,.009,.005,.006,.003,'#463d4b')
    ellipsoid(food,-.049,.030,.012,.0017,.0017,.001,'#ffefd2')
    for(const x of [-.025,-.011,.003])rod(food,[x,.011,.009],[x+.007,.030,.009],.0018,'#f9cc89')
    batch(food);shapeGeometry.dispose()
    return food
  }
  if(id==='whale_cake'){
    const plate=cylinder(food,0,.003,0,.064,.061,.007,'#e9d8b3',24);plate.scale.z=.85
    cylinder(food,0,.025,0,.049,.040,.043,'#bf775a')
    cylinder(food,0,.045,0,.053,.048,.012,cream)
    ellipsoid(food,-.004,.062,.002,.045,.027,.037,'#75afd2')
    for(const s of [-1,1]){
      const tail=ellipsoid(food,.035+s*.010,.083,-.020,.016,.010,.008,'#649dc5');tail.rotation.z=s*.50
      ellipsoid(food,-.006+s*.017,.065,.035,.003,.0034,.0024,berry)
    }
    for(const [x,y,z] of [[-.023,.083,-.001],[-.008,.087,-.009],[.002,.085,-.002]])ellipsoid(food,x,y,z,.0065,.0065,.0065,berry)
    return batch(food)
  }
  if(id==='soda'){
    cylinder(food,0,.041,0,.028,.029,.079,ocean,20)
    cylinder(food,0,.089,0,.014,.027,.020,'#8ed9d8',20)
    cylinder(food,0,.108,0,.014,.013,.021,'#c9ebe1',18)
    cylinder(food,0,.120,0,.017,.017,.008,'#4668a1',18)
    cylinder(food,0,.047,0,.0289,.0292,.034,'#fff1bf',20)
    ellipsoid(food,0,.048,.029,.011,.009,.0028,'#389aae')
    for(const [x,y] of [[-.011,.075],[.006,.083],[-.002,.095]])ellipsoid(food,x,y,.019,.0033,.0033,.002,'#e0f7ec')
    return batch(food)
  }
  cylinder(food,0,.032,0,.038,.030,.062,'#d98b75',22)
  cylinder(food,0,.064,0,.038,.038,.006,'#ffe6c9',22)
  cylinder(food,0,.068,0,.034,.034,.003,'#744d41',22)
  hoop(food,.040,.037,.003,.018,.0052,'#eead8c').scale.y=.90
  for(const [dx,dz] of [[-.011,.008],[.006,-.007],[.012,.011]])box(food,dx,.072,dz,.011,.006,.010,cream,.0025)
  ellipsoid(food,0,.033,.035,.012,.009,.003,cream)
  return batch(food)
}

export class HeldSnack {
  private models=new Map<FoodId,Group>()
  readonly anchor=new Group()
  current:FoodId|null=null
  constructor(hand:Object3D){
    this.anchor.name='HeldSnack';hand.add(this.anchor);this.anchor.visible=false
  }
  show(id:FoodId|null){
    if(id===this.current)return
    this.current=id;this.anchor.visible=!!id
    for(const [which,model] of this.models)model.visible=which===id
    if(id&&!this.models.has(id)){const model=makeSnack(id);this.anchor.add(model);this.models.set(id,model)}
  }
  dispose(){for(const m of this.models.values())releaseInstance(m);this.anchor.removeFromParent();this.models.clear()}
}
