import { useEffect, useMemo, useState, useRef } from "react";
import { open } from "@tauri-apps/plugin-dialog";

import { processQueue } from "../lib/batch";
import { analyze, whole } from "../lib/detect";
import { CutCanvas } from "../components/CutCanvas";
import { SettingsPanel } from "../components/SettingsPanel";
import { TaskList } from "../components/TaskList";
import { createPreview, scanImages } from "../lib/tauri";
import { useWorkbenchStore } from "../store/workbenchStore";
import type { ImageTask } from "../types/domain";
import "../styles/global.css";

export function App() {
  const {
    tasks,
    selectedTaskId,
    layouts,
    addTasks,
    selectTask,
    setLines,
    moveLine,
    setTaskPreview,
    setTaskStatus,
  } = useWorkbenchStore();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string>();
  const selectedTask = useMemo(
    () => tasks.find(({ id }) => id === selectedTaskId),
    [selectedTaskId, tasks],
  );

  const [recursive, setRecursive] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState("");
  const [dragging, setDragging] = useState(false);
  const stop = useRef(false);
  const busy = useRef(false);
  const disabled = importing || running || tasks.some(t => t.status === "exporting");
  const pending = tasks.filter(t => t.status !== "success");
  const review = tasks.filter(t => t.status === "needs-review" || t.status === "failed");

  useEffect(() => {
    if (!selectedTask || selectedTask.previewUrl || running) return;
    let active = true;
    const { id, path, width, height, detected } = selectedTask;
    if (!detected) setTaskStatus(id, "analyzing");
    createPreview(path, 1600).then(async preview => {
      if (!active) return;
      if (!detected) {
        const boxes = await analyze(preview.dataUrl, width, height).catch(() => [whole(width, height)]);
        if (!active) return;
        useWorkbenchStore.getState().updateCrop(id, { detected: boxes, boxes, active: 0 });
        setTaskStatus(id, "ready");
      }
      setTaskPreview(id, preview.dataUrl);
    }).catch(error => {
      if (active) setTaskStatus(id, "failed", String(error));
    });
    return () => { active = false; };
  }, [selectedTaskId, running]);

  const importImages = async (folder = false, dropped?: string[]) => {
    if (busy.current || disabled) return;
    busy.current = true;
    setImporting(true);
    setImportError(undefined);
    try {
      const chosen = dropped ?? await open(folder ? { directory: true } : {
        multiple: true, directory: false,
        filters: [{ name: "图片", extensions: ["png","jpg","jpeg","webp"] }],
      });
      const paths = typeof chosen === "string" ? [chosen] : chosen ?? [];
      if (!paths.length) return;
      const { images, errors } = await scanImages(paths, recursive);
      const good: ImageTask[] = images.filter(i => !layouts[i.path]).map(i => ({
        ...i, id: i.path, status: "ready",
      }));
      addTasks(good);
      good.forEach(t => setLines(t.id, { vertical: [], horizontal: [] }));
      setProgress(good.length ? "已添加 " + good.length + " 张" : "没有可添加的新图片");
      if (errors.length) setImportError(errors.length + " 个文件或目录读取失败 · " + errors[0]);
    } catch (error) {
      setImportError(String(error));
    } finally {
      busy.current = false;
      setImporting(false);
    }
  };

  const receive = useRef(importImages);
  receive.current = importImages;
  useEffect(() => {
    let closed = false;
    let off: (() => void) | undefined;
    const drag = (e: Event) => { e.preventDefault(); setDragging(e.type === "dragover"); };
    const drop = (e: Event) => {
      setDragging(false);
      void receive.current(false, (e as CustomEvent<string[]>).detail);
    };
    window.addEventListener("smart-drop", drop);
    for (const name of ["dragover","dragleave","drop"]) window.addEventListener(name, drag);
    if ("__TAURI_INTERNALS__" in window && !("smartDesktop" in window)) {
      import("@tauri-apps/api/webview").then(({ getCurrentWebview }) =>
        getCurrentWebview().onDragDropEvent(({payload}) => {
          if (closed) return;
          setDragging(payload.type === "enter" || payload.type === "over");
          if (payload.type === "drop") void receive.current(false, payload.paths);
        })).then(unlisten => { if (closed) unlisten(); else off = unlisten; })
        .catch(() => setImportError("拖放不可用，请用导入按钮"));
    }
    return () => {
      closed = true;
      off?.();
      window.removeEventListener("smart-drop", drop);
      for (const name of ["dragover","dragleave","drop"]) window.removeEventListener(name, drag);
    };
  }, []);

  const batch = async () => {
    if (busy.current || disabled) return;
    busy.current = true;
    stop.current = false;
    setRunning(true);
    try {
      await processQueue(pending, () => stop.current, setProgress);
    } finally {
      busy.current = false;
      setRunning(false);
    }
  };

  return (
    <div className="workbench">
      <TaskList
        tasks={tasks}
        selectedTaskId={selectedTaskId}
        importing={importing} disabled={disabled}
        importError={importError}
        onImport={() => importImages()}
        onSelect={id => { if (!running) selectTask(id); }}
      >
        <div className="batch-tools">
          <button disabled={disabled} onClick={() => importImages(true)}>导入文件夹</button>
          <label><input type="checkbox" checked={recursive} disabled={disabled}
            onChange={e => setRecursive(e.target.checked)} /> 包含子文件夹</label>
          <span>支持拖入多张图片或文件夹</span>
          <button className="primary-button" disabled={!running && (disabled || !pending.length || selectedTask?.status === "analyzing")}
            onClick={() => { if (running) { stop.current = true; setProgress("正在完成当前图片…"); } else void batch(); }}>
            {running ? "停止批处理" : "批量切图并导出 · " + pending.length}
          </button>
          <span role="status">{progress || "自动跳过已导出项，原图保留"}</span>
          {!!review.length && <button disabled={disabled} onClick={() => {
            const i = review.findIndex(t => t.id === selectedTaskId);
            selectTask(review[(i+1)%review.length].id);
          }}>查看待确认和失败项（{review.length}）</button>}
          {!!tasks.length && <button disabled={disabled} onClick={() => {
            if (window.confirm("清空任务和未导出的调整？原图和切图文件都会保留。")) {
              useWorkbenchStore.getState().reset();
              setProgress(""); setImportError(undefined);
            }
          }}>清空列表</button>}
        </div>
      </TaskList>
      {dragging && !disabled && <div className="drop-hint">松开以导入图片或文件夹</div>}
      <div style={{display:"contents"}} ref={el => { el?.toggleAttribute("inert", running); }}>
      <CutCanvas
        task={selectedTask}
        layout={selectedTask ? layouts[selectedTask.id] : undefined}
        onMoveLine={(axis, lineId, position) => {
          if (selectedTask) moveLine(selectedTask.id, axis, lineId, position);
        }}
      />
      <SettingsPanel key={selectedTaskId}
        task={selectedTask}
        layout={selectedTask ? layouts[selectedTask.id] : undefined}
      />
      </div>
    </div>
  );
}
