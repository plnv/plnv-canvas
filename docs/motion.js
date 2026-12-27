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
 const cursor=document.createElement('div')
 cursor.style.cssText='position:fixed;pointer-events:none;z-index:5;width:25px;height:25px;transform:translate(-50%,-50%);border:2px solid currentColor;border-radius:50%;box-shadow:0 1px 5px #12283a80;transition:width .12s,height .12s,color .12s'
 cursor.hidden=true
 document.body.append(cursor)
 function release(){
   cursor.hidden=true
   b.style.boxShadow=''
   view.dispatchEvent(new CustomEvent('lakepalm',{detail:{x:0,y:0,closed:false,cancelled:true}}))
 }
 let generation=0,timer,hint,video,model
 function say(msg){note.textContent=msg;note.hidden=false;clearTimeout(hint);hint=setTimeout(()=>note.hidden=true,3700)}
 function label(){
 b.title=video?t('Выключить камеру','Stop camera'):t('Камера · подхватите парусник щипком. Видео остаётся на устройстве','Camera · pinch to pick up the boat. Video stays on device')
 b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(!!video))
 b.style.background=video?'#127567':'';b.style.color=video?'white':'inherit'
 }
 function stop(){
 release();generation++;clearInterval(timer);model?.close();model=null;b.style.boxShadow="";note.hidden=true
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
 say(t('Наведите кольцо на парус. Сведите большой и указательный пальцы, взмахните рукой и отпустите.','Aim at the sail. Pinch to lift, flick and release.'))
 let hits=0,x=.5,y=.5,last=-1,closed=false,seen=0
 timer=setInterval(()=>{
   if(performance.now()-seen>250&&hits){hits=0;closed=false;release()}
   if(v.readyState<2||v.currentTime===last)return
   last=v.currentTime
   let hand
   try{hand=detector.detectForVideo(v,performance.now()).landmarks[0]}
   catch{stop();say(t('Ошибка распознавания','Tracking error'));return}
   const pinch=measure(hand,v.videoWidth/v.videoHeight)
   if(!pinch)return
   seen=performance.now()
   if(++hits===1){x=pinch.x;y=pinch.y;return}
   x+=(pinch.x-x)*.65
   y+=(pinch.y-y)*.65
   const start=!closed&&pinch.gap<.36
   closed=start||(closed&&pinch.gap<.62)
   const detail={x,y,closed,start,state:'free'}
   view.dispatchEvent(new CustomEvent('lakepalm',{detail}))
   cursor.hidden=false
   const r=view.getBoundingClientRect()
   const color=detail.state==='held'?'#ffcb71':detail.state==='near'?'#68ffde':'#fff'
   const size=closed?13:detail.state==='near'?36:24
   Object.assign(cursor.style,{color,left:r.left+x*r.width+'px',top:r.top+y*r.height+'px',
     width:size+'px',height:size+'px',background:closed?color:'transparent'})
   b.style.boxShadow='0 0 0 2px '+color
   if(detail.state==='held')note.hidden=true
 },50)
 }catch{
   if(id!==generation)return
   const failed=!!v.srcObject
   stop()
   say(failed?t('Не удалось загрузить модель. Попробуйте ещё раз','Could not load tracking. Try again'):t('Нет доступа к камере','Camera unavailable'))
 }
 } 
 if(!document.hidden)b.click()
 else document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!video)b.click()},{once:true})
}
function measure(points,aspect){
 if(points?.length!==21)return null
 const distance=(i,j)=>Math.hypot((points[i].x-points[j].x)*aspect,points[i].y-points[j].y)
 const span=Math.max(distance(5,17),distance(0,9))
 if(span<.06)return null
 const gap=distance(4,8)/span
 const third=distance(4,12)/span<.47
 const center=k=>third?(points[4][k]+points[8][k]+points[12][k])/3:(points[4][k]+points[8][k])/2
 const map=n=>Math.min(1,Math.max(0,(n-.5)*1.32+.5))
 return {x:map(1-center('x')),y:map(center('y')),gap}
}
mount()
