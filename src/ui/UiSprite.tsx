export const uiSprites = {
  seal: '/assets/ui/sprites/seal_whale_complete.webp',
  greatSeal: '/assets/ui/sprites/seal_whale_great.webp',
  coin: '/assets/ui/sprites/icon_whale_coin.webp',
  heart: '/assets/ui/sprites/icon_bond_heart.webp',
  bow: '/assets/ui/sprites/badge_maid_bow.webp',
  whale: '/assets/ui/sprites/cursor_mini_whale.webp',
} as const

export function UiSprite({kind,className=''}: {kind:keyof typeof uiSprites;className?:string}) {
  return <img src={uiSprites[kind]} className={'ui-sprite ui-sprite-'+kind+' '+className} alt="" draggable={false} aria-hidden="true"/>
}
