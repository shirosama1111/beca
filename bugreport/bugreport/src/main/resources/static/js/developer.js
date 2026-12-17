/* ============================================================
   BugReport — Developer Portal: hàng đợi, xử lý báo cáo, chat với customer
   (trang dành cho DEVELOPER và ADMIN)
   ============================================================ */
const B = window.Beca;
const API_BASE = "/api/reports";
let currentReportId = null;
let chatMountedFor = null;
let searchDebounce = null;
let activeRequest = 0;
const allowed = B.guard(["DEVELOPER", "ADMIN"]);
if (allowed) B.mountNav();

const currentUser = () => B.user();
const escapeHtml = B.esc;
const showToast = (message, type = "success") => B.toast(message, type);
function debounceSearch() { clearTimeout(searchDebounce); searchDebounce = setTimeout(loadQueue, 300); }
const isAdmin = () => currentUser().role === "ADMIN";

async function loadStats() {
  try {
    const username = currentUser().username || "";
    const [stats, mine] = await Promise.all([
      B.api(`${API_BASE}/stats/overview`),
      B.api(`${API_BASE}?assignee=${encodeURIComponent(username)}`)
    ]);
    [["ds-open", stats.OPEN], ["ds-progress", stats.IN_PROGRESS], ["ds-resolved", stats.RESOLVED]]
      .forEach(([id, n]) => { const el = document.getElementById(id); if (el) el.textContent = n || 0; });
    const mineEl = document.getElementById("ds-mine");
    if (mineEl) mineEl.textContent = mine.filter(r => !["RESOLVED", "CLOSED", "WONT_FIX"].includes(r.status)).length;
  } catch (error) { showToast("Không tải được thống kê. Vui lòng thử tải lại.", "error"); }
}

async function loadQueue() {
  const sidebar = document.getElementById("sidebar-list");
  if (!sidebar) return;
  const requestId = ++activeRequest;
  sidebar.innerHTML = '<div class="muted" role="status" style="padding:16px;text-align:center"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách…</div>';
  try {
    const params = new URLSearchParams();
    const status = document.getElementById("dev-filter-status")?.value;
    const priority = document.getElementById("dev-filter-priority")?.value;
    const search = document.getElementById("dev-search")?.value.trim();
    const scope = document.getElementById("dev-filter-scope")?.value;
    const username = currentUser().username || "";
    if (status) params.set("status", status);
    if (priority) params.set("priority", priority);
    if (search) params.set("search", search);
    let reports = await B.api(`${API_BASE}${params.toString() ? `?${params}` : ""}`);
    if (requestId !== activeRequest) return;
    if (scope === "mine") reports = reports.filter(r => r.assignee === username);
    else if (scope === "unassigned") reports = reports.filter(r => !r.assignee);
    else if (scope === "pending") reports = reports.filter(r => !r.priority);

    sidebar.replaceChildren();
    if (!reports.length) { sidebar.innerHTML = '<div class="empty-state" style="padding:20px">Không có báo cáo phù hợp.</div>'; return; }
    reports.forEach((report, index) => {
      const item = document.createElement("button");
      item.type = "button";
      item.dataset.id = report.id;
      item.className = `assigned-item fade-in${String(currentReportId) === String(report.id) ? " active" : ""}`;
      item.style.animationDelay = `${index * 20}ms`;
      item.innerHTML = `<div class="item-title">#${escapeHtml(report.id)} ${escapeHtml(report.title || "Không có tiêu đề")}</div>
        <div class="item-meta">${B.sevBadge(report)}<span>${escapeHtml(B.label("status", report.status))}</span>${report.assignee === username ? "<span>· Của tôi</span>" : (report.assignee ? "" : "<span>· Chưa giao</span>")}</div>`;
      item.addEventListener("click", () => openReport(report.id, item));
      sidebar.append(item);
    });
  } catch (error) {
    if (requestId === activeRequest) sidebar.innerHTML = `<div class="error-state" role="alert">${escapeHtml(error.message || "Không tải được queue. Kiểm tra kết nối rồi thử lại.")}</div>`;
  }
}

function renderReport(report, comments, history) {
  const isAssigned = report.assignee === currentUser().username;
  const canChangeStatus = isAssigned || isAdmin();
  const statuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED", "WONT_FIX"];
  const top = document.getElementById("dv-top"), bottom = document.getElementById("dv-bottom");
  if (!top || !bottom) return;
  top.innerHTML = `
    <div class="action-bar"><strong style="flex:1;min-width:200px">#${report.id} — ${escapeHtml(report.title)}</strong>
      ${isAssigned ? '<span class="badge badge-progress">Đang phụ trách</span>' : (report.assignee ? `<span class="badge">Phụ trách: ${escapeHtml(report.assignee)}</span>` : "")}
      ${!report.assignee || (!isAssigned && isAdmin()) ? `<button type="button" class="btn btn-dev" onclick="assignToMe(${report.id}, ${Boolean(report.assignee)})"><i class="fa-solid fa-hand-pointer"></i> ${report.assignee ? "Nhận lại" : "Nhận xử lý"}</button>` : ""}
      <button type="button" class="btn btn-ghost" aria-label="Tải lại" onclick="openReport(${report.id})"><i class="fa-solid fa-rotate"></i> Tải lại</button></div>
    ${report.priority ? "" : `<div class="pill-info" style="margin-bottom:12px"><i class="fa-regular fa-clock"></i> Báo cáo chưa được duyệt — chưa có mức độ. <a href="/approvals.html" style="color:inherit;text-decoration:underline">Đi tới trang duyệt</a></div>`}
    <p class="muted">Người gửi: ${escapeHtml(report.reporterName || "Người dùng")} · Mức độ: ${B.sevBadge(report)} · Nhóm lỗi: ${escapeHtml(B.label("category", report.category, "Khác"))} · Phụ trách: ${escapeHtml(report.assignee || "Chưa có")}</p>
    <div class="section-title">Mô tả</div><div class="detail-description">${escapeHtml(report.description || "Không có mô tả.")}</div>
    ${report.url ? `<p><a class="report-url" target="_blank" rel="noopener noreferrer" href="${escapeHtml(report.url)}">Mở URL báo cáo <i class="fa-solid fa-arrow-up-right-from-square"></i></a></p>` : ""}
    ${report.image ? `<div class="section-title">Ảnh đính kèm</div><img class="screenshot-thumb" alt="Ảnh báo cáo" src="${escapeHtml(report.image)}" onclick="openLightbox(this.src)">` : ""}
    ${report.consoleErrors && report.consoleErrors !== "[]" ? `<div class="section-title">Console errors</div><pre class="console-block">${escapeHtml(report.consoleErrors)}</pre>` : ""}
    <div class="section-title">Trạng thái</div>
    <div class="status-chips">${statuses.map(s => `<button type="button" class="status-chip ${report.status === s ? `chip-active-${s}` : ""}" ${report.status === s || !canChangeStatus ? "disabled" : ""} onclick="changeStatus(${report.id},'${s}')">${escapeHtml(B.label("status", s))}</button>`).join("")}</div>
    ${canChangeStatus ? "" : '<p class="muted" style="font-size:.8rem;margin-top:-8px">Hãy bấm “Nhận xử lý” trước khi đổi trạng thái.</p>'}`;

  bottom.innerHTML = `
    <div class="section-title">Ghi chú nội bộ</div>
    <div class="dev-notes-area"><textarea id="dev-notes-input" maxlength="10000" placeholder="Ghi chú chỉ hiển thị với đội ngũ phát triển…">${escapeHtml(report.developmentNotes || "")}</textarea>
      <button type="button" class="btn btn-dev" onclick="saveDevNotes(${report.id})"><i class="fa-solid fa-floppy-disk"></i> Lưu ghi chú</button></div>
    <div class="section-title">Bình luận hồ sơ (${comments.length})</div>
    <div id="dev-comments-list">${comments.length ? comments.map(c => `<article class="comment-item"><div class="comment-header"><strong>${escapeHtml(c.author || "Người dùng")}</strong><span class="comment-type">${c.type === "INTERNAL" ? "Nội bộ" : "Công khai"}</span></div><div class="comment-content">${escapeHtml(c.text)}</div><small>${c.createdAt ? new Date(c.createdAt).toLocaleString("vi-VN") : ""}</small></article>`).join("") : '<p class="muted">Chưa có bình luận nào.</p>'}</div>
    <div class="comment-form"><label for="comment-type-select">Loại bình luận</label>
      <select id="comment-type-select" class="input"><option value="INTERNAL">Ghi chú nội bộ (chỉ đội ngũ thấy)</option><option value="PUBLIC">Công khai (customer cũng thấy)</option></select>
      <textarea id="dev-new-comment" class="input" maxlength="4000" rows="3" placeholder="Bình luận lưu vào hồ sơ báo cáo. Muốn trao đổi nhanh với customer hãy dùng khung Chat ở trên."></textarea>
      <button id="send-comment" type="button" class="btn btn-dev" onclick="submitDevComment(${report.id})"><i class="fa-solid fa-paper-plane"></i> Gửi bình luận</button>
      <p id="comment-status" role="status" class="muted"></p></div>
    <div class="section-title">Lịch sử (${history.length})</div>
    <div>${history.length ? history.map(h => `<div class="history-item"><span class="history-dot"></span><div><strong>${escapeHtml(h.changeType || "Cập nhật")}</strong> · ${escapeHtml(h.changedBy || "Hệ thống")}<div>${escapeHtml(h.oldValue || "—")} → ${escapeHtml(h.newValue || "—")}</div><small>${h.createdAt ? new Date(h.createdAt).toLocaleString("vi-VN") : ""}</small></div></div>`).join("") : '<p class="muted">Chưa có lịch sử.</p>'}</div>`;
}

async function openReport(reportId, itemEl) {
  const sameReport = String(currentReportId) === String(reportId);
  currentReportId = reportId;
  document.querySelectorAll(".assigned-item").forEach(el => el.classList.toggle("active", String(el.dataset.id) === String(reportId)));
  if (itemEl) itemEl.classList.add("active");
  const empty = document.getElementById("detail-empty"), content = document.getElementById("detail-content");
  if (!content) return;
  if (empty) empty.style.display = "none";
  content.style.display = "block";
  if (!sameReport || !document.getElementById("dv-top")) {
    chatMountedFor = null;
    BecaChat.unmount();
    content.innerHTML = `<div id="dv-top"><p class="muted" role="status"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải báo cáo…</p></div>
      <div class="section-title"><i class="fa-solid fa-comments"></i> Chat với người báo cáo</div><div id="dv-chat"></div><div id="dv-bottom"></div>`;
  }
  try {
    const [report, comments, history] = await Promise.all([
      B.api(`${API_BASE}/${reportId}`),
      B.api(`${API_BASE}/${reportId}/comments`).catch(() => []),
      B.api(`${API_BASE}/${reportId}/history`).catch(() => [])
    ]);
    if (String(currentReportId) !== String(reportId)) return;
    renderReport(report, comments, history);
    if (chatMountedFor !== reportId) {
      chatMountedFor = reportId;
      BecaChat.mount(document.getElementById("dv-chat"), reportId, { title: `Chat với ${report.reporterName || "người báo cáo"}` });
    }
  } catch (error) {
    content.innerHTML = `<div class="error-state" role="alert">${escapeHtml(error.message || "Không tải được chi tiết. Hãy thử tải lại.")}</div><button class="btn btn-ghost" onclick="openReport(${Number(reportId)})">Thử lại</button>`;
    chatMountedFor = null;
  }
}

async function changeStatus(reportId, status) {
  let confirmed = false, reason = "";
  if (["CLOSED", "WONT_FIX"].includes(status)) {
    confirmed = window.confirm(status === "CLOSED" ? "Xác nhận đóng báo cáo sau khi đã xử lý?" : "Xác nhận đánh dấu báo cáo là không sửa?");
    if (!confirmed) return;
    reason = window.prompt("Nhập lý do và tóm tắt cách xử lý (ít nhất 10 ký tự):", "");
    if (reason == null || reason.trim().length < 10) { showToast("Cần nhập lý do tối thiểu 10 ký tự.", "error"); return; }
  }
  const buttons = [...document.querySelectorAll(".status-chip")];
  buttons.forEach(button => button.disabled = true);
  try {
    await B.api(`${API_BASE}/${reportId}`, { method: "PATCH", body: JSON.stringify({ status, confirmStatusChange: confirmed, closeReason: reason || null }) });
    showToast(`Đã cập nhật: ${B.label("status", status)}`, "success");
    await Promise.all([openReport(reportId), loadQueue(), loadStats()]);
  } catch (error) { showToast(error.message || "Cập nhật trạng thái thất bại.", "error"); buttons.forEach(button => button.disabled = false); }
}

async function assignToMe(reportId, takeover) {
  try {
    // Admin tiếp nhận báo cáo đang do người khác phụ trách -> dùng PATCH; còn lại dùng "nhận xử lý".
    if (takeover && isAdmin()) await B.api(`${API_BASE}/${reportId}`, { method: "PATCH", body: JSON.stringify({ assignee: currentUser().username }) });
    else await B.api(`${API_BASE}/${reportId}/assign`, { method: "POST", body: "{}" });
    showToast("Bạn đã nhận phụ trách báo cáo.", "success");
    await Promise.all([openReport(reportId), loadQueue(), loadStats()]);
  } catch (error) { showToast(error.message || "Không thể nhận báo cáo.", "error"); }
}

async function saveDevNotes(reportId) {
  const notes = document.getElementById("dev-notes-input")?.value || "";
  try {
    await B.api(`${API_BASE}/${reportId}`, { method: "PATCH", body: JSON.stringify({ developmentNotes: notes }) });
    showToast("Đã lưu ghi chú nội bộ.", "success");
  } catch (error) { showToast(error.message || "Không lưu được ghi chú.", "error"); }
}

async function submitDevComment(reportId) {
  const textarea = document.getElementById("dev-new-comment"), type = document.getElementById("comment-type-select")?.value || "INTERNAL";
  const button = document.getElementById("send-comment"), status = document.getElementById("comment-status");
  const text = textarea?.value.trim();
  if (!text) { if (status) status.textContent = "Nhập nội dung trước khi gửi."; textarea?.focus(); return; }
  button.disabled = true; button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi…'; if (status) status.textContent = "";
  try {
    await B.api(`${API_BASE}/${reportId}/comments`, { method: "POST", body: JSON.stringify({ text, type }) });
    showToast(type === "INTERNAL" ? "Đã lưu ghi chú nội bộ." : "Đã gửi bình luận công khai.", "success");
    await openReport(reportId);
  } catch (error) {
    if (status) status.textContent = error.message || "Không gửi được bình luận.";
    showToast(error.message || "Không gửi được bình luận.", "error");
    button.disabled = false; button.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi bình luận';
  }
}

async function loadUnassigned() {
  const scope = document.getElementById("dev-filter-scope");
  if (scope) scope.value = "unassigned";
  document.getElementById("dev-filter-status").value = "";
  document.getElementById("dev-filter-priority").value = "";
  document.getElementById("dev-search").value = "";
  await loadQueue();
  showToast("Đang lọc các báo cáo chưa có người nhận.", "info");
}

function openLightbox(src) { const box = document.getElementById("img-lightbox"), image = document.getElementById("lightbox-img"); if (box && image) { image.src = src; box.style.display = "flex"; } }
function closeLightbox() { const box = document.getElementById("img-lightbox"); if (box) box.style.display = "none"; }
document.addEventListener("keydown", event => { if (event.key === "Escape") closeLightbox(); });

if (allowed) {
  // Realtime: cập nhật hàng đợi + báo cáo đang mở khi có thay đổi từ người khác
  const refresh = data => {
    loadQueue(); loadStats();
    if (data && currentReportId && String(data.reportId) === String(currentReportId)) {
      const typing = document.activeElement && ["TEXTAREA", "INPUT", "SELECT"].includes(document.activeElement.tagName)
        && document.getElementById("dv-bottom")?.contains(document.activeElement);
      if (!typing) openReport(currentReportId);
    }
  };
  ["new-report", "report-updated", "report-comment", "report-reviewed"].forEach(name => B.on(name, refresh));

  B.onOpenReport(id => openReport(id));
  window.addEventListener("hashchange", () => { const id = B.hashReportId(); if (id) openReport(id); });
  document.addEventListener("DOMContentLoaded", () => {
    loadStats();
    loadQueue();
    const id = B.hashReportId();
    if (id) openReport(id);
    setInterval(() => { loadStats(); loadQueue(); }, 60000);
  });
}
