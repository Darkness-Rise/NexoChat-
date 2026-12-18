import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowLeft,
  FlipHorizontal2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  SunMedium,
  Upload,
  X,
} from 'lucide-react';
import { formatAppwriteError, type FormattedAppwriteError } from '../lib/appwrite';
import { ErrorBanner } from './ErrorBanner';

export type CropAspectPreset = '1:1' | '9:16' | '4:5' | 'free';
export type CropEditorMode = 'avatar' | 'icon' | 'status';

interface ImageCropEditorModalProps {
  file: File;
  mode: CropEditorMode;
  aspectRatio?: CropAspectPreset;
  circularMask?: boolean;
  title?: string;
  confirmLabel?: string;
  onConfirm: (croppedFile: File) => void | Promise<void>;
  onCancel: () => void;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const TARGET_EXPORT_BYTES = 4.6 * 1024 * 1024;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getAspectPresetsForMode(mode: CropEditorMode): Array<{
  id: CropAspectPreset;
  label: string;
}> {
  if (mode === 'status') {
    return [
      { id: '9:16', label: '9:16 Historia' },
      { id: '4:5', label: '4:5 Vertical' },
      { id: '1:1', label: '1:1' },
      { id: 'free', label: 'Libre' },
    ];
  }
  return [{ id: '1:1', label: '1:1 Circular' }];
}

function resolveNumericAspect(
  preset: CropAspectPreset,
  rotW: number,
  rotH: number
): number {
  switch (preset) {
    case '1:1':
      return 1;
    case '9:16':
      return 9 / 16;
    case '4:5':
      return 4 / 5;
    case 'free':
      return rotW > 0 && rotH > 0 ? clamp(rotW / rotH, 0.45, 2.2) : 1;
  }
}

function computePanBounds(
  rotW: number,
  rotH: number,
  frameAspect: number,
  zoom: number
): { maxX: number; maxY: number } {
  if (rotW <= 0 || rotH <= 0 || frameAspect <= 0) {
    return { maxX: 0, maxY: 0 };
  }
  const imgAspect = rotW / rotH;
  const relW = Math.max(1, imgAspect / frameAspect) * zoom;
  const relH = Math.max(1, frameAspect / imgAspect) * zoom;
  return {
    maxX: Math.max(0, (relW - 1) / 2),
    maxY: Math.max(0, (relH - 1) / 2),
  };
}

function applyPixelAdjustmentsFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  brightnessPct: number,
  contrastPct: number
): void {
  if (brightnessPct === 100 && contrastPct === 100) return;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const bFactor = brightnessPct / 100;
  const cFactor = contrastPct / 100;

  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c += 1) {
      let val = data[i + c] * bFactor;
      val = (val - 128) * cFactor + 128;
      data[i + c] = val < 0 ? 0 : val > 255 ? 255 : val;
    }
  }
  ctx.putImageData(imgData, 0, 0);
}

function drawTransformedImage(params: {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  targetW: number;
  targetH: number;
  rotation: number;
  flipX: boolean;
  zoom: number;
  panXRatio: number;
  panYRatio: number;
  brightness: number;
  contrast: number;
}): void {
  const {
    ctx,
    img,
    targetW,
    targetH,
    rotation,
    flipX,
    zoom,
    panXRatio,
    panYRatio,
    brightness,
    contrast,
  } = params;

  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH || !targetW || !targetH) return;

  const rotW = rotation % 180 === 0 ? imgW : imgH;
  const rotH = rotation % 180 === 0 ? imgH : imgW;
  const coverScale = Math.max(targetW / rotW, targetH / rotH);
  const drawScale = coverScale * zoom;

  ctx.save();
  ctx.fillStyle = '#05080F';
  ctx.fillRect(0, 0, targetW, targetH);

  const supportsFilter = 'filter' in ctx;
  if (supportsFilter) {
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
  }

  ctx.translate(
    targetW / 2 + panXRatio * targetW,
    targetH / 2 + panYRatio * targetH
  );
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(flipX ? -drawScale : drawScale, drawScale);
  ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);
  ctx.restore();

  if (!supportsFilter) {
    applyPixelAdjustmentsFallback(ctx, targetW, targetH, brightness, contrast);
  }
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

function buildEditedFileName(originalName: string, ext: string): string {
  const base = originalName
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  return `${base || 'nexochat_media'}_edited.${ext}`;
}

export function ImageCropEditorModal({
  file,
  mode,
  aspectRatio,
  circularMask,
  title,
  confirmLabel,
  onConfirm,
  onCancel,
}: ImageCropEditorModalProps) {
  const presets = useMemo(() => getAspectPresetsForMode(mode), [mode]);
  const defaultAspect: CropAspectPreset =
    aspectRatio ?? (mode === 'status' ? '4:5' : '1:1');
  const showCircularMask = circularMask ?? mode !== 'status';

  const [selectedAspect, setSelectedAspect] =
    useState<CropAspectPreset>(defaultAspect);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [loadingImage, setLoadingImage] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Transform & adjustments state
  const [zoom, setZoom] = useState(1);
  const [panXRatio, setPanXRatio] = useState(0);
  const [panYRatio, setPanYRatio] = useState(0);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [flipX, setFlipX] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [showAdjustments, setShowAdjustments] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<FormattedAppwriteError | null>(
    null
  );

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const dragPrevRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  // Load selected File safely via ObjectURL
  useEffect(() => {
    setLoadingImage(true);
    setLoadError(null);
    setSubmitError(null);
    setZoom(1);
    setPanXRatio(0);
    setPanYRatio(0);
    setRotation(0);
    setFlipX(false);
    setBrightness(100);
    setContrast(100);

    if (!file.type.startsWith('image/')) {
      setLoadingImage(false);
      setLoadError('El archivo seleccionado no es una imagen válida.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      setImageEl(img);
      setLoadingImage(false);
    };

    img.onerror = () => {
      setImageEl(null);
      setLoadingImage(false);
      setLoadError(
        'No se pudo abrir esta imagen. Prueba con otro formato (JPG, PNG o WebP).'
      );
    };

    img.src = objectUrl;

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // ESC shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, submitting]);

  const naturalW = imageEl?.naturalWidth ?? 1;
  const naturalH = imageEl?.naturalHeight ?? 1;
  const rotW = rotation % 180 === 0 ? naturalW : naturalH;
  const rotH = rotation % 180 === 0 ? naturalH : naturalW;

  const frameAspect = useMemo(
    () => resolveNumericAspect(selectedAspect, rotW, rotH),
    [selectedAspect, rotW, rotH]
  );

  // Compute CSS preview frame box that fits neatly on small mobile screens
  const frameBox = useMemo(() => {
    const maxW = 300;
    const maxH = 300;
    if (frameAspect >= 1) {
      const width = maxW;
      const height = Math.round(maxW / frameAspect);
      return { width, height };
    }
    const height = maxH;
    const width = Math.max(150, Math.round(maxH * frameAspect));
    return { width, height };
  }, [frameAspect]);

  // Re-clamp pan whenever zoom, rotation, or aspect changes
  useEffect(() => {
    const bounds = computePanBounds(rotW, rotH, frameAspect, zoom);
    setPanXRatio((prev) => clamp(prev, -bounds.maxX, bounds.maxX));
    setPanYRatio((prev) => clamp(prev, -bounds.maxY, bounds.maxY));
  }, [rotW, rotH, frameAspect, zoom]);

  // Render live Canvas preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !imageEl) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    const pixelW = Math.round(frameBox.width * dpr);
    const pixelH = Math.round(frameBox.height * dpr);
    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawTransformedImage({
      ctx,
      img: imageEl,
      targetW: pixelW,
      targetH: pixelH,
      rotation,
      flipX,
      zoom,
      panXRatio,
      panYRatio,
      brightness,
      contrast,
    });
  }, [
    imageEl,
    frameBox.width,
    frameBox.height,
    rotation,
    flipX,
    zoom,
    panXRatio,
    panYRatio,
    brightness,
    contrast,
  ]);

  const applyClampedPanDelta = useCallback(
    (dxPx: number, dyPx: number, cssW: number, cssH: number) => {
      if (!cssW || !cssH) return;
      const bounds = computePanBounds(rotW, rotH, frameAspect, zoom);
      setPanXRatio((prev) =>
        clamp(prev + dxPx / cssW, -bounds.maxX, bounds.maxX)
      );
      setPanYRatio((prev) =>
        clamp(prev + dyPx / cssH, -bounds.maxY, bounds.maxY)
      );
    },
    [rotW, rotH, frameAspect, zoom]
  );

  // Pointer & mobile multi-touch pinch/pan handlers
  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (submitting || loadingImage || !imageEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      dragPrevRef.current = { x: e.clientX, y: e.clientY };
      pinchStartDistRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(
        pts[1].x - pts[0].x,
        pts[1].y - pts[0].y
      );
      pinchStartZoomRef.current = zoom;
      dragPrevRef.current = null;
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dist > 0 && pinchStartDistRef.current > 0) {
        const nextZoom = clamp(
          pinchStartZoomRef.current * (dist / pinchStartDistRef.current),
          1,
          3.5
        );
        setZoom(nextZoom);
      }
      return;
    }

    if (activePointersRef.current.size === 1 && dragPrevRef.current) {
      const dx = e.clientX - dragPrevRef.current.x;
      const dy = e.clientY - dragPrevRef.current.y;
      dragPrevRef.current = { x: e.clientX, y: e.clientY };
      const rect = e.currentTarget.getBoundingClientRect();
      applyClampedPanDelta(dx, dy, rect.width, rect.height);
    }
  };

  const handlePointerUpOrCancel = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (activePointersRef.current.size === 1) {
      const remaining = Array.from(activePointersRef.current.values())[0];
      dragPrevRef.current = { x: remaining.x, y: remaining.y };
      pinchStartDistRef.current = null;
    } else {
      dragPrevRef.current = null;
      pinchStartDistRef.current = null;
    }
  };

  const handleRotateLeft = () => {
    setRotation((prev) => (((prev + 270) % 360) as 0 | 90 | 180 | 270));
  };

  const handleRotateRight = () => {
    setRotation((prev) => (((prev + 90) % 360) as 0 | 90 | 180 | 270));
  };

  const handleReset = () => {
    setSelectedAspect(defaultAspect);
    setZoom(1);
    setPanXRatio(0);
    setPanYRatio(0);
    setRotation(0);
    setFlipX(false);
    setBrightness(100);
    setContrast(100);
  };

  const handleExportAndConfirm = async () => {
    if (!imageEl || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const maxLongEdge = mode === 'status' ? 1440 : 1024;
      let exportW: number;
      let exportH: number;

      if (frameAspect >= 1) {
        exportW = Math.min(maxLongEdge, Math.max(640, Math.round(rotW)));
        exportH = Math.max(360, Math.round(exportW / frameAspect));
      } else {
        exportH = Math.min(maxLongEdge, Math.max(720, Math.round(rotH)));
        exportW = Math.max(360, Math.round(exportH * frameAspect));
      }

      const exportCanvas = document.createElement('canvas');
      let currentScale = 1;
      let exportedBlob: Blob | null = null;
      const mimeType = 'image/jpeg';

      // Export at quality 0.85 first, stepping down cleanly if > 5 MB limit
      const attempts: Array<{ scale: number; quality: number }> = [
        { scale: 1, quality: 0.85 },
        { scale: 0.85, quality: 0.8 },
        { scale: 0.7, quality: 0.74 },
      ];

      for (const attempt of attempts) {
        currentScale = attempt.scale;
        const w = Math.max(320, Math.round(exportW * currentScale));
        const h = Math.max(320, Math.round(exportH * currentScale));
        exportCanvas.width = w;
        exportCanvas.height = h;
        const ctx = exportCanvas.getContext('2d');
        if (!ctx) {
          throw new Error('No se pudo inicializar el lienzo de recorte.');
        }

        drawTransformedImage({
          ctx,
          img: imageEl,
          targetW: w,
          targetH: h,
          rotation,
          flipX,
          zoom,
          panXRatio,
          panYRatio,
          brightness,
          contrast,
        });

        const blob = await canvasToBlob(exportCanvas, mimeType, attempt.quality);
        if (!blob) continue;
        exportedBlob = blob;
        if (blob.size <= TARGET_EXPORT_BYTES) {
          break;
        }
      }

      if (!exportedBlob) {
        throw new Error('No se pudo generar la imagen recortada.');
      }

      if (exportedBlob.size > MAX_UPLOAD_BYTES) {
        throw new Error(
          'La imagen procesada supera el límite de 5 MB. Prueba un recorte más ajustado.'
        );
      }

      const croppedFile = new File(
        [exportedBlob],
        buildEditedFileName(file.name, 'jpg'),
        {
          type: exportedBlob.type || mimeType,
          lastModified: Date.now(),
        }
      );

      await onConfirm(croppedFile);
    } catch (err) {
      setSubmitError(
        formatAppwriteError(err, 'No se pudo procesar o subir la imagen')
      );
      setSubmitting(false);
    }
  };

  const modalTitle =
    title ||
    (mode === 'avatar'
      ? 'Recortar foto de perfil'
      : mode === 'icon'
        ? 'Recortar icono del servidor'
        : 'Editar foto para estado');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-slate-950/85 p-3 backdrop-blur-xs sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div className="nexo-scroll my-auto flex max-h-[92dvh] w-full max-w-lg min-w-0 flex-col overflow-y-auto rounded-2xl border border-slate-800 bg-[#0F172A] text-slate-100 shadow-2xl [-webkit-overflow-scrolling:touch]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={submitting}
              aria-label="Atrás"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-bold text-white sm:text-base">
                {modalTitle}
              </h2>
              <p className="truncate text-[11px] text-slate-400">
                Arrastra para encuadrar · Ajusta zoom, giro o luz
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Cancelar edición"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 p-4 sm:p-5">
          <ErrorBanner
            error={
              submitError ||
              (loadError
                ? { title: 'Imagen no compatible', message: loadError }
                : null)
            }
            onDismiss={() => {
              setSubmitError(null);
              setLoadError(null);
            }}
          />

          {/* Aspect Ratio Presets */}
          {presets.length > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {presets.map((preset) => {
                const active = selectedAspect === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={submitting || loadingImage}
                    onClick={() => setSelectedAspect(preset.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none ${
                      active
                        ? 'theme-btn-primary'
                        : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Canvas Crop Viewport */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#05080F] p-3 sm:p-4">
            {loadingImage ? (
              <div className="flex h-[240px] w-full flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="theme-accent-text h-6 w-6 animate-spin" />
                <span className="text-xs">Cargando imagen...</span>
              </div>
            ) : loadError || !imageEl ? (
              <div className="flex h-[200px] w-full items-center justify-center px-4 text-center text-xs text-slate-400">
                Selecciona otra imagen para continuar.
              </div>
            ) : (
              <div
                className="relative overflow-hidden rounded-xl border border-slate-700/80 shadow-inner"
                style={{
                  width: `${frameBox.width}px`,
                  height: `${frameBox.height}px`,
                  maxWidth: '100%',
                }}
              >
                <canvas
                  ref={previewCanvasRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUpOrCancel}
                  onPointerCancel={handlePointerUpOrCancel}
                  className="block h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
                />

                {/* Non-blocking visual guide overlay */}
                {showCircularMask ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      boxShadow: '0 0 0 9999px rgba(5, 8, 15, 0.58)',
                      borderRadius: '9999px',
                      border: '2px solid rgba(255, 255, 255, 0.85)',
                    }}
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 border border-white/40"
                  >
                    <div className="absolute inset-x-0 top-1/3 h-px bg-white/20" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-white/20" />
                    <div className="absolute inset-y-0 left-1/3 w-px bg-white/20" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-white/20" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Zoom & Quick Transform Toolbar */}
          <div className="space-y-3 rounded-2xl border border-slate-800 bg-[#0B1120] p-3.5">
            {/* Zoom Slider */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Number((z - 0.15).toFixed(2)), 1, 3.5))}
                disabled={submitting || loadingImage || zoom <= 1}
                aria-label="Alejar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>

              <div className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="range"
                  aria-label="Zoom"
                  min={1}
                  max={3.5}
                  step={0.02}
                  value={zoom}
                  disabled={submitting || loadingImage}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 focus:outline-none"
                  style={{ accentColor: 'var(--theme-accent)' }}
                />
                <span className="w-10 shrink-0 text-right font-mono text-[11px] text-slate-400">
                  {zoom.toFixed(1)}x
                </span>
              </div>

              <button
                type="button"
                onClick={() => setZoom((z) => clamp(Number((z + 0.15).toFixed(2)), 1, 3.5))}
                disabled={submitting || loadingImage || zoom >= 3.5}
                aria-label="Acercar"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Rotate, Flip, Light Toggle & Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRotateLeft}
                  disabled={submitting || loadingImage}
                  title="Rotar 90° a la izquierda"
                  aria-label="Rotar 90° a la izquierda"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 focus:outline-none disabled:opacity-40"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={handleRotateRight}
                  disabled={submitting || loadingImage}
                  title="Rotar 90° a la derecha"
                  aria-label="Rotar 90° a la derecha"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 focus:outline-none disabled:opacity-40"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipX((prev) => !prev)}
                  disabled={submitting || loadingImage}
                  title="Voltear horizontalmente"
                  aria-label="Voltear horizontalmente"
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:outline-none disabled:opacity-40 ${
                    flipX
                      ? 'theme-accent-border theme-accent-soft theme-accent-text'
                      : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>Voltear</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAdjustments((prev) => !prev)}
                  disabled={submitting || loadingImage}
                  className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors focus:outline-none disabled:opacity-40 ${
                    showAdjustments || brightness !== 100 || contrast !== 100
                      ? 'theme-accent-border theme-accent-soft theme-accent-text'
                      : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Ajustes</span>
                </button>

                <button
                  type="button"
                  onClick={handleReset}
                  disabled={submitting || loadingImage}
                  className="inline-flex h-8 items-center rounded-lg border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none disabled:opacity-40"
                >
                  Restablecer
                </button>
              </div>
            </div>

            {/* Brightness & Contrast Controls */}
            {showAdjustments && (
              <div className="space-y-2.5 border-t border-slate-800 pt-3">
                <div className="flex items-center gap-3">
                  <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs font-medium text-slate-300">
                    <SunMedium className="h-3.5 w-3.5 text-amber-400" />
                    Brillo
                  </span>
                  <input
                    type="range"
                    aria-label="Brillo"
                    min={60}
                    max={140}
                    step={2}
                    value={brightness}
                    disabled={submitting}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-700 focus:outline-none"
                    style={{ accentColor: 'var(--theme-accent)' }}
                  />
                  <span className="w-10 shrink-0 text-right font-mono text-[11px] text-slate-400">
                    {brightness}%
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs font-medium text-slate-300">
                    <SlidersHorizontal className="theme-accent-text h-3.5 w-3.5" />
                    Contraste
                  </span>
                  <input
                    type="range"
                    aria-label="Contraste"
                    min={60}
                    max={140}
                    step={2}
                    value={contrast}
                    disabled={submitting}
                    onChange={(e) => setContrast(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-700 focus:outline-none"
                    style={{ accentColor: 'var(--theme-accent)' }}
                  />
                  <span className="w-10 shrink-0 text-right font-mono text-[11px] text-slate-400">
                    {contrast}%
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-800 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 focus:outline-none disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleExportAndConfirm}
            disabled={submitting || loadingImage || Boolean(loadError) || !imageEl}
            className="theme-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-opacity focus:outline-none disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Subiendo...</span>
              </>
            ) : (
              <>
                <Upload className="h-3.5 w-3.5" />
                <span>{confirmLabel || 'Usar foto'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
