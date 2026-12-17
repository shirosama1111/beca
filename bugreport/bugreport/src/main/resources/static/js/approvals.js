/* ============================================================
   BugReport — approvals.js  (DEVELOPER + ADMIN duyệt báo cáo, chọn mức độ)
   ============================================================ */
(() => {
  const B = window.Beca;
  if (!B.guard(["DEVELOPER", "ADMIN"])) return;
  B.mountNav();

  const root = document.getElementById("reports"), status = document.getElementById("status");
  const SEVERITIES = [
    ["LOW", "Thấp", "Ảnh hưởng nhỏ, có cách khắc phục tạm."],
    ["MEDIUM", "Trung bình", "Lỗi một phần chức năng, vẫn dùng được."],
    ["HIGH", "Cao", "Chức năng quan trọng lỗi, nhiều người bị ảnh hưởng."],
    ["CRITICAL", "Nghiêm trọng", "Ngừng hệ thống, mất/lộ dữ liệu hoặc lỗ hổng bảo mật."]
  ];
  const SOURCE_TEXT = { RULE_ML: "rule + ML", RULE: "rule", ML: "mô hình ML", DEFAULT: "mặc định (chưa có tín hiệu)" };
  if (B.user().role === "ADMIN") document.getElementById("rules-link").hidden = false;

  function setStatus(message, kind = "") { status.textContent = message; status.className = `status-line ${kind}`; }

  function pickerHtml(reportId, selected) {
    return `<div class="sev-picker" role="radiogroup" aria-label="Mức độ nghiêm trọng">${SEVERITIES.map(([value, text, hint]) => `
      <label class="sev-option ${value}">
        <input type="radio" name="sev-${B.esc(reportId)}" value="${value}" ${value === selected ? "checked" : ""}>
        <span class="sev-card"><b>${text}</b><small>${hint}</small></span>
      </label>`).join("")}</div>`;
  }

  async function load() {
    root.innerHTML = '<p class="muted"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải…</p>';
    setStatus("");
    try {
      const reports = await B.api("/api/reports/pending-approval");
      if (!reports.length) {
        root.innerHTML = '<div class="empty-state"><div class="empty-icon">✅</div><p>Không có báo cáo nào chờ duyệt.</p></div>';
        return;
      }
      root.replaceChildren();
      reports.forEach(report => {
        const card = document.createElement("article");
        card.className = "card approve-card";
        card.dataset.id = report.id;
        card.innerHTML = `
          <h2>#${B.esc(report.id)} — ${B.esc(report.title || "Báo cáo không có tiêu đề")}</h2>
          <div class="approve-meta"><span><i class="fa-solid fa-user"></i> ${B.esc(report.reporterName || "Không rõ")}</span>
            <span><i class="fa-solid fa-tag"></i> ${B.esc(B.label("category", report.category, "Khác"))}</span>
            <span><i class="fa-regular fa-clock"></i> ${report.createdAt ? new Date(report.createdAt).toLocaleString("vi-VN") : ""}</span>
            <a href="/developer.html#report-${B.esc(report.id)}" style="color:var(--cyan)">Xem chi tiết &amp; chat →</a></div>
          <div class="approve-desc">${B.esc(report.description || "Không có mô tả.")}</div>
          <div class="suggest-box" data-suggest><i class="fa-solid fa-spinner fa-spin"></i> Đang phân tích gợi ý mức độ…</div>
          <div class="chip-label" style="margin-bottom:8px">Chọn mức độ nghiêm trọng</div>
          <div data-picker>${pickerHtml(report.id, "MEDIUM")}</div>
          <div class="approve-actions"><button type="button" class="btn btn-primary" data-approve="${B.esc(report.id)}"><i class="fa-solid fa-check"></i> Duyệt báo cáo</button>
            <span class="muted" style="font-size:.8rem">Người gửi sẽ nhận thông báo kèm mức độ bạn chọn.</span></div>`;
        root.append(card);
        loadSuggestion(report.id, card);
      });
    } catch (error) {
      root.innerHTML = `<div class="error-state">${B.esc(error.message || "Không thể tải báo cáo.")}</div>`;
    }
  }

  async function loadSuggestion(reportId, card) {
    const box = card.querySelector("[data-suggest]");
    try {
      const data = await B.api(`/api/reports/${reportId}/severity-suggestion`);
      const text = (SEVERITIES.find(s => s[0] === data.recommended) || [])[1] || data.recommended;
      const rules = (data.rules || []).map(r => `${B.esc(r.name)} (${B.esc(B.label("priority", r.severity))})`).join(", ");
      box.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles" style="color:var(--violet)"></i> Gợi ý: <b>${B.esc(text)}</b> — dựa trên ${B.esc(SOURCE_TEXT[data.source] || data.source)}.
        <br>Rule khớp: ${rules || "<i>không có</i>"}${data.mlSeverity ? `<br>ML đề xuất: <b>${B.esc(B.label("priority", data.mlSeverity))}</b> (độ tin cậy ${Math.round((data.mlConfidence || 0) * 100)}%)` : "<br>ML: chưa sẵn sàng"}`;
      const input = card.querySelector(`input[value="${data.recommended}"]`);
      if (input) {
        input.checked = true;
        input.closest(".sev-option").insertAdjacentHTML("afterbegin", '<span class="rec-tag">Gợi ý</span>');
      }
    } catch (_) { box.textContent = "Không lấy được gợi ý tự động — hãy chọn mức độ theo đánh giá của bạn."; }
  }

  root.addEventListener("click", async event => {
    const button = event.target.closest("[data-approve]");
    if (!button) return;
    const card = button.closest("article");
    const picked = card.querySelector('input[type="radio"]:checked');
    if (!picked) { setStatus("Hãy chọn một mức độ trước khi duyệt.", "error"); return; }
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang duyệt…';
    try {
      await B.api(`/api/reports/${encodeURIComponent(button.dataset.approve)}/approve`, { method: "POST", body: JSON.stringify({ priority: picked.value }) });
      setStatus(`Đã duyệt báo cáo #${button.dataset.approve} với mức độ ${B.label("priority", picked.value)}.`, "success");
      await load();
    } catch (error) {
      setStatus(error.message || "Không thể duyệt báo cáo.", "error");
      button.disabled = false;
      button.innerHTML = '<i class="fa-solid fa-check"></i> Duyệt báo cáo';
    }
  });

  document.getElementById("refresh").addEventListener("click", load);
  B.on("new-report", load);
  load();
})();
