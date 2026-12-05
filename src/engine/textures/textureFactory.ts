import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Phase } from '../../core/types'

type Brush = CanvasRenderingContext2D
const cache = new Map<string, CanvasTexture>()
const TAU = Math.PI * 2

function noise(seed: number) {
  let n = seed
  return () => { n = (1664525 * n + 1013904223) >>> 0; return n / 4294967296 }
}

function paint(id: string, width: number, height: number, draw: (g: Brush) => void) {
  const known = cache.get(id)
  if (known) return known
  const paper = document.createElement('canvas')
  paper.width = width; paper.height = height
  const g = paper.getContext('2d')!
  draw(g)
  const texture = new CanvasTexture(paper)
  texture.name = id; texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4
  cache.set(id, texture)
  return texture
}

export function disposePaints() {
  for (const t of cache.values()) t.dispose()
  cache.clear()
}

function path(g: Brush, d: string, fill: string, stroke?: string, width = 1) {
  const p = new Path2D(d)
  g.fillStyle = fill; g.fill(p)
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(p) }
}

function dot(g: Brush, x: number, y: number, r: number, c: string) {
  g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = c; g.fill()
}

function star(g: Brush, x: number, y: number, r: number, c: string) {
  g.save(); g.translate(x,y); g.scale(r,r)
  path(g,'M0 -1 Q.11 -.15 .68 0 Q.10 .09 0 1 Q-.13 .12 -.68 0 Q-.12 -.12 0 -1',c)
  g.restore()
}

function thread(g: Brush, w: number, h: number, alpha=.055) {
  g.save(); g.lineWidth = .6
  g.strokeStyle='rgba(255,249,225,'+alpha+')'; g.beginPath()
  for(let j=0;j<h;j+=3){g.moveTo(0,j); g.lineTo(w,j+.4)}
  g.stroke(); g.strokeStyle='rgba(35,45,71,'+alpha+')'; g.beginPath()
  for(let i=0;i<w;i+=3){g.moveTo(i,0); g.lineTo(i+1,h)}
  g.stroke(); g.restore()
}

export function whale(g: Brush,x:number,y:number,k:number,top:string,belly:string) {
  g.save(); g.translate(x,y); g.scale(k,k)
  path(g,'M-96 4 C-93 -37 -52 -55 -10 -50 C18 -47 42 -33 61 -25 C71 -24 81 -28 87 -41 C85 -53 90 -66 103 -67 C100 -54 106 -46 110 -43 C121 -49 134 -47 140 -41 C126 -41 123 -26 111 -22 C103 -19 98 -21 94 -22 C81 -10 77 6 54 23 C14 51 -45 53 -81 31 C-91 25 -96 17 -96 4Z',top)
  path(g,'M-94 14 C-62 28 -43 33 -10 28 C24 25 38 14 63 1 C44 34 6 46 -24 46 C-60 46 -86 32 -94 14Z',belly)
  path(g,'M10 17 Q27 36 9 43 Q28 47 38 19Z',top)
  dot(g,-61,1,4, '#273654'); dot(g,-62,.1,1.1,'#fff5da')
  g.strokeStyle=belly; g.globalAlpha=.57; g.lineWidth=2; g.lineCap='round'
  g.beginPath(); g.moveTo(-34,-34); g.quadraticCurveTo(-18,-40,-1,-36); g.stroke()
  g.restore()
}

export function woodTexture(tone: 'honey'|'light'|'dark' = 'honey', seed=0) {
  return paint('oak-'+tone+seed,512,256,g=>{
    const palette={honey:['#d0a076','#bd895f','#f0cc9b'], light:['#e6bc8d','#ca976e','#f8dbac'],dark:['#a66e55','#855742','#c68f68']}[tone]
    const rand=noise(seed+902)
    const grad=g.createLinearGradient(0,0,0,256)
    grad.addColorStop(0,palette[0]); grad.addColorStop(.55,palette[2]); grad.addColorStop(1,palette[0])
    g.fillStyle=grad; g.fillRect(0,0,512,256)
    for(let i=0;i<65;i++){
      const h=rand()*256, phase=rand()*TAU
      g.strokeStyle=i%4?palette[1]:palette[2]; g.globalAlpha=.10+rand()*.28; g.lineWidth=.4+rand()*1.5
      g.beginPath()
      for(let x=-4;x<=516;x+=4){const yy=h+2.2*Math.sin(x/61+phase)+3.5*Math.sin(x/112-phase)+3.6*Math.exp(-Math.pow((x-300)/53,2))*Math.sin(h/14); if(x<0)g.moveTo(x,yy);else g.lineTo(x,yy)}
      g.stroke()
    }
    g.globalAlpha=.22; g.strokeStyle=palette[1]
    for(let i=0;i<3;i++){g.beginPath();g.ellipse(156+seed*12,152,24-i*7,3.4-i*.8,-.05,0,TAU);g.stroke()}
    g.globalAlpha=1
  })
}

export function contactTexture() {
  return paint('ambient-contact',128,128,g=>{
    const a=g.createRadialGradient(64,64,0,64,64,64)
    a.addColorStop(0,'rgba(81,54,70,.85)');a.addColorStop(.34,'rgba(85,64,69,.65)')
    a.addColorStop(.72,'rgba(82,61,76,.19)');a.addColorStop(1,'rgba(74,63,73,0)')
    g.fillStyle=a;g.fillRect(0,0,128,128)
  })
}

export function fabricTexture() {
  return paint('sea-linen',256,256,g=>{
    g.fillStyle='#fffefa';g.fillRect(0,0,256,256);thread(g,256,256,.11)
  })
}

export function rugTexture() {
  return paint('ocean-rug',768,768,g=>{
    const cx=384,cy=384
    g.save();g.beginPath();g.arc(cx,cy,379,0,TAU);g.clip()
    g.fillStyle='#d7e4dc';g.fillRect(0,0,768,768)
    for(const [r,color,w] of [[368,'#395d81',10],[357,'#9dbec9',5],[346,'#fdf0cc',4]] as const){g.beginPath();g.arc(cx,cy,r,0,TAU);g.strokeStyle=color;g.lineWidth=w;g.stroke()}
    g.save();g.beginPath();g.arc(cx,cy,339,0,TAU);g.clip()
    const ocean=g.createLinearGradient(0,40,580,640);ocean.addColorStop(0,'#bdedef');ocean.addColorStop(.55,'#97c2d5');ocean.addColorStop(1,'#82a7c7')
    g.fillStyle=ocean;g.fillRect(0,0,768,768)
    path(g,'M-30 450 Q65 365 144 388 Q217 401 201 451 Q171 415 125 451 Q190 443 225 478 Q268 524 344 503 Q296 561 186 553 Q98 537 23 577Z','#f3ecda')
    path(g,'M-12 516 Q80 450 143 475 Q177 487 193 503 Q140 485 103 525 Q166 513 208 548 Q254 584 334 549 Q302 603 208 606 Q95 570 -10 636Z','#4f83a6')
    path(g,'M0 604 Q130 538 217 605 Q278 650 366 599 Q408 571 462 585 Q399 592 360 638 Q284 727 158 664 Q76 630 -5 705Z','#345579')
    path(g,'M475 678 Q535 615 596 640 Q642 655 667 632 Q647 676 603 676 Q554 659 518 692Z','#faf1d2')
    whale(g,407,344,1.75,'#395983','#eff1db')
    g.save();g.translate(215,208);g.rotate(-.16);whale(g,0,0,.50,'#eef1df','#c0d9d9');g.restore()
    const rand=noise(178);for(let i=0;i<62;i++){const x=rand()*768,y=rand()*768;if(y<281||y>466){if(i%6===0)star(g,x,y,6+rand()*5,'#f7eac0');else dot(g,x,y,1+rand()*2.8,'#e7eaca')}}
    g.restore()
    for(let i=0;i<152;i++){const a=i/152*TAU;g.strokeStyle=i%2?'#f6e7c5':'#759caa';g.lineWidth=2.5;g.beginPath();g.moveTo(cx+372*Math.cos(a),cy+372*Math.sin(a));g.lineTo(cx+378*Math.cos(a+.01),cy+378*Math.sin(a+.01));g.stroke()}
    thread(g,768,768,.11);g.restore()
  })
}

export function printTexture(kind:'poster_ocean'|'poster_whale'|'tapestry') {
  return paint(kind,384,560,g=>{
    const dark=kind==='tapestry', coast=kind==='poster_ocean'
    const top=dark?'#253f6a':coast?'#78aebb':'#ecd3a5',bottom=dark?'#547a9a':coast?'#dce1c8':'#f5dfbb'
    const grad=g.createLinearGradient(0,0,0,560);grad.addColorStop(0,top);grad.addColorStop(1,bottom);g.fillStyle=grad;g.fillRect(0,0,384,560)
    const ink=dark?'#e6d2a1':coast?'#244f70':'#a4634d'
    g.strokeStyle=ink;g.lineWidth=2;g.strokeRect(14,14,356,532);g.lineWidth=1;g.strokeRect(20,20,344,520)
    if(coast){
      dot(g,267,134,58,'#f6d99c')
      path(g,'M19 289 Q99 226 141 249 Q206 291 273 239 Q316 213 365 221 L365 540H19Z','#467d94')
      path(g,'M18 356 Q94 294 179 323 Q249 346 284 319 Q330 285 365 292V539H18Z','#2c607c')
      path(g,'M17 412 Q109 368 166 384 Q255 418 365 347V539H17Z','#a5d1cf')
      whale(g,167,324,.95,'#f2e6c7','#aac9cc')
      for(const [x,y] of [[63,112],[97,106],[132,153]]){g.beginPath();g.arc(x,y,8,Math.PI,TAU);g.arc(x+16,y,8,Math.PI,TAU);g.strokeStyle='#e9e4c9';g.lineWidth=2;g.stroke()}
    } else {
      if(!dark){dot(g,191,243,139,'#7795a3');dot(g,244,136,35,'#f6dfa7')}
      const rand=noise(dark?812:91)
      for(let i=0;i<48;i++){const x=30+rand()*324,y=24+rand()*437;if(i%5===0)star(g,x,y,5+rand()*10,dark?'#f2d598':'#eae1ba');else dot(g,x,y,1.4+rand()*1.5,dark?'#c6c7aa':'#efe4c2')}
      whale(g,177,264,1.1,dark?'#d0e2db':'#324e70',dark?'#94b7c2':'#e9dfc4')
      if(dark){g.strokeStyle='#b5c2b8';g.lineWidth=1.4;g.beginPath();g.moveTo(65,126);g.lineTo(107,97);g.lineTo(149,116);g.lineTo(171,82);g.stroke();for(const [x,y] of [[65,126],[107,97],[149,116],[171,82]])star(g,x,y,5,'#f1d69f')}
      const wave=dark?'#91b5bf':'#557a8a'
      for(let j=0;j<3;j++){g.strokeStyle=wave;g.lineWidth=2;g.beginPath();for(let x=29;x<356;x+=3){const y=382+j*10+Math.sin(x/22+j*.55)*4; if(x===29)g.moveTo(x,y);else g.lineTo(x,y)}g.stroke()}
    }
    g.fillStyle=dark?'#e6d5aa':coast?'#1e4b65':'#4e686c';g.textAlign='center'
    g.font='bold 18px Georgia';g.fillText(dark?'C E T U S':coast?'T H E   S E A':'B L U E   W H A L E',192,485)
    g.font='10px Georgia';g.fillText(dark?'NORTH  SKY   ·   01':coast?'COASTAL FIELD NOTES':'BALAENOPTERA MUSCULUS',192,505)
    thread(g,384,560,dark?.10:.055)
  })
}

export function skyTexture(phase: Phase) {
  const colors={day:['#74b4dc','#bce4e9','#f2dfac','#91b4bb','#79a1b0'],dusk:['#7476ad','#dfa2a4','#ffcf91','#a994b1','#968ca8'],night:['#182e55','#365783','#8293a8','#53688d','#354e73']}[phase]
  return paint('bay-'+phase,768,448,g=>{
    const linear=g.createLinearGradient(0,0,0,448);linear.addColorStop(0,colors[0]);linear.addColorStop(.63,colors[1]);linear.addColorStop(1,colors[2]);g.fillStyle=linear;g.fillRect(0,0,768,448)
    if(phase==='night'){
      const rand=noise(734);for(let i=0;i<100;i++){const x=rand()*768,y=rand()*315;if(i%13===0)star(g,x,y,3+rand()*3,'#fff2bd');else dot(g,x,y,.7+rand()*1.2,'#e7e6d1')}
      dot(g,557,100,29,'#f9e9bb');dot(g,566,91,27,colors[0])
    }else{
      dot(g,phase==='day'?565:475,phase==='day'?98:251,phase==='day'?36:45,'#fff2cb')
      for(const [x,y,s] of [[-20,115,1.1],[178,74,.62],[346,148,.70],[555,58,.70]]){
        g.save();g.translate(x,y);g.scale(s,s);path(g,'M0 18 Q10 7 30 8 Q39 -13 63 -8 Q87 -4 91 7 Q111 0 125 12 Q147 4 166 18 Q121 28 5 22Z',phase==='day'?'#e1eef0':'#f5d7c2');g.restore()
      }
    }
    path(g,'M0 335 Q82 274 140 303 Q197 279 247 315 Q307 263 381 294 Q456 227 525 286 Q608 250 674 281 Q720 249 768 273V448H0Z',colors[3])
    path(g,'M0 345 Q104 322 189 338 Q305 298 377 340 Q462 326 516 348 Q604 276 677 298 Q718 286 768 306V448H0Z',colors[4])
    g.fillStyle=phase==='night'?'#506c8c':phase==='day'?'#a3cbd0':'#c4a2ac';g.fillRect(0,352,768,96)
    const rand=noise(127);for(let i=0;i<78;i++){const x=rand()*768,y=354+rand()*85;g.fillStyle=phase==='night'?'rgba(173,194,206,.33)':'rgba(249,234,210,.59)';g.fillRect(x,y,5+rand()*45,.7+rand()*1.5)}
    path(g,'M535 354 Q552 334 584 333 Q629 318 651 337 L669 352Z',phase==='day'?'#617d81':'#536378')
    path(g,'M583 330 L590 280 L601 280 L609 331Z','#dfd0b6')
    path(g,'M589 294 L603 294 L604.5 304 L587 304Z','#ae7767')
    path(g,'M586 280 L595 269 L605 280Z','#506179')
    dot(g,596,282,2.6,phase==='night'?'#ffe4a7':'#758894')
  })
}

export function terminalTexture(active:boolean) {
  return paint(active?'marine-code':'marine-sleep',512,300,g=>{
    const grad=g.createLinearGradient(0,0,512,300);grad.addColorStop(0,active?'#205372':'#243e58');grad.addColorStop(1,active?'#477b94':'#52778b');g.fillStyle=grad;g.fillRect(0,0,512,300)
    g.fillStyle='#24485e';g.fillRect(0,0,512,26)
    for(let i=0;i<3;i++)dot(g,16+i*10,13,3,['#edbf93','#e5d098','#a9d0b9'][i])
    g.fillStyle='#c5d7d9';g.font='11px monospace';g.fillText('DEEP BLUE  /  WORKSPACE',57,17)
    if(active){
      g.fillStyle='#24455f';g.fillRect(20,45,276,233)
      for(let i=0;i<12;i++){const y=59+i*17,x=44+((i*7)%3)*10;g.fillStyle='#7292a0';g.fillRect(29,y,4,3);g.fillStyle=['#b8dfcd','#e8ba9e','#e1c791','#98cfdb'][i%4];g.fillRect(x,y,30+(i*29)%128,4);g.fillStyle='#7ea5b1';g.fillRect(x+40+(i*29)%128,y,16,4)}
      whale(g,393,150,.56,'#aed6de','#e9e5ce')
    }else{whale(g,246,151,1.0,'#9ad0d9','#e0e5d8');for(let j=0;j<5;j++)star(g,65+j*88,85+(j%2)*110,4,'#d0dcc4')}
  })
}
