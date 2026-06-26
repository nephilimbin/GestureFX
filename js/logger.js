// 轻量日志：内存缓冲 + 页面面板 + 导出下载。
// 浏览器无法直接写本地文件，故提供「导出 .log」按钮下载累积的日志。
const MAX_ENTRIES = 800;

const entries = [];
let listEl = null;

/**
 * 绑定日志面板的列表容器
 * @param {{ list: HTMLElement }} opts
 */
export function initLogger({ list }) {
  listEl = list;
}

function stamp() {
  const d = new Date();
  const p = (n, l) => String(n).padStart(l, "0");
  return `${p(d.getHours(), 2)}:${p(d.getMinutes(), 2)}:${p(d.getSeconds(), 2)}.${p(d.getMilliseconds(), 3)}`;
}

function push(level, msg) {
  const line = `${stamp()} ${level} ${msg}`;
  entries.push(line);
  if (entries.length > MAX_ENTRIES) entries.shift();
  // eslint-disable-next-line no-console
  console.log(line);
  if (listEl) {
    const div = document.createElement("div");
    div.className = "log-line log-" + level.trim();
    div.textContent = line;
    listEl.appendChild(div);
    while (listEl.children.length > MAX_ENTRIES) {
      listEl.removeChild(listEl.firstChild);
    }
    listEl.scrollTop = listEl.scrollHeight;
  }
}

export const info = (m) => push("INFO", m);
export const warn = (m) => push("WARN", m);
export const error = (m) => push("ERR ", m);

/** 导出全部日志为 gesturefx.log 文件并触发下载 */
export function exportLog() {
  const blob = new Blob([entries.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "gesturefx.log";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 清空内存与面板日志 */
export function clearLog() {
  entries.length = 0;
  if (listEl) listEl.innerHTML = "";
}
