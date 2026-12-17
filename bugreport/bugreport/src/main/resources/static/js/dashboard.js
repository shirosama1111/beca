/* ============================================================
   BugReport — dashboard.js  (tổng quan cho DEVELOPER / ADMIN)
   ============================================================ */
(() => {
  const B = window.Beca;
  if (!B.guard(["DEVELOPER", "ADMIN"])) return;
  B.mountNav();

  const API = "/api/reports";
  const $ = id => document.getElementById(id);
  const container = $("reports-container");
  const COLORS = { CRITICAL: "#f87171", HIGH: "#fb923c", MEDIUM: "#facc15", LOW: "#4ade80" };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  function animate(id, target) {
    const el = $(id); if (!el) return;
    const from = parseInt(el.textContent, 10) || 0, start = performance.now();
    const step = now => {
      const p = Math.min((now - start) / 600, 1);
      el.textContent = Math.round(from + (target - from) * p);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  async function loadStats() {
    try {
      const [overview, priority, pending] = await Promise.all([
        B.api(`${API}/stats/overview`), B.api(`${API}/stats/priority`), B.api(`${API}/pending-approval`)
      ]);
      animate("stat-open", overview.OPEN || 0); animate("stat-progress", overview.IN_PROGRESS || 0);
      animate("stat-resolved", overview.RESOLVED || 0); animate("stat-total", overview.TOTAL || 0);
      const total = Object.values(priority).reduce((a, b) => a + b, 0) || 1;
      $("priority-chart").innerHTML = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].map(key => `
        <div class="prio-row"><span>${B.sevBadge({ priority: key })}</span>
          <div class="prio-track"><div class="prio-bar" style="width:${Math.round((priority[key] || 0) / total * 100)}%;background:${COLORS[key]}"></div></div>
          <b>${priority[key] || 0}</b></div>`).join("");
      $("pending-count").textContent = pending.length;
      $("pending-banner").hidden = pending.length === 0;
    } catch (error) {
      B.toast(error.message || "Không tải được thống kê.", "error");
    }
  }

  async function loadReports() {
    container.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:60px 20px;color:var(--text-dim)"><i class="fa-solid fa-spinner fa-spin" style="font-size:1.8rem"></i></div>';
    try {
      const params = new URLSearchParams();
      const search = $("search-input").value.trim();
      if (search) params.set("search", search);
      ["status", "priority", "category"].forEach(key => { const v = $(`filter-${key}`).value; if (v) params.set(key, v); });
      const reports = await B.api(`${API}${params.toString() ? "?" + params : ""}`);
      if (!reports.length) {
        container.innerHTML = '<div style="grid-column:1/-1;padding:60px;text-align:center;color:var(--text-muted)"><div style="font-size:3rem;margin-bottom:12px">✨</div><p>Không có báo cáo nào.</p></div>';
        return;
      }
      container.replaceChildren();
      reports.forEach((report, index) => {
        const card = document.createElement("div");
        card.className = "card report-card fade-in";
        card.tabIndex = 0; card.setAttribute("role", "link");
        card.style.cssText = `animation-delay:${index * 20}ms;cursor:pointer;padding:18px`;
        card.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:start;gap:12px;margin-bottom:10px">
            <h4 style="flex:1;margin:0;word-break:break-word">#${B.esc(report.id)} ${B.esc(report.title)}</h4>${B.sevBadge(report)}</div>
          <p style="color:var(--text-muted);font-size:.9rem;margin:0 0 12px;line-height:1.4">${B.esc((report.description || "").substring(0, 100))}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;font-size:.82rem;color:var(--text-dim)">
            <span>${B.esc(B.label("status", report.status))}</span><span>•</span>
            <span>Gửi bởi ${B.esc(report.reporterName || "Ẩn danh")}</span><span>•</span>
            <span>${report.assignee ? "Phụ trách: " + B.esc(report.assignee) : "Chưa giao"}</span></div>`;
        const open = () => B.goToReport(report.id);
        card.addEventListener("click", open);
        card.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
        container.append(card);
      });
    } catch (error) {
      container.innerHTML = `<div class="error-state" style="grid-column:1/-1;padding:40px;text-align:center">${B.esc(error.message || "Không tải được báo cáo.")}</div>`;
    }
  }

  const reload = debounce(() => { loadStats(); loadReports(); }, 400);
  $("search-input").addEventListener("input", debounce(loadReports, 300));
  ["status", "priority", "category"].forEach(key => $(`filter-${key}`).addEventListener("change", loadReports));
  $("btn-clear-filters").addEventListener("click", () => { $("search-input").value = ""; ["status", "priority", "category"].forEach(k => { $(`filter-${k}`).value = ""; }); loadReports(); });
  ["new-report", "report-updated", "report-reviewed"].forEach(name => B.on(name, reload));

  loadStats();
  loadReports();
})();
