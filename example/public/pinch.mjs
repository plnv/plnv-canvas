// Distances are relative to the palm, not the camera resolution or distance.
// Only anticipate an intentional closing movement. A stationary open hand
// cannot start a pinch in the hysteresis band.
function gapIn(points, span, depth) {
  function distance(i,j) {
    const a=points[i], b=points[j]
    return Math.hypot((a.x-b.x)*span, a.y-b.y, depth ? a.z-b.z : 0)
  }
  const palm=Math.max(distance(5,17),distance(0,9))
  return {palm,gap:distance(4,8)/palm,third:distance(4,12)/palm}
}

export function measure(points,world,aspect) {
  if(points?.length!==21)return null
  const screen=gapIn(points,aspect,false)
  if(screen.palm<.055||!Number.isFinite(screen.gap))return null
  // A side view can project separated fingertips onto the same pixel.
  const spatial=world?.length===21 ? gapIn(world,1,true).gap : 0
  const gap=Math.max(screen.gap, Number.isFinite(spatial) ? spatial*.77 : 0)
  const weight=Math.max(0,Math.min(1,(.47-screen.third)/.22))
  const center=k=>(points[4][k]+points[8][k]+weight*points[12][k])/(2+weight)
  const map=n=>Math.min(1,Math.max(0,(n-.5)*1.32+.5))
  // Mirror the camera and keep the hand anchored to the filtered cursor.
  // Palm units preserve proportions across video and display aspect ratios.
  const cx=center('x'),cy=center('y')
  const hand=points.map(p=>[(cx-p.x)*aspect/screen.palm,(p.y-cy)/screen.palm])
  return {x:map(1-cx),y:map(cy),gap,hand}
}

export class Pinch {
  previous=null
  suspect=false
  closed=false
  update(sample,at) {
    const last=this.previous
    const dt=last ? at-last.at : Infinity
    const fresh=dt>0&&dt<=175
    const distance=fresh ? Math.hypot(sample.x-last.x,sample.y-last.y) : 0
    // Require confirmation before teleporting the entire hand in one frame.
    if(!this.suspect && fresh && distance>Math.max(.30,dt*.006)){
      this.suspect=true
      return null
    }
    this.suspect=false
    const closing=fresh && dt<=115 && (last.gap-sample.gap)>Math.max(.035,.001*dt)
    const opening=fresh && (sample.gap-last.gap)>Math.max(.075,.002*dt)
    const start=!this.closed && sample.gap<=(closing ? .405 : .36)
    this.closed=start || (this.closed && sample.gap<(opening ? .375 : .445))
    let {x,y,hand}=sample
    if(fresh){
      // Time-based smoothing with a faster response during intentional travel.
      // Pinching changes the gesture immediately, never the position filter.
      const speed=distance/Math.max(12,dt)
      const alpha=Math.min(1,1-Math.exp(-dt/86)+speed*385)
      x=last.x+(x-last.x)*alpha
      y=last.y+(y-last.y)*alpha
      if(hand && last.hand){
        hand=hand.map(([u,v],i)=>{
          const [a,b]=last.hand[i]
          const delta=Math.hypot(u-a,v-b)
          const finger=i===4||i===8
          const k=Math.min(1,1-Math.exp(-dt/(finger?52:85))+delta*1.6)
          return [a+(u-a)*k,b+(v-b)*k]
        })
      }
    }
    this.previous={x,y,at,gap:sample.gap,hand}
    return {x,y,hand,closed:this.closed,start,state:'free'}
  }
}
