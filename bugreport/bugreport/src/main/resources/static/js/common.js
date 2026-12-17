/* ============================================================
   BugReport — common.js
   Dùng chung cho MỌI trang (trừ login):
   - kiểm tra đăng nhập / vai trò, chuyển đúng trang theo role
   - thanh điều hướng riêng cho từng role
   - chuông thông báo: lưu DB + realtime (SSE) + đánh dấu đã đọc
   ============================================================ */
(function () {
  "use strict";

  const ROLE_HOME = { ADMIN: "/dashboard.html", DEVELOPER: "/developer.html", USER: "/index.html" };
  const ROLE_LABEL = { ADMIN: "ADMIN", DEVELOPER: "DEVELOPER", USER: "CUSTOMER" };

  const REVIEWER_NAV = [
    ["/dashboard.html", "fa-gauge-high", "Tổng quan"],
    ["/developer.html", "fa-list-check", "Hàng đợi xử lý"],
    ["/approvals.html", "fa-clipboard-check", "Chờ duyệt"],
    ["/ai-analysis.html", "fa-wand-magic-sparkles", "AI phân tích"]
  ];
  const NAV = {
    USER: [
      ["/index.html", "fa-bug", "Báo cáo của tôi"],
      ["/ai-analysis.html", "fa-wand-magic-sparkles", "AI phân tích"]
    ],
    DEVELOPER: REVIEWER_NAV,
    ADMIN: REVIEWER_NAV.concat([
      ["/admin-ai-review.html", "fa-shield-halved", "AI Review"],
      ["/admin-rules.html", "fa-sliders", "AI Rules"],
      ["/admin-users.html", "fa-users", "Người dùng"]
    ])
  };

  const EVENTS = ["new-report", "report-updated", "report-comment", "report-reviewed", "chat-message"];
  const EVENT_ICON = {
    "new-report": "fa-bug", "report-updated": "fa-arrows-rotate", "report-comment": "fa-comment",
    "report-reviewed": "fa-circle-check", "chat-message": "fa-comments"
  };

  const LABELS = {
    priority: { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao", CRITICAL: "Nghiêm trọng" },
    status: { OPEN: "Đang mở", IN_PROGRESS: "Đang xử lý", RESOLVED: "Đã xử lý", CLOSED: "Đã đóng", WONT_FIX: "Không sửa" },
    category: { UI: "Giao diện", API: "API", PERFORMANCE: "Hiệu năng", SECURITY: "Bảo mật", DATABASE: "Cơ sở dữ liệu", LOGIC: "Logic", BUG: "Lỗi", FEATURE: "Tính năng", OTHER: "Khác" }
  };

  /* ───────── session ───────── */
  function token() {
    const value = localStorage.getItem("token");
    return value && value !== "undefined" && value !== "null" ? value : "";
  }
  function user() {
    try { return JSON.parse(localStorage.getItem("authUser") || "{}") || {}; } catch (_) { return {}; }
  }
  function tokenExpired() {
    try {
      const payload = JSON.parse(atob(token().split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload.exp ? payload.exp * 1000 < Date.now() : false;
    } catch (_) { return false; }
  }
  function logout() {
    disconnect();
    localStorage.removeItem("token");
    localStorage.removeItem("authUser");
    location.href = "/login.html";
  }
  /** Trả về true nếu được phép ở lại trang; ngược lại tự chuyển trang. */
  function guard(roles) {
    if (!token() || tokenExpired()) { logout(); return false; }
    const role = user().role;
    if (!role) { logout(); return false; }
    if (roles && !roles.includes(role)) {
      location.replace(ROLE_HOME[role] || "/login.html");
      return false;
    }
    return true;
  }

  /* ───────── helpers ───────── */
  function esc(value) {
    const el = document.createElement("span");
    el.textContent = value == null ? "" : String(value);
    return el.innerHTML;
  }
  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}`, ...(options.headers || {}) }
    });
    if (response.status === 401) { logout(); throw new Error("Phiên đăng nhập đã hết hạn."); }
    if (!response.ok) {
      const text = await response.text();
      let message = text || `Yêu cầu thất bại (HTTP ${response.status}).`;
      try { const body = JSON.parse(text); message = body.message || body.error || message; } catch (_) { /* văn bản thường */ }
      const error = new Error(message);
      error.status = response.status;
      throw error;
    }
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  function label(group, value, fallback) { return (LABELS[group] && LABELS[group][value]) || fallback || value || ""; }
  function sevBadge(report) {
    if (report && report.priority) return `<span class="sev-badge sev-${esc(report.priority)}">${esc(label("priority", report.priority))}</span>`;
    return '<span class="sev-badge sev-PENDING"><i class="fa-regular fa-clock"></i> Chờ duyệt</span>';
  }
  function fmtTime(iso) {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const diff = (Date.now() - date.getTime()) / 1000;
    if (diff < 45) return "vừa xong";
    if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))} phút trước`;
    if (diff < 86400) return `${Math.round(diff / 3600)} giờ trước`;
    return date.toLocaleString("vi-VN");
  }

  /* ───────── toast ───────── */
  function toast(message, type = "info", onClick) {
    let el = document.getElementById("beca-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "beca-toast";
      el.setAttribute("role", "status");
      document.body.append(el);
    }
    const icon = type === "success" ? "fa-circle-check" : type === "error" ? "fa-triangle-exclamation" : "fa-bell";
    el.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
    el.lastElementChild.textContent = message;
    el.className = `show ${type}`;
    el.onclick = onClick ? () => { el.className = ""; onClick(); } : null;
    clearTimeout(el._tid);
    el._tid = setTimeout(() => { el.className = ""; }, 4200);
  }

  /* ───────── event bus ───────── */
  const listeners = {};
  function on(name, handler) { (listeners[name] = listeners[name] || []).push(handler); }
  function emit(name, data) { (listeners[name] || []).forEach(handler => { try { handler(data); } catch (error) { console.error(error); } }); }

  /* ───────── điều hướng tới báo cáo ───────── */
  let openReportHandler = null;
  function onOpenReport(handler) { openReportHandler = handler; }
  function reportPage() { return user().role === "USER" ? "/index.html" : "/developer.html"; }
  function goToReport(reportId) {
    if (!reportId) return;
    const target = reportPage();
    const here = location.pathname === "/" ? "/index.html" : location.pathname;
    if (here === target && openReportHandler) { openReportHandler(reportId); return; }
    location.href = `${target}#report-${reportId}`;
  }
  /** Đọc #report-123 trên URL. */
  function hashReportId() {
    const match = /^#report-(\d+)$/.exec(location.hash);
    return match ? Number(match[1]) : null;
  }

  /* ───────── thông báo ───────── */
  const state = { items: [], unread: 0, source: null, retryTimer: null, delay: 1500, live: false, disposed: false, activeChat: null };
  let ui = {};

  function setLive(flag) {
    state.live = flag;
    if (ui.dot) ui.dot.classList.toggle("live", flag);
    if (ui.bell) ui.bell.title = flag ? "Thông báo (đang kết nối realtime)" : "Thông báo (đang kết nối lại…)";
  }
  function renderBadge() {
    if (!ui.badge) return;
    ui.badge.hidden = state.unread <= 0;
    ui.badge.textContent = state.unread > 9 ? "9+" : String(state.unread);
  }
  function renderPanel() {
    renderBadge();
    if (!ui.list) return;
    if (!state.items.length) { ui.list.innerHTML = '<p class="notif-empty">Chưa có thông báo nào.</p>'; return; }
    ui.list.innerHTML = state.items.map(item => `
      <button type="button" class="notif-item ${item.seen ? "" : "unread"}" data-id="${esc(item.id)}" data-report="${esc(item.reportId || "")}">
        <span class="ni-icon"><i class="fa-solid ${EVENT_ICON[item.type] || "fa-bell"}"></i></span>
        <span class="ni-body"><strong>${esc(item.title || "Báo cáo")}</strong><span class="ni-msg">${esc(item.message || "")}</span><span class="ni-time">${esc(fmtTime(item.createdAt))}</span></span>
      </button>`).join("");
  }
  async function loadNotifications() {
    try {
      const data = await api("/api/notifications");
      state.items = data.items || [];
      state.unread = data.unread || 0;
      renderPanel();
    } catch (_) { /* sẽ thử lại ở lần sau */ }
  }
  async function markRead(item) {
    if (!item || item.seen) return;
    item.seen = true;
    state.unread = Math.max(0, state.unread - 1);
    renderPanel();
    try { await api(`/api/notifications/${item.id}/read`, { method: "POST", body: "{}" }); } catch (_) { /* bỏ qua */ }
  }
  async function markAllRead() {
    state.items.forEach(item => { item.seen = true; });
    state.unread = 0;
    renderPanel();
    try { await api("/api/notifications/read-all", { method: "POST", body: "{}" }); } catch (_) { /* bỏ qua */ }
  }

  function handleEvent(name, data) {
    if (!data || data.id == null) { emit(name, data); return; }
    if (!state.items.some(item => item.id === data.id)) state.items.unshift(data);
    state.items = state.items.slice(0, 50);
    const item = state.items.find(entry => entry.id === data.id);

    // Đang mở đúng cuộc chat này và tab đang hiển thị -> không cần báo, chỉ đánh dấu đã đọc.
    const viewingChat = name === "chat-message" && state.activeChat != null
      && String(state.activeChat) === String(data.reportId) && !document.hidden;
    if (viewingChat) {
      item.seen = true;
      api(`/api/notifications/${data.id}/read`, { method: "POST", body: "{}" }).catch(() => {});
    } else {
      state.unread += 1;
      toast(`${data.title ? data.title + " — " : ""}${data.message || "Có cập nhật mới."}`, "info", () => goToReport(data.reportId));
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        try { new Notification("BugReport", { body: data.message || data.title || "Có cập nhật mới." }); } catch (_) { /* trình duyệt chặn */ }
      }
    }
    renderPanel();
    emit(name, data);
    emit("notification", data);
  }

  function connect() {
    if (state.source || state.disposed || !navigator.onLine || !token()) return;
    if (tokenExpired()) { logout(); return; }
    const source = new EventSource(`/api/notifications/subscribe?token=${encodeURIComponent(token())}`);
    state.source = source;
    source.addEventListener("connected", () => {
      state.delay = 1500;
      setLive(true);
      loadNotifications();
      emit("sse-connected");
    });
    EVENTS.forEach(name => source.addEventListener(name, event => {
      let data = null;
      try { data = JSON.parse(event.data); } catch (_) { /* dữ liệu không hợp lệ */ }
      handleEvent(name, data);
    }));
    source.onerror = () => {
      source.close();
      if (state.source === source) state.source = null;
      setLive(false);
      if (state.disposed) return;
      clearTimeout(state.retryTimer);
      if (navigator.onLine) {
        state.retryTimer = setTimeout(connect, state.delay);
        state.delay = Math.min(state.delay * 2, 30000);
      }
    };
  }
  function disconnect() {
    state.disposed = true;
    clearTimeout(state.retryTimer);
    if (state.source) { state.source.close(); state.source = null; }
  }

  /* ───────── thanh điều hướng ───────── */
  function mountNav() {
    const current = user();
    const role = current.role;
    if (!NAV[role]) return;
    let nav = document.getElementById("app-nav");
    if (!nav) { nav = document.createElement("nav"); nav.id = "app-nav"; document.body.prepend(nav); }
    nav.className = "topbar";
    const here = location.pathname === "/" ? "/index.html" : location.pathname;
    const links = NAV[role].map(([href, icon, text]) =>
      `<a class="nav-link ${here === href ? "active" : ""}" href="${href}" ${here === href ? 'aria-current="page"' : ""}><i class="fa-solid ${icon}" aria-hidden="true"></i><span>${esc(text)}</span></a>`).join("");
    nav.innerHTML = `
      <div class="brand">
        <a href="${ROLE_HOME[role]}" style="display:flex;align-items:center;gap:12px;text-decoration:none;color:inherit"><div class="logo" aria-hidden="true">BR</div><span class="brand-name">BugReport</span></a>
        <span class="role-pill ${esc(role)}">${esc(ROLE_LABEL[role])}</span>
      </div>
      <div class="nav-main" role="navigation">${links}</div>
      <div class="nav-actions">
        <div class="notif-wrap">
          <button class="btn-icon" id="notif-bell" type="button" aria-label="Thông báo" aria-expanded="false" title="Thông báo">
            <i class="fa-solid fa-bell" aria-hidden="true"></i><span class="notif-badge" id="notif-badge" hidden>0</span><span class="notif-dot" id="notif-dot"></span>
          </button>
          <section class="notif-panel" id="notif-panel" hidden aria-label="Thông báo">
            <div class="notif-head"><strong>Thông báo</strong><button type="button" id="notif-read-all">Đánh dấu tất cả đã đọc</button></div>
            <div id="notif-list" role="list"><p class="notif-empty">Đang tải…</p></div>
          </section>
        </div>
        <span class="nav-user" title="${esc(current.email || "")}">${esc(current.username || "")}</span>
        <button class="btn btn-ghost" id="nav-logout" type="button" aria-label="Đăng xuất" title="Đăng xuất"><i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i></button>
      </div>`;

    ui = {
      bell: nav.querySelector("#notif-bell"), badge: nav.querySelector("#notif-badge"), dot: nav.querySelector("#notif-dot"),
      panel: nav.querySelector("#notif-panel"), list: nav.querySelector("#notif-list")
    };
    ui.bell.addEventListener("click", event => {
      event.stopPropagation();
      ui.panel.hidden = !ui.panel.hidden;
      ui.bell.setAttribute("aria-expanded", String(!ui.panel.hidden));
      if (!ui.panel.hidden) {
        loadNotifications();
        if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
      }
    });
    ui.panel.addEventListener("click", event => {
      event.stopPropagation();
      const button = event.target.closest(".notif-item");
      if (!button) return;
      const item = state.items.find(entry => String(entry.id) === button.dataset.id);
      markRead(item);
      ui.panel.hidden = true;
      ui.bell.setAttribute("aria-expanded", "false");
      goToReport(Number(button.dataset.report));
    });
    nav.querySelector("#notif-read-all").addEventListener("click", markAllRead);
    nav.querySelector("#nav-logout").addEventListener("click", logout);
    document.addEventListener("click", () => { if (ui.panel) { ui.panel.hidden = true; ui.bell.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", event => { if (event.key === "Escape" && ui.panel) ui.panel.hidden = true; });

    renderPanel();
    setLive(false);
    loadNotifications();
    connect();
    setInterval(loadNotifications, 60000); // dự phòng nếu lỡ mất một sự kiện SSE
    window.addEventListener("online", () => { state.disposed = false; connect(); });
    window.addEventListener("offline", () => { if (state.source) { state.source.close(); state.source = null; } setLive(false); });
    window.addEventListener("beforeunload", disconnect);
  }

  window.Beca = {
    ROLE_HOME, LABELS, token, user, guard, logout, api, esc, label, sevBadge, fmtTime, toast,
    on, emit, mountNav, onOpenReport, goToReport, hashReportId,
    setActiveChat(reportId) { state.activeChat = reportId; },
    refreshNotifications: loadNotifications
  };
})();
