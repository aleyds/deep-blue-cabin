import type { FurnitureKind } from '../../core/types'

const honey = '#d09b6d', light = '#f4c996', edge = '#98684f', leg = '#b57f58', blue = '#5188b7', foam = '#d1f0e9'

function Slab({x=19,y=15,w=37,d=15,h=4}:{x?:number;y?:number;w?:number;d?:number;h?:number}) {
  const a=x+w, b=y+6, c=a-d, e=b+10, f=x-d, g=y+10
  return <g stroke={edge} strokeWidth="1.15" strokeLinejoin="round"><path fill={light} d={`M${x} ${y} ${a} ${b} ${c} ${e} ${f} ${g}Z`}/><path fill={honey} d={`M${f} ${g} ${c} ${e}v${h}l${-w} -6Z`}/><path fill={leg} d={`M${c} ${e} ${a} ${b}v${h}l${-d} 10Z`}/></g>
}
function Desk({short=false}:{short?:boolean}) {
  return <g><g fill={leg} stroke={edge} strokeWidth="1.3"><path d={short?'M14 27l4 1v8l-4-1zm29 3 4-2v8l-4 2zm9-5 3-1v6l-3 1z':'M10 26l4 1v17l-4-1zm30 5 4-2v16l-4 2zm11-8 3-1v14l-3 2z'}/></g><Slab x={short?23:21} y={short?16:12} w={short?31:37} d={short?11:13}/>{!short&&<path d="m13 29 14 2v7l-14-2Zm6 4 4 .5" fill={honey} stroke={edge} strokeWidth="1.3"/>}</g>
}
function Whale({x=0,y=0,s=1}:{x?:number;y?:number;s?:number}) {
  return <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M9 24c1-9 10-14 20-10 5 2 7 5 10 5 4 0 6-2 8-5 1 5 0 8-4 9 3 0 6 1 7 3-5 3-9 2-12-1-4 8-14 10-21 7-5-1-9-4-8-8Z" fill={blue} stroke="#3d688c" strokeWidth="1.3"/><path d="M13 26c7 6 17 6 23 0-4 7-17 10-23 0Z" fill={foam}/><circle cx="16" cy="22" r="1.3" fill="#2d4764"/><path d="m23 13-2-4m3 3 2-5" stroke="#aee5eb" strokeWidth="2.1" strokeLinecap="round"/></g>
}
function Art({kind}:{kind:FurnitureKind}) {
  switch(kind) {
    case 'whale_bed':return <><path d="M10 25V14q0-4 4-4l14 2q2 1 2 4v10" fill={honey} stroke={edge} strokeWidth="1.4"/><Slab x={22} y={17} w={36} d={15} h={7}/><path d="m12 23 11-6 31 5-13 9-29-5Z" fill="#fff0d8"/><path d="m22 26 14-8 21 4-14 9v4l-21-4Z" fill={blue}/><path d="m25 27 16 3 13-7" fill="none" stroke={foam} strokeWidth="1.4"/><path d="m12 20 8-5 8 2-8 5Z" fill="#fff9e6" stroke="#c3ae93"/><path d="m10 32 4 1v5l-4-1Zm29 4 4-1v6l-4 1Z" fill={leg}/></>
    case 'oak_desk':return <Desk/>
    case 'tea_table':return <Desk short/>
    case 'cloud_chair':return <><path d="M18 24V12q0-3 3-3l18 3v13m-23 4 3 1v9l-3-1Zm21 3 3-2v9l-3 2Zm10-8 3-1v9l-3 1Z" fill={honey} stroke={edge} strokeWidth="1.5"/><Slab x={25} y={19} w={26} d={12} h={3}/><path d="M15 25q-1-3 3-4 1-4 6-3 4-4 8-1 5-1 8 3 5-1 6 3 0 3-4 4l-6 3-16-2q-4 0-5-3Z" fill="#a9d7e0" stroke="#75a9bc"/></>
    case 'oak_nightstand':case 'wardrobe':return <g transform={kind==='wardrobe'?'translate(9 -2) scale(.88 1.10)':'translate(12 8) scale(.78)'}><path d="m12 13 12-7 26 5-12 8Z" fill={light} stroke={edge}/><path d="m12 13 26 6v25l-26-5Z" fill={honey} stroke={edge}/><path d="m38 19 12-8v24l-12 9Z" fill={leg} stroke={edge}/>{kind==='wardrobe'?<><path d="m25 17 .2 24" stroke={edge}/><path d="m20 26 .1 4m8-3 .1 4" stroke="#f9d78c" strokeWidth="2.4"/></>:<><path d="m15 17 20 4v8l-20-4Z" fill={light} stroke={edge}/><circle cx="25" cy="23" r="1.5" fill={edge}/><path d="m15 29 19 3v6l-19-3Z" fill="#8e684e"/></>}</g>
    case 'amber_lamp':return <><ellipse cx="32" cy="39" rx="10" ry="3" fill={honey} stroke={edge}/><path d="M32 22v15" stroke={edge} strokeWidth="3"/><path d="M25 11q6-3 12 0l7 15q-10 6-25 0Z" fill="#ffcd7f" stroke="#aa7e59" strokeWidth="1.3"/><path d="m28 12-5 13m11-13 4 13m-7-13v14" stroke="#e4aa68"/><path d="M39 28v5" stroke={edge}/><circle cx="39" cy="34" r="1.3" fill={blue}/></>
    case 'computer':return <><path d="M12 10 49 14v22l-37-4Z" fill="#3d5367" stroke="#33465b" strokeWidth="1.5"/><path d="m15 13 31 3v16l-31-3Z" fill="#78b9cf"/><Whale x={16} y={13} s={.48}/><path d="m29 33 6 1v4l7 2-18-1 6-2Z" fill="#536777"/><path d="m14 35 15 2-5 4-14-2Z" fill="#788e9a"/></>
    case 'plant':return <><path d="M32 30V17" stroke="#649378" strokeWidth="2.8"/><path d="M30 28C15 27 14 17 15 14c11 0 19 7 15 14Zm3-3c1-14 9-17 17-17 0 9-5 17-17 17Z" fill="#78b3a0" stroke="#518a77"/><path d="M31 22c-6-5-6-11-2-17 8 4 9 11 2 17Z" fill="#abce98"/><path d="m21 28 23-1-4 13q-7 4-15-1Z" fill="#eaad8a" stroke="#bb816e"/><ellipse cx="32" cy="28" ry="3.2" rx="12" fill="#f9c7a0"/></>
    case 'whale_toy':return <Whale x={1} y={2} s={1.16}/>
    case 'whale_rug':return <><ellipse cx="32" cy="26" rx="26" ry="12" fill="#7aa3b8" stroke="#4c7794" strokeWidth="1.5"/><ellipse cx="32" cy="26" rx="22" ry="9" fill="#a9cdd6" stroke="#e3ead7" strokeWidth="1.3"/><Whale x={16} y={12} s={.61}/></>
    case 'snack_tray':return <><ellipse cx="32" cy="32" rx="24" ry="7" fill={honey} stroke={edge}/><ellipse cx="30" cy="29" rx="17" ry="5" fill="#f2dab5"/><path d="M20 18h15v7q-1 6-7 6t-8-6Z" fill="#a7d3d2" stroke="#648f95"/><path d="M35 19q9-2 5 5l-5 1" fill="none" stroke="#7ea7a7" strokeWidth="2"/><path d="M39 31q2-8 9-3l1 4Z" fill="#d39278"/></>
    case 'shelf':return <><Slab x={19} y={24} w={38} d={10} h={4}/><path d="m19 23 1-12 5 1-1 12zm7 1 1-15 6 1-1 15z" fill="#7aa1b0" stroke="#526f88"/><path d="m34 24-3-12 4-1 4 14z" fill="#cf997c"/><path d="m42 24 1-7h8l-2 8z" fill="#a9c9aa"/></>
    case 'window':return <g stroke="#ab8a71" strokeWidth="2"><path d="m15 9 37 3v27l-37-4Z" fill="#a4d5eb"/><path d="m33 11 0 26M16 22l35 3"/><path d="m14 7 6 1-2 15-5 6Zm38 4-6-1 1 16 6 5Z" stroke="#698fb2" fill="#a5bfd8"/></g>
    default:return <><path d={kind==='tapestry'?'M17 6h30v29l-15 7-15-7Z':'M17 7h31v34H17Z'} fill={kind==='poster_ocean'?'#b8d9d1':'#7899ac'} stroke={edge} strokeWidth="2"/>{kind==='poster_ocean'?<path d="M20 27q7-9 14-4t11-5v15H20Z" fill="#4c8b9f"/>:<Whale x={17} y={11} s={.61}/>}<path d="M15 7h35" stroke={light} strokeWidth="3" strokeLinecap="round"/></>
  }
}

export function FurnitureArt({kind}:{kind:FurnitureKind}) {
  return <svg className="build-art" viewBox="0 0 64 48" aria-hidden="true" focusable="false"><ellipse cx="32" cy="41" rx="22" ry="3.3" fill="#315377" opacity=".13"/><Art kind={kind}/></svg>
}
