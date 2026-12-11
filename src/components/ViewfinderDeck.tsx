import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CameraOff,
  ClipboardPaste,
  Flashlight,
  FlipHorizontal,
  ImagePlus,
  Pause,
  Play,
  RefreshCw,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from 'lucide-react';
import { QRLocation, ScanSource } from '../types/qr';
import { decodeImageData, decodeImageFile, renderQrPayloadToBlob } from '../utils/qrDecoder';

export type InputMode = 'camera' | 'image';

export interface UploadedImageState {
  previewUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  location: QRLocation | null;
  decodedRaw: string | null;
  errorMessage: string | null;
}

interface ViewfinderDeckProps {
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onDecoded: (raw: string, source: ScanSource) => void;
  uploadedImage: UploadedImageState | null;
  onUploadedImageChange: (state: UploadedImageState | null) => void;
  onTriggerFilePicker: () => void;
}

type CameraStatus = 'idle' | 'starting' | 'active' | 'paused' | 'error';

interface ExtendedTrackCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
}

const SAMPLE_PAYLOADS: Array<{ label: string; raw: string }> = [
  {
    label: 'Sample URL',
    raw: 'https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia',
  },
  {
    label: 'Sample Wi-Fi',
    raw: 'WIFI:T:WPA;S:StudioGuest_5G;P:Aperture#2026;H:false;;',
  },
  {
    label: 'Sample Contact',
    raw: [
      'BEGIN:VCARD',
      'VERSION:3.0',
      'FN:Elena Vance',
      'ORG:Nordic Optical Lab',
      'TITLE:Lead Systems Engineer',
      'TEL:+1-415-555-0194',
      'EMAIL:elena@nordicoptical.example',
      'URL:https://nordicoptical.example',
      'END:VCARD',
    ].join('\n'),
  },
];

export const ViewfinderDeck: React.FC<ViewfinderDeckProps> = ({
  mode,
  onModeChange,
  soundEnabled,
  onToggleSound,
  onDecoded,
  uploadedImage,
  onUploadedImageChange,
  onTriggerFilePicker,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ raw: string; time: number }>({ raw: '', time: 0 });
  const lastFrameTimeRef = useRef<number>(0);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [isDragging, setIsDragging] = useState(false);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [liveDetectionLock, setLiveDetectionLock] = useState<boolean>(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (overlayCanvasRef.current) {
      const ctx = overlayCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, overlayCanvasRef.current.width, overlayCanvasRef.current.height);
    }
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setZoomValue(1);
    setLiveDetectionLock(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      if (!selectedDeviceId && videoInputs.length > 0) {
        const backCam = videoInputs.find((d) => /back|rear|environment/i.test(d.label));
        setSelectedDeviceId(backCam?.deviceId || videoInputs[0].deviceId);
      }
    } catch {
      // Ignore enumeration errors
    }
  }, [selectedDeviceId]);

  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraStatus('error');
        setCameraError(
          'Camera access is unavailable in this browser context. You can upload an image or paste a screenshot instead.'
        );
        return;
      }

      stopCamera();
      setCameraStatus('starting');
      setCameraError(null);

      try {
        const targetId = deviceIdOverride ?? selectedDeviceId;
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: targetId
            ? { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        };

        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play();

        const track = stream.getVideoTracks()[0];
        if (track) {
          const settings = track.getSettings?.() as (MediaTrackSettings & { zoom?: number }) | undefined;
          if (settings?.deviceId) {
            setSelectedDeviceId(settings.deviceId);
          }
          const capabilities = track.getCapabilities?.() as ExtendedTrackCapabilities | undefined;
          setTorchSupported(Boolean(capabilities?.torch));
          if (capabilities?.zoom && capabilities.zoom.max > capabilities.zoom.min) {
            setZoomRange({
              min: capabilities.zoom.min,
              max: capabilities.zoom.max,
              step: capabilities.zoom.step || 0.1,
            });
            setZoomValue(settings?.zoom ?? capabilities.zoom.min);
          }
        }

        await refreshDevices();
        setCameraStatus('active');
      } catch (err) {
        stopCamera();
        setCameraStatus('error');
        if (err instanceof DOMException) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            setCameraError(
              'Camera permission was denied. Allow camera access in your browser settings or drop an image to scan.'
            );
          } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
            setCameraError('No camera was detected on this device. Use Image Upload or Paste (Ctrl+V) to scan a QR code.');
          } else if (err.name === 'NotReadableError') {
            setCameraError('The camera is currently in use by another application.');
          } else {
            setCameraError(`Unable to start camera (${err.message || err.name}).`);
          }
        } else {
          setCameraError('Unable to access camera. You can upload or paste a QR image instead.');
        }
      }
    },
    [refreshDevices, selectedDeviceId, stopCamera]
  );

  useEffect(() => {
    if (mode !== 'camera') {
      stopCamera();
      setCameraStatus('idle');
    }
  }, [mode, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Real-time frame decoding loop
  useEffect(() => {
    if (mode !== 'camera' || cameraStatus !== 'active') {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    if (!analysisCanvasRef.current) {
      analysisCanvasRef.current = document.createElement('canvas');
    }

    const drawOverlay = (location: QRLocation | null, width: number, height: number) => {
      const overlay = overlayCanvasRef.current;
      if (!overlay) return;
      if (overlay.width !== width || overlay.height !== height) {
        overlay.width = width;
        overlay.height = height;
      }
      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      if (!location) return;

      const pts = [
        location.topLeftCorner,
        location.topRightCorner,
        location.bottomRightCorner,
        location.bottomLeftCorner,
      ];

      ctx.save();
      ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = Math.max(3, Math.round(width / 220));
      ctx.lineJoin = 'round';

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      for (const pt of pts) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(4, Math.round(width / 170)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const video = videoRef.current;
      const analysisCanvas = analysisCanvasRef.current;

      if (video && analysisCanvas && video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        if (now - lastFrameTimeRef.current >= 66) {
          lastFrameTimeRef.current = now;
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const scale = Math.max(vw, vh) > 720 ? 720 / Math.max(vw, vh) : 1;
          const sw = Math.round(vw * scale);
          const sh = Math.round(vh * scale);

          if (analysisCanvas.width !== sw || analysisCanvas.height !== sh) {
            analysisCanvas.width = sw;
            analysisCanvas.height = sh;
          }

          const ctx = analysisCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, sw, sh);
            const imgData = ctx.getImageData(0, 0, sw, sh);
            const decoded = decodeImageData(imgData);

            if (decoded) {
              const invScale = 1 / scale;
              const scaledLoc: QRLocation = {
                topLeftCorner: {
                  x: decoded.location.topLeftCorner.x * invScale,
                  y: decoded.location.topLeftCorner.y * invScale,
                },
                topRightCorner: {
                  x: decoded.location.topRightCorner.x * invScale,
                  y: decoded.location.topRightCorner.y * invScale,
                },
                bottomRightCorner: {
                  x: decoded.location.bottomRightCorner.x * invScale,
                  y: decoded.location.bottomRightCorner.y * invScale,
                },
                bottomLeftCorner: {
                  x: decoded.location.bottomLeftCorner.x * invScale,
                  y: decoded.location.bottomLeftCorner.y * invScale,
                },
              };
              drawOverlay(scaledLoc, vw, vh);
              setLiveDetectionLock(true);

              const isDuplicate =
                lastScanRef.current.raw === decoded.data && now - lastScanRef.current.time < 2400;
              if (!isDuplicate) {
                lastScanRef.current = { raw: decoded.data, time: now };
                onDecoded(decoded.data, 'camera');
              }
            } else {
              drawOverlay(null, vw, vh);
              setLiveDetectionLock(false);
            }
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraStatus, mode, onDecoded]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch constraint rejected by hardware
    }
  };

  const handleZoomChange = async (nextZoom: number) => {
    setZoomValue(nextZoom);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as MediaTrackConstraintSet],
      });
    } catch {
      // Zoom constraint rejected by hardware
    }
  };

  const togglePause = () => {
    if (cameraStatus === 'active') {
      videoRef.current?.pause();
      setCameraStatus('paused');
    } else if (cameraStatus === 'paused') {
      void videoRef.current?.play();
      setCameraStatus('active');
    }
  };

  const handleImageBlob = useCallback(
    async (blob: Blob, source: ScanSource) => {
      setIsDecodingImage(true);
      try {
        const { result, previewUrl, naturalWidth, naturalHeight } = await decodeImageFile(blob);
        if (result) {
          onUploadedImageChange({
            previewUrl,
            naturalWidth,
            naturalHeight,
            location: result.location,
            decodedRaw: result.data,
            errorMessage: null,
          });
          onDecoded(result.data, source);
        } else {
          onUploadedImageChange({
            previewUrl,
            naturalWidth,
            naturalHeight,
            location: null,
            decodedRaw: null,
            errorMessage: 'No QR code detected in this image. Try cropping closer or improving contrast.',
          });
        }
      } catch (err) {
        onUploadedImageChange({
          previewUrl: '',
          naturalWidth: 0,
          naturalHeight: 0,
          location: null,
          decodedRaw: null,
          errorMessage: err instanceof Error ? err.message : 'Unable to read this image file.',
        });
      } finally {
        setIsDecodingImage(false);
      }
    },
    [onDecoded, onUploadedImageChange]
  );

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      if (mode !== 'image') onModeChange('image');
      await handleImageBlob(file, 'image');
    }
  };

  const handleSampleClick = async (raw: string) => {
    onModeChange('image');
    const blob = await renderQrPayloadToBlob(raw);
    await handleImageBlob(blob, 'sample');
  };

  return (
    <section
      className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col overflow-hidden transition-colors"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
    >
      {/* Top control strip */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Scanner input mode"
          className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            onClick={() => onModeChange('camera')}
            className={`relative min-h-[36px] px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              mode === 'camera'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {mode === 'camera' && (
              <motion.span
                layoutId="input-mode-pill"
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 bg-white dark:bg-slate-700 rounded-md shadow-xs"
              />
            )}
            <Camera className="w-4 h-4 relative z-10" />
            <span className="relative z-10">Live Camera</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'image'}
            onClick={() => onModeChange('image')}
            className={`relative min-h-[36px] px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              mode === 'image'
                ? 'text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {mode === 'image' && (
              <motion.span
                layoutId="input-mode-pill"
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 bg-white dark:bg-slate-700 rounded-md shadow-xs"
              />
            )}
            <ImagePlus className="w-4 h-4 relative z-10" />
            <span className="relative z-10">Image & Paste</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'camera' && devices.length > 1 && (
            <select
              aria-label="Select camera device"
              value={selectedDeviceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeviceId(nextId);
                if (cameraStatus === 'active' || cameraStatus === 'paused') {
                  void startCamera(nextId);
                }
              }}
              className="min-h-[36px] max-w-[180px] truncate px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {devices.map((device, idx) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute scan chime' : 'Enable scan chime'}
            title={soundEnabled ? 'Sound chime on' : 'Sound chime muted'}
            className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Muted'}</span>
          </motion.button>
        </div>
      </div>

      {/* Optical Viewfinder Chamber */}
      <div className="p-4 sm:p-5 flex-1 flex flex-col gap-4">
        <AnimatePresence mode="wait">
          {mode === 'camera' ? (
            <motion.div
              key="camera-panel"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full min-h-[340px] sm:min-h-[400px] bg-[#0B0F17] rounded-lg overflow-hidden flex items-center justify-center border border-slate-800"
            >
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full max-h-[440px] object-cover transition-transform duration-200 ${
                  mirrored ? '-scale-x-100' : ''
                } ${cameraStatus === 'active' || cameraStatus === 'paused' ? 'block' : 'hidden'}`}
              />
              <canvas
                ref={overlayCanvasRef}
                className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                  mirrored ? '-scale-x-100' : ''
                } ${cameraStatus === 'active' || cameraStatus === 'paused' ? 'block' : 'hidden'}`}
              />

              {/* Animated Precision Corner Reticle + Scan Beam */}
              {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-10">
                  <motion.div
                    animate={{
                      scale: liveDetectionLock ? 0.96 : 1,
                    }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="relative w-52 h-52 sm:w-60 sm:h-60 overflow-hidden"
                  >
                    <span
                      className={`absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 rounded-tl-sm transition-colors duration-150 ${
                        liveDetectionLock ? 'border-blue-400' : 'border-white/85'
                      }`}
                    />
                    <span
                      className={`absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 rounded-tr-sm transition-colors duration-150 ${
                        liveDetectionLock ? 'border-blue-400' : 'border-white/85'
                      }`}
                    />
                    <span
                      className={`absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 rounded-bl-sm transition-colors duration-150 ${
                        liveDetectionLock ? 'border-blue-400' : 'border-white/85'
                      }`}
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 rounded-br-sm transition-colors duration-150 ${
                        liveDetectionLock ? 'border-blue-400' : 'border-white/85'
                      }`}
                    />

                    {/* Sweeping optical scan beam */}
                    {cameraStatus === 'active' && !liveDetectionLock && (
                      <motion.div
                        initial={{ y: 12, opacity: 0.2 }}
                        animate={{ y: [12, 204, 12], opacity: [0.25, 0.85, 0.25] }}
                        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute inset-x-3 h-0.5 bg-gradient-to-r from-transparent via-blue-400 to-transparent shadow-[0_0_12px_rgba(96,165,250,0.85)]"
                      />
                    )}
                  </motion.div>
                </div>
              )}

              {/* Idle / Permission / Error States */}
              {cameraStatus === 'idle' && (
                <div className="text-center px-6 py-10 max-w-md">
                  <motion.div
                    initial={{ scale: 0.94, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="w-12 h-12 rounded-xl bg-slate-800/90 border border-slate-700 text-slate-200 flex items-center justify-center mx-auto mb-4"
                  >
                    <Camera className="w-6 h-6" />
                  </motion.div>
                  <h2 className="text-lg font-semibold text-white mb-1.5">Camera Viewfinder Ready</h2>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">
                    Point your webcam or phone camera at any QR code. Decoding happens entirely on your device.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => void startCamera()}
                      className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Start Camera</span>
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => {
                        onModeChange('image');
                        onTriggerFilePicker();
                      }}
                      className="min-h-[44px] px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg border border-slate-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload Image</span>
                    </motion.button>
                  </div>
                </div>
              )}

              {cameraStatus === 'starting' && (
                <div className="text-center px-6 py-10">
                  <RefreshCw className="w-7 h-7 text-blue-400 animate-spin mx-auto mb-3" />
                  <p className="text-sm font-medium text-slate-200">Requesting camera access…</p>
                </div>
              )}

              {cameraStatus === 'error' && (
                <div className="text-center px-6 py-10 max-w-md">
                  <div className="w-12 h-12 rounded-xl bg-amber-950/70 border border-amber-800/70 text-amber-300 flex items-center justify-center mx-auto mb-4">
                    <CameraOff className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-white mb-1.5">Camera Unavailable</h2>
                  <p className="text-sm text-slate-300 leading-relaxed mb-6">{cameraError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => void startCamera()}
                      className="min-h-[44px] px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium rounded-lg border border-slate-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>Retry Camera</span>
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => {
                        onModeChange('image');
                        onTriggerFilePicker();
                      }}
                      className="min-h-[44px] px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload QR Image</span>
                    </motion.button>
                  </div>
                </div>
              )}

              {/* Active Camera Bottom Bar */}
              {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 bg-slate-950/85 backdrop-blur-md border border-white/10 rounded-lg px-3 py-2">
                  <span className="text-xs font-medium text-slate-200 truncate">
                    {cameraStatus === 'paused'
                      ? 'Frame paused'
                      : liveDetectionLock
                      ? 'QR code locked'
                      : 'Align QR code within frame'}
                  </span>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {zoomRange && (
                      <label className="hidden sm:inline-flex items-center gap-1.5 text-xs text-slate-300 bg-white/10 px-2.5 py-1 rounded-md">
                        <ZoomIn className="w-3.5 h-3.5" />
                        <input
                          type="range"
                          aria-label="Camera optical zoom"
                          min={zoomRange.min}
                          max={zoomRange.max}
                          step={zoomRange.step}
                          value={zoomValue}
                          onChange={(e) => void handleZoomChange(Number(e.target.value))}
                          className="w-16 accent-blue-400"
                        />
                      </label>
                    )}

                    <button
                      type="button"
                      onClick={() => setMirrored((prev) => !prev)}
                      title="Mirror camera preview"
                      className={`min-h-[34px] px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                        mirrored
                          ? 'bg-blue-600 text-white'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Mirror</span>
                    </button>

                    {torchSupported && (
                      <button
                        type="button"
                        onClick={() => void toggleTorch()}
                        className={`min-h-[34px] px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          torchOn
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-white/10 text-white hover:bg-white/20'
                        }`}
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        <span>{torchOn ? 'Light On' : 'Light'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={togglePause}
                      className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      {cameraStatus === 'paused' ? (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        stopCamera();
                        setCameraStatus('idle');
                      }}
                      className="min-h-[34px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-red-600/80 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    >
                      Stop
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            /* Image Upload & Paste Dropzone */
            <motion.div
              key="image-panel"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`relative w-full min-h-[340px] sm:min-h-[400px] rounded-lg border-2 border-dashed transition-colors flex flex-col items-center justify-center p-5 ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : uploadedImage?.previewUrl
                  ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 border-solid'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/50 hover:border-slate-400 dark:hover:border-slate-600'
              }`}
            >
              {uploadedImage?.previewUrl ? (
                <div className="w-full flex flex-col items-center gap-4">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="relative inline-flex items-center justify-center bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg p-2 max-w-full shadow-xs"
                  >
                    <div className="relative inline-block">
                      <img
                        src={uploadedImage.previewUrl}
                        alt="Uploaded QR code capture"
                        referrerPolicy="no-referrer"
                        className="max-h-[300px] w-auto h-auto block rounded-sm"
                      />
                      {uploadedImage.location && uploadedImage.naturalWidth > 0 && (
                        <svg
                          className="absolute inset-0 w-full h-full pointer-events-none"
                          viewBox={`0 0 ${uploadedImage.naturalWidth} ${uploadedImage.naturalHeight}`}
                          preserveAspectRatio="none"
                        >
                          <motion.polygon
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.22 }}
                            points={[
                              `${uploadedImage.location.topLeftCorner.x},${uploadedImage.location.topLeftCorner.y}`,
                              `${uploadedImage.location.topRightCorner.x},${uploadedImage.location.topRightCorner.y}`,
                              `${uploadedImage.location.bottomRightCorner.x},${uploadedImage.location.bottomRightCorner.y}`,
                              `${uploadedImage.location.bottomLeftCorner.x},${uploadedImage.location.bottomLeftCorner.y}`,
                            ].join(' ')}
                            fill="rgba(59, 130, 246, 0.16)"
                            stroke="#2563EB"
                            strokeWidth={Math.max(3, Math.round(uploadedImage.naturalWidth / 160))}
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                  </motion.div>

                  {uploadedImage.errorMessage ? (
                    <p className="text-sm font-medium text-red-700 dark:text-red-400 text-center max-w-md">
                      {uploadedImage.errorMessage}
                    </p>
                  ) : (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 text-center">
                      QR pattern localized · {uploadedImage.naturalWidth} × {uploadedImage.naturalHeight} px
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="min-h-[40px] px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Replace Image</span>
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => onUploadedImageChange(null)}
                      className="min-h-[40px] px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <X className="w-4 h-4" />
                      <span>Clear</span>
                    </motion.button>
                  </div>
                </div>
              ) : (
                <div className="text-center max-w-md py-6">
                  <div className="w-12 h-12 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center mx-auto mb-4 shadow-xs">
                    {isDecodingImage ? (
                      <RefreshCw className="w-5 h-5 animate-spin text-blue-700 dark:text-blue-400" />
                    ) : (
                      <ImagePlus className="w-5 h-5" />
                    )}
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1.5">
                    Drop a QR Image or Paste from Clipboard
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-5">
                    Supports PNG, JPG, WebP, and screenshots. Press{' '}
                    <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                      Ctrl
                    </kbd>{' '}
                    +{' '}
                    <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded">
                      V
                    </kbd>{' '}
                    anywhere on this page.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="min-h-[44px] px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Choose Image</span>
                    </motion.button>
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>Or paste screenshot</span>
                    </span>
                  </div>
                  {uploadedImage?.errorMessage && (
                    <p className="mt-4 text-sm font-medium text-red-700 dark:text-red-400">
                      {uploadedImage.errorMessage}
                    </p>
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Test Sample Strip */}
        <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Test with generated QR samples:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {SAMPLE_PAYLOADS.map((sample) => (
              <motion.button
                key={sample.label}
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => void handleSampleClick(sample.raw)}
                className="min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {sample.label}
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
