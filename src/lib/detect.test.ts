import { expect, it } from "vitest";
import { detectBoxes, moveEdge, splitBox, whole } from "./detect";

function sample(white: (x:number,y:number) => boolean) {
  const width = 300, height = 320;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
    const color = white(x,y) ? 255 : 100;
    data.set([color,color,color,255], (y*width+x)*4);
  }
  return { data, width, height };
}

it("keeps the large left photo intact and skips local gutters", () => {
  const boxes = detectBoxes(sample((x,y) => y>=210 && y<214 ||
    (y<210 ? x>=170 && x<175 || x>=175 && y>=96 && y<100 : x>=145 && x<150)));
  expect(boxes).toHaveLength(5);
  expect(boxes[0]).toEqual(whole(170,210));
  expect(boxes[2]).toEqual({ left:175, top:100, right:300, bottom:210 });
});

it("finds two above three and scales coordinates to the source", () => {
  const boxes = detectBoxes(sample((x,y) => y>=160 && y<164 ||
    (y<160 ? x>=150 && x<154 : x%100<4 && x>=100)),600,640);
  expect(boxes.map(b=>[b.left,b.top])).toEqual([[0,0],[308,0],[0,328],[208,328],[408,328]]);
});

it("leaves a single picture intact", () => {
  expect(detectBoxes(sample(()=>false))).toEqual([whole(300,320)]);
});

it("splits just the chosen region and clamps edits to valid pixels", () => {
  const [a,b] = splitBox(whole(301,320),true);
  expect(a.right).toBe(b.left);
  expect(moveEdge(b,"right",0,301,320).right).toBe(b.left+1);
  expect(moveEdge(a,"bottom",325,301,320).bottom).toBe(320);
});
