import { Group, MeshBasicMaterial } from 'three'
import type { Placement } from '../../core/types'
import { batch, box, cylinder, matte, plane, wood } from '../assets/primitives'
import { contactTexture } from '../textures/textureFactory'
import { WINDOW_OPENING } from './window'

const LENGTH=6, HEIGHT=2.91, THICK=.12
const woodTones=['light','light','honey','light','honey'] as const

function flooring(house:Group) {
  const oak=wood('honey'),dark=wood('dark',1)
  box(house,2.962,-.185,2.962,6.217,.26,6.217,'#384854',.060)
  box(house,2.962,-.097,2.962,6.205,.165,6.205,dark,.038)
  box(house,2.962,-.062,2.962,6.150,.078,6.150,oak,.020)
  // Individual planks carry only grain, seams and small end pins. The AO belongs to furniture.
  const rows=17,depth=LENGTH/rows
  const tones=woodTones.map((t,i)=>wood(t,i))
  for(let j=0;j<rows;j++){
    let start=0
    let end=.62+[0,.55,1.02,.24,.78][j%5]
    let board=0
    while(start<LENGTH-.001){
      const until=Math.min(LENGTH,end)
      box(house,(start+until)/2,-.010,j*depth+depth/2,until-start-.004,.022,depth-.006,tones[(2*j+board)%tones.length],.004)
      if(until<LENGTH-.008 && (board+j)%3===1){
        for(const t of [.24,.76])cylinder(house,until-.031,.002,j*depth+depth*t,.005,.005,.002,'#b88b68',6)
      }
      start=until;end+=1.63+((j*5+board*2)%7)*.068;board++
    }
  }
  for(const side of [0,1]){
    if(!side){
      box(house,2.994,-.055,6.047,6.10,.069,.048,wood('light'),.011)
      box(house,2.994,-.165,6.071,6.06,.009,.011,'#ab8b64',.002)
    }else{
      box(house,6.047,-.055,2.994,.048,.069,6.10,wood('light'),.011)
      box(house,6.071,-.165,2.994,.011,.009,6.06,'#ab8b64',.002)
    }
  }
}

function wall(house: Group, left:boolean, win: Placement|undefined) {
  const g=new Group()
  if(left) { g.position.z=LENGTH; g.rotation.y=Math.PI/2 }
  house.add(g)
  const paint=matte(left?'#f1dfc5':'#e7e7d8')
  const plank=wood('honey',left?1:2),light=wood('light',1)
  function panel(x0:number,x1:number,y0:number,y1:number){
    if(x1-x0<=.001||y1-y0<=.001)return
    box(g,(x0+x1)/2,(y0+y1)/2,-THICK/2,x1-x0,y1-y0,THICK,paint,0)
  }
  if(win && ((win.wall==='left')===left)){
    const center=(win.x+1.5)*.5
    const cx=left?LENGTH-center:center
    const low=win.z*.5+WINDOW_OPENING.bottom,hi=win.z*.5+WINDOW_OPENING.top
    const a=cx-WINDOW_OPENING.width/2,b=cx+WINDOW_OPENING.width/2
    panel(0,a,0,HEIGHT);panel(b,LENGTH,0,HEIGHT);panel(a,b,0,low);panel(a,b,hi,HEIGHT)
  } else panel(0,LENGTH,0,HEIGHT)
  // Painted tongue-and-groove lower paneling and warm oak trim on the exposed slice.
  box(g,3,.329,.005,6,.657,.019,left?'#d7c6ac':'#c9d0c3',.003)
  for(let i=0;i<=18;i++){
    const x=.015+i*(5.97/18)
    box(g,x,.332,.019,.009,.57,.009,left?'#c8b79e':'#b8c2b5',.002)
  }
  box(g,3,.686,.030,6,.050,.071,light,.009)
  box(g,3,.641,.015,6,.026,.041,'#bfa88a',.005)
  box(g,3,.049,.041,6,.098,.084,plank,.009)
  box(g,3,.112,.029,6,.026,.061,light,.005)
  box(g,3,HEIGHT-.016,-.054,6.11,.094,.179,plank,.015)
  box(g,3,HEIGHT+.040,-.056,6.132,.036,.194,light,.011)
  box(g,3,HEIGHT-.084,-.004,6.020,.033,.06,'#c0a586',.006)
  const end=left?0:LENGTH
  box(g,end,HEIGHT/2,-.042,.083,HEIGHT,.162,plank,.013)
  box(g,end,HEIGHT/2+.010,.044,.023,HEIGHT-.020,.016,light,.005)
  box(g,end,.33,.048,.079,.66,.044,plank,.006)
}

export function buildArchitecture(win?:Placement){
  const house=new Group()
  house.name='CutawayCabin'
  flooring(house)
  wall(house,true,win);wall(house,false,win)
  box(house,.013,HEIGHT/2,.013,.066,HEIGHT-.04,.066,wood('light'),.008)
  const solid=batch(house)
  const grounding=new MeshBasicMaterial({map:contactTexture(),transparent:true,depthWrite:false,opacity:.18,toneMapped:false})
  const shadow=plane(solid,3,-.325,3,8.5,8.5,grounding)
  shadow.rotation.x=-Math.PI/2;shadow.name='DioramaGroundShadow';shadow.userData.ownedMaterial=true;shadow.receiveShadow=false
  return solid
}
