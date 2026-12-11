import { UiSprite } from './UiSprite'
import {useState,type ReactNode} from 'react'
import {Clock3,Package,Plus,Sparkles,Timer} from 'lucide-react'
import {accessoryCatalog} from '../data/accessoryCatalog'
import {furnitureCatalog} from '../data/furnitureCatalog'
import {foodCatalog} from '../data/foodCatalog'
import * as store from '../bridge/gameStore'
import {FurnitureArt} from './build/FurnitureArt'
import {AccessoryArt} from './AccessoryArt'
import {FoodArt} from './FoodArt'

const layerName={floor:'地面',wall:'墙面',surface:'桌面'}
const slotName={hairpin:'发饰',eyewear:'眼镜',headwear:'头戴',neckwear:'颈饰'}

function ItemCard({name,art,detail,tone,disabled,action,accessible,children,price}:{name:string;art:ReactNode;detail:string;tone:string;disabled:boolean;action:()=>void;accessible:string;children:ReactNode;price?:number}){
  return <article className={'item-card tone-'+tone}><div className="art-well">{art}</div><h3>{name}</h3><small>{detail}</small>
    <button className="item-action" data-price={price} disabled={disabled} aria-label={accessible} onClick={action}>{children}</button></article>
}
export function InventoryPanel({v,shop}:{v:store.Snapshot;shop:boolean}){
  const [shopTab,setShopTab]=useState<store.BagTab>('food')
  const tab=shop?shopTab:v.bagTab??'food'
  const setTab=shop?setShopTab:store.setBagTab
  const g=v.game
  const furniture=Object.values(furnitureCatalog).filter(f=>!f.locked&&(shop||g.inventory[f.kind]))
  const accessories=Object.values(accessoryCatalog).filter(item=>shop||g.wardrobe?.owned.includes(item.id))
  const empty=tab==='furniture'&&!furniture.length?'家具':tab==='accessory'&&!accessories.length?'配饰':null
  return <><div className="panel-line"><div className="segmented"><button aria-pressed={tab==='food'} onClick={()=>setTab('food')}>海洋零食</button><button aria-pressed={tab==='furniture'} onClick={()=>setTab('furniture')}>家具</button><button aria-pressed={tab==='accessory'} onClick={()=>setTab('accessory')}>配饰</button></div>
    <span className="gold" title="金币"><UiSprite kind="coin"/>{Math.floor(g.coins)}</span></div>
    <div className="item-grid">{tab==='food'&&Object.values(foodCatalog).map(f=>{
      const count=g.foods[f.id]||0
      const name=(shop?'购买':'投喂')+f.name
      return <ItemCard key={f.id} name={f.name} art={<FoodArt id={f.id}/>} tone={f.id}
        detail={shop?'饱食 +'+f.hunger+' · 心情 +'+f.mood:'持有 '+count+' 份'} disabled={shop?g.coins<f.price:!count}
        price={shop?f.price:undefined} accessible={name} action={()=>{if(store.dispatch({type:shop?'buyFood':'feed',id:f.id})&&!shop)store.closePanel()}}>
        {shop?<><UiSprite kind="coin"/>{f.price}</>:<>投喂</>}</ItemCard>
    })}{tab==='furniture'&&furniture.map(f=><ItemCard key={f.kind} name={f.name} art={<FurnitureArt kind={f.kind}/>} tone={f.layer}
      detail={layerName[f.layer]+' · '+(shop?'舒适 +'+f.comfort:'持有 '+g.inventory[f.kind]+' 件')} disabled={shop&&g.coins<f.price}
      price={shop?f.price:undefined} accessible={(shop?'购买':'摆放')+f.name} action={()=>{if(shop)store.dispatch({type:'buyFurniture',kind:f.kind});else{store.openPanel('build');store.selectStock(f.kind)}}}>
      {shop?<><UiSprite kind="coin"/>{f.price}</>:<><Plus size={15}/>摆放</>}</ItemCard>)}
      {tab==='accessory'&&accessories.map(item=>{
        const owned=g.wardrobe?.owned.includes(item.id)??false
        const equipped=g.wardrobe?.equipped.includes(item.id)??false
        const label=shop?(owned?'已拥有':'购买'):(equipped?'卸下':'佩戴')
        return <ItemCard key={item.id} name={item.name} art={<AccessoryArt id={item.id}/>} tone={item.id}
          detail={slotName[item.slot]+(shop?'':equipped?' · 佩戴中':' · 未佩戴')} disabled={shop&&(owned||g.coins<item.price)}
          price={shop?item.price:undefined} accessible={label+item.name}
          action={()=>store.dispatch({type:shop?'buyAccessory':'toggleAccessory',id:item.id})}>
          {shop&&!owned?<><UiSprite kind="coin"/>{item.price}</>:label}
        </ItemCard>
      })}</div>
    {empty&&<div className="empty"><Package/><p>背包里还没有{empty}</p><button className="soft-btn" onClick={()=>store.openPanel('shop')}>逛逛商店</button></div>}</>
}
export function FocusPanel({v}:{v:store.Snapshot}){
  const [length,setLength]=useState<15|25|45>(25),active=v.game.focus
  const remaining=active?v.focusSeconds:length*60
  return <div className="focus-panel"><div className="focus-dial" style={{'--focus-progress':active?(1-remaining/(active.minutes*60))*360+'deg':'360deg'} as React.CSSProperties}>
    <Timer size={25}/><output>{String(Math.floor(remaining/60)).padStart(2,'0')}:{String(remaining%60).padStart(2,'0')}</output>
    <small>{active?'大肥鱼陪你专注':'番茄时钟'}</small></div>
    {!active?<><div className="segmented">{([15,25,45] as const).map(n=><button key={n} aria-pressed={length===n} onClick={()=>setLength(n)}>{n} 分钟</button>)}</div><button className="primary" onClick={()=>store.dispatch({type:'focus',minutes:length})}><Clock3 size={17}/>开始专注</button></>:<button className="soft-btn" onClick={()=>store.dispatch({type:'cancelFocus'})}>结束本次专注</button>}
    <p className="note"><Sparkles size={15}/>完成奖励 · {(active?.minutes??length)*5} 金币</p></div>
}
