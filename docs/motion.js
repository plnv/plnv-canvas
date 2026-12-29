import {Pinch} from './pinch.mjs?v=3'

function mount(){
  const button=document.querySelector('.transport .camera')
  const view=document.querySelector('main .view')
  if(!view)return setTimeout(mount,100)
  if(!button)return
  const note=document.querySelector('.hand-note')
  const cursor=document.querySelector('.hand-cursor')
  const drawHand=handOverlay(cursor)
  const text=(ru,en)=>document.documentElement.lang==='en'?en:ru
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  // WebKit can expose frame callbacks and OffscreenCanvas even when a
  // detached camera video never presents frames. Keep playback inline.
  const webkit=ios||(/AppleWebKit/.test(navigator.userAgent)&&!/Chrome|Chromium|Edg\//.test(navigator.userAgent))
  let session,noticeTimer
  function notify(message,ms=3500){
    clearTimeout(noticeTimer)
    note.textContent=message
    if(ms)noticeTimer=setTimeout(()=>note.textContent='',ms)
  }
  function label(){
    const message=session?text('Выключить камеру','Stop camera'):text('Включить управление рукой','Enable hand tracking')
    button.title=message
    button.setAttribute('aria-label',message)
    button.setAttribute('aria-pressed',String(!!session))
  }
  function release(){
    cursor.hidden=true
    delete button.dataset.tracking
    view.dispatchEvent(new CustomEvent('lakepalm',{detail:{x:0,y:0,closed:false,cancelled:true}}))
  }
  function stop(){
    session?.close()
    session=null
    release()
    notify('',0)
    button.removeAttribute('aria-busy')
    label()
  }
  label()
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
  addEventListener('pagehide',stop)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})

  async function start(){
    if(session)return stop()
    const video=document.createElement('video')
    video.playsInline=true
    video.muted=true
    video.setAttribute('playsinline','')
    if(webkit){
      video.autoplay=true
      video.setAttribute('aria-hidden','true')
      video.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'
      document.body.append(video)
    }
    let worker,detector,frameId,lossTimer,timeout,usingFallback=false,pending=false
    let lastFrame=-1,lastSeen=-1,gesture=new Pinch()
    let freshFrame=false
    const videoFrames=!webkit&&typeof video.requestVideoFrameCallback==='function'
    const current={
      close(){
        clearTimeout(lossTimer)
        clearTimeout(timeout)
        if(videoFrames)video.cancelVideoFrameCallback(frameId)
        else cancelAnimationFrame(frameId)
        worker?.terminate()
        detector?.close()
        video.srcObject?.getTracks().forEach(track=>track.stop())
        video.srcObject=null
        video.remove()
      }
    }
    session=current
    button.setAttribute('aria-busy','true')
    label()
    function fail(){
      if(session!==current)return
      const camera=!!video.srcObject
      stop()
      notify(camera?text('Не удалось включить жесты','Hand tracking failed'):text('Камера недоступна. Потяни парус вручную','Camera unavailable. Drag the sail instead'))
    }
    function showHand(){
      notify(text('Отведи руку от камеры, чтобы ладонь и пальцы были видны целиком.','Show your whole hand, including your fingertips. Move back from the camera.'),0)
    }
    function lose(){
      lastSeen=-1
      gesture=new Pinch()
      release()
      showHand()
    }
    function result(sample,at){
      pending=false
      // If the camera advanced during inference, take its latest frame now
      // rather than waiting one more video interval or storing bitmaps.
      if(freshFrame && worker)capture()
      if(worker&&performance.now()-at>180)return
      if(!sample){
        if(lastSeen>=0&&at-lastSeen>105)lose()
        return
      }
      clearTimeout(lossTimer)
      if(lastSeen>=0&&at-lastSeen>175)lose()
      lastSeen=at
      lossTimer=setTimeout(lose,185)
      const detail=gesture.update(sample,at)
      view.dispatchEvent(new CustomEvent('lakepalm',{detail}))
      if(detail.state==='inactive'){cursor.hidden=true;return}
      drawHand(sample.hand,detail.closed)
      cursor.hidden=false
      const state=detail.state
      if(button.dataset.tracking!==state){
        cursor.dataset.state=button.dataset.tracking=state
        if(state==='held')notify('',0)
        else if(state==='near')notify(detail.closed ? text('Разожми пальцы','Open your fingers') : text('Сведи большой и указательный пальцы','Pinch your thumb and index finger'),3500)
        else notify(text('Двигай рукой, чтобы навести кольцо на парус','Move your hand to aim the ring at the sail'),4500)
      }
      cursor.style.transform='translate3d('+detail.x*innerWidth+'px,'+detail.y*innerHeight+'px,0)'
      cursor.classList.toggle('pinched',detail.closed)
    }
    function schedule(){
      frameId=videoFrames?video.requestVideoFrameCallback(frame):requestAnimationFrame(frame)
    }
    function frame(now,meta){
      if(session!==current)return
      schedule()
      const mediaTime=meta?.mediaTime??video.currentTime
      // Drop intermediate frames, never enqueue a backlog of camera images.
      if(!webkit&&mediaTime===lastFrame)return
      if(webkit&&now-lastFrame<33)return
      lastFrame=webkit?now:mediaTime
      freshFrame=true
      if(!pending)capture()
    }
    async function capture(){
      freshFrame=false
      if(video.readyState<2||!video.videoWidth||!video.videoHeight||document.querySelector('dialog[open], main.still'))return
      const at=performance.now()
      pending=true
      if(worker){
        const thread=worker
        let image
        try{
          image=await createImageBitmap(video)
          if(session!==current||worker!==thread){image.close();return}
          thread.postMessage({frame:image,at},[image])
        }catch{
          image?.close()
          if(session===current&&worker===thread)fallback()
        }
      }else if(detector){
        try{result(detector.detect(video,at),at)}
        catch{fail()}
      }else pending=false
    }
    let started=false
    function ready(){
      clearTimeout(timeout)
      button.removeAttribute('aria-busy')
      showHand()
      pending=false
      if(!started){started=true;schedule()}
    }
    async function fallback(){
      if(session!==current||usingFallback)return
      usingFallback=true
      worker?.terminate()
      worker=null
      clearTimeout(timeout)
      try {
        const {makeDetector}=await import('./detector.mjs?v=3')
        if(session!==current)return
        const local=await makeDetector()
        if(session!==current){local.close();return}
        detector=local
        ready()
      } catch {fail()}
    }
    try{
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:640},height:{ideal:480},facingMode:'user',frameRate:{ideal:webkit?30:60,max:60}},audio:false
      })
      if(session!==current){stream.getTracks().forEach(track=>track.stop());return}
      video.srcObject=stream
      stream.getVideoTracks()[0].onended=()=>{if(session===current)stop()}
      await video.play()
      if(session!==current)return
      notify(text('Включаю жесты…','Starting hand tracking…'),0)
      if(webkit||!window.Worker||!window.OffscreenCanvas||!window.createImageBitmap)return fallback()
      try{
        const thread=worker=new Worker(new URL('./hand-worker.js?v=3',import.meta.url))
        timeout=setTimeout(fallback,17000)
        thread.onerror=fallback
        thread.onmessage=({data})=>{
          if(session!==current||worker!==thread)return
          if(data.error)return fallback()
          if(data.ready)ready()
          else result(data.sample,data.at)
        }
      }catch{fallback()}
    }catch{fail()}
  }
  button.onclick=start
  if(!new URLSearchParams(location.search).has('preview')){
    if(!document.hidden)start()
    else document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!session)start()},{once:true})
  }
}
mount()

// A child of the cursor follows its transform and hides on tracking loss.
function handOverlay(cursor){
  const paths=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]
  let canvas,ctx
  return (hand,closed)=>{
    if(!hand)return
    if(!canvas){
      canvas=document.createElement('canvas')
      canvas.style.cssText='position:absolute;left:0;top:0;transform:translate(-50%,-50%);z-index:-1;pointer-events:none'
      cursor.append(canvas)
      ctx=canvas.getContext('2d')
    }
    const palm=Math.max(35,Math.min(76,Math.min(innerWidth,innerHeight)*.105))
    const size=Math.ceil(palm*6)
    const pixels=Math.round(size*Math.min(devicePixelRatio,2))
    if(canvas.width!==pixels||canvas.style.width!==size+'px'){
      canvas.width=canvas.height=pixels
      canvas.style.width=canvas.style.height=size+'px'
    }
    const ratio=pixels/size
    ctx.setTransform(ratio,0,0,ratio,pixels/2,pixels/2)
    ctx.clearRect(-size/2,-size/2,size,size)
    ctx.lineCap=ctx.lineJoin='round'
    const points=hand.map(([x,y])=>[x*palm,y*palm])
    const ink='#082333aa',accent=closed?'#ffd47c':'#66ffdf'
    function stroke(color,width){
      ctx.strokeStyle=color
      ctx.lineWidth=width
      ctx.stroke()
    }
    function dot(i,r,color){
      ctx.beginPath()
      ctx.arc(...points[i],r,0,2*Math.PI)
      ctx.fillStyle=color
      ctx.fill()
      stroke(ink,1.5)
    }
    ctx.beginPath()
    for(const [first,...rest] of paths){
      ctx.moveTo(...points[first])
      for(const i of rest)ctx.lineTo(...points[i])
    }
    stroke(ink,3.5)
    stroke('#ffffffbb',1.5)
    for(let i=0;i<21;i++){
      if(i!==4&&i!==8)dot(i,i%4===0?3.5:2.3,'#ffffffdf')
    }
    ctx.beginPath()
    ctx.moveTo(...points[4])
    ctx.lineTo(...points[8])
    ctx.setLineDash(closed?[]:[3,5])
    stroke(ink,closed?7:4)
    stroke(accent,closed?4:2)
    ctx.setLineDash([])
    dot(4,6,accent)
    dot(8,6,accent)
  }
}
