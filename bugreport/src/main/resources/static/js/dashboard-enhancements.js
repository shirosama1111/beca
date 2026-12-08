(() => {
  const token = localStorage.getItem("token");
  if (!token || token === "undefined" || token === "null") return;

  const user = (() => {
    try { return JSON.parse(localStorage.getItem("authUser") || "{}"); } catch (_) { return {}; }
  })();
  const bell = document.querySelector('[title="Notifications"]');
  if (!bell) return;

  bell.type = "button";
  bell.id = "notifications-toggle";
  bell.setAttribute("aria-label", "Mở thông báo");
  bell.setAttribute("aria-expanded", "false");
  bell.classList.add("notification-toggle");
  const badge = document.createElement("span");
  badge.className = "notification-count";
  badge.hidden = true;
  badge.setAttribute("aria-label", "Thông báo chưa đọc");
  bell.append(badge);

  const panel = document.createElement("section");
  panel.className = "notification-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Thông báo");
  panel.innerHTML = '<div class="notification-heading"><strong>Thông báo</strong><button type="button" class="notification-mark-read">Đánh dấu đã đọc</button></div><div class="notification-items" role="list" aria-live="polite"><p class="notification-empty">Chưa có thông báo mới.</p></div>';
  bell.parentElement.style.position = "relative";
  bell.parentElement.append(panel);

  const styles = document.createElement("style");
  styles.textContent = `
    .notification-toggle{position:relative}
    .notification-count{position:absolute;top:-5px;right:-5px;min-width:17px;height:17px;padding:0 4px;display:grid;place-items:center;border-radius:20px;background:#f87171;color:#fff;font:700 10px/1 system-ui;border:2px solid #0a0e1a}
    .notification-panel{position:absolute;top:calc(100% + 10px);right:0;width:min(360px,calc(100vw - 24px));max-height:420px;overflow:auto;z-index:500;background:var(--bg-2,#0f1526);border:1px solid var(--border-bright,rgba(99,179,237,.28));border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.45);color:var(--text,#e8f0fe)}
    .notification-panel[hidden]{display:none}.notification-heading{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:12px 14px;background:var(--bg-2,#0f1526);border-bottom:1px solid var(--border,rgba(99,179,237,.12))}
    .notification-mark-read{border:0;background:none;color:var(--cyan,#22d3ee);font:inherit;font-size:.78rem;cursor:pointer}.notification-items{padding:6px}.notification-empty{padding:18px 10px;text-align:center;color:var(--text-muted,#7b93c4);font-size:.85rem}
    .notification-item{display:block;width:100%;padding:11px 10px;text-align:left;background:transparent;border:0;border-bottom:1px solid var(--border,rgba(99,179,237,.12));color:inherit;cursor:pointer;font:inherit}.notification-item:hover{background:var(--surface,#1a2240)}.notification-item strong{display:block;font-size:.86rem}.notification-item span{display:block;margin-top:3px;color:var(--text-muted,#7b93c4);font-size:.77rem;line-height:1.4}.notification-item:last-child{border-bottom:0}
  `;
  document.head.append(styles);

  const items = panel.querySelector(".notification-items");
  let unread = 0;
  let source = null;
  let retryTimer = null;
  let reconnectDelay = 1500;
  let disposed = false;

  function updateBadge() {
    badge.hidden = unread === 0;
    badge.textContent = unread > 9 ? "9+" : String(unread);
    bell.classList.toggle("has-notifications", unread > 0);
  }

  function titleFor(type, payload) {
    const title = payload.title || `Báo cáo #${payload.reportId || payload.id || ""}`;
    if (type === "new-report") return `Báo cáo mới: ${title}`;
    if (type === "report-reviewed") return `Báo cáo đã được duyệt: ${title}`;
    if (type === "report-comment") return `Có bình luận mới: ${title}`;
    if (type === "report-updated") return `Báo cáo được cập nhật: ${title}`;
    return payload.message || `Cập nhật báo cáo: ${title}`;
  }

  function addNotification(type, payload = {}) {
    const empty = items.querySelector(".notification-empty");
    if (empty) empty.remove();
    const entry = document.createElement("button");
    entry.type = "button";
    entry.className = "notification-item";
    entry.setAttribute("role", "listitem");
    const heading = document.createElement("strong");
    heading.textContent = titleFor(type, payload);
    const description = document.createElement("span");
    description.textContent = payload.message || [payload.status, payload.priority].filter(Boolean).join(" · ") || "Mở báo cáo để xem chi tiết.";
    entry.append(heading, description);
    entry.addEventListener("click", () => {
      panel.hidden = true;
      bell.setAttribute("aria-expanded", "false");
      const reportId = payload.reportId || payload.id;
      if (reportId && typeof window.openReportModal === "function") window.openReportModal(reportId);
      if (typeof window.loadReports === "function") window.loadReports();
    });
    items.prepend(entry);
    while (items.children.length > 30) items.lastElementChild.remove();
    unread += 1;
    updateBadge();
    if (type === "new-report" && typeof window.loadReports === "function") window.loadReports();
    if ((type === "report-reviewed" || type === "report-updated" || type === "report-comment") && typeof window.loadMyReports === "function") window.loadMyReports();
    if ("Notification" in window && Notification.permission === "granted" && document.hidden) {
      try { new Notification(titleFor(type, payload), { body: description.textContent }); } catch (_) { /* browser may block system notices */ }
    }
  }

  function connect() {
    if (disposed || source || !navigator.onLine) return;
    source = new EventSource(`/api/notifications/subscribe?token=${encodeURIComponent(token)}`);
    source.addEventListener("connected", () => { reconnectDelay = 1500; bell.dataset.connection = "connected"; });
    ["new-report", "report-reviewed", "report-comment", "report-updated"].forEach(type => {
      source.addEventListener(type, event => {
        try { addNotification(type, JSON.parse(event.data)); } catch (_) { addNotification(type, { message: "Có cập nhật mới." }); }
      });
    });
    source.onerror = () => {
      if (source) source.close();
      source = null;
      bell.dataset.connection = "reconnecting";
      if (!disposed && navigator.onLine) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(connect, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, 30000);
      }
    };
  }

  bell.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    bell.setAttribute("aria-expanded", String(!panel.hidden));
  });
  panel.querySelector(".notification-mark-read").addEventListener("click", () => { unread = 0; updateBadge(); });
  document.addEventListener("click", event => {
    if (!panel.contains(event.target) && !bell.contains(event.target)) {
      panel.hidden = true;
      bell.setAttribute("aria-expanded", "false");
    }
  });
  window.addEventListener("online", connect);
  window.addEventListener("offline", () => { if (source) source.close(); source = null; bell.dataset.connection = "offline"; });
  window.addEventListener("beforeunload", () => { disposed = true; clearTimeout(retryTimer); if (source) source.close(); });

  // The old dashboard code used /stream without a token and passed unsupported
  // headers to EventSource. Replace that connector with the authenticated one.
  window.startSSEListener = connect;
  window.toggleSSE = () => {
    if (source) { source.close(); source = null; disposed = true; bell.dataset.connection = "disconnected"; }
    else { disposed = false; connect(); }
  };

  const analysisLink = document.querySelector('a[href="/ai-review.html"]');
  if (analysisLink) analysisLink.href = "/ai-analysis.html";
  const adminButton = document.getElementById("adminAiBtn");
  if (adminButton) {
    if (user.role === "ADMIN") {
      adminButton.addEventListener("click", () => { location.href = "/admin-ai-review.html"; });
    } else {
      adminButton.hidden = true;
    }
  }
  connect();
})();
