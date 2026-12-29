// The bundled MediaPipe WASM loader calls importScripts in a classic worker.
;(async()=>{
  try {
    const {makeDetector}=await import('./detector.mjs?v=3')
    let detector
    try { detector=await makeDetector('GPU') }
    catch { detector=await makeDetector('CPU') }
    self.onmessage=({data:{frame,at}})=>{
      try { postMessage({at,sample:detector.detect(frame,at)}) }
      catch { postMessage({error:true}) }
      finally { frame.close() }
    }
    postMessage({ready:true})
  } catch { postMessage({error:true}) }
})()
