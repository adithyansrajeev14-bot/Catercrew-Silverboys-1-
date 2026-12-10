import { useState, useRef, useEffect, useCallback } from 'react'
import {
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Upload,
  SwitchCamera,
  Sparkles,
  X,
} from 'lucide-react'
import { compressImage } from '../lib/imageCompression'

/**
 * LiveSelfieCapture Component
 * Captures a live selfie via browser camera with face guide oval.
 * Compresses the image on client (max 600px, <80 KB, WebP/JPEG) and creates 160px thumbnail.
 * Includes fallback to standard file upload if camera is denied or unavailable.
 */
export default function LiveSelfieCapture({
  onPhotoCaptured,
  onPhotoCleared,
  initialPreview = null,
  disabled = false,
}) {
  const [cameraActive, setCameraActive] = useState(false)
  const [facingMode, setFacingMode] = useState('user')
  const [cameraError, setCameraError] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [capturedPreview, setCapturedPreview] = useState(initialPreview)
  const [photoInfo, setPhotoInfo] = useState(null)

  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const fileInputRef = useRef(null)

  // Stop camera tracks cleanly
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
  }, [])

  // Clean up stream on unmount
  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  // Start Camera
  const startCamera = async (mode = facingMode) => {
    setCameraError('')
    setIsProcessing(true)

    // Stop existing stream first
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('Camera is not supported on this device/browser. Please upload a photo instead.')
      }

      const constraints = {
        video: {
          facingMode: mode,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      }

      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }

      setCameraActive(true)
    } catch (err) {
      console.warn('Camera access error:', err)
      let msg = 'Camera access was denied or is unavailable. Please allow camera permissions in your browser or choose a photo from your device.'
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        msg = 'Camera permission was denied. Please grant camera access in your browser settings or upload a photo below.'
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        msg = 'No camera found on this device. Please upload a photo instead.'
      }
      setCameraError(msg)
      setCameraActive(false)
    } finally {
      setIsProcessing(false)
    }
  }

  // Toggle front / back camera
  const toggleFacingMode = () => {
    const nextMode = facingMode === 'user' ? 'environment' : 'user'
    setFacingMode(nextMode)
    if (cameraActive) {
      startCamera(nextMode)
    }
  }

  // Capture Live Frame
  const captureFrame = async () => {
    if (!videoRef.current) return

    setIsProcessing(true)
    setCameraError('')

    try {
      const video = videoRef.current
      const vWidth = video.videoWidth || 640
      const vHeight = video.videoHeight || 480

      const canvas = canvasRef.current || document.createElement('canvas')
      canvas.width = vWidth
      canvas.height = vHeight
      const ctx = canvas.getContext('2d')

      if (!ctx) throw new Error('Could not initialize canvas context')

      // Draw the video frame
      ctx.drawImage(video, 0, 0, vWidth, vHeight)

      // Stop camera now that frame is captured
      stopCamera()

      // Convert canvas to Blob
      const blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.9)
      })

      if (!blob) throw new Error('Failed to create image blob from camera')

      // Create a File from Blob
      const selfieFile = new File([blob], `selfie_${Date.now()}.jpg`, {
        type: 'image/jpeg',
        lastModified: Date.now(),
      })

      // Client-side compression & thumbnail generation (<80 KB, max 600px, 160px thumb)
      const compressed = await compressImage(selfieFile)

      setCapturedPreview(compressed.previewUrl)
      setPhotoInfo({
        sizeKb: Math.round(compressed.compressedSize / 1024),
        format: compressed.format.toUpperCase(),
        width: compressed.width,
        height: compressed.height,
        isLive: true,
      })

      if (onPhotoCaptured) {
        onPhotoCaptured({
          file: compressed.file,
          thumbBlob: compressed.thumbBlob,
          previewUrl: compressed.previewUrl,
          isLiveSelfie: true,
        })
      }
    } catch (err) {
      console.error('Selfie capture failed:', err)
      setCameraError(err.message || 'Failed to capture live selfie. Please try again or upload a photo.')
    } finally {
      setIsProcessing(false)
    }
  }

  // Handle fallback file upload
  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsProcessing(true)
    setCameraError('')

    try {
      const compressed = await compressImage(file)

      setCapturedPreview(compressed.previewUrl)
      setPhotoInfo({
        sizeKb: Math.round(compressed.compressedSize / 1024),
        format: compressed.format.toUpperCase(),
        width: compressed.width,
        height: compressed.height,
        isLive: false,
      })

      if (onPhotoCaptured) {
        onPhotoCaptured({
          file: compressed.file,
          thumbBlob: compressed.thumbBlob,
          previewUrl: compressed.previewUrl,
          isLiveSelfie: false,
        })
      }
    } catch (err) {
      setCameraError(err.message || 'Failed to process selected photo.')
    } finally {
      setIsProcessing(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  // Clear current photo
  const handleClear = () => {
    stopCamera()
    setCapturedPreview(null)
    setPhotoInfo(null)
    setCameraError('')
    if (onPhotoCleared) {
      onPhotoCleared()
    }
  }

  return (
    <div className="space-y-4">
      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Hidden file input for fallback upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* CAMERA ACTIVE VIEWFINDER */}
      {cameraActive && (
        <div className="relative rounded-3xl overflow-hidden bg-black aspect-4/3 max-w-md mx-auto shadow-lg border-2 border-emerald-500 animate-in fade-in zoom-in-95 duration-200">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />

          {/* Oval Face Guide Overlay */}
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
            <div className="w-48 h-60 sm:w-56 sm:h-72 border-2 border-dashed border-emerald-400 rounded-[50%] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative flex items-center justify-center">
              <span className="absolute -top-7 bg-emerald-600/90 text-white text-[11px] font-bold px-3 py-1 rounded-full shadow-xs">
                Position Face Here
              </span>
            </div>
            <p className="mt-3 text-xs text-white/90 font-medium drop-shadow-md text-center max-w-xs">
              Look directly at the camera with clear lighting
            </p>
          </div>

          {/* Camera Viewfinder Controls */}
          <div className="absolute top-3 right-3 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFacingMode}
              className="p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all backdrop-blur-xs cursor-pointer shadow-xs"
              title="Flip camera"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all backdrop-blur-xs cursor-pointer shadow-xs"
              title="Close camera"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Shutter Button */}
          <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={captureFrame}
              disabled={isProcessing}
              className="group flex items-center gap-2.5 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-white font-extrabold px-6 py-3.5 rounded-full shadow-lg transition-all transform active:scale-95 cursor-pointer ring-4 ring-white/30"
            >
              <span className="w-4 h-4 rounded-full bg-white group-hover:scale-110 transition-transform" />
              <span>Capture Live Selfie</span>
            </button>
          </div>
        </div>
      )}

      {/* CAPTURED SELFIE PREVIEW CARD */}
      {!cameraActive && capturedPreview && (
        <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50/70 border-2 border-emerald-400 flex flex-col sm:flex-row items-center gap-4 shadow-sm">
          <div className="relative shrink-0">
            <img
              src={capturedPreview}
              alt="Live Selfie Preview"
              width={96}
              height={128}
              className="w-24 h-32 rounded-2xl object-cover border-2 border-emerald-500 shadow-sm bg-white"
            />
            <div className="absolute -bottom-2 -right-2 bg-emerald-600 text-white p-1 rounded-full shadow-xs">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>

          <div className="flex-1 text-center sm:text-left space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>{photoInfo?.isLive ? 'Live Selfie Verified' : 'Photo Attached'}</span>
            </div>
            <h4 className="text-sm font-black text-gray-900">
              Ready for Instant Auto-Verification
            </h4>
            <p className="text-xs text-gray-600">
              {photoInfo
                ? `Compressed to ${photoInfo.sizeKb} KB (${photoInfo.format}) for instant badge issuance.`
                : 'Compressed & optimized under 80 KB.'}
            </p>

            <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={() => startCamera()}
                disabled={disabled || isProcessing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-gray-100 border border-gray-300 text-gray-700 text-xs font-bold transition-all cursor-pointer shadow-2xs"
              >
                <RefreshCw className="w-3.5 h-3.5 text-gray-500" />
                <span>Retake Live Selfie</span>
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={disabled || isProcessing}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold transition-colors cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IDLE STATE: PROMINENT LIVE SELFIE CALL TO ACTION */}
      {!cameraActive && !capturedPreview && (
        <div className="p-6 rounded-2xl bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/40 border-2 border-dashed border-emerald-300 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-xs">
            <Camera className="w-7 h-7" />
          </div>

          <div className="space-y-1 max-w-sm mx-auto">
            <h4 className="text-base font-extrabold text-gray-900">
              Take a Quick Live Selfie
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed">
              Snap a clear live photo of your face using your camera to be verified automatically.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            {/* Primary Action: Open Camera */}
            <button
              type="button"
              onClick={() => startCamera()}
              disabled={disabled || isProcessing}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-extrabold text-sm shadow-sm hover:shadow-md transition-all cursor-pointer"
            >
              {isProcessing ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Opening Camera...</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>Take Live Selfie (Recommended)</span>
                </>
              )}
            </button>

            {/* Fallback Action: Upload from device */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isProcessing}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 text-xs font-bold transition-all cursor-pointer shadow-2xs"
            >
              <Upload className="w-3.5 h-3.5 text-gray-500" />
              <span>Or Upload Photo</span>
            </button>
          </div>
        </div>
      )}

      {/* Error / Permission Guidance Notice */}
      {cameraError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold">Camera Notice</p>
            <p className="mt-0.5 leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-2 inline-flex items-center gap-1.5 font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Click here to select a photo from your device instead</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
