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
 let generation=0,timer,hint,video,model
 function say(msg){note.textContent=msg;note.hidden=false;clearTimeout(hint);hint=setTimeout(()=>note.hidden=true,3700)}
 function label(){
 b.title=video?t('Выключить камеру','Stop camera'):t('Камера · ведите парусник открытой ладонью. Видео остаётся на устройстве','Camera · steer with an open palm. Video stays on device')
 b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(!!video))
 b.style.background=video?'#127567':'';b.style.color=video?'white':'inherit'
 }
 function stop(){
 generation++;clearInterval(timer);model?.close();model=null;b.style.boxShadow="";note.hidden=true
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
 const stream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480,facingMode:'user'},audio:false})
 if(id!==generation)return stream.getTracks().forEach(track=>track.stop())
 v.srcObject=stream
 stream.getVideoTracks()[0].onended=()=>{if(id===generation)stop()}
 await v.play()
 if(id!==generation)return
 say(t('Загружаю распознавание ладони…','Loading hand tracking…'))
 const {FilesetResolver,HandLandmarker}=await import('./vision/vision_bundle.mjs')
 const files=await FilesetResolver.forVisionTasks(new URL('./vision/wasm',import.meta.url).href)
 if(id!==generation)return
 const detector=await HandLandmarker.createFromOptions(files,{
   baseOptions:{modelAssetPath:new URL('./vision/hand.task',import.meta.url).href},
   runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.75,
   minHandPresenceConfidence:.8,minTrackingConfidence:.65
 })
 if(id!==generation){detector.close();return}
 model=detector
 say(t('Покажите раскрытую ладонь и ведите её влево или вправо','Show an open palm and move left or right'))
 let hits=0,x=.5,y=.5,last=-1
 timer=setInterval(()=>{
   if(v.readyState<2||v.currentTime===last)return
   last=v.currentTime
   let hand
   try{hand=detector.detectForVideo(v,performance.now()).landmarks[0]}
   catch{stop();say(t('Ошибка распознавания','Tracking error'));return}
   const palm=openPalm(hand)
   if(!palm){hits=0;b.style.boxShadow='';return}
   if(++hits<3)return
   b.style.boxShadow='0 0 0 3px #79efd5'
   if(hits===3){x=palm.x;y=palm.y;note.hidden=true}
   if(Math.abs(x-palm.x)>.012)x+=(palm.x-x)*.42
   if(Math.abs(y-palm.y)>.018)y+=(palm.y-y)*.42
   view.dispatchEvent(new CustomEvent('lakepalm',{detail:{x,y:.68+.22*y}}))
 },65)
 }catch{
   if(id!==generation)return
   const failed=!!v.srcObject
   stop()
   say(failed?t('Не удалось загрузить модель. Попробуйте ещё раз','Could not load tracking. Try again'):t('Нет доступа к камере','Camera unavailable'))
 }
 }
}
function openPalm(points){
 if(points?.length!==21)return null
 const distance=(i,j)=>Math.hypot(points[i].x-points[j].x,points[i].y-points[j].y)
 if(distance(5,17)<.055)return null
 const extended=[8,12,16,20].filter(i=>distance(i,0)>1.15*distance(i-2,0)&&distance(i,i-3)>.86*(distance(i,i-1)+distance(i-1,i-2)+distance(i-2,i-3)))
 if(extended.length<3)return null
 const center=k=>[0,5,9,13,17].reduce((n,i)=>n+points[i][k],0)/5
 return {x:Math.min(1,Math.max(0,1-center('x'))),y:Math.min(1,Math.max(0,center('y')))}
}
mount()
