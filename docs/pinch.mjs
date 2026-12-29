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
  closed=false
  update(sample,at) {
    const last=this.previous
    const dt=last ? at-last.at : Infinity
    const fresh=dt>0&&dt<=115
    const closing=fresh && (last.gap-sample.gap)>Math.max(.035,.001*dt)
    const opening=fresh && (sample.gap-last.gap)>Math.max(.075,.002*dt)
    const start=!this.closed && sample.gap<=(closing ? .405 : .36)
    this.closed=start || (this.closed && sample.gap<(opening ? .375 : .445))
    let {x,y}=sample
    if(fresh){
      // Dampen tiny movements, but follow a flick or a pinch immediately.
      const distance=Math.hypot(x-last.x,y-last.y)
      const alpha=start ? 1 : Math.min(1,1-Math.exp(-dt/36)+distance*19)
      x=last.x+(x-last.x)*alpha
      y=last.y+(y-last.y)*alpha
    }
    this.previous={x,y,at,gap:sample.gap}
    return {x,y,closed:this.closed,start,state:'free'}
  }
}
