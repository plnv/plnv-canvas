import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {Pinch} from '../public/pinch.mjs'

const source=readFileSync(new URL('../public/motion.js',import.meta.url),'utf8')
  .replace(/^import .*$/m,'')
  .replace("import('./detector.mjs?v=2')",'Promise.resolve({makeDetector:fakeDetector})')
  .replaceAll('import.meta.url',"'https://example.org/motion.js'")

for(const platform of ['Macintosh','iPhone'])test(platform+' Safari tracks even without video frame callbacks',async()=>{
  let frame,attached=false,stopped=false
  const samples=[.8,.29,.26,.7],events=[]
  const noop=()=>{}
  const video={currentTime:0,readyState:2,videoWidth:0,videoHeight:0,play:noop,
    setAttribute:noop,style:{},remove(){attached=false},
    requestVideoFrameCallback(){throw Error('no callbacks on this video')}}
  const track={stop(){stopped=true}}
  const button={setAttribute:noop,removeAttribute:noop,dataset:{}}
  const cursor={style:{},dataset:{},classList:{toggle:noop}}
  const view={dispatchEvent(e){events.push(e.detail)}}
  const els={'.transport .camera':button,'main .view':view,'.hand-note':{},'.hand-cursor':cursor}
  const document={documentElement:{},querySelector:k=>els[k],createElement:()=>video,
    addEventListener:noop,body:{append(){attached=true}}}
  vm.runInNewContext(source,{Pinch,document,window:{Worker:true,OffscreenCanvas:true,createImageBitmap:true},
    navigator:{userAgent:platform+' AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',
      mediaDevices:{getUserMedia:async()=>({getTracks:()=>[track],getVideoTracks:()=>[track]})}},
    CustomEvent:class{constructor(_,o){this.detail=o.detail}},MutationObserver:class{observe(){}},
    addEventListener:noop,setTimeout:noop,clearTimeout:noop,location:{search:'?preview'},URLSearchParams,
    innerWidth:800,innerHeight:600,performance:{now:()=>200-samples.length*40},
    requestAnimationFrame:cb=>{frame=cb},cancelAnimationFrame:noop,
    fakeDetector:async()=>({close:noop,detect:()=>({x:.5,y:.5,gap:samples.shift()})})})
  await button.onclick()
  assert.ok(attached&&video.playsInline&&video.muted)
  frame(40)
  assert.equal(events.length,0)
  video.videoWidth=640
  video.videoHeight=480
  for(const ms of [80,90,120,160,200])frame(ms)
  assert.deepEqual(events.map(e=>e.closed),[false,true,true,false])
  assert.equal(events.filter(e=>e.start).length,1)
  assert.equal(cursor.hidden,false)
  await button.onclick()
  assert.ok(stopped&&!attached&&cursor.hidden)
})
