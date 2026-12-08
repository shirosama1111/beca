/* ============================================================
   BugReport — Developer Portal, queue + report interaction
   ============================================================ */
const API_BASE = "/api/reports";
let currentReportId = null;
let sseSource = null;
let retryTimer = null;
let retryDelay = 1500;
let searchDebounce = null;
let activeRequest = 0;

function currentUser() {
  try { return JSON.parse(localStorage.getItem("authUser") || "{}"); } catch (_) { return {}; }
}
function authHeaders() {
  const token = localStorage.getItem("token");
  if (!token || token === "undefined" || token === "null") {
    localStorage.removeItem("authUser"); localStorage.removeItem("token"); location.href = "/login.html"; return {};
  }
  return { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
}
(function guard() {
  const user = currentUser();
  if (!localStorage.getItem("token")) { location.href = "/login.html"; return; }
  if (!['DEVELOPER', 'ADMIN'].includes(user.role)) { location.href = "/login.html"; return; }
  const name = document.getElementById("dev-username"); if (name) name.textContent = user.username || "";
})();
function showToast(message, type = "success") {
  const toast = document.getElementById("toast"), msg = document.getElementById("toast-msg"), icon = document.getElementById("toast-icon");
  if (!toast || !msg || !icon) return;
  msg.textContent = message; toast.className = `show ${type}`;
  icon.className = type === "success" ? "fa-solid fa-circle-check" : "fa-solid fa-triangle-exclamation";
  clearTimeout(toast._tid); toast._tid = setTimeout(() => { toast.className = ""; }, 3200);
}
function escapeHtml(value) { const el = document.createElement("span"); el.textContent = value == null ? "" : String(value); return el.innerHTML; }
function debounceSearch() { clearTimeout(searchDebounce); searchDebounce = setTimeout(loadQueue, 300); }

async function loadStats() {
  try {
    const response = await fetch(`${API_BASE}/stats/overview`, { headers: authHeaders() });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const stats = await response.json();
    [ ["ds-open", stats.OPEN], ["ds-progress", stats.IN_PROGRESS], ["ds-resolved", stats.RESOLVED] ].forEach(([id, n]) => { const el = document.getElementById(id); if (el) el.textContent = n || 0; });
  } catch (error) { showToast("Không tải được thống kê. Vui lòng thử tải lại.", "error"); }
}
async function loadQueue() {
  const sidebar = document.getElementById("sidebar-list"); if (!sidebar) return;
  const requestId = ++activeRequest;
  sidebar.innerHTML = '<div class="muted" role="status" style="padding:16px;text-align:center"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách…</div>';
  try {
    const params = new URLSearchParams();
    const status = document.getElementById("dev-filter-status")?.value;
    const priority = document.getElementById("dev-filter-priority")?.value;
    const search = document.getElementById("dev-search")?.value.trim();
    if (status) params.set("status", status); if (priority) params.set("priority", priority); if (search) params.set("search", search);
    const response = await fetch(`${API_BASE}${params.size ? `?${params}` : ""}`, { headers: authHeaders() });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const reports = await response.json();
    if (requestId !== activeRequest) return;
    const username = currentUser().username || "";
    const mine = reports.filter(report => report.assignee === username).length;
    const mineEl = document.getElementById("ds-mine"); if (mineEl) mineEl.textContent = mine;
    sidebar.replaceChildren();
    if (!reports.length) { sidebar.innerHTML = '<div class="empty-state" style="padding:20px">Không có báo cáo phù hợp.</div>'; return; }
    reports.forEach((report, index) => {
      const item = document.createElement("button"); item.type = "button";
      item.className = `assigned-item fade-in${String(currentReportId) === String(report.id) ? " active" : ""}`;
      item.style.animationDelay = `${index * 20}ms`;
      const title = document.createElement("div"); title.className = "item-title"; title.textContent = report.title || "Không có tiêu đề";
      const meta = document.createElement("div"); meta.className = "item-meta";
      const priority = document.createElement("span"); priority.textContent = report.priority || "Chưa phân loại";
      const state = document.createElement("span"); state.textContent = (report.status || "OPEN").replaceAll("_", " ");
      meta.append(priority, state);
      if (report.assignee === username) { const mineMark = document.createElement("span"); mineMark.textContent = "· Của tôi"; meta.append(mineMark); }
      item.append(title, meta); item.addEventListener("click", () => openReport(report.id, item)); sidebar.append(item);
    });
  } catch (error) {
    if (requestId === activeRequest) sidebar.innerHTML = '<div class="error-state" role="alert">Không tải được queue. Kiểm tra kết nối rồi thử lại.</div>';
  }
}
async function loadUnassignedQueue() {
  const container = document.getElementById("unassigned-list"); if (!container) return;
  container.innerHTML = '<p class="muted">Đang tải…</p>';
  try {
    const response = await fetch(`${API_BASE}/unassigned?limit=5`, { headers: authHeaders() });
    if (!response.ok) throw new Error();
    const reports = await response.json();
    container.replaceChildren();
    if (!reports.length) { container.innerHTML = '<p class="muted">Không có báo cáo chưa được giao.</p>'; return; }
    reports.forEach(report => {
      const button = document.createElement("button"); button.type = "button"; button.className = "quick-item";
      button.textContent = `${report.title || "Báo cáo"} · ${report.priority || "Chưa phân loại"}`;
      button.addEventListener("click", () => openReport(report.id)); container.append(button);
    });
  } catch (_) { container.innerHTML = '<p class="error-state">Không tải được báo cáo chưa giao.</p>'; }
}
async function openReport(reportId, itemEl) {
  currentReportId = reportId;
  document.querySelectorAll(".assigned-item").forEach(el => el.classList.remove("active")); if (itemEl) itemEl.classList.add("active");
  const empty = document.getElementById("detail-empty"), content = document.getElementById("detail-content");
  if (!content) return; if (empty) empty.style.display = "none"; content.style.display = "block";
  content.innerHTML = '<p class="muted" role="status"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải báo cáo…</p>';
  try {
    const [reportResponse, commentsResponse, historyResponse] = await Promise.all([
      fetch(`${API_BASE}/${reportId}`, { headers: authHeaders() }), fetch(`${API_BASE}/${reportId}/comments`, { headers: authHeaders() }), fetch(`${API_BASE}/${reportId}/history`, { headers: authHeaders() })
    ]);
    if (!reportResponse.ok) throw new Error(`HTTP ${reportResponse.status}`);
    const report = await reportResponse.json();
    const comments = commentsResponse.ok ? await commentsResponse.json() : [];
    const history = historyResponse.ok ? await historyResponse.json() : [];
    const isAssigned = report.assignee === currentUser().username;
    const statusLabels = { OPEN: "Mở", IN_PROGRESS: "Đang xử lý", RESOLVED: "Đã xử lý", CLOSED: "Đóng", WONT_FIX: "Không sửa" };
    const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED", "WONT_FIX"];
    content.innerHTML = `
      <div class="action-bar"><strong style="flex:1">#${report.id} — ${escapeHtml(report.title)}</strong>
      ${isAssigned ? '<span class="badge">Đang phụ trách</span>' : '<button type="button" class="btn btn-dev" onclick="assignToMe(' + report.id + ')"><i class="fa-solid fa-hand-pointer"></i> Nhận xử lý</button>'}
      <button type="button" class="btn btn-ghost" aria-label="Tải lại" onclick="openReport(${report.id})"><i class="fa-solid fa-rotate"></i> Tải lại</button></div>
      <p class="muted">Người gửi: ${escapeHtml(report.reporterName || "Người dùng")} · Mức độ: ${escapeHtml(report.priority || "Chờ duyệt")} · Danh mục: ${escapeHtml(report.category || "Khác")} · Phụ trách: ${escapeHtml(report.assignee || "Chưa có")}</p>
      <div class="section-title">Mô tả</div><div class="detail-description">${escapeHtml(report.description || "Không có mô tả.")}</div>
      ${report.url ? `<p><a class="report-url" target="_blank" rel="noopener noreferrer" href="${escapeHtml(report.url)}">Mở URL báo cáo <i class="fa-solid fa-arrow-up-right-from-square"></i></a></p>` : ""}
      ${report.image ? `<div class="section-title">Ảnh đính kèm</div><img class="screenshot-thumb" alt="Ảnh báo cáo" src="${escapeHtml(report.image)}" onclick="openLightbox(this.src)">` : ""}
      ${report.consoleErrors && report.consoleErrors !== "[]" ? `<div class="section-title">Console errors</div><pre class="console-block">${escapeHtml(report.consoleErrors)}</pre>` : ""}
      <div class="section-title">Trạng thái</div><div class="status-chips">${statuses.map(s => `<button type="button" class="status-chip ${report.status === s ? `chip-active-${s}` : ""}" ${report.status === s || (!isAssigned && currentUser().role !== "ADMIN") ? "disabled" : ""} onclick="changeStatus(${report.id},'${s}')">${statusLabels[s]}</button>`).join("")}</div>
      <div class="section-title">Ghi chú nội bộ</div><div class="dev-notes-area"><textarea id="dev-notes-input" maxlength="10000" placeholder="Ghi chú chỉ hiển thị với đội ngũ phát triển…">${escapeHtml(report.developmentNotes || "")}</textarea><button type="button" class="btn btn-dev" onclick="saveDevNotes(${report.id})"><i class="fa-solid fa-floppy-disk"></i> Lưu ghi chú</button></div>
      <div class="section-title">Trao đổi (${comments.length})</div><div id="dev-comments-list">${comments.length ? comments.map(c => `<article class="comment-item"><div class="comment-header"><strong>${escapeHtml(c.author || "Người dùng")}</strong><span class="comment-type">${c.type === "INTERNAL" ? "Nội bộ" : "Công khai"}</span></div><div class="comment-content">${escapeHtml(c.text)}</div><small>${c.createdAt ? new Date(c.createdAt).toLocaleString("vi-VN") : ""}</small></article>`).join("") : '<p class="muted">Chưa có trao đổi nào. Hãy gửi cập nhật công khai cho người báo cáo.</p>'}</div>
      <div class="comment-form"><label for="comment-type-select">Loại bình luận</label><select id="comment-type-select" class="input"><option value="PUBLIC">Công khai với người báo cáo</option><option value="INTERNAL">Ghi chú nội bộ</option></select><textarea id="dev-new-comment" class="input" maxlength="4000" rows="3" placeholder="Trao đổi tiến độ, câu hỏi hoặc hướng xử lý…"></textarea><button id="send-comment" type="button" class="btn btn-dev" onclick="submitDevComment(${report.id})"><i class="fa-solid fa-paper-plane"></i> Gửi bình luận</button><p id="comment-status" role="status" class="muted"></p></div>
      <div class="section-title">Lịch sử (${history.length})</div><div>${history.length ? history.map(h => `<div class="history-item"><span class="history-dot"></span><div><strong>${escapeHtml(h.changeType || "Cập nhật")}</strong> · ${escapeHtml(h.changedBy || "Hệ thống")}<div>${escapeHtml(h.oldValue || "—")} → ${escapeHtml(h.newValue || "—")}</div><small>${h.createdAt ? new Date(h.createdAt).toLocaleString("vi-VN") : ""}</small></div></div>`).join("") : '<p class="muted">Chưa có lịch sử.</p>'}</div>`;
  } catch (error) { content.innerHTML = '<div class="error-state" role="alert">Không tải được chi tiết. Hãy thử tải lại.</div><button class="btn btn-ghost" onclick="openReport(' + reportId + ')">Thử lại</button>'; }
}
async function responseError(response) { const text = await response.text(); try { return JSON.parse(text).message || text; } catch (_) { return text || `HTTP ${response.status}`; } }
async function changeStatus(reportId, status) {
  let confirmed = false, reason = "";
  if (["CLOSED", "WONT_FIX"].includes(status)) {
    confirmed = window.confirm(status === "CLOSED" ? "Xác nhận đóng báo cáo sau khi đã xử lý?" : "Xác nhận đánh dấu báo cáo là không sửa?");
    if (!confirmed) return;
    reason = window.prompt("Nhập lý do và tóm tắt cách xử lý (ít nhất 10 ký tự):", "");
    if (reason == null || reason.trim().length < 10) { showToast("Cần nhập lý do tối thiểu 10 ký tự.", "error"); return; }
  }
  const buttons = [...document.querySelectorAll(".status-chip")]; buttons.forEach(button => button.disabled = true);
  try {
    const response = await fetch(`${API_BASE}/${reportId}`, { method: "PATCH", headers: authHeaders(), body: JSON.stringify({ status, confirmStatusChange: confirmed, closeReason: reason || null }) });
    if (!response.ok) throw new Error(await responseError(response));
    showToast(`Đã cập nhật: ${status.replaceAll("_", " ")}`, "success"); await Promise.all([openReport(reportId), loadQueue(), loadStats()]);
  } catch (error) { showToast(error.message || "Cập nhật trạng thái thất bại.", "error"); buttons.forEach(button => button.disabled = false); }
}
async function assignToMe(reportId) {
  try {
    const response = await fetch(`${API_BASE}/${reportId}/assign`, { method: "POST", headers: authHeaders(), body: "{}" });
    if (!response.ok) throw new Error(await responseError(response));
    showToast("Bạn đã nhận phụ trách báo cáo.", "success"); await Promise.all([openReport(reportId), loadQueue(), loadStats(), loadUnassignedQueue()]);
  } catch (error) { showToast(error.message || "Không thể nhận báo cáo.", "error"); }
}
async function saveDevNotes(reportId) {
  const notes = document.getElementById("dev-notes-input")?.value || "";
  try {
    const response = await fetch(`${API_BASE}/${reportId}`, { method: "PATCH", headers: authHeaders(), body: JSON.stringify({ developmentNotes: notes }) });
    if (!response.ok) throw new Error(await responseError(response));
    showToast("Đã lưu ghi chú nội bộ.", "success");
  } catch (error) { showToast(error.message || "Không lưu được ghi chú.", "error"); }
}
async function submitDevComment(reportId) {
  const textarea = document.getElementById("dev-new-comment"), type = document.getElementById("comment-type-select")?.value || "PUBLIC";
  const button = document.getElementById("send-comment"), status = document.getElementById("comment-status");
  const text = textarea?.value.trim();
  if (!text) { if (status) status.textContent = "Nhập nội dung trước khi gửi."; textarea?.focus(); return; }
  button.disabled = true; button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi…'; if (status) status.textContent = "";
  try {
    const response = await fetch(`${API_BASE}/${reportId}/comments`, { method: "POST", headers: authHeaders(), body: JSON.stringify({ text, type }) });
    if (!response.ok) throw new Error(await responseError(response));
    showToast(type === "INTERNAL" ? "Đã gửi ghi chú nội bộ." : "Đã gửi cập nhật cho người báo cáo.", "success");
    await openReport(reportId);
  } catch (error) { if (status) status.textContent = error.message || "Không gửi được bình luận."; showToast(error.message || "Không gửi được bình luận.", "error"); button.disabled = false; button.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi bình luận'; }
}
async function loadUnassigned() {
  const content = document.getElementById("detail-content"), empty = document.getElementById("detail-empty");
  if (empty) empty.style.display = "none"; content.style.display = "block"; content.innerHTML = '<p class="muted" role="status">Đang tải báo cáo chưa giao…</p>';
  try {
    const response = await fetch(`${API_BASE}/unassigned?limit=50`, { headers: authHeaders() }); if (!response.ok) throw new Error(await responseError(response));
    const reports = await response.json();
    content.innerHTML = `<h2><i class="fa-solid fa-inbox"></i> Báo cáo chưa giao (${reports.length})</h2>${reports.length ? reports.map(r => `<article class="queue-card"><div class="qc-info"><strong>${escapeHtml(r.title)}</strong><div class="qc-meta">${escapeHtml(r.priority || "Chờ duyệt")} · ${escapeHtml(r.status || "OPEN")}</div></div><button type="button" class="btn btn-ghost" onclick="openReport(${r.id})">Chi tiết</button><button type="button" class="btn btn-dev" onclick="assignToMe(${r.id})">Nhận việc</button></article>`).join("") : '<p class="muted">Không có báo cáo nào đang chờ nhận.</p>'}`;
  } catch (error) { content.innerHTML = '<p class="error-state" role="alert">Không tải được danh sách. Vui lòng thử lại.</p><button class="btn btn-ghost" onclick="loadUnassigned()">Thử lại</button>'; }
}
function connectNotifications() {
  if (sseSource || !navigator.onLine) return;
  const token = localStorage.getItem("token"); if (!token) return;
  sseSource = new EventSource(`/api/notifications/subscribe?token=${encodeURIComponent(token)}`);
  sseSource.addEventListener("connected", () => { retryDelay = 1500; const bell = document.getElementById("bell-icon"); if (bell) bell.style.color = "var(--green)"; });
  ["new-report", "report-updated", "report-comment", "report-reviewed"].forEach(eventName => {
    sseSource.addEventListener(eventName, event => {
      let data = {}; try { data = JSON.parse(event.data); } catch (_) {}
      showToast(data.message || data.title || "Có cập nhật báo cáo mới.", "success");
      loadQueue(); loadStats(); loadUnassignedQueue();
      const id = data.reportId || data.id; if (id && String(id) === String(currentReportId)) openReport(id);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") { try { new Notification("Beca — cập nhật báo cáo", { body: data.message || data.title || "Có cập nhật mới." }); } catch (_) {} }
    });
  });
  sseSource.onerror = () => { if (sseSource) sseSource.close(); sseSource = null; const bell = document.getElementById("bell-icon"); if (bell) bell.style.color = ""; clearTimeout(retryTimer); if (navigator.onLine) { retryTimer = setTimeout(connectNotifications, retryDelay); retryDelay = Math.min(retryDelay * 2, 30000); } };
}
function toggleSSE() { if (sseSource) { sseSource.close(); sseSource = null; clearTimeout(retryTimer); showToast("Đã tắt thông báo realtime."); } else { connectNotifications(); showToast("Đang kết nối thông báo…"); } }
function startSSEListener() { connectNotifications(); }
function openLightbox(src) { const box = document.getElementById("img-lightbox"), image = document.getElementById("lightbox-img"); if (box && image) { image.src = src; box.style.display = "flex"; } }
function closeLightbox() { const box = document.getElementById("img-lightbox"); if (box) box.style.display = "none"; }
function logout() { if (sseSource) sseSource.close(); clearTimeout(retryTimer); localStorage.removeItem("authUser"); localStorage.removeItem("token"); location.href = "/login.html"; }
window.addEventListener("online", connectNotifications);
window.addEventListener("offline", () => { if (sseSource) sseSource.close(); sseSource = null; showToast("Mất kết nối mạng. Sẽ tự kết nối lại.", "error"); });
window.addEventListener("beforeunload", () => { if (sseSource) sseSource.close(); clearTimeout(retryTimer); });
document.addEventListener("keydown", event => { if (event.key === "Escape") closeLightbox(); });
document.addEventListener("DOMContentLoaded", () => {
  if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  connectNotifications(); loadStats(); loadQueue(); loadUnassignedQueue();
  setInterval(() => { loadStats(); loadQueue(); loadUnassignedQueue(); }, 60000);
});
