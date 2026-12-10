(() => {
  const token = localStorage.getItem("token");
  let user = {};
  try { user = JSON.parse(localStorage.getItem("authUser") || "{}"); } catch (_) { /* invalid session */ }
  if (!token || !["ADMIN", "DEVELOPER"].includes(user.role)) {
    location.href = "/login.html";
    return;
  }

  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const root = document.getElementById("reports");
  const status = document.getElementById("status");
  const priorities = [
    ["CRITICAL", "Nghiêm trọng"],
    ["HIGH", "Cao"],
    ["MEDIUM", "Trung bình"],
    ["LOW", "Thấp"]
  ];
  const esc = value => {
    const element = document.createElement("span");
    element.textContent = value == null ? "" : String(value);
    return element.innerHTML;
  };

  async function load() {
    root.textContent = "Đang tải…";
    status.textContent = "";
    try {
      const response = await fetch("/api/reports/pending-approval", { headers });
      if (!response.ok) throw new Error(`Không tải được danh sách (HTTP ${response.status}).`);
      const reports = await response.json();
      root.replaceChildren();
      if (!reports.length) {
        root.textContent = "Không có báo cáo chờ duyệt.";
        return;
      }
      reports.forEach(report => {
        const card = document.createElement("article");
        card.className = "card";
        card.style.cssText = "margin:12px 0;padding:18px";
        const options = priorities.map(([value, label]) => `<option value="${value}" ${report.priority === value ? "selected" : ""}>${label} (${value})</option>`).join("");
        card.innerHTML = `
          <h2 style="margin-bottom:8px">${esc(report.title || "Báo cáo không có tiêu đề")}</h2>
          <p class="muted" style="white-space:pre-wrap;margin-bottom:12px">${esc(report.description || "Không có mô tả.")}</p>
          <p class="muted" style="margin-bottom:12px">Người gửi: ${esc(report.reporterName || "Không rõ")} · Danh mục: ${esc(report.category || "OTHER")}</p>
          <label for="priority-${esc(report.id)}">Mức độ nghiêm trọng</label>
          <select class="input" id="priority-${esc(report.id)}" data-priority style="max-width:320px;margin:6px 0 14px">${options}</select>
          <div><button type="button" class="btn btn-primary" data-approve="${esc(report.id)}">Duyệt báo cáo</button></div>`;
        root.append(card);
      });
    } catch (error) {
      root.textContent = error.message || "Không thể tải báo cáo.";
    }
  }

  root.addEventListener("click", async event => {
    const button = event.target.closest("[data-approve]");
    if (!button) return;
    const card = button.closest("article");
    const priority = card.querySelector("[data-priority]").value;
    button.disabled = true;
    button.textContent = "Đang duyệt…";
    try {
      const response = await fetch(`/api/reports/${encodeURIComponent(button.dataset.approve)}/approve`, {
        method: "POST",
        headers,
        body: JSON.stringify({ priority })
      });
      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || `Không thể duyệt (HTTP ${response.status}).`);
      }
      status.textContent = "Đã duyệt báo cáo.";
      await load();
    } catch (error) {
      status.textContent = error.message || "Không thể duyệt báo cáo.";
      button.disabled = false;
      button.textContent = "Duyệt báo cáo";
    }
  });

  document.getElementById("refresh").addEventListener("click", load);
  load();
})();
