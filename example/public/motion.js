function mount(){
 const mic=document.querySelector('.transport .mic'),view=document.querySelector('main .view')
 if(!mic||!view)return setTimeout(mount,200)
 const b=document.createElement('button'),note=document.createElement('output')
 const t=(ru,en)=>document.documentElement.lang==='en'?en:ru
 b.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 6h4l2-3h6l2 3h4q2 0 2 2v10q0 2-2 2H3q-2 0-2-2V8q0-2 2-2Z"/><circle cx="12" cy="13" r="4"/></svg>'
 b.style.cssText='display:grid;place-items:center;min-width:36px;width:40px;height:40px;align-self:center;border-radius:50%;cursor:pointer;color:inherit'
 note.style.cssText='position:fixed;top:32%;left:50%;transform:translateX(-50%);width:max-content;max-width:85vw;text-align:center;padding:10px 16px;border-radius:20px;background:#102338e8;color:white;font:14px/1.4 system-ui;pointer-events:none;z-index:10'
 note.hidden=true
 mic.after(b);document.body.append(note)
 let generation=0,timer,hint,video
 function say(msg){note.textContent=msg;note.hidden=false;clearTimeout(hint);hint=setTimeout(()=>note.hidden=true,3700)}
 function label(){
 b.title=video?t('Выключить камеру','Stop camera'):t('Камера · управляйте водой движением руки. Видео остаётся на устройстве','Camera · wave to stir the lake. Video stays on device')
 b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(!!video))
 b.style.background=video?'#127567':'';b.style.color=video?'white':'inherit'
 }
 function stop(){
 generation++;clearInterval(timer);note.hidden=true
 video?.srcObject?.getTracks().forEach(track=>track.stop())
 if(video)video.srcObject=null
 video=null;label()
 }
 label();new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
 addEventListener('pagehide',stop);document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
 b.onclick=async()=>{
 if(video)return stop()
 const id=++generation,v=video=document.createElement('video')
 v.muted=true;v.playsInline=true;label()
 try{
 const stream=await navigator.mediaDevices.getUserMedia({video:{width:320,height:240,facingMode:'user'},audio:false})
 if(id!==generation)return stream.getTracks().forEach(track=>track.stop())
 v.srcObject=stream;stream.getVideoTracks()[0].onended=()=>{if(id===generation)stop()}
 await v.play();if(id!==generation)return
 say(t('Проведите рукой перед камерой · видео остаётся на устройстве','Wave to stir the lake · video stays on device'))
 const c=document.createElement('canvas'),w=c.width=64,h=c.height=48,ctx=c.getContext('2d',{willReadFrequently:true})
 let prev,x=.5,y=.5,last=0
 timer=setInterval(()=>{
 if(v.readyState<2)return
 ctx.drawImage(v,0,0,w,h)
 const frame=ctx.getImageData(0,0,w,h).data,old=prev;prev=frame
 if(!old)return
 let n=0,sx=0,sy=0
 for(let i=0;i<w*h;i++){
 const j=4*i+1
 if(Math.abs(frame[j]-old[j])>29){n++;sx+=i%w;sy+=Math.floor(i/w)}
 }
 if(n<15||n>w*h*.48)return
 x=.55*x+.45*(1-sx/n/w);y=.55*y+.45*sy/n/h
 const r=view.getBoundingClientRect(),now=performance.now(),tap=now-last>370
 if(tap)last=now
 view.dispatchEvent(new PointerEvent(tap?'pointerdown':'pointermove',{clientX:r.left+x*r.width,clientY:r.top+(.66+.24*y)*r.height}))
 },70)
 }catch{if(id===generation){stop();say(t('Камера недоступна. Проведите по воде курсором или пальцем','Camera unavailable. Try touching the water instead.'))}}
 }
}
mount()
