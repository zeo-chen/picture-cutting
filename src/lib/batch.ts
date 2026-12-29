import { analyze } from "./detect";
import { createPreview, exportImage } from "./tauri";
import { useWorkbenchStore } from "../store/workbenchStore";
import type { ImageTask } from "../types/domain";

export async function processQueue(queue: ImageTask[], stopped: () => boolean,
  progress: (message: string) => void) {
  const state = useWorkbenchStore.getState();
  let done = 0, review = 0, failed = 0;
  for (const task of queue) {
    if (stopped()) break;
    const { id, width, height } = task;
    progress(`处理 ${done+review+failed+1} / ${queue.length} · 成功 ${done} · 待确认 ${review}`);
    try {
      let boxes = task.boxes;
      if (!task.detected) {
        state.setTaskStatus(id, "analyzing");
        const preview = await createPreview(task.path);
        boxes = await analyze(preview.dataUrl, width, height);
        state.updateCrop(id, { boxes, detected: boxes, active: 0 });
      }
      const layout = state.layouts[id];
      const lines = {
        vertical: layout.vertical.map(l => l.position),
        horizontal: layout.horizontal.map(l => l.position),
      };
      if (boxes ? boxes.length < 2 || boxes.length >= 64 ||
          boxes.some(b => b.right-b.left < width*.04 || b.bottom-b.top < height*.04)
          : !lines.vertical.length && !lines.horizontal.length) {
        state.setTaskStatus(id, "needs-review");
        review++;
        continue;
      }
      state.setTaskStatus(id, "exporting");
      await exportImage({ sourcePath: task.path, lines, boxes });
      state.setTaskStatus(id, "success");
      done++;
    } catch (error) {
      state.setTaskStatus(id, "failed", String(error));
      failed++;
    }
  }
  progress(`${stopped() ? "已停止" : "已完成"} · 成功 ${done} · 待确认 ${review} · 失败 ${failed}`);
}
