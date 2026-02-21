/**
 * MediaPipe Tasks Vision – Hand & Pose Landmarker initialization
 * Uses CDN-hosted WASM for zero-config deployment
 */
import { HandLandmarker, PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'

let handLandmarker = null
let poseLandmarker = null
let initialized = false
let initPromise = null

export async function initMediaPipe() {
    if (initialized) return { handLandmarker, poseLandmarker }
    if (initPromise) return initPromise

    initPromise = (async () => {
        const vision = await FilesetResolver.forVisionTasks(
            'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        )

        const [hl, pl] = await Promise.all([
            HandLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
                    delegate: 'GPU',
                },
                runningMode: 'VIDEO',
                numHands: 1,
            }),
            PoseLandmarker.createFromOptions(vision, {
                baseOptions: {
                    modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
                    delegate: 'GPU',
                },
                runningMode: 'VIDEO',
                numPoses: 1,
            }),
        ])

        handLandmarker = hl
        poseLandmarker = pl
        initialized = true
        return { handLandmarker, poseLandmarker }
    })()

    return initPromise
}

export function getHandLandmarker() { return handLandmarker }
export function getPoseLandmarker() { return poseLandmarker }
