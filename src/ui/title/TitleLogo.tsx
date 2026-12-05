import { useId } from 'react'

const e = 'M6 35C12 35 29 36 34 28C37 21 30 14 21 16C9 17 3 27 5 38C7 51 19 54 32 47'
const letters = [
  ['M8 7L8 56M6 8C23 2 43 6 48 25C53 45 36 59 8 56', 0, 0],
  [e, 53, 4], [e, 93, 6],
  ['M9 18Q7 42 9 65M9 28C12 19 21 15 28 18C41 23 38 38 32 45C26 52 16 54 9 49', 132, 4],
  ['M40 10C29 0 8 2 7 17C6 27 16 31 27 33C48 36 46 53 32 58C20 63 9 59 4 54', 178, -2],
  [e, 225, 3], [e, 265, 5],
  ['M10 2Q6 29 7 55M34 20L9 39M20 32L35 55', 305, 2],
] as const

export function TitleLogo() {
  const prefix = useId().replace(/[^a-z\d]/gi, '')
  const id = (s: string) => prefix + s
  const use = (s: string) => '#' + id(s)
  const fill = (s: string) => 'url(#' + id(s) + ')'
  return <svg className="title-logo" viewBox="0 0 425 196" role="img" aria-label="DeepSeek · Whale Maid's Life · 深蓝小屋">
    <defs>
      <linearGradient id={id('letters')} x2=".1" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#fffdf0"/><stop offset=".49" stopColor="#fcffff"/><stop offset="1" stopColor="#b8eeff"/>
      </linearGradient>
      <linearGradient id={id('water')} x2=".1" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#9fe5ff"/><stop offset=".53" stopColor="#60baf2"/><stop offset="1" stopColor="#3d88d2"/>
      </linearGradient>
      <linearGradient id={id('whale')} x2=".12" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#71cafa"/><stop offset=".53" stopColor="#448ddc"/><stop offset="1" stopColor="#336bb8"/>
      </linearGradient>
      <linearGradient id={id('flag')} x2="1" y2=".1" gradientUnits="objectBoundingBox">
        <stop stopColor="#416dad"/><stop offset=".5" stopColor="#315b99"/><stop offset="1" stopColor="#417fb9"/>
      </linearGradient>
      <g id={id('word')} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {letters.map(([d, x, y], i) => <path key={i} d={d} transform={'translate(' + x + ' ' + y + ')'}/>)}
      </g>
      <path id={id('foam')} d="M21 126C8 113 22 103 35 108C30 91 48 88 61 99C76 86 87 89 98 99C131 83 161 95 177 103C206 93 222 95 237 103C264 85 292 92 305 104C319 90 340 92 350 106C357 96 370 96 377 105C390 94 405 104 399 116C417 116 419 134 402 138C407 151 391 158 376 154C366 167 340 162 329 157C301 169 275 161 265 158C245 168 222 166 209 160C183 169 153 164 142 158C119 170 91 161 81 155C60 166 40 156 37 146C22 150 8 141 14 132Z"/>
      <path id={id('spark')} d="M0-8Q1-1 6 0Q1 1 0 8Q-1 1-6 0Q-1-1 0-8Z"/>
    </defs>
    <g className="title-foam">
      <use href={use('foam')} transform="translate(0 5)" fill="#397cbc" stroke="#73b4ed" strokeWidth="3"/>
      <use href={use('foam')} fill={fill('water')} stroke="#bddff9" strokeWidth="3"/>
      <path d="M17 124Q28 117 34 125Q30 110 41 109Q53 108 55 120Q70 114 78 124M351 123Q349 113 359 111Q368 110 373 117Q388 106 394 115" fill="none" stroke="#e6fbff" strokeWidth="5" strokeLinecap="round"/>
    </g>
    <g className="title-logo-whale" transform="translate(191 11)">
      <g className="title-whale-tail">
        <path d="M51 49C69 49 78 39 78 27C62 27 58 18 60 12C70 8 82 12 86 17C90 10 102 6 111 8C111 20 102 32 89 32C87 53 78 65 60 72Z" fill={fill('whale')} stroke="#e5f7ff" strokeWidth="3.8" strokeLinejoin="round"/>
      </g>
      <path d="M-42 67C-53 46-43 24-20 18C2 12 24 24 36 42C44 53 54 55 66 48C61 66 50 78 30 83C3 91-28 83-42 67Z" fill={fill('whale')} stroke="#e4f8ff" strokeWidth="3.8" strokeLinejoin="round"/>
      <path d="M-44 59C-31 64-21 64-8 62C4 59 18 65 28 73C38 78 48 74 55 70C38 87-5 92-31 75Q-42 69-44 59Z" fill="#e1f5ff"/>
      <path d="M6 55Q22 58 30 73Q13 77 5 65" fill="#539edd"/>
      <path d="M-32 37Q-24 26-8 26" fill="none" stroke="#a4e4ff" strokeWidth="3.1" strokeLinecap="round"/>
      <circle cx="-27" cy="47" r="3.9" fill="#264c88"/><circle cx="-28" cy="46" r="1.4" fill="white"/>
      <ellipse cx="-32" cy="54" rx="4.2" ry="1.7" fill="#e9bed5" opacity=".9"/>
      <path d="M-12 15Q-13 3-23 3Q-31 2-28 8Q-26 11-21 9Q-16 9-12 15ZM-10 14Q-7 4 1 4Q7 4 5 9Q4 12-1 10Q-7 10-10 14Z" fill="#b5eeff" stroke="#ecfbff" strokeWidth="1.4"/>
    </g>
    <g transform="translate(28 82) rotate(-1.6 167 30)">
      <use href={use('word')} transform="translate(0 5)" stroke="#3473bb" strokeWidth="29"/>
      <use href={use('word')} stroke="#e1f4ff" strokeWidth="28"/>
      <use href={use('word')} stroke="#416caa" strokeWidth="21.7"/>
      <use href={use('word')} stroke={fill('letters')} strokeWidth="10.8"/>
    </g>
    <g>
      <path d="M84 154L44 153L57 165L49 176L90 177ZM341 153L382 151L371 164L382 174L336 178Z" fill="#75b8e6" stroke="#a7dcf7" strokeWidth="2"/>
      <path d="M71 153Q209 165 352 150L347 177Q211 190 76 179Z" fill={fill('flag')} stroke="#a2d7f4" strokeWidth="2.6" strokeLinejoin="round"/>
      <text x="212" y="174.3" textAnchor="middle" fill="#fffbed" fontFamily="Nunito, Quicksand, Microsoft YaHei UI, sans-serif" fontSize="16" fontWeight="800">Whale Maid's Life · 深蓝小屋</text>
      <use href={use('spark')} fill="#ffda88" transform="translate(89 167) scale(.68)"/><use href={use('spark')} fill="#ffda88" transform="translate(333 166) scale(.68)"/>
    </g>
    <g className="title-logo-glints" fill="#e0f7ff" stroke="#fff6da" strokeWidth=".8">
      <use href={use('spark')} transform="translate(118 54) scale(.8)"/><use href={use('spark')} transform="translate(304 53) scale(.94)"/>
      <use href={use('spark')} transform="translate(394 89) scale(.53)"/><circle cx="69" cy="80" r="2.7"/>
    </g>
    <g fill="#a2dff7" stroke="#e5f8ff" strokeWidth="1.1">
      <path d="M93 74Q73 73 73 63Q74 54 83 60Q91 65 93 74ZM312 68Q321 52 332 55Q340 58 331 64Q325 67 312 68Z"/>
      <circle cx="67" cy="54" r="3.4"/><circle cx="340" cy="49" r="2.3"/>
    </g>
  </svg>
}
