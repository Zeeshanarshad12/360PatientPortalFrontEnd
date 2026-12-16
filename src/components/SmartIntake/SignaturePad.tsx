import { useRef } from 'react';
import { Box, Button } from '@mui/material';

/**
 * Draw-to-sign canvas - Summit Connect's Tablet View signature pad (DQ_Patient_Access_Console
 * components/patient-wizard/signature-pad.tsx). `onSignature` gets the drawing as a PNG data URL
 * after each stroke (null once cleared). Each point is mapped from the canvas's on-screen box to its
 * pixels on every move, so the ink lands under the finger / pen / mouse even if the dialog was still
 * animating open, the device was rotated or the page is zoomed.
 */
export function SignaturePad({ onSignature, label = 'Signature Pad' }: { onSignature: (dataUrl: string | null) => void; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef<number | null>(null);
  // Whether anything is drawn (a ref: read inside the pointer handlers, where state can lag a render behind).
  const drewRef = useRef(false);

  /** The canvas's pixels sized to its laid-out box at the screen's density - redone while it's still
   * empty, so a rotated device gets a canvas of its new size. */
  function ctx() {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.round(canvas.offsetWidth * dpr);
    const height = Math.round(canvas.offsetHeight * dpr);
    if (width && height && (canvas.width === 0 || (!drewRef.current && (canvas.width !== width || canvas.height !== height)))) {
      canvas.width = width;
      canvas.height = height;
    }
    const c = canvas.getContext('2d');
    if (c) {
      c.lineWidth = 2 * (canvas.width / (canvas.offsetWidth || canvas.width));
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = '#20262B';
    }
    return c;
  }

  // The stroke being drawn: the pad's on-screen box (measured once when it starts - not on every move, which forced a
  // layout each time), its context, and the last point drawn to.
  const strokeRef = useRef<{ rect: DOMRect; c: CanvasRenderingContext2D; last: { x: number; y: number } } | null>(null);

  /** Where a point is, in the canvas's own pixels. */
  function pos(canvas: HTMLCanvasElement, rect: DOMRect, clientX: number, clientY: number) {
    return {
      x: ((clientX - rect.left) * canvas.width) / (rect.width || 1),
      y: ((clientY - rect.top) * canvas.height) / (rect.height || 1)
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    // One stroke at a time: a palm or second finger doesn't start another.
    if (drawingRef.current !== null || !e.isPrimary) return;
    e.preventDefault();
    const c = ctx();
    if (!c) return;
    drawingRef.current = e.pointerId;
    // Keep getting this stroke's moves even if the finger slides off the pad.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    strokeRef.current = { rect, c, last: pos(e.currentTarget, rect, e.clientX, e.clientY) };
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const stroke = strokeRef.current;
    if (drawingRef.current !== e.pointerId || !stroke) return;
    const canvas = e.currentTarget;
    // Every point the browser saw since the last event (a fast stroke stays smooth), each drawn as one short segment -
    // not the whole stroke again from its start on every move, which slowed down as the stroke got longer.
    const native = e.nativeEvent as PointerEvent;
    const points = native.getCoalescedEvents?.().length ? native.getCoalescedEvents() : [native];
    const { c, rect } = stroke;
    c.beginPath();
    c.moveTo(stroke.last.x, stroke.last.y);
    for (const pt of points) {
      const p = pos(canvas, rect, pt.clientX, pt.clientY);
      c.lineTo(p.x, p.y);
      stroke.last = p;
    }
    c.stroke();
    drewRef.current = true;
  }

  function stopDrawing(e: React.PointerEvent<HTMLCanvasElement>) {
    if (drawingRef.current !== e.pointerId) return;
    drawingRef.current = null;
    strokeRef.current = null;
    // A tap with no movement leaves nothing; a stroke reports the drawing so far.
    if (drewRef.current && canvasRef.current) onSignature(canvasRef.current.toDataURL('image/png'));
  }

  function clear() {
    const canvas = canvasRef.current;
    const c = canvas?.getContext('2d');
    if (canvas && c) c.clearRect(0, 0, canvas.width, canvas.height);
    drewRef.current = false;
    onSignature(null);
  }

  return (
    <Box>
      <Box
        component="canvas"
        ref={canvasRef}
        aria-label={label}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopDrawing}
        onPointerCancel={stopDrawing}
        onLostPointerCapture={stopDrawing}
        sx={{
          display: 'block',
          width: '100%',
          height: 144,
          touchAction: 'none',
          userSelect: 'none',
          borderRadius: 1,
          border: '1px dashed',
          borderColor: 'grey.400',
          bgcolor: 'grey.50',
          outline: 'none',
          '&:focus-visible': { borderColor: 'primary.main', boxShadow: (t) => `0 0 0 3px ${t.palette.primary.main}40` }
        }}
      />
      <Box sx={{ mt: 0.5, display: 'flex', justifyContent: 'flex-end' }}>
        <Button size="small" onClick={clear} sx={{ textTransform: 'none' }}>
          Clear Signature
        </Button>
      </Box>
    </Box>
  );
}
