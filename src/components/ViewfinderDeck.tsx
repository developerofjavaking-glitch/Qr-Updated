import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Camera,
  CameraOff,
  ClipboardPaste,
  Flashlight,
  FlipHorizontal,
  ImagePlus,
  Minus,
  Pause,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Upload,
  Volume2,
  VolumeX,
  X,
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
  hasActiveResult?: boolean;
  onJumpToResult?: () => void;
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
  hasActiveResult = false,
  onJumpToResult,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const analysisCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ raw: string; time: number }>({ raw: '', time: 0 });
  const lastFrameTimeRef = useRef<number>(0);
  const cameraAttemptIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);
  const modeRef = useRef<InputMode>(mode);
  modeRef.current = mode;

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [mirrored, setMirrored] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [digitalZoom, setDigitalZoom] = useState<number>(1);
  const [isDragging, setIsDragging] = useState(false);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [liveDetectionLock, setLiveDetectionLock] = useState<boolean>(false);
  const [capturePulseKey, setCapturePulseKey] = useState<number>(0);

  const stopCamera = useCallback(() => {
    cameraAttemptIdRef.current += 1;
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
    setDigitalZoom(1);
    setLiveDetectionLock(false);
  }, []);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      if (!mountedRef.current) return;
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      const stillPresent = selectedDeviceId && videoInputs.some((d) => d.deviceId === selectedDeviceId);
      if (!stillPresent && videoInputs.length > 0) {
        const backCam = videoInputs.find((d) => /back|rear|environment/i.test(d.label));
        setSelectedDeviceId(backCam?.deviceId || videoInputs[0].deviceId);
      } else if (videoInputs.length === 0) {
        setSelectedDeviceId('');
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
      const attemptId = ++cameraAttemptIdRef.current;
      setCameraStatus('starting');
      setCameraError(null);

      try {
        const targetId = deviceIdOverride ?? selectedDeviceId;
        const defaultConstraints: MediaStreamConstraints = {
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        };
        const constraints: MediaStreamConstraints = targetId
          ? {
              audio: false,
              video: { deviceId: { exact: targetId }, width: { ideal: 1280 }, height: { ideal: 720 } },
            }
          : defaultConstraints;

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (firstErr) {
          if (
            targetId &&
            firstErr instanceof DOMException &&
            (firstErr.name === 'OverconstrainedError' || firstErr.name === 'NotFoundError')
          ) {
            stream = await navigator.mediaDevices.getUserMedia(defaultConstraints);
          } else {
            throw firstErr;
          }
        }

        if (!mountedRef.current || cameraAttemptIdRef.current !== attemptId || modeRef.current !== 'camera') {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        videoEl.srcObject = stream;
        await videoEl.play();

        if (!mountedRef.current || cameraAttemptIdRef.current !== attemptId || modeRef.current !== 'camera') {
          stopCamera();
          return;
        }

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
        if (!mountedRef.current || cameraAttemptIdRef.current !== attemptId || modeRef.current !== 'camera') {
          return;
        }
        setCameraStatus('active');
      } catch (err) {
        if (!mountedRef.current || cameraAttemptIdRef.current !== attemptId) {
          return;
        }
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
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
      ctx.fillStyle = 'rgba(253, 182, 35, 0.16)';
      ctx.strokeStyle = '#FDB623';
      ctx.lineWidth = Math.max(3, Math.round(width / 210));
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
                setCapturePulseKey((k) => k + 1);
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

  const handleZoomSlider = async (nextVal: number) => {
    if (zoomRange) {
      setZoomValue(nextVal);
      const track = streamRef.current?.getVideoTracks()[0];
      if (track) {
        try {
          await track.applyConstraints({
            advanced: [{ zoom: nextVal } as MediaTrackConstraintSet],
          });
        } catch {
          // Hardware zoom rejected
        }
      }
    } else {
      setDigitalZoom(nextVal);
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
          setCapturePulseKey((k) => k + 1);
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
    if (!file) return;
    const looksLikeImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name);
    if (mode !== 'image') onModeChange('image');
    if (looksLikeImage) {
      await handleImageBlob(file, 'image');
    } else {
      onUploadedImageChange({
        previewUrl: '',
        naturalWidth: 0,
        naturalHeight: 0,
        location: null,
        decodedRaw: null,
        errorMessage: 'Unsupported file type. Drop a PNG, JPG, WebP, or SVG image.',
      });
    }
  };

  const handleSampleClick = async (raw: string) => {
    onModeChange('image');
    setIsDecodingImage(true);
    try {
      const blob = await renderQrPayloadToBlob(raw);
      await handleImageBlob(blob, 'sample');
    } catch (err) {
      onUploadedImageChange({
        previewUrl: '',
        naturalWidth: 0,
        naturalHeight: 0,
        location: null,
        decodedRaw: null,
        errorMessage: err instanceof Error ? err.message : 'Unable to generate sample QR image.',
      });
      setIsDecodingImage(false);
    }
  };

  const activeZoomMin = zoomRange ? zoomRange.min : 1;
  const activeZoomMax = zoomRange ? zoomRange.max : 2.5;
  const activeZoomStep = zoomRange ? zoomRange.step : 0.1;
  const currentZoom = zoomRange ? zoomValue : digitalZoom;
  const isStreamVisible = cameraStatus === 'active' || cameraStatus === 'paused';
  const videoTransform =
    mirrored || (!zoomRange && digitalZoom > 1)
      ? `${mirrored ? 'scaleX(-1) ' : ''}${!zoomRange && digitalZoom > 1 ? `scale(${digitalZoom})` : ''}`.trim()
      : undefined;

  return (
    <section
      className="bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-800 rounded-2xl flex flex-col overflow-hidden transition-colors shadow-xs"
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
      <div className="px-3.5 sm:px-5 py-3 border-b border-stone-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Scanner input mode"
          className="inline-flex items-center p-1 bg-stone-100 dark:bg-[#141518] rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            onClick={() => onModeChange('camera')}
            className={`relative min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              mode === 'camera'
                ? 'text-zinc-950'
                : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200'
            }`}
          >
            {mode === 'camera' && (
              <motion.span
                layoutId="input-mode-pill"
                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                className="absolute inset-0 bg-[#FDB623] rounded-lg shadow-xs"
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
            className={`relative min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 text-sm font-medium rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${
              mode === 'image'
                ? 'text-zinc-950'
                : 'text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200'
            }`}
          >
            {mode === 'image' && (
              <motion.span
                layoutId="input-mode-pill"
                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                className="absolute inset-0 bg-[#FDB623] rounded-lg shadow-xs"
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
              className="min-h-[44px] sm:min-h-[36px] max-w-[150px] sm:max-w-[180px] truncate px-3 py-1.5 text-base sm:text-xs font-medium text-stone-700 dark:text-zinc-200 bg-stone-50 dark:bg-[#272930] border border-stone-200 dark:border-zinc-700 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FDB623]"
            >
              {devices.map((device, idx) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || `Camera ${idx + 1}`}
                </option>
              ))}
            </select>
          )}

          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Mute scan chime' : 'Enable scan chime'}
            title={soundEnabled ? 'Sound chime on' : 'Sound chime muted'}
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-zinc-700 text-stone-600 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white hover:bg-stone-50 dark:hover:bg-[#272930] transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-amber-600 dark:text-[#FDB623]" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">{soundEnabled ? 'Chime On' : 'Muted'}</span>
          </motion.button>
        </div>
      </div>

      {/* Optical Viewfinder Chamber */}
      <div className="p-3.5 sm:p-5 flex-1 flex flex-col gap-3.5 sm:gap-4">
        <AnimatePresence mode="wait">
          {mode === 'camera' ? (
            <motion.div
              key="camera-panel"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full h-[400px] sm:h-[440px] bg-[#141518] rounded-xl overflow-hidden flex items-center justify-center border border-zinc-800"
            >
              <video
                ref={videoRef}
                playsInline
                muted
                style={videoTransform ? { transform: videoTransform } : undefined}
                className={`absolute inset-0 w-full h-full object-cover transition-transform duration-200 ${
                  isStreamVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
              <canvas
                ref={overlayCanvasRef}
                style={videoTransform ? { transform: videoTransform } : undefined}
                className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-transform duration-200 ${
                  isStreamVisible ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Top Floating Instrument Bar inside Camera Frame */}
              {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="absolute top-3 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-1.5 bg-[#23252B]/90 backdrop-blur-md border border-white/10 rounded-xl px-2.5 py-1.5 shadow-lg"
                >
                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => {
                      onModeChange('image');
                      onTriggerFilePicker();
                    }}
                    title="Upload QR image"
                    aria-label="Upload QR image"
                    className="min-h-[36px] min-w-[36px] rounded-lg text-zinc-200 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors"
                  >
                    <ImagePlus className="w-4 h-4" />
                  </motion.button>

                  {torchSupported && (
                    <motion.button
                      whileTap={{ scale: 0.92 }}
                      type="button"
                      onClick={() => void toggleTorch()}
                      title={torchOn ? 'Turn light off' : 'Turn light on'}
                      aria-label={torchOn ? 'Turn light off' : 'Turn light on'}
                      className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center transition-colors ${
                        torchOn
                          ? 'bg-[#FDB623] text-zinc-950'
                          : 'text-zinc-200 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Flashlight className="w-4 h-4" />
                    </motion.button>
                  )}

                  <motion.button
                    whileTap={{ scale: 0.92 }}
                    type="button"
                    onClick={() => setMirrored((prev) => !prev)}
                    title="Mirror camera"
                    aria-label="Mirror camera"
                    className={`min-h-[36px] min-w-[36px] rounded-lg inline-flex items-center justify-center transition-colors ${
                      mirrored
                        ? 'bg-[#FDB623] text-zinc-950'
                        : 'text-zinc-200 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <FlipHorizontal className="w-4 h-4" />
                  </motion.button>
                </motion.div>
              )}

              {/* Animated Thick Amber L-Corner Reticle + Laser Sweep */}
              {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-8 pt-4 pb-14 sm:p-10">
                  <motion.div
                    animate={{
                      scale: liveDetectionLock ? [1, 0.94, 0.96] : [1, 1.015, 1],
                    }}
                    transition={
                      liveDetectionLock
                        ? { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
                        : { duration: 3, repeat: Infinity, ease: 'easeInOut' }
                    }
                    className="relative w-44 h-44 sm:w-56 sm:h-56 overflow-hidden"
                  >
                    <span
                      className={`absolute top-0 left-0 w-9 h-9 border-t-[4px] border-l-[4px] rounded-tl-xl transition-colors duration-150 ${
                        liveDetectionLock ? 'border-emerald-400' : 'border-[#FDB623]'
                      }`}
                    />
                    <span
                      className={`absolute top-0 right-0 w-9 h-9 border-t-[4px] border-r-[4px] rounded-tr-xl transition-colors duration-150 ${
                        liveDetectionLock ? 'border-emerald-400' : 'border-[#FDB623]'
                      }`}
                    />
                    <span
                      className={`absolute bottom-0 left-0 w-9 h-9 border-b-[4px] border-l-[4px] rounded-bl-xl transition-colors duration-150 ${
                        liveDetectionLock ? 'border-emerald-400' : 'border-[#FDB623]'
                      }`}
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-9 h-9 border-b-[4px] border-r-[4px] rounded-br-xl transition-colors duration-150 ${
                        liveDetectionLock ? 'border-emerald-400' : 'border-[#FDB623]'
                      }`}
                    />

                    {/* Sweeping Amber Optical Laser Beam */}
                    {cameraStatus === 'active' && !liveDetectionLock && (
                      <motion.div
                        initial={{ top: '8%', opacity: 0.35 }}
                        animate={{ top: ['8%', '90%', '8%'], opacity: [0.35, 1, 0.35] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute inset-x-2 h-[3px] rounded-full bg-gradient-to-r from-transparent via-[#FDB623] to-transparent shadow-[0_0_16px_rgba(253,182,35,0.9)]"
                      />
                    )}

                    {/* Capture Flash Ring */}
                    <AnimatePresence>
                      {capturePulseKey > 0 && liveDetectionLock && (
                        <motion.div
                          key={capturePulseKey}
                          initial={{ opacity: 0.85, scale: 0.85 }}
                          animate={{ opacity: 0, scale: 1.15 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.45, ease: 'easeOut' }}
                          className="absolute inset-3 rounded-lg border-2 border-[#FDB623]"
                        />
                      )}
                    </AnimatePresence>
                  </motion.div>
                </div>
              )}

              {/* Idle State — Inspired by Reference Screen 1 */}
              {cameraStatus === 'idle' && (
                <div className="text-center px-6 py-8 max-w-sm flex flex-col items-center">
                  {/* Animated Amber QR Reticle Emblem */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                    className="relative w-32 h-32 flex items-center justify-center mb-6"
                  >
                    <motion.span
                      animate={{ opacity: [0.8, 1, 0.8] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute top-0 left-0 w-7 h-7 border-t-[4px] border-l-[4px] border-[#FDB623] rounded-tl-lg"
                    />
                    <motion.span
                      animate={{ opacity: [0.8, 1, 0.8] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute top-0 right-0 w-7 h-7 border-t-[4px] border-r-[4px] border-[#FDB623] rounded-tr-lg"
                    />
                    <motion.span
                      animate={{ opacity: [0.8, 1, 0.8] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute bottom-0 left-0 w-7 h-7 border-b-[4px] border-l-[4px] border-[#FDB623] rounded-bl-lg"
                    />
                    <motion.span
                      animate={{ opacity: [0.8, 1, 0.8] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute bottom-0 right-0 w-7 h-7 border-b-[4px] border-r-[4px] border-[#FDB623] rounded-br-lg"
                    />

                    <QrCode className="w-20 h-20 text-zinc-100 stroke-[1.6]" />

                    {/* Sweeping Amber Laser Across Emblem */}
                    <motion.div
                      animate={{ y: [-44, 44, -44], opacity: [0.4, 1, 0.4] }}
                      transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-x-3 h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-[#FDB623] to-transparent shadow-[0_0_12px_rgba(253,182,35,0.95)]"
                    />
                  </motion.div>

                  <h2 className="text-lg font-semibold text-white mb-1.5">Camera Viewfinder Ready</h2>
                  <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                    Align any QR code inside the amber reticle for instant on-device decoding.
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-3 w-full">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => void startCamera()}
                      className="min-h-[46px] px-6 py-2.5 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0 shadow-[0_6px_20px_rgba(253,182,35,0.28)]"
                    >
                      <span>Start Camera</span>
                      <ArrowRight className="w-4 h-4" />
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => {
                        onModeChange('image');
                        onTriggerFilePicker();
                      }}
                      className="min-h-[46px] px-4 py-2.5 bg-[#25272D] hover:bg-[#2F323A] text-zinc-200 text-sm font-medium rounded-xl border border-zinc-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload Image</span>
                    </motion.button>
                  </div>
                </div>
              )}

              {cameraStatus === 'starting' && (
                <div className="text-center px-6 py-10">
                  <RefreshCw className="w-7 h-7 text-[#FDB623] animate-spin mx-auto mb-3" />
                  <p className="text-sm font-medium text-zinc-200">Initializing optical sensor…</p>
                </div>
              )}

              {cameraStatus === 'error' && (
                <div className="text-center px-6 py-10 max-w-md">
                  <div className="w-12 h-12 rounded-xl bg-amber-950/60 border border-amber-700/60 text-[#FDB623] flex items-center justify-center mx-auto mb-4">
                    <CameraOff className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-white mb-1.5">Camera Unavailable</h2>
                  <p className="text-sm text-zinc-300 leading-relaxed mb-6">{cameraError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={() => void startCamera()}
                      className="min-h-[44px] px-4 py-2.5 bg-[#25272D] hover:bg-[#2F323A] text-white text-sm font-medium rounded-xl border border-zinc-700 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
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
                      className="min-h-[44px] px-5 py-2.5 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Upload QR Image</span>
                    </motion.button>
                  </div>
                </div>
              )}

              {/* Active Camera Bottom Zoom + Controls Dock (inspired by Screen 2) */}
              {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  className="absolute bottom-3 left-3 right-3 flex flex-col gap-2 bg-[#1A1C21]/90 backdrop-blur-md border border-white/10 rounded-xl px-3.5 py-2.5"
                >
                  {/* Zoom Slider Row */}
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() =>
                        void handleZoomSlider(Math.max(activeZoomMin, Number((currentZoom - 0.2).toFixed(2))))
                      }
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-zinc-300 hover:text-white"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      aria-label="Camera zoom"
                      min={activeZoomMin}
                      max={activeZoomMax}
                      step={activeZoomStep}
                      value={currentZoom}
                      onChange={(e) => void handleZoomSlider(Number(e.target.value))}
                      className="flex-1 h-1.5 rounded-full accent-[#FDB623] cursor-pointer"
                    />
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() =>
                        void handleZoomSlider(Math.min(activeZoomMax, Number((currentZoom + 0.2).toFixed(2))))
                      }
                      className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-zinc-300 hover:text-white"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-400 w-9 text-right">
                      {currentZoom.toFixed(1)}×
                    </span>
                  </div>

                  {/* Action Row */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                    <span className="text-xs font-medium text-zinc-300 truncate">
                      {cameraStatus === 'paused'
                        ? 'Frame paused'
                        : liveDetectionLock
                        ? 'QR locked'
                        : 'Scanning frame…'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={togglePause}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        {cameraStatus === 'paused' ? (
                          <>
                            <Play className="w-3.5 h-3.5 text-[#FDB623]" />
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
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-white/10 hover:bg-red-600/80 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </motion.div>
          ) : (
            /* Image Upload & Paste Dropzone */
            <motion.div
              key="image-panel"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={`relative w-full min-h-[320px] sm:min-h-[420px] rounded-xl border-2 border-dashed transition-colors flex flex-col items-center justify-center p-4 sm:p-5 ${
                isDragging
                  ? 'border-[#FDB623] bg-amber-50/70 dark:bg-amber-950/20'
                  : uploadedImage?.previewUrl
                  ? 'border-stone-200 dark:border-zinc-800 bg-stone-50 dark:bg-[#141518] border-solid'
                  : 'border-stone-300 dark:border-zinc-700 bg-stone-50/70 dark:bg-[#141518] hover:border-stone-400 dark:hover:border-zinc-600'
              }`}
            >
              {uploadedImage?.previewUrl ? (
                <div className="w-full flex flex-col items-center gap-4">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                    className="relative inline-flex items-center justify-center bg-white dark:bg-[#1E1F24] border border-stone-200 dark:border-zinc-700 rounded-xl p-2.5 max-w-full shadow-sm"
                  >
                    <div className="relative inline-block">
                      <img
                        src={uploadedImage.previewUrl}
                        alt="Uploaded QR code capture"
                        referrerPolicy="no-referrer"
                        className="max-h-[240px] sm:max-h-[300px] w-auto h-auto block rounded-md"
                      />
                      {isDecodingImage && (
                        <div className="absolute inset-0 bg-[#141518]/60 backdrop-blur-[1px] rounded-md flex items-center justify-center">
                          <RefreshCw className="w-6 h-6 text-[#FDB623] animate-spin" />
                        </div>
                      )}
                      {uploadedImage.location && uploadedImage.naturalWidth > 0 && (
                        <svg
                          className="absolute inset-0 w-full h-full pointer-events-none"
                          viewBox={`0 0 ${uploadedImage.naturalWidth} ${uploadedImage.naturalHeight}`}
                          preserveAspectRatio="none"
                        >
                          <motion.polygon
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: 0.25 }}
                            points={[
                              `${uploadedImage.location.topLeftCorner.x},${uploadedImage.location.topLeftCorner.y}`,
                              `${uploadedImage.location.topRightCorner.x},${uploadedImage.location.topRightCorner.y}`,
                              `${uploadedImage.location.bottomRightCorner.x},${uploadedImage.location.bottomRightCorner.y}`,
                              `${uploadedImage.location.bottomLeftCorner.x},${uploadedImage.location.bottomLeftCorner.y}`,
                            ].join(' ')}
                            fill="rgba(253, 182, 35, 0.2)"
                            stroke="#FDB623"
                            strokeWidth={Math.max(4, Math.round(uploadedImage.naturalWidth / 140))}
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

                  <div className="flex flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-white dark:bg-[#272930] hover:bg-stone-100 dark:hover:bg-[#31343D] text-stone-800 dark:text-zinc-100 border border-stone-200 dark:border-zinc-700 rounded-xl text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Replace Image</span>
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={() => onUploadedImageChange(null)}
                      className="min-h-[44px] sm:min-h-[40px] flex-1 sm:flex-initial justify-center px-4 py-2 bg-white dark:bg-[#272930] hover:bg-stone-100 dark:hover:bg-[#31343D] text-stone-600 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700 rounded-xl text-sm font-medium transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <X className="w-4 h-4" />
                      <span>Clear</span>
                    </motion.button>
                  </div>
                </div>
              ) : (
                <div className="text-center max-w-md py-4 sm:py-6">
                  <motion.div
                    whileHover={{ scale: 1.05 }}
                    className="w-14 h-14 rounded-2xl bg-white dark:bg-[#25272D] border border-stone-200 dark:border-zinc-700 text-amber-600 dark:text-[#FDB623] flex items-center justify-center mx-auto mb-4 shadow-xs"
                  >
                    {isDecodingImage ? (
                      <RefreshCw className="w-6 h-6 animate-spin" />
                    ) : (
                      <ImagePlus className="w-6 h-6" />
                    )}
                  </motion.div>
                  <h2 className="text-base font-semibold text-stone-900 dark:text-white mb-1.5">
                    Drop a QR Image or Paste from Clipboard
                  </h2>
                  <p className="text-sm text-stone-600 dark:text-zinc-400 leading-relaxed mb-5">
                    Supports PNG, JPG, WebP, and screenshots. Press{' '}
                    <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-[#25272D] border border-stone-200 dark:border-zinc-700 rounded">
                      Ctrl
                    </kbd>{' '}
                    +{' '}
                    <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white dark:bg-[#25272D] border border-stone-200 dark:border-zinc-700 rounded">
                      V
                    </kbd>{' '}
                    anywhere on this page.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.96 }}
                      type="button"
                      onClick={onTriggerFilePicker}
                      className="min-h-[44px] px-5 py-2.5 bg-[#FDB623] hover:bg-[#F59E0B] text-zinc-950 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-xs"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Choose Image</span>
                    </motion.button>
                    <span className="inline-flex items-center gap-1.5 text-xs text-stone-500 dark:text-zinc-400">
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

        {/* Quick Test Sample Strip + Mobile Result Jump */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-stone-100 dark:border-zinc-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-500 dark:text-zinc-400">
              Test with generated QR samples:
            </span>
            {hasActiveResult && onJumpToResult && (
              <button
                type="button"
                onClick={onJumpToResult}
                className="lg:hidden min-h-[36px] px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-[#FDB623] hover:underline whitespace-nowrap shrink-0"
              >
                Jump to result ↓
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
            {SAMPLE_PAYLOADS.map((sample) => (
              <motion.button
                key={sample.label}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => void handleSampleClick(sample.raw)}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-zinc-200 bg-stone-100 dark:bg-[#272930] hover:bg-stone-200/80 dark:hover:bg-[#31343D] rounded-lg transition-colors whitespace-nowrap shrink-0 text-center"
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
