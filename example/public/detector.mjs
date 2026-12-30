import { FilesetResolver, HandLandmarker } from './vision/vision_bundle.mjs'
import { measure } from './pinch.mjs?v=4'

export async function makeDetector(delegate='CPU') {
  const vision=path=>new URL('./vision/'+path,import.meta.url).href
  const files=await FilesetResolver.forVisionTasks(vision('wasm'))
  const tracker=await HandLandmarker.createFromOptions(files,{
    baseOptions:{delegate,modelAssetPath:vision('hand.task')},
    runningMode:'VIDEO', numHands:1,
    minHandDetectionConfidence:.68,minHandPresenceConfidence:.65,minTrackingConfidence:.55
  })
  return {
    close:()=>tracker.close(),
    detect(frame,at) {
      const result=tracker.detectForVideo(frame,at)
      return measure(result.landmarks[0],result.worldLandmarks[0],
        (frame.videoWidth||frame.width)/(frame.videoHeight||frame.height))
    }
  }
}
