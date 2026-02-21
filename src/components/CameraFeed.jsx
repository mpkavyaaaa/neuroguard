import React, { useRef, useState, useEffect, useImperativeHandle, forwardRef } from 'react'
import useCameraAI from '../hooks/useCameraAI'

const CameraFeed = forwardRef(function CameraFeed({ onMetrics, active, tiltAlertLevel }, ref) {
    const videoRef = useRef(null)
    const canvasRef = useRef(null)
    const [cameraError, setCameraError] = useState(null)
    const [cameraReady, setCameraReady] = useState(false)
    const streamRef = useRef(null)

    const { calibrateTilt } = useCameraAI({ videoRef, canvasRef, onMetrics, active })

    useImperativeHandle(ref, () => ({
        calibrate: calibrateTilt
    }))

    useEffect(() => {
        let mounted = true
        async function startCamera() {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
                    audio: false,
                })
                if (!mounted) { stream.getTracks().forEach(t => t.stop()); return }
                streamRef.current = stream
                if (videoRef.current) {
                    videoRef.current.srcObject = stream
                    videoRef.current.onloadedmetadata = () => {
                        videoRef.current.play()
                        setCameraReady(true)
                    }
                }
            } catch (err) {
                setCameraError(err.message || 'Camera access denied')
            }
        }
        startCamera()
        return () => {
            mounted = false
            streamRef.current?.getTracks().forEach(t => t.stop())
        }
    }, [])

    const getBorderStyle = () => {
        if (tiltAlertLevel === 'critical') return '2px solid var(--danger)'
        if (tiltAlertLevel === 'warning') return '2px solid var(--warning)'
        return '2px solid var(--border-gold)'
    }

    return (
        <div style={{
            position: 'relative',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            background: '#000',
            border: getBorderStyle(),
            boxShadow: tiltAlertLevel === 'critical'
                ? '0 0 30px rgba(224,82,82,0.3)'
                : tiltAlertLevel === 'warning'
                    ? '0 0 20px rgba(224,154,48,0.2)'
                    : 'var(--shadow-gold)',
            transition: 'border-color 0.3s, box-shadow 0.3s',
            aspectRatio: '16/9',
            width: '100%',
        }}>
            {/* Live badge */}
            <div style={{
                position: 'absolute', top: 12, left: 12, zIndex: 10,
                display: 'flex', alignItems: 'center', gap: 8,
                background: 'rgba(0,0,0,0.7)',
                backdropFilter: 'blur(8px)',
                padding: '5px 12px', borderRadius: 20,
                border: '1px solid var(--border-gold)',
                fontSize: '0.75rem', fontFamily: 'var(--font-display)',
                fontWeight: 600, color: 'var(--text-primary)',
            }}>
                <span className="live-dot"></span>
                {active ? 'LIVE ANALYSIS' : 'CAMERA READY'}
            </div>

            {/* Tilt warning overlay */}
            {tiltAlertLevel !== 'none' && (
                <div style={{
                    position: 'absolute', top: 12, right: 12, zIndex: 10,
                    background: tiltAlertLevel === 'critical' ? 'rgba(224,82,82,0.9)' : 'rgba(224,154,48,0.9)',
                    padding: '5px 14px', borderRadius: 20,
                    fontSize: '0.75rem', fontFamily: 'var(--font-display)',
                    fontWeight: 700, color: '#fff',
                    animation: tiltAlertLevel === 'critical' ? 'pulse-gold 0.8s infinite' : 'none',
                }}>
                    ⚠ TILT {tiltAlertLevel === 'critical' ? 'CRITICAL' : 'WARNING'}
                </div>
            )}

            {cameraError ? (
                <div style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    justifyContent: 'center', height: '100%', minHeight: 320,
                    color: 'var(--text-secondary)', gap: 12, padding: 24,
                }}>
                    <div style={{ fontSize: '3rem' }}>📷</div>
                    <p style={{ fontFamily: 'var(--font-display)', fontWeight: 600 }}>Camera Unavailable</p>
                    <p style={{ fontSize: '0.85rem', textAlign: 'center', color: 'var(--text-muted)' }}>{cameraError}</p>
                    <p style={{ fontSize: '0.8rem', color: 'var(--gold)', textAlign: 'center' }}>
                        Grant camera permission and reload the page
                    </p>
                </div>
            ) : (
                <>
                    {!cameraReady && (
                        <div style={{
                            position: 'absolute', inset: 0, display: 'flex',
                            alignItems: 'center', justifyContent: 'center',
                            background: '#000', zIndex: 5,
                        }}>
                            <div style={{ textAlign: 'center' }}>
                                <div className="spinner" style={{ marginBottom: 16 }}></div>
                                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Initializing camera...</p>
                            </div>
                        </div>
                    )}
                    <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{
                            width: '100%', height: '100%',
                            objectFit: 'cover', display: 'block',
                            transform: 'scaleX(-1)', // mirror
                        }}
                    />
                    <canvas
                        ref={canvasRef}
                        style={{
                            position: 'absolute', inset: 0,
                            width: '100%', height: '100%',
                            transform: 'scaleX(-1)', // mirror to match video
                            pointerEvents: 'none',
                        }}
                    />
                </>
            )}
        </div>
    )
})

export default CameraFeed
