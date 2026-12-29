export interface Box { left: number; top: number; right: number; bottom: number }
export type Edge = keyof Box;
export const whole = (width: number, height: number): Box =>
  ({ left: 0, top: 0, right: width, bottom: height });

export function moveEdge(box: Box, edge: Edge, pixel: number, w: number, h: number): Box {
  const min = { left: 0, top: 0, right: box.left + 1, bottom: box.top + 1 };
  const max = { left: box.right - 1, top: box.bottom - 1, right: w, bottom: h };
  return { ...box, [edge]: Math.max(min[edge], Math.min(max[edge], Math.round(pixel))) };
}

export function splitBox(box: Box, vertical: boolean) {
  const start = vertical ? "left" : "top";
  const end = vertical ? "right" : "bottom";
  const mid = Math.round((box[start] + box[end]) / 2);
  return [{ ...box, [end]: mid }, { ...box, [start]: mid }];
}

type Pixels = Pick<ImageData, "data" | "width" | "height">;

// Search each subimage independently. A separator need only span its own parent.
function separator({ data, width }: Pixels, box: Box, vertical: boolean) {
  const start = vertical ? box.left : box.top;
  const end = vertical ? box.right : box.bottom;
  const span = vertical ? box.bottom - box.top : box.right - box.left;
  const step = vertical ? 4 : width * 4;
  const cross = vertical ? width * 4 : 4;
  const margin = Math.max(24, Math.ceil((end - start) * 0.075));
  let best = { from: 0, to: 0, score: 0 };
  let run = 0, peak = 0;
  for (let p = start + margin; p <= end - margin; p++) {
    let white = 0, black = 0, jumps = 0, strength = 0;
    let i = vertical ? 4 * (box.top * width + p) : 4 * (p * width + box.left);
    for (let k = 0; k < span; k++, i += cross) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (data[i + 3] < 10 || Math.min(r,g,b) >= 235) white++;
      else if (Math.max(r,g,b) <= 9) black++;
      const diff = Math.max(Math.abs(r - data[i-step]), Math.abs(g - data[i-step+1]),
        Math.abs(b - data[i-step+2]));
      if (diff >= 12) jumps++;
      strength += Math.min(50, diff);
    }
    if (Math.max(white, black) >= span * 0.65) {
      if (!run) run = p;
      peak = Math.max(peak, white, black);
      continue;
    }
    if (run) {
      const size = p - run;
      if (peak >= span * 0.97 && run > start + margin && size <= (end-start) * 0.065 && best.score < 100 + size) {
        best = { from: run, to: p, score: 100 + size };
      }
      run = peak = 0;
    }
    // For borderless photos require a strong, nearly continuous color jump.
    if (jumps >= span * 0.82 && strength / span > Math.max(21, best.score)) {
      best = { from: p, to: p, score: strength / span };
    }
  }
  return best;
}

export function detectBoxes(pixels: Pixels, w = pixels.width, h = pixels.height): Box[] {
  let remaining = 63;
  function visit(box: Box, depth: number): Box[] {
    if (!remaining || depth >= 12) return [box];
    const x = separator(pixels, box, true), y = separator(pixels, box, false);
    if (!x.score && !y.score) return [box];
    remaining--;
    const halves = x.score > y.score
      ? [{ ...box, right: x.from }, { ...box, left: x.to }]
      : [{ ...box, bottom: y.from }, { ...box, top: y.to }];
    return halves.flatMap(child => visit(child, depth + 1));
  }
  return visit(whole(pixels.width, pixels.height), 0)
    .sort((a,b) => a.top - b.top || a.left - b.left)
    .map(b => ({
      left: Math.round(b.left * w / pixels.width), right: Math.round(b.right * w / pixels.width),
      top: Math.round(b.top * h / pixels.height), bottom: Math.round(b.bottom * h / pixels.height),
    }));
}

export async function analyze(url: string, w: number, h: number) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  return detectBoxes(ctx.getImageData(0, 0, canvas.width, canvas.height), w, h);
}
