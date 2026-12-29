import type { ImageTask } from "../types/domain";

interface TaskListProps {
  tasks: ImageTask[];
  selectedTaskId?: string;
  importing: boolean;
  disabled: boolean;
  importError?: string;
  onImport: () => void;
  children?: React.ReactNode;
  onSelect: (taskId: string) => void;
}

const statusText = {
  analyzing: "生成预览中",
  ready: "待导出",
  "needs-review": "待确认",
  exporting: "导出中",
  success: "已导出",
  failed: "处理失败",
};

export function TaskList({
  tasks,
  selectedTaskId,
  importing, disabled,
  importError,
  onImport,
  onSelect, children,
}: TaskListProps) {
  return (
    <aside aria-label="图片任务" className="panel panel--left task-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">本地处理</span>
          <h1>智能切图</h1>
        </div>
        <span className="task-count">{tasks.length}</span>
      </div>

      <button className="primary-button import-button" disabled={disabled} onClick={onImport}>
        <span aria-hidden="true">＋</span>
        {importing ? "正在读取…" : "导入图片"}
      </button>
      {children}
      {importError && <div className="notice notice--error">{importError}</div>}

      <div className="task-list">
        {tasks.length === 0 ? (
          <div className="task-empty">
            <div className="empty-icon" aria-hidden="true">▧</div>
            <strong>还没有图片</strong>
            <span>拖入图片或文件夹即可开始</span>
          </div>
        ) : (
          tasks.map((task) => (
            <button
              className={`task-card ${task.id === selectedTaskId ? "is-selected" : ""}`}
              key={task.id} title={task.path}
              onClick={() => onSelect(task.id)}
            >
              <span className="task-card__icon" aria-hidden="true">IMG</span>
              <span className="task-card__body">
                <strong title={task.name}>{task.name}</strong>
                <span>{task.width} × {task.height} px</span>
                <span className={`status status--${task.status}`}>
                  {statusText[task.status]}
                </span>
                {task.error && <span className="task-error">{task.error}</span>}
              </span>
            </button>
          ))
        )}
      </div>
    </aside>
  );
}
