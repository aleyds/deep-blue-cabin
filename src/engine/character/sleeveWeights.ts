import { BufferAttribute, BufferGeometry, MathUtils, Object3D, SkinnedMesh } from 'three'

function armIsland(source:BufferGeometry){
  const position=source.getAttribute('position'),index=source.index!
  const representatives=new Map<string,number>(),welded=new Int32Array(position.count)
  const parent=new Int32Array(position.count).fill(-1), seed=[-1,-1],nearest=[Infinity,Infinity]
  function root(i:number):number{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),w=Math.abs(x)
    if(w<.14||w>.365||y<(w>.222?.382:.397)||y>.550||z<-.122){welded[i]=-1;continue}
    const key=[x,y,z].map(v=>Math.round(v*100000)).join(',')
    const id=representatives.get(key)??i
    if(id===i){representatives.set(key,id);parent[id]=id}
    welded[i]=id
    const side=Number(x>0),d=(w-(side?.313:.293))**2+(y-.436)**2+(z-.010)**2
    if(d<nearest[side]){nearest[side]=d;seed[side]=id}
  }
  for(let i=0;i<index.count;i+=3){
    const a=welded[index.getX(i)],b=welded[index.getX(i+1)],c=welded[index.getX(i+2)]
    if(a<0||b<0||c<0)continue
    const r=root(a);parent[root(b)]=r;parent[root(c)]=r
  }
  const sleeves=new Set(seed.filter(i=>i>=0).map(root))
  return welded.map(id=>id>=0&&sleeves.has(root(id))?1:0)
}

/** Scanned fingers and frills share a surface but the automatic rigger assigns some of it to hips/tail. */
function eatingGeometry(mesh:SkinnedMesh) {
  const source=mesh.geometry
  const pos=source.getAttribute('position'),indices=source.getAttribute('skinIndex'),weights=source.getAttribute('skinWeight')
  if(!pos||!indices||!weights)return null
  const joints=mesh.skeleton.bones.map(b=>b.name.replace(/[._]/g,''))
  const armIds=(side:string)=>['Chest','UpperArm'+side,'Forearm'+side,'Hand'+side].map(n=>joints.indexOf(n))
  const arms=[armIds('R'),armIds('L')]
  if(arms.some(chain=>chain.includes(-1)))return null
  const component=armIsland(source)
  const skinIndex=new Uint16Array(pos.count*4),skinWeight=new Float32Array(pos.count*4)
  for(let i=0;i<pos.count;i++){
    const x0=pos.getX(i),x=Math.abs(x0)
    const chain=arms[x0<0?0:1]
    const mix=component[i]*MathUtils.smoothstep(x,.140,.193)
    const origin=i*4
    if(mix<.0001){
      let total=0
      for(let k=0;k<4;k++){
        const id=indices.getComponent(i,k),w=weights.getComponent(i,k)
        skinIndex[origin+k]=id
        const orphan=!component[i]&&x>.163&&Math.abs(pos.getY(i)-.446)<.16 && chain.slice(1).includes(id)
        skinWeight[origin+k]=orphan?0:w;total+=skinWeight[origin+k]
      }
      if(total<.001){skinIndex[origin]=chain[0];skinWeight[origin]=1}
      else if(total<.9999)for(let k=0;k<4;k++)skinWeight[origin+k]/=total
      continue
    }
    const shoulder=MathUtils.smoothstep(x,.12,.205)
    const elbow=MathUtils.smoothstep(x,.187,.247)
    const hand=MathUtils.smoothstep(x,.255,.297)
    const assigned=[1-shoulder,shoulder*(1-elbow),elbow*(1-hand),hand]
    const influences=new Map<number,number>()
    for(let k=0;k<4;k++){
      const j=indices.getComponent(i,k)
      influences.set(j,(influences.get(j)??0)+weights.getComponent(i,k)*(1-mix))
      influences.set(chain[k],(influences.get(chain[k])??0)+assigned[k]*mix)
    }
    const kept=[...influences].sort((a,b)=>b[1]-a[1]).slice(0,4)
    const total=kept.reduce((q,e)=>q+e[1],0)
    kept.forEach(([joint,weight],k)=>{skinIndex[origin+k]=joint;skinWeight[origin+k]=weight/total})
  }
  // Preserve position, indices and UV precisely. Only these two attributes belong to the eating pose.
  const geometry=new BufferGeometry()
  for(const [key,attribute] of Object.entries(source.attributes))geometry.setAttribute(key,attribute)
  const indicesToDraw:number[]=[],faces=source.index!
  for(let i=0;i<faces.count;i+=3){
    const a=faces.getX(i),b=faces.getX(i+1),c=faces.getX(i+2)
    const sum=component[a]+component[b]+component[c]
    // Some triangles in the scan join cuff and skirt across empty space. Keep the attachment
    // at the actual shoulder, and free the original cuff surface along its moving lower edge.
    if(sum>0&&sum<3&&Math.min(Math.abs(pos.getX(a)),Math.abs(pos.getX(b)),Math.abs(pos.getX(c)))>.167)continue
    indicesToDraw.push(a,b,c)
  }
  geometry.setIndex(indicesToDraw)
  geometry.setAttribute('skinIndex',new BufferAttribute(skinIndex,4))
  geometry.setAttribute('skinWeight',new BufferAttribute(skinWeight,4))
  geometry.boundingBox=source.boundingBox?.clone()??null
  geometry.boundingSphere=source.boundingSphere?.clone()??null
  return geometry
}

export class SleeveWeights {
  private active=false
  private variants:{mesh:SkinnedMesh; original:BufferGeometry; eating:BufferGeometry}[]=[]
  constructor(root:Object3D){
    root.traverse(o=>{
      if(!(o instanceof SkinnedMesh)||o.geometry.getAttribute('position').count<2000)return
      const eating=eatingGeometry(o)
      if(eating)this.variants.push({mesh:o,original:o.geometry,eating})
    })
  }
  setActive(active:boolean){
    if(active===this.active)return
    this.active=active
    for(const pair of this.variants){
      if(active)pair.mesh.geometry=pair.eating
      else if(pair.mesh.geometry===pair.eating)pair.mesh.geometry=pair.original
    }
  }
  dispose(){this.setActive(false);for(const pair of this.variants)pair.eating.dispose()}
}
