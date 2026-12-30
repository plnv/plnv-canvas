import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {Pinch} from '../public/pinch.mjs'

const source=readFileSync(new URL('../public/motion.js',import.meta.url),'utf8')
  .replace(/^import .*$/m,'')
  .replace("import('./detector.mjs?v=4')",'Promise.resolve({makeDetector:fakeDetector})')
  .replaceAll('import.meta.url',"'https://example.org/motion.js'")

for(const platform of ['Macintosh','iPhone'])test(platform+' Safari tracks even without video frame callbacks',async()=>{
  let now=0,frame,attached=false,stopped=false
  const samples=[.8,.29,.26,.7],events=[]
  const noop=()=>{}
  const video={currentTime:0,readyState:2,videoWidth:0,videoHeight:0,play:noop,
    setAttribute:noop,style:{},remove(){attached=false},
    requestVideoFrameCallback(){throw Error('no callbacks on this video')}}
  const track={stop(){stopped=true}}
  const button={setAttribute:noop,removeAttribute:noop,dataset:{}}
  const tips=[],lines=[]
  const ctx=new Proxy({
    setLineDash(dash){if(dash.length)lines.push([...dash])},
    fill(){if(this.fillStyle!=='#ffffffdf')tips.push(this.fillStyle)}
  },{get:(obj,k)=>obj[k]??noop})
  const overlay={style:{},getContext:()=>ctx}
  const cursor={append(el){assert.equal(el,overlay)},style:{},dataset:{},classList:{toggle:noop}}
  const view={dispatchEvent(e){
    e.detail.state=['free','near','held','free'][events.length]
    events.push(e.detail)
  }}
  const els={'.transport .camera':button,'main .view':view,'.hand-note':{},'.hand-cursor':cursor}
  const document={documentElement:{},querySelector:k=>els[k],createElement:tag=>tag==='canvas'?overlay:video,
    addEventListener:noop,body:{append(){attached=true}}}
  vm.runInNewContext(source,{Pinch,document,window:{Worker:true,OffscreenCanvas:true,createImageBitmap:true},
    navigator:{userAgent:platform+' AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      mediaDevices:{getUserMedia:async()=>({getTracks:()=>[track],getVideoTracks:()=>[track]})}},
    CustomEvent:class{constructor(_,o){this.detail=o.detail}},MutationObserver:class{observe(){}},
    addEventListener:noop,setTimeout:noop,clearTimeout:noop,location:{search:'?preview'},URLSearchParams,
    devicePixelRatio:2,innerWidth:800,innerHeight:600,performance:{now:()=>now},
    requestAnimationFrame:cb=>{frame=cb},cancelAnimationFrame:noop,
    fakeDetector:async()=>({close:noop,detect:()=>({x:.5,y:.5,gap:samples.shift(),hand:Array(21).fill([0,0])})})})
  await button.onclick()
  const hint=els['.hand-note'].textContent
  assert.ok(attached&&video.playsInline&&video.muted)
  frame(now=40)
  assert.equal(events.length,0)
  video.videoWidth=640
  video.videoHeight=480
  for(const ms of [80,90,120,160,200]){
    frame(now=ms)
    assert.equal(els['.hand-note'].textContent,hint)
  }
  assert.ok(parseInt(cursor.style.transitionDuration)>0)
  assert.deepEqual(events.map(e=>e.closed),[false,true,true,false])
  assert.equal(events.filter(e=>e.start).length,1)
  assert.equal(cursor.hidden,false)
  assert.deepEqual(lines,[[3,5],[3,5]])
  assert.deepEqual(tips,events.flatMap(e=>Array(2).fill(e.closed?'#ffd47c':'#66ffdf')))
  await button.onclick()
  assert.ok(stopped&&!attached&&cursor.hidden)
})
