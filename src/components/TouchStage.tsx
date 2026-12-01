import { useEffect, useRef, useState } from 'react';
import type { DisplayMode, InputEvent } from '../shared/index.js';

export type PointerMode = 'touchpad' | 'direct';

interface TouchStageProps {
  stream: MediaStream | null;
  displayMode: DisplayMode;
  pointerMode: PointerMode;
  audioEnabled: boolean;
  onInput: (ev: InputEvent) => void;
  onThreeFingerSwipe: () => void;
  onActivityPoint?: (nx: number, ny: number) => void;
}

interface ActiveTouch {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
}

interface RippleCue {
  id: number;
  x: number;
  y: number;
  kind: 'left' | 'right';
}

function vibrate(ms: number | number[]): void {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Haptics unsupported
  }
}

export function TouchStage({
  stream,
  displayMode,
  pointerMode,
  audioEnabled,
  onInput,
  onThreeFingerSwipe,
  onActivityPoint,
}: TouchStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchesRef = useRef<Map<number, ActiveTouch>>(new Map());
  const gestureStartAtRef = useRef(0);
  const maxFingersRef = useRef(0);
  const movedDistRef = useRef(0);
  const lastTapAtRef = useRef(0);
  const lastTapPosRef = useRef({ x: 0, y: 0 });
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const dragHoldCandidateRef = useRef(false);
  const dragHoldActiveRef = useRef(false);
  const threeFingerTriggeredRef = useRef(false);
  const lastPinchDistRef = useRef<number | null>(null);
  const lastTwoCenterRef = useRef<{ x: number; y: number } | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [smartFocus, setSmartFocus] = useState({ x: 0.5, y: 0.5 });
  const [ripples, setRipples] = useState<RippleCue[]>([]);
  const [virtualCursor, setVirtualCursor] = useState({ x: 0.5, y: 0.5 });

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  // Reset manual zoom/pan when switching display modes
  useEffect(() => {
    if (displayMode === 'smart-zoom') {
      setZoom(1.85);
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  }, [displayMode]);

  // Auto-follow cursor / typing area in Smart Zoom mode
  useEffect(() => {
    if (displayMode !== 'smart-zoom' || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const targetPanX = rect.width * 0.5 - smartFocus.x * rect.width * zoom;
    const targetPanY = rect.height * 0.5 - smartFocus.y * rect.height * zoom;
    const minX = rect.width * (1 - zoom);
    const minY = rect.height * (1 - zoom);
    setPan({
      x: Math.max(minX, Math.min(0, targetPanX)),
      y: Math.max(minY, Math.min(0, targetPanY)),
    });
  }, [displayMode, smartFocus, zoom]);

  const addRipple = (x: number, y: number, kind: 'left' | 'right') => {
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-3), { id, x, y, kind }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 360);
  };

  /**
   * Compute rendered video box inside the container (accounting for object-contain letterboxing
   * and CSS zoom/pan) so taps map accurately to [0..1] desktop coordinates.
   */
  const clientToNormalized = (clientX: number, clientY: number): { nx: number; ny: number } => {
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container) return { nx: 0.5, ny: 0.5 };
    const rect = video.getBoundingClientRect();
    const vw = video.videoWidth || rect.width;
    const vh = video.videoHeight || rect.height;
    const scale = Math.min(rect.width / Math.max(1, vw), rect.height / Math.max(1, vh));
    const drawnW = vw * scale;
    const drawnH = vh * scale;
    const offsetX = rect.left + (rect.width - drawnW) / 2;
    const offsetY = rect.top + (rect.height - drawnH) / 2;
    const nx = Math.max(0, Math.min(1, (clientX - offsetX) / Math.max(1, drawnW)));
    const ny = Math.max(0, Math.min(1, (clientY - offsetY) / Math.max(1, drawnH)));
    return { nx, ny };
  };

  const clampPan = (nx: number, ny: number, z: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || z <= 1) return { x: 0, y: 0 };
    const minX = rect.width * (1 - z);
    const minY = rect.height * (1 - z);
    return {
      x: Math.max(minX, Math.min(0, nx)),
      y: Math.max(minY, Math.min(0, ny)),
    };
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
    const now = performance.now();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      touchesRef.current.set(t.identifier, {
        id: t.identifier,
        x: t.clientX,
        y: t.clientY,
        startX: t.clientX,
        startY: t.clientY,
      });
    }

    const count = touchesRef.current.size;
    if (count > maxFingersRef.current) maxFingersRef.current = count;
    if (count === 1) {
      const only = Array.from(touchesRef.current.values())[0];
      gestureStartAtRef.current = now;
      maxFingersRef.current = 1;
      movedDistRef.current = 0;
      longPressFiredRef.current = false;
      threeFingerTriggeredRef.current = false;

      // Double-tap-and-hold initiates left mouse button drag ONLY once finger moves > 10px;
      // lifting without moving resolves cleanly as a double-click.
      const sinceLastTap = now - lastTapAtRef.current;
      const tapDelta = Math.hypot(
        only.x - lastTapPosRef.current.x,
        only.y - lastTapPosRef.current.y,
      );
      dragHoldActiveRef.current = false;
      if (pointerMode === 'touchpad' && sinceLastTap < 280 && tapDelta < 36) {
        dragHoldCandidateRef.current = true;
        clearLongPress();
      } else {
        dragHoldCandidateRef.current = false;
        clearLongPress();
        longPressTimerRef.current = window.setTimeout(() => {
          if (touchesRef.current.size === 1 && movedDistRef.current < 14) {
            longPressFiredRef.current = true;
            vibrate(20);
            const rect = containerRef.current?.getBoundingClientRect();
            if (rect) addRipple(only.x - rect.left, only.y - rect.top, 'right');
            if (pointerMode === 'direct') {
              const { nx, ny } = clientToNormalized(only.x, only.y);
              onInput({ type: 'mouse_button', button: 'right', action: 'click', x: nx, y: ny });
            } else {
              onInput({ type: 'mouse_button', button: 'right', action: 'click' });
            }
          }
        }, 420);
      }
    } else {
      clearLongPress();
      if (count === 2) {
        const [a, b] = Array.from(touchesRef.current.values());
        lastPinchDistRef.current = Math.hypot(a.x - b.x, a.y - b.y);
        lastTwoCenterRef.current = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      }
    }
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
    const prevPositions = new Map<number, { x: number; y: number }>();
    touchesRef.current.forEach((v, k) => prevPositions.set(k, { x: v.x, y: v.y }));

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const existing = touchesRef.current.get(t.identifier);
      if (existing) {
        existing.x = t.clientX;
        existing.y = t.clientY;
      }
    }

    const active = Array.from(touchesRef.current.values());
    if (active.length === 1) {
      const t = active[0];
      const prev = prevPositions.get(t.id);
      if (!prev) return;
      const dx = t.x - prev.x;
      const dy = t.y - prev.y;
      movedDistRef.current += Math.hypot(dx, dy);
      if (movedDistRef.current > 12) clearLongPress();

      if (pointerMode === 'touchpad') {
        if (dragHoldCandidateRef.current && movedDistRef.current > 10 && !dragHoldActiveRef.current) {
          dragHoldCandidateRef.current = false;
          dragHoldActiveRef.current = true;
          onInput({ type: 'mouse_button', button: 'left', action: 'down' });
          vibrate(10);
        }
        const speed = Math.hypot(dx, dy);
        const accel = speed > 16 ? 2.2 : speed > 6 ? 1.55 : 1.15;
        onInput({
          type: 'mouse_move',
          mode: 'relative',
          x: Math.round(dx * accel),
          y: Math.round(dy * accel),
        });
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          setVirtualCursor((vc) => {
            const nx = Math.max(0, Math.min(1, vc.x + (dx * accel) / Math.max(300, rect.width)));
            const ny = Math.max(0, Math.min(1, vc.y + (dy * accel) / Math.max(300, rect.height)));
            if (displayMode === 'smart-zoom') setSmartFocus({ x: nx, y: ny });
            return { x: nx, y: ny };
          });
        }
      } else if (zoom > 1.05 && (displayMode === 'original' || displayMode === 'smart-zoom')) {
        setPan((p) => clampPan(p.x + dx, p.y + dy, zoom));
      } else {
        const { nx, ny } = clientToNormalized(t.x, t.y);
        if (movedDistRef.current > 10 && !dragHoldActiveRef.current) {
          dragHoldActiveRef.current = true;
          onInput({ type: 'mouse_button', button: 'left', action: 'down', x: nx, y: ny });
        } else {
          onInput({ type: 'mouse_move', mode: 'absolute', x: nx, y: ny });
        }
        onActivityPoint?.(nx, ny);
      }
    } else if (active.length === 2) {
      const [a, b] = active;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const prevDist = lastPinchDistRef.current ?? dist;
      const prevCenter = lastTwoCenterRef.current ?? center;

      const pinchRatio = dist / Math.max(20, prevDist);
      if (Math.abs(pinchRatio - 1) > 0.025 && (displayMode === 'original' || displayMode === 'smart-zoom')) {
        const nextZoom = Math.max(1, Math.min(3.5, zoom * pinchRatio));
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          const cx = center.x - rect.left;
          const cy = center.y - rect.top;
          const scaleFactor = nextZoom / zoom;
          const nextPanX = cx - (cx - pan.x) * scaleFactor;
          const nextPanY = cy - (cy - pan.y) * scaleFactor;
          setZoom(nextZoom);
          setPan(clampPan(nextPanX, nextPanY, nextZoom));
        }
      } else {
        // Two-finger smooth scroll
        const sdx = (center.x - prevCenter.x) * 3;
        const sdy = (center.y - prevCenter.y) * 3;
        if (Math.abs(sdx) >= 1 || Math.abs(sdy) >= 1) {
          onInput({ type: 'mouse_wheel', dx: Math.round(sdx), dy: Math.round(-sdy) });
        }
      }
      lastPinchDistRef.current = dist;
      lastTwoCenterRef.current = center;
    } else if (active.length === 3 && !threeFingerTriggeredRef.current) {
      const avgDx =
        active.reduce((acc, item) => acc + (item.x - item.startX), 0) / active.length;
      if (Math.abs(avgDx) > 48) {
        threeFingerTriggeredRef.current = true;
        vibrate([12, 30, 12]);
        onThreeFingerSwipe();
      }
    }
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (e.cancelable) e.preventDefault();
    clearLongPress();
    const now = performance.now();

    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const existing = touchesRef.current.get(t.identifier);
      touchesRef.current.delete(t.identifier);

      if (
        touchesRef.current.size === 0 &&
        existing &&
        maxFingersRef.current === 1 &&
        !longPressFiredRef.current
      ) {
        dragHoldCandidateRef.current = false;
        if (dragHoldActiveRef.current) {
          dragHoldActiveRef.current = false;
          const { nx, ny } = clientToNormalized(t.clientX, t.clientY);
          onInput({
            type: 'mouse_button',
            button: 'left',
            action: 'up',
            ...(pointerMode === 'direct' ? { x: nx, y: ny } : {}),
          });
        } else if (movedDistRef.current < 14 && now - gestureStartAtRef.current < 320) {
          const sincePrev = now - lastTapAtRef.current;
          const distPrev = Math.hypot(
            t.clientX - lastTapPosRef.current.x,
            t.clientY - lastTapPosRef.current.y,
          );
          const isDouble = sincePrev < 290 && distPrev < 42;
          lastTapAtRef.current = isDouble ? 0 : now;
          lastTapPosRef.current = { x: t.clientX, y: t.clientY };

          const rect = containerRef.current?.getBoundingClientRect();
          if (rect) addRipple(t.clientX - rect.left, t.clientY - rect.top, 'left');
          vibrate(8);

          if (pointerMode === 'direct') {
            const { nx, ny } = clientToNormalized(t.clientX, t.clientY);
            if (displayMode === 'smart-zoom') setSmartFocus({ x: nx, y: ny });
            onActivityPoint?.(nx, ny);
            onInput({
              type: 'mouse_button',
              button: 'left',
              action: isDouble ? 'dblclick' : 'click',
              x: nx,
              y: ny,
            });
          } else {
            onInput({
              type: 'mouse_button',
              button: 'left',
              action: isDouble ? 'dblclick' : 'click',
            });
          }
        }
      }
    }

    if (touchesRef.current.size < 2) {
      lastPinchDistRef.current = null;
      lastTwoCenterRef.current = null;
    }
    if (touchesRef.current.size === 0) {
      maxFingersRef.current = 0;
    }
  };

  // Register non-passive native touch listeners so preventDefault works without browser warnings
  const touchHandlersRef = useRef({
    start: handleTouchStart,
    move: handleTouchMove,
    end: handleTouchEnd,
  });
  touchHandlersRef.current = {
    start: handleTouchStart,
    move: handleTouchMove,
    end: handleTouchEnd,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onStart = (e: TouchEvent) => touchHandlersRef.current.start(e);
    const onMove = (e: TouchEvent) => touchHandlersRef.current.move(e);
    const onEnd = (e: TouchEvent) => touchHandlersRef.current.end(e);
    el.addEventListener('touchstart', onStart, { passive: false });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: false });
    el.addEventListener('touchcancel', onEnd, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  // Desktop-browser mouse fallback for testing / tablet mouse users
  const handleMouseClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ('ontouchstart' in window && navigator.maxTouchPoints > 0) return;
    const { nx, ny } = clientToNormalized(e.clientX, e.clientY);
    if (displayMode === 'smart-zoom') setSmartFocus({ x: nx, y: ny });
    onActivityPoint?.(nx, ny);
    onInput({
      type: 'mouse_button',
      button: e.button === 2 ? 'right' : 'left',
      action: 'click',
      x: nx,
      y: ny,
    });
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-black touch-none select-none"
      onClick={handleMouseClick}
      onContextMenu={(e) => e.preventDefault()}
      onWheel={(e) => {
        onInput({
          type: 'mouse_wheel',
          dx: Math.round(e.deltaX),
          dy: Math.round(e.deltaY),
        });
      }}
    >
      <div
        className="h-full w-full will-change-transform transition-transform duration-75 ease-out"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={!audioEnabled}
          className="h-full w-full object-contain"
        />
      </div>

      {/* Subtle local touchpad indicator dot in Touchpad mode */}
      {pointerMode === 'touchpad' && (
        <div
          className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-500/80 shadow-md"
          style={{ left: `${virtualCursor.x * 100}%`, top: `${virtualCursor.y * 100}%` }}
        />
      )}

      {/* Touch feedback rings */}
      {ripples.map((r) => (
        <span
          key={r.id}
          className={`pointer-events-none absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 animate-ping ${
            r.kind === 'right' ? 'border-amber-400' : 'border-blue-400'
          }`}
          style={{ left: r.x, top: r.y }}
        />
      ))}

      {/* Quick zoom reset chip when zoomed */}
      {zoom > 1.08 && displayMode === 'original' && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="absolute right-3 bottom-20 rounded-full border border-white/20 bg-black/75 px-3 py-1 text-xs font-medium text-white backdrop-blur-md"
        >
          {zoom.toFixed(1)}× Reset
        </button>
      )}
    </div>
  );
}
