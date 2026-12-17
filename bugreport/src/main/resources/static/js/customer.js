/* ============================================================
   BugReport — customer.js  (trang dành riêng cho CUSTOMER / role USER)
   ============================================================ */
(() => {
  const B = window.Beca;
  if (!B.guard(["USER"])) return;
  B.mountNav();

  const API = "/api/reports";
  const $ = id => document.getElementById(id);
  const container = $("reports-container"), modal = $("report-modal"), modalBody = $("modal-body");
  let allReports = [];
  let openId = null;

  /* ───────── danh sách ───────── */
  async function loadReports() {
    if (!allReports.length) container.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:60px 20px;color:var(--text-dim)"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.8rem"></i></div>';
    try {
      allReports = await B.api(`${API}/my`);
      renderStats();
      renderList();
    } catch (error) {
      container.innerHTML = `<div class="error-state" style="grid-column:1/-1;padding:40px;text-align:center"><i class="fa-solid fa-triangle-exclamation"></i> ${B.esc(error.message || "Không tải được báo cáo.")} <button class="btn btn-ghost btn-sm" id="retry-load" type="button">Thử lại</button></div>`;
      const retry = $("retry-load"); if (retry) retry.addEventListener("click", loadReports);
    }
  }
  function renderStats() {
    $("stat-total").textContent = allReports.length;
    $("stat-pending").textContent = allReports.filter(r => !r.priority).length;
    $("stat-progress").textContent = allReports.filter(r => r.status === "IN_PROGRESS").length;
    $("stat-resolved").textContent = allReports.filter(r => ["RESOLVED", "CLOSED"].includes(r.status)).length;
  }
  function filtered() {
    const search = $("search-input").value.trim().toLowerCase(), status = $("filter-status").value, priority = $("filter-priority").value;
    return allReports.filter(r =>
      (!search || (r.title || "").toLowerCase().includes(search)) &&
      (!status || r.status === status) &&
      (!priority || (priority === "PENDING" ? !r.priority : r.priority === priority)));
  }
  function renderList() {
    const reports = filtered();
    if (!reports.length) {
      container.innerHTML = `<div style="grid-column:1/-1;padding:60px;text-align:center;color:var(--text-muted)"><div style="font-size:3rem;margin-bottom:12px">${allReports.length ? "🔎" : "🎯"}</div>
        <p>${allReports.length ? "Không có báo cáo nào khớp bộ lọc." : "Bạn chưa gửi báo cáo nào. Nhấn “Báo cáo lỗi mới” để bắt đầu."}</p></div>`;
      return;
    }
    container.replaceChildren();
    reports.forEach((report, index) => {
      const card = document.createElement("div");
      card.className = "card report-card fade-in";
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.style.cssText = `animation-delay:${index * 25}ms;cursor:pointer;padding:18px`;
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:start;gap:12px;margin-bottom:10px">
          <h4 style="flex:1;margin:0;word-break:break-word">${B.esc(report.title)}</h4>${B.sevBadge(report)}
        </div>
        <p style="color:var(--text-muted);font-size:.9rem;margin:0 0 12px;line-height:1.4">${B.esc((report.description || "").substring(0, 110))}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:.82rem;color:var(--text-dim)">
          <span>${B.esc(B.label("status", report.status))}</span><span>•</span>
          <span>${report.assignee ? "Phụ trách: " + B.esc(report.assignee) : "Chưa có người phụ trách"}</span><span>•</span>
          <span>${report.createdAt ? new Date(report.createdAt).toLocaleDateString("vi-VN") : ""}</span>
        </div>`;
      const open = () => openReport(report.id);
      card.addEventListener("click", open);
      card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      container.append(card);
    });
  }

  /* ───────── chi tiết + chat ───────── */
  function showModal() { modal.classList.remove("hidden"); }
  function closeModal() {
    modal.classList.add("hidden");
    BecaChat.unmount();
    openId = null;
    if (location.hash) history.replaceState(null, "", location.pathname);
  }

  async function openReport(reportId) {
    openId = reportId;
    showModal();
    modalBody.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-dim)"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.4rem"></i></div>';
    try {
      const report = await B.api(`${API}/${reportId}`);
      modalBody.innerHTML = `
        <div id="detail-head"></div>
        <div class="section-title" style="margin-top:20px"><i class="fa-solid fa-comments"></i> Chat với developer</div>
        <div id="chat-root"></div>
        <details class="fold" id="extras-fold"><summary>Bình luận &amp; lịch sử xử lý</summary><div id="extras" style="margin-top:12px"></div></details>
        <div style="text-align:right;margin-top:16px"><button class="btn btn-ghost" id="modal-close-2" type="button">Đóng</button></div>`;
      $("modal-close-2").addEventListener("click", closeModal);
      renderHead(report);
      BecaChat.mount($("chat-root"), reportId, { title: "Trao đổi về báo cáo này" });
      loadExtras(reportId);
    } catch (error) {
      modalBody.innerHTML = `<div class="error-state" role="alert">${B.esc(error.message || "Không mở được báo cáo.")}</div><div style="text-align:right;margin-top:12px"><button class="btn btn-ghost" id="modal-close-2" type="button">Đóng</button></div>`;
      $("modal-close-2").addEventListener("click", closeModal);
    }
  }
  function renderHead(report) {
    const el = $("detail-head"); if (!el) return;
    el.innerHTML = `
      <h2 style="margin:0 0 8px;word-break:break-word">${B.esc(report.title)}</h2>
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;font-size:.9rem">${B.sevBadge(report)}
        <span class="badge badge-${B.esc((report.status || "open").toLowerCase().replace("in_progress", "progress"))}">${B.esc(B.label("status", report.status))}</span></div>
      ${report.priority ? "" : '<p class="muted" style="margin-top:10px;font-size:.84rem"><i class="fa-regular fa-clock"></i> Báo cáo đang chờ developer/admin duyệt và đánh giá mức độ.</p>'}
      <div class="detail-grid">
        <div><span>Nhóm lỗi</span><b>${B.esc(B.label("category", report.category, "Khác"))}</b></div>
        <div><span>Người phụ trách</span><b>${B.esc(report.assignee || "Chưa có")}</b></div>
        <div><span>Ngày gửi</span><b>${report.createdAt ? new Date(report.createdAt).toLocaleString("vi-VN") : "—"}</b></div>
      </div>
      <div class="detail-description">${B.esc(report.description || "Không có mô tả.")}</div>
      ${report.image ? `<img src="${B.esc(report.image)}" alt="Ảnh chụp màn hình" style="max-width:100%;max-height:300px;border-radius:8px;margin-top:12px;border:1px solid var(--border)">` : ""}`;
  }
  async function loadExtras(reportId) {
    const el = $("extras"); if (!el) return;
    try {
      const [comments, history] = await Promise.all([B.api(`${API}/${reportId}/comments`), B.api(`${API}/${reportId}/history`)]);
      el.innerHTML = `
        <div class="section-title">Bình luận (${comments.length})</div>
        ${comments.length ? comments.map(c => `<article class="comment-item"><div class="comment-header"><strong>${B.esc(c.author || "Developer")}</strong><small>${c.createdAt ? new Date(c.createdAt).toLocaleString("vi-VN") : ""}</small></div><div class="comment-content">${B.esc(c.text)}</div></article>`).join("") : '<p class="muted">Chưa có bình luận.</p>'}
        <div class="section-title" style="margin-top:14px">Lịch sử (${history.length})</div>
        ${history.length ? history.map(h => `<div class="history-item"><span class="history-dot"></span><div><strong>${B.esc(h.changeType || "Cập nhật")}</strong> · ${B.esc(h.changedBy || "Hệ thống")}<div>${B.esc(h.oldValue || "—")} → ${B.esc(h.newValue || "—")}</div><small>${h.createdAt ? new Date(h.createdAt).toLocaleString("vi-VN") : ""}</small></div></div>`).join("") : '<p class="muted">Chưa có lịch sử.</p>'}`;
    } catch (_) { el.innerHTML = '<p class="muted">Không tải được bình luận/lịch sử.</p>'; }
  }

  /* ───────── tạo báo cáo ───────── */
  function showCreateForm() {
    openId = null;
    BecaChat.unmount();
    showModal();
    modalBody.innerHTML = `
      <h2 style="margin:0 0 16px">Gửi báo cáo lỗi</h2>
      <form id="create-form" style="display:flex;flex-direction:column;gap:16px" novalidate>
        <div><label class="field-label" for="new-title">Tiêu đề *</label><input class="input" id="new-title" maxlength="200" placeholder="Mô tả ngắn gọn lỗi bạn gặp" required></div>
        <div><label class="field-label" for="new-desc">Mô tả chi tiết</label><textarea class="input" id="new-desc" style="min-height:100px;resize:vertical" placeholder="Bạn đang làm gì, điều gì xảy ra, bạn mong đợi điều gì…"></textarea></div>
        <div><label class="field-label" for="new-steps">Các bước tái hiện (tuỳ chọn)</label><textarea class="input" id="new-steps" style="min-height:70px;resize:vertical" placeholder="1. Mở trang…  2. Nhấn nút…"></textarea></div>
        <div><label class="field-label" for="new-category">Nhóm lỗi</label>
          <select class="input" id="new-category"><option value="UI">Giao diện</option><option value="API">API / Mạng</option><option value="PERFORMANCE">Hiệu năng</option><option value="SECURITY">Bảo mật</option><option value="OTHER" selected>Khác</option></select></div>
        <div><label class="field-label" for="new-image">Ảnh chụp màn hình (tuỳ chọn, tối đa 5MB)</label><input class="input" type="file" id="new-image" accept="image/*"></div>
        <div class="ai-note"><i class="fa-solid fa-wand-magic-sparkles"></i><div>Bạn không cần chọn mức độ nghiêm trọng. Developer/admin sẽ duyệt báo cáo và đánh giá mức độ — bạn sẽ nhận thông báo ngay khi có kết quả.</div></div>
        <p class="status-line" id="create-status" role="status"></p>
        <div style="display:flex;gap:12px"><button type="button" class="btn btn-ghost" id="create-cancel" style="flex:1">Hủy</button>
          <button type="submit" class="btn btn-primary" id="create-submit" style="flex:1"><i class="fa-solid fa-paper-plane"></i> Gửi báo cáo</button></div>
      </form>`;
    $("create-cancel").addEventListener("click", closeModal);
    $("create-form").addEventListener("submit", submitReport);
    $("new-title").focus();
  }
  async function submitReport(event) {
    event.preventDefault();
    const status = $("create-status"), submit = $("create-submit");
    const title = $("new-title").value.trim();
    if (!title) { status.textContent = "Vui lòng nhập tiêu đề."; status.className = "status-line error"; $("new-title").focus(); return; }
    const file = $("new-image").files[0];
    if (file && file.size > 5 * 1024 * 1024) { status.textContent = "Ảnh vượt quá 5MB."; status.className = "status-line error"; return; }
    submit.disabled = true; submit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi…'; status.textContent = "";
    try {
      const image = file ? await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = e => resolve(e.target.result); r.onerror = reject; r.readAsDataURL(file); }) : null;
      const me = B.user();
      const description = $("new-desc").value.trim();
      await B.api(API, { method: "POST", body: JSON.stringify({
        title, description, image, category: $("new-category").value, url: location.href, reporterType: "USER",
        reporterName: me.username || "", reporterEmail: me.email || "", browserInfo: navigator.userAgent,
        consoleErrors: "[]", steps: $("new-steps").value.trim() || description, version: ""
      }) });
      closeModal();
      B.toast("Đã gửi báo cáo. Bạn sẽ nhận thông báo khi báo cáo được duyệt.", "success");
      loadReports();
    } catch (error) {
      status.textContent = error.message || "Không gửi được báo cáo."; status.className = "status-line error";
      submit.disabled = false; submit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi báo cáo';
    }
  }

  /* ───────── sự kiện ───────── */
  $("newReportBtn").addEventListener("click", showCreateForm);
  $("modal-close").addEventListener("click", closeModal);
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.classList.contains("hidden")) closeModal(); });
  $("search-input").addEventListener("input", renderList);
  $("filter-status").addEventListener("change", renderList);
  $("filter-priority").addEventListener("change", renderList);
  $("btn-clear-filters").addEventListener("click", () => { $("search-input").value = ""; $("filter-status").value = ""; $("filter-priority").value = ""; renderList(); });

  // Cập nhật realtime: báo cáo được duyệt / đổi trạng thái / có bình luận mới
  ["report-updated", "report-reviewed", "report-comment"].forEach(name => B.on(name, async data => {
    await loadReports();
    if (openId && data && String(data.reportId) === String(openId)) {
      try { renderHead(await B.api(`${API}/${openId}`)); loadExtras(openId); } catch (_) { /* giữ nguyên */ }
    }
  }));
  B.onOpenReport(openReport);
  window.addEventListener("hashchange", () => { const id = B.hashReportId(); if (id) openReport(id); });

  loadReports().then(() => { const id = B.hashReportId(); if (id) openReport(id); });
})();
