import {Pinch} from './pinch.mjs?v=2'

function mount(){
  const button=document.querySelector('.transport .camera')
  const view=document.querySelector('main .view')
  if(!view)return setTimeout(mount,100)
  if(!button)return
  const note=document.querySelector('.hand-note')
  const cursor=document.querySelector('.hand-cursor')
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
        const {makeDetector}=await import('./detector.mjs?v=2')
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
        const thread=worker=new Worker(new URL('./hand-worker.js?v=2',import.meta.url))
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
