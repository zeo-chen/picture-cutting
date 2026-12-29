import { useState } from "react";
import { moveEdge, splitBox, type Edge, type Box } from "../lib/detect";
import { useWorkbenchStore } from "../store/workbenchStore";
import type { ImageTask } from "../types/domain";

const labels = { left: "左", top: "上", right: "右", bottom: "下" };
const edges = Object.keys(labels) as Edge[];

function useBoxes(task: ImageTask) {
  const update = useWorkbenchStore(s => s.updateCrop);
  const boxes = task.boxes!;
  const index = task.active ?? 0;
  const box = boxes[index];
  const select = (active: number) => update(task.id, { active });
  const replace = (...items: Box[]) => {
    const next = [...boxes];
    next.splice(index, 1, ...items);
    update(task.id, { boxes: next, active: Math.min(index, next.length - 1) });
  };
  const change = (edge: Edge, px: number) =>
    replace(moveEdge(box, edge, px, task.width, task.height));
  return { boxes, box, index, select, replace, change };
}

export function BoxOverlay({ task }: { task: ImageTask }) {
  const { boxes, box, index, select, change } = useBoxes(task);
  const [drag, setDrag] = useState<Edge>();
  const { width, height } = task;
  return <svg className="cut-overlay" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"
    onPointerMove={e => {
      if (!drag || !e.buttons) return;
      const r = e.currentTarget.getBoundingClientRect();
      change(drag, drag === "left" || drag === "right"
        ? (e.clientX - r.left) / r.width * width : (e.clientY - r.top) / r.height * height);
    }}
    onLostPointerCapture={() => setDrag(undefined)}>
    {boxes.map((b,i) => <rect key={i} x={b.left} y={b.top} width={b.right-b.left} height={b.bottom-b.top}
      stroke="#22d3ee" strokeWidth="1.5" vectorEffect="non-scaling-stroke"
      fill={index === i ? "#22d3ee18" : "transparent"} cursor="pointer" onClick={() => select(i)} />)}
    {edges.map(edge => {
      const v = edge === "left" || edge === "right";
      const points = { x1: v ? box[edge] : box.left, x2: v ? box[edge] : box.right,
        y1: v ? box.top : box[edge], y2: v ? box.bottom : box[edge] };
      return <g key={edge}>
        <line {...points} vectorEffect="non-scaling-stroke" stroke="#ffbe48" strokeWidth="3" />
        <line {...points} vectorEffect="non-scaling-stroke" stroke="transparent" strokeWidth="14"
          cursor={v ? "ew-resize" : "ns-resize"} onPointerDown={e => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag(edge);
          }} />
      </g>;
    })}
    {boxes.map((b,i) => <g key={i} pointerEvents="none"
      transform={`translate(${(b.left+b.right)/2},${(b.top+b.bottom)/2})`}>
      <circle r={Math.max(width,height)*0.024} fill="#101827da" stroke={i === index ? "#ffbe48" : "white"} />
      <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize={Math.max(width,height)*0.026}>{i+1}</text>
    </g>)}
  </svg>;
}

export function BoxEditor({ task }: { task: ImageTask }) {
  const { boxes, box, index, select, replace, change } = useBoxes(task);
  return <section className="settings-section crop-editor">
    <div className="section-title-row">
      <select aria-label="选择区域" value={index} onChange={e => select(+e.target.value)}>
        {boxes.map((_,i) => <option key={i} value={i}>区域 {i+1}</option>)}
      </select>
      <span>{box.right-box.left} × {box.bottom-box.top} px</span>
    </div>
    <div className="template-grid">
      {edges.map(edge => <label key={edge}>{labels[edge]}
        <input type="number" aria-label={labels[edge]+"边界像素"} value={box[edge]}
          onChange={e => change(edge, +e.target.value)} />
      </label>)}
    </div>
    <div className="crop-actions">
      <button disabled={boxes.length >= 100 || box.right-box.left < 2} onClick={() => replace(...splitBox(box,true))}>左右切</button>
      <button disabled={boxes.length >= 100 || box.bottom-box.top < 2} onClick={() => replace(...splitBox(box,false))}>上下切</button>
      <button disabled={boxes.length === 1} onClick={() => replace()}>移除区域</button>
    </div>
  </section>;
}
