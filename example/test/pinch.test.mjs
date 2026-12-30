import {test} from 'node:test'
import assert from 'node:assert/strict'
import {measure, Pinch} from '../public/pinch.mjs'

const sample=(gap,x=.5)=>({gap,x,y:.5})

test('grabs in the first frame and releases without spreading fingers wide',()=>{
  const pinch=new Pinch()
  assert.equal(pinch.update(sample(.22),0).start,true)
  assert.equal(pinch.update(sample(.29),24).start,false)
  assert.equal(pinch.update(sample(.39),55).closed,false)
})
test('anticipates closing, rejects a resting open hand and jitter',()=>{
  const pinch=new Pinch()
  assert.equal(pinch.update(sample(.4),0).closed,false)
  pinch.update(sample(.64),30)
  assert.equal(pinch.update(sample(.395),62).start,true)
  assert.equal(pinch.update(sample(.414),95).closed,true)
  assert.equal(pinch.update(sample(.45),128).closed,false)
  assert.equal(pinch.update(sample(.42),162).closed,false)
})
test('stationary jitter is filtered, fast movement follows the latest sample',()=>{
  const pinch=new Pinch()
  pinch.update(sample(.1),0)
  assert.ok(pinch.update(sample(.1,.502),18).x<.501)
  assert.equal(pinch.update(sample(.1,.75),40).x,.75)
})
test('a stale sample cannot anticipate a pinch',()=>{
  const pinch=new Pinch()
  pinch.update(sample(.81),0)
  assert.equal(pinch.update(sample(.40),300).closed,false)
})
test('normalizes by palm size and rejects fingers far apart in depth',()=>{
  const points=Array.from({length:21},()=>({x:.5,y:.5,z:0}))
  points[9].y=.7
  points[4].x=.517
  points[8].x=.483
  const p=measure(points,undefined,4/3)
  assert.ok(p.gap>.22&&p.gap<.23)
  assert.equal(p.x,.5)
  assert.equal(p.hand.length,21)
  assert.ok(p.hand[4][0]<0&&p.hand[8][0]>0)
  assert.ok(Math.abs(p.hand[8][0]-p.hand[4][0]-p.gap)<1e-6)
  assert.equal(p.hand[9][1],1)
  points[8].z=.18
  assert.ok(measure(points,points,4/3).gap>.5)
  points[9].y=.52
  assert.equal(measure(points,undefined,4/3),null)
  assert.equal(measure(undefined,undefined,4/3),null)
})

test('pinching preserves position filtering and smooths finger landmarks',()=>{
  const pinch=new Pinch()
  const frame=(x,gap,u)=>({x,y:.5,gap,hand:Array.from({length:21},()=>[u,0])})
  pinch.update(frame(.5,.7,0),0)
  const next=pinch.update(frame(.505,.27,.04),33)
  assert.ok(next.start && next.closed)
  assert.ok(next.x>.5 && next.x<.503)
  assert.ok(next.hand[8][0]>0 && next.hand[8][0]<.04)
})
test('one bad detection cannot teleport the cursor or drop the sail',()=>{
  const pinch=new Pinch()
  pinch.update(sample(.2,.3),0)
  assert.equal(pinch.update(sample(.8,.92),33),null)
  const next=pinch.update(sample(.22,.31),66)
  assert.ok(next.closed && !next.start && next.x<.32)
  assert.equal(pinch.update(sample(.2,.9),99),null)
  assert.equal(pinch.update(sample(.2,.91),132).x,.91)
})
