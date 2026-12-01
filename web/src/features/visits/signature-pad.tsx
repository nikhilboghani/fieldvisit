import { useRef, useState, type PointerEvent } from "react";
import { Eraser, Save } from "lucide-react";
import { ActionButton } from "../../components/layout";

export function SignaturePad({ save, busy }: { save: (image: Blob) => void; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number | undefined>(undefined);
  const [ink, setInk] = useState(false);
  function point(event: PointerEvent<HTMLCanvasElement>) {
    const element = event.currentTarget;
    const box = element.getBoundingClientRect();
    return [(event.clientX - box.left) * element.width / box.width, (event.clientY - box.top) * element.height / box.height] as const;
  }
  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (busy || drawing.current !== undefined || event.button !== 0) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = event.pointerId;
    context.lineWidth = 4;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#202133";
    context.beginPath();
    context.moveTo(...point(event));
  }
  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing.current !== event.pointerId || busy) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    context.lineTo(...point(event));
    context.stroke();
    setInk(true);
  }
  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (drawing.current === event.pointerId) drawing.current = undefined;
  }
  function clear() {
    const element = canvas.current;
    if (element) element.getContext("2d")?.clearRect(0, 0, element.width, element.height);
    setInk(false);
  }
  return (
    <section className="signature-pad">
      <p>Ask the named customer to sign in the box. If they can’t sign, use the acknowledgement exception.</p>
      <canvas ref={canvas} width={640} height={200} aria-label="Draw customer signature"
        onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      <div className="detail-actions">
        <ActionButton icon={Eraser} disabled={!ink || busy} onClick={clear}>Clear signature</ActionButton>
        <ActionButton icon={Save} disabled={!ink || busy} onClick={() => canvas.current?.toBlob((image) => { if (image) save(image); }, "image/png")}>Save signature</ActionButton>
      </div>
    </section>
  );
}
