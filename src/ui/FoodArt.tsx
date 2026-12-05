import type {FoodId} from '../core/types'

function FishSnack({x,y,turn}:{x:number;y:number;turn:number}) {
  return <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeLinejoin="round">
    <path d="M-20 0-28-5-27 5-20 2Q-6 12 15 2L22-1Q9-12-4-9Z" fill="#eab46c" stroke="#966244" strokeWidth="1.6"/>
    <path d="M-18 1Q2 5 16 0M-7-5l-3 5m9-6-3 6m8-4-2 5" fill="none" stroke="#aa7041" strokeWidth="1.4"/>
    <circle cx="13" cy="-3.2" r="1.5" fill="#694b4c"/></g>
}
export function FoodArt({id}:{id:FoodId}){
  return <svg viewBox="0 0 96 66" aria-hidden="true" className="food-art"><ellipse cx="48" cy="57" rx="31" ry="4" fill="#213961" opacity=".16"/>
    {id==='dried_fish'?<><ellipse cx="48" cy="48" rx="36" ry="9" fill="#b7d9dc" stroke="#5b96a7" strokeWidth="1.8"/><ellipse cx="48" cy="46" rx="31" ry="6" fill="#e2edf0"/>
      <FishSnack x={44} y={41} turn={-19}/><FishSnack x={55} y={39} turn={11}/><path d="M70 34q-3-10 5-13 1 8-5 13m0-1q3-9 10-7-4 6-10 7" fill="#87ad75"/></>:
    id==='whale_cake'?<><ellipse cx="48" cy="53" rx="32" ry="5" fill="#dbdef5" stroke="#a4a9ca"/><path d="m22 40 35-15 18 13-2 13-35 5-16-8Z" fill="#ac8bad" stroke="#806a92" strokeWidth="1.5"/>
      <path d="m22 40 16 8 35-9 .1 4-35 9-16-9Z" fill="#ffdcce"/><path d="M22 39q1-12 13-14l17 3 4-7 4 6 6-3-1 8 8 6-36 9Z" fill="#aac7e6" stroke="#7487bd" strokeWidth="1.5"/>
      <path d="M30 27q5-7 13-4 1-8 5-7 1 5-1 9" fill="#9a80bc"/><circle cx="34" cy="32.5" r="1.5" fill="#3c507a"/><path d="M35 36q2 2 4 0" fill="none" stroke="#657ca9"/></>:
    id==='soda'?<><path d="M38 14h17v9q-1 4 5 10l3 15q1 8-14 8-15 0-15-7l2-14c0-7 7-10 6-14Z" fill="#bfe8e5" stroke="#70aab1" strokeWidth="2"/><path d="M37 37q8 3 22-1l3 15q-5 5-17 4-10-1-10-4Z" fill="#78c5db"/>
      <path d="M37 13q8-3 20-1v6q-10 2-20 0Z" fill="#f2c27e" stroke="#bb976d"/><path d="m50 34 2.7 6.1 6.3.3-5 4.1 1.4 6.2-5.4-3.4-5.2 3.4 1.5-6.4-4.8-4 6.3-.2Z" fill="#fff4c6"/><path d="m42 25-4 8m1 7-1 5" stroke="#fff" opacity=".85" strokeLinecap="round" strokeWidth="2.5"/>
      <g fill="#f8faf0"><circle cx="51" cy="29" r="2"/><circle cx="59" cy="24" r="1.5"/><circle cx="61" cy="18" r="2"/></g></>:
      <><ellipse cx="48" cy="53" rx="33" ry="6" fill="#aec5d6" stroke="#859db6"/><path d="M62 30q16-9 16 1t-16 12" fill="none" stroke="#e8c9a8" strokeWidth="6"/><path d="M24 25h42l-3 20q-2 9-18 9-16 0-18-9Z" fill="#c0d9dd" stroke="#789aa7" strokeWidth="1.5"/>
      <ellipse cx="45" cy="25" rx="21" ry="6.5" fill="#fff1d8" stroke="#b29e8e"/><ellipse cx="45" cy="25" rx="18" ry="4.6" fill="#986750"/><path d="m34 23 6-4 6 3-3 5-6 1zm14 3 6-4 5 2-3 4Z" fill="#fff2de"/>
      <path d="M36 15q-5-5 1-10m11 9q6-5 2-10" stroke="#fff7dc" fill="none" strokeWidth="2" strokeLinecap="round"/><path d="M38 36q6-6 9 0 4-5 7-2-2 7-9 9Z" fill="#f0a9ad"/></>}
  </svg>
}
