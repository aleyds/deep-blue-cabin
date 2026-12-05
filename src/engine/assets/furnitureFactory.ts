import { Group, MeshStandardMaterial, type Object3D } from 'three'
import type { FurnitureKind } from '../../core/types'
import { fabricTexture, printTexture, rugTexture, terminalTexture } from '../textures/textureFactory'
import { batch, box, cylinder, ellipsoid, hoop, labelPlane, matte, plane, rod, wood } from './primitives'
import { buildWindow } from '../scene/window'

const brass='#bb9255', porcelain='#f5e5cc', ink='#304b64'

function book(parent:Object3D,x:number,y:number,z:number,w:number,h:number,d:number,color:string,lean=0){
  const g=new Group();parent.add(g);g.position.set(x,y,z);g.rotation.z=lean
  box(g,0,h/2,0,w,h-.008,d-.016,'#e6d8b2',.004)
  for(const t of [-1,1])box(g,t*w*.47,h/2,0,w*.13,h,d,color,.002)
  box(g,0,h/2,d*.48,w+.003,h,d*.12,color,.004)
  for(const off of [.19,.78])box(g,0,h*off,d*.55,w*.72,.004,.003,'#d7be82',.001)
}

function succulent(combine=true){
  const g=new Group()
  cylinder(g,0,.049,0,.066,.051,.093,'#83a7a2')
  cylinder(g,0,.093,0,.069,.068,.012,'#acc5b2')
  cylinder(g,0,.099,0,.059,.059,.004,'#67564a')
  for(let k=0;k<3;k++)for(let j=0;j<7;j++){
    const a=j*Math.PI*2/7+k*1.14, dist=.038-k*.009
    const leaf=ellipsoid(g,Math.sin(a)*dist,.126+k*.018,Math.cos(a)*dist,.019-k*.003,.044-k*.006,.013, ['#679e90','#83ae96','#acc39a'][k])
    leaf.rotation.set(Math.cos(a)*(.91-k*.21),0,-Math.sin(a)*(.91-k*.21))
  }
  return combine?batch(g):g
}

function plush(){
  const g=new Group(), skin=matte('#78a9be',fabricTexture())
  ellipsoid(g,0,.077,0,.106,.076,.085,skin)
  ellipsoid(g,0,.048,.029,.097,.041,.070,'#e8e1cc')
  for(const side of [-1,1]){
    const fin=ellipsoid(g,side*.093,.062,.005,.048,.019,.030,skin);fin.rotation.z=side*.28
    ellipsoid(g,side*.051,.084,.069,.0076,.0087,.005,'#31445b')
    ellipsoid(g,side*.054,.086,.073,.002,.002,.002,'#fff1d4')
    const fluke=ellipsoid(g,side*.020,.102,-.085,.038,.013,.041,skin);fluke.rotation.z=side*.56;fluke.rotation.x=.84
  }
  const sprout=ellipsoid(g,-.014,.15,-.003,.012,.020,.011,'#96b7a3');sprout.rotation.z=-.45
  return batch(g)
}

function wardrobe(){
  const g=new Group(), oak=wood(), light=wood('light',2), warm=wood('honey',2), dark=wood('dark')
  for(const x of [-.344,.344])for(const z of [-.227,.227])box(g,x,.061,z,.095,.122,.094,warm,.023)
  box(g,0,.112,0,.842,.105,.586,oak,.030)
  box(g,0,.908,0,.838,1.534,.586,oak,.034)
  box(g,0,1.655,0,.878,.070,.617,light,.026)
  box(g,0,1.703,-.002,.894,.050,.624,warm,.021)
  box(g,0,1.722,-.002,.853,.033,.590,light,.014)
  for(const side of [-1,1]){
    const x=side*.202
    box(g,x,.999,.291,.390,1.238,.037,dark,.009)
    box(g,x,1.002,.310,.377,1.216,.045,light,.013)
    box(g,x,1.004,.334,.319,1.122,.013,warm,.018)
    box(g,x,1.008,.342,.292,1.090,.012,oak,.016)
    for(const y of [.904,1.013])cylinder(g,side*.051,y,.364,.015,.015,.023,brass,12).rotation.x=Math.PI/2
    rod(g,[side*.051,.908,.379],[side*.051,1.008,.379],.009,brass)
  }
  box(g,0,.257,.30,.759,.175,.054,light,.015)
  for(const x of [-.197,.197])ellipsoid(g,x,.256,.336,.018,.016,.015,brass)
  const sticker=labelPlane(g,.203,1.34,.350,.105,.148,printTexture('poster_whale'));sticker.rotation.z=-.10
  const second=labelPlane(g,-.205,.66,.351,.077,.108,printTexture('poster_ocean'));second.rotation.z=.11
  const top=1.739
  for(let i=0;i<4;i++)book(g,-.306+i*.077,top,-.043,.063,[.235,.276,.224,.248][i],.174,['#638d88','#c49270','#637f97','#b4a47f'][i],i===3?-.12:0)
  const plant=succulent(false)
  plant.position.set(.212,top,.001);plant.scale.setScalar(1.29);g.add(plant)
  return batch(g)
}

function monitor(){
  const g=new Group(), housing='#364b62', border='#536b7c'
  box(g,-.035,.020,-.061,.235,.024,.113,border,.013)
  box(g,-.035,.097,-.092,.041,.143,.034,housing,.010)
  box(g,-.035,.228,-.095,.477,.276,.033,housing,.016)
  box(g,-.035,.222,-.074,.459,.251,.014,border,.009)
  box(g,-.035,.231,-.064,.443,.237,.008,'#263e4f',.008)
  const screenMap=terminalTexture(false)
  const screenMat=new MeshStandardMaterial({map:screenMap,emissive:'#c3eeff',emissiveMap:screenMap,emissiveIntensity:.40,roughness:.91,metalness:0})
  const monitor=plane(g,-.035,.231,-.058,.433,.224,screenMat)
  monitor.userData.animated=true; monitor.userData.ownedMaterial=true;monitor.name='OceanTerminal'
  ellipsoid(g,.176,.111,-.060,.003,.003,.002,'#8cd5b6')
  box(g,-.068,.009,.115,.295,.016,.103,'#6c8e9a',.009)
  for(let row=0;row<4;row++){
    const count=row===3?5:11
    for(let i=0;i<count;i++){
      const width=row===3&&i===2?.102:.019
      const x=row===3?[-.173,-.147,-.073,.002,.03][i]:-.187+i*.0236
      box(g,x,.020,.084+row*.0195,width,.007,.014,row===0?'#dde5d2':(i+row)%5===0?'#9abac2':'#c4d4d1',.002)
    }
  }
  box(g,.173,.005,.105,.101,.007,.118,'#8aa6ac',.009)
  ellipsoid(g,.170,.022,.106,.025,.016,.039,'#e4e2cc');box(g,.170,.038,.099,.004,.002,.012,ink,.001)
  return batch(g)
}

function teaTable(){
  const g=new Group()
  for(const x of [-.265,.265])for(const z of [-.20,.20])rod(g,[x*1.14,.018,z*1.18],[x,.34,z],.029,wood(),.045)
  box(g,0,.324,0,.641,.065,.462,wood('honey',1),.025)
  box(g,0,.367,0,.838,.046,.643,wood('light',1),.022)
  return batch(g)
}

function snackTray(){
  const g=new Group()
  const tray=ellipsoid(g,0,.014,.002,.218,.014,.137,wood('honey',3));tray.receiveShadow=true
  ellipsoid(g,0,.023,0,.201,.009,.122,'#e1c397')
  const saucer=ellipsoid(g,-.073,.035,.013,.076,.008,.070,'#a1bfc2');saucer.rotation.y=.18
  cylinder(g,-.073,.077,.013,.047,.034,.075,'#f5e7c9')
  cylinder(g,-.073,.116,.013,.044,.044,.003,'#805a42')
  const rim=hoop(g,-.073,.119,.013,.045,.003,'#fff2d8');rim.rotation.x=Math.PI/2
  hoop(g,-.121,.079,.014,.022,.005,'#ebd6af')
  ellipsoid(g,.081,.038,.019,.083,.008,.071,'#dce5d7')
  for(const [x,z,c] of [[.068,.033,'#c68d57'],[.103,.013,'#e8bd73'],[.079,-.006,'#b67b5a']] as const){
    const biscuit=ellipsoid(g,x,.053,z,.041,.010,.025,c);biscuit.rotation.y=x*7.8
    for(let i=0;i<3;i++)ellipsoid(g,x-.010+i*.009,.063,z+Math.sin(i)*.006,.0025,.0016,.0025,'#8f6347')
  }
  return batch(g)
}

function wallPrint(tapestry:boolean,kind:'poster_ocean'|'poster_whale'|'tapestry'){
  const g=new Group(),w=tapestry?.63:.47,h=tapestry?1.05:.67
  if(tapestry){
    const cloth=labelPlane(g,0,h/2,.044,w,h,printTexture(kind));cloth.material.side=2
    rod(g,[-w*.58,h+.013,.050],[w*.58,h+.013,.050],.019,wood('honey',1))
    rod(g,[-w*.49,h+.026,.046],[0,h+.156,.035],.004,'#af9474')
    rod(g,[0,h+.156,.035],[w*.49,h+.026,.046],.004,'#af9474')
    for(let i=0;i<22;i++){const x=-w*.46+w*.92*i/21;rod(g,[x,.004,.04],[x,-.034-(i%3)*.005,.045],.003,'#d9c9a6',.0017,6)}
  }else{
    box(g,0,h/2,.027,w+.074,h+.08,.049,wood('honey',2),.009)
    box(g,0,h/2,.056,w+.039,h+.044,.008,'#f8edcb',.003)
    labelPlane(g,0,h/2,.062,w,h,printTexture(kind))
  }
  return batch(g)
}

function shelf(){
  const g=new Group()
  box(g,0,.032,0,1.31,.069,.275,wood('light',2),.019)
  for(const x of [-.46,.46]){
    box(g,x,-.104,-.086,.046,.23,.047,wood(),.008)
    rod(g,[x,-.177,-.083],[x,.003,.087],.021,wood('honey',2),.022,8)
  }
  for(let i=0;i<6;i++){const h=[.210,.230,.178,.242,.218,.187][i];book(g,-.201+i*.059,.068,.004,.051,h,.143,['#728f89','#c79878','#556d88','#94adad','#b98065','#cfb992'][i],i===5?-.16:0)}
  return batch(g)
}

export function makeFurniture(kind:FurnitureKind):Group {
  if(kind==='wardrobe')return wardrobe()
  if(kind==='computer')return monitor()
  if(kind==='plant')return succulent()
  if(kind==='whale_toy')return plush()
  if(kind==='snack_tray')return snackTray()
  if(kind==='tea_table')return teaTable()
  if(kind==='shelf')return shelf()
  if(kind==='window')return buildWindow()
  if(kind==='poster_ocean'||kind==='poster_whale'||kind==='tapestry')return wallPrint(kind==='tapestry',kind)
  const g=new Group()
  if(kind==='whale_rug'){
    const rim=cylinder(g,0,.008,0,.768,.767,.014,'#728fa4',72);rim.castShadow=false
    const top=labelPlane(g,0,.018,0,1.561,1.561,rugTexture(),true)
    top.rotation.x=-Math.PI/2
  }
  return g
}
