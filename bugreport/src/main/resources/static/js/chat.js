/* ============================================================
   BugReport — chat.js
   Chat theo từng báo cáo giữa customer và developer/admin.
   Dùng: BecaChat.mount(element, reportId, { title })
   Tin nhắn mới tới realtime qua SSE (sự kiện "chat-message" trong common.js).
   ============================================================ */
(function () {
  "use strict";
  const B = window.Beca;
  const ROLE_TEXT = { ADMIN: "Admin", DEVELOPER: "Developer", USER: "Customer" };

  let current = null; // { reportId, root, log, seen:Set, lastId }

  function bubble(message) {
    const me = String(message.senderId) === String(B.user().userId || B.user().id);
    const role = message.senderRole || "USER";
    return `<div class="chat-msg ${me ? "me" : "other"}" data-id="${B.esc(message.id)}">
      <div class="chat-meta"><span>${me ? "Bạn" : B.esc(message.senderName || "Người dùng")}</span>
        <span class="role-pill ${B.esc(role)}">${B.esc(ROLE_TEXT[role] || role)}</span>
        <span>${B.esc(B.fmtTime(message.createdAt))}</span></div>
      <div class="chat-bubble">${B.esc(message.text)}</div></div>`;
  }

  function scrollDown(log) { log.scrollTop = log.scrollHeight; }

  function append(message) {
    if (!current || current.seen.has(message.id)) return;
    current.seen.add(message.id);
    current.lastId = Math.max(current.lastId, message.id);
    const empty = current.log.querySelector(".chat-empty");
    if (empty) empty.remove();
    const nearBottom = current.log.scrollHeight - current.log.scrollTop - current.log.clientHeight < 80;
    current.log.insertAdjacentHTML("beforeend", bubble(message));
    if (nearBottom || String(message.senderId) === String(B.user().userId || B.user().id)) scrollDown(current.log);
  }

  async function loadAll() {
    if (!current) return;
    const { reportId, log } = current;
    try {
      const messages = await B.api(`/api/reports/${reportId}/chat${current.lastId ? `?after=${current.lastId}` : ""}`);
      if (!current || current.reportId !== reportId) return;
      if (!current.lastId) log.innerHTML = "";
      if (!messages.length && !current.lastId) {
        log.innerHTML = '<div class="chat-empty"><i class="fa-regular fa-comments" style="font-size:1.6rem;display:block;margin-bottom:8px"></i>Chưa có tin nhắn nào.<br>Hãy bắt đầu cuộc trò chuyện.</div>';
      }
      messages.forEach(append);
      scrollDown(log);
    } catch (error) {
      if (current && current.reportId === reportId && !current.lastId) {
        log.innerHTML = `<div class="chat-empty" style="color:var(--red)">${B.esc(error.message || "Không tải được chat.")}</div>`;
      }
    }
  }

  async function send() {
    if (!current) return;
    const { reportId, input, button, status } = current;
    const text = input.value.trim();
    if (!text) { status.textContent = "Nhập nội dung trước khi gửi."; status.className = "status-line error"; input.focus(); return; }
    button.disabled = true; input.disabled = true;
    status.textContent = ""; status.className = "status-line";
    try {
      const saved = await B.api(`/api/reports/${reportId}/chat`, { method: "POST", body: JSON.stringify({ text }) });
      input.value = "";
      append(saved);
    } catch (error) {
      status.textContent = error.message || "Không gửi được tin nhắn.";
      status.className = "status-line error";
    } finally {
      button.disabled = false; input.disabled = false; input.focus();
    }
  }

  function mount(root, reportId, options = {}) {
    unmount();
    const isUser = B.user().role === "USER";
    root.innerHTML = `
      <div class="chat-box">
        <div class="chat-head"><span><i class="fa-solid fa-comments"></i> ${B.esc(options.title || "Chat")}</span>
          <small>${isUser ? "Developer phụ trách sẽ nhận được tin nhắn của bạn" : "Customer sẽ nhận được thông báo ngay"}</small></div>
        <div class="chat-log" id="chat-log" aria-live="polite"><div class="chat-empty"><i class="fa-solid fa-spinner fa-spin"></i></div></div>
        <div class="chat-form">
          <textarea id="chat-input" class="input" rows="1" maxlength="2000" placeholder="Nhập tin nhắn… (Enter để gửi, Shift+Enter xuống dòng)" aria-label="Tin nhắn"></textarea>
          <button type="button" class="btn btn-primary" id="chat-send"><i class="fa-solid fa-paper-plane"></i> Gửi</button>
        </div>
        <div class="chat-hint"><span id="chat-status" class="status-line" role="status"></span></div>
      </div>`;
    current = {
      reportId, root, lastId: 0, seen: new Set(),
      log: root.querySelector("#chat-log"), input: root.querySelector("#chat-input"),
      button: root.querySelector("#chat-send"), status: root.querySelector("#chat-status")
    };
    current.button.addEventListener("click", send);
    current.input.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); send(); }
    });
    B.setActiveChat(reportId);
    loadAll();
  }

  function unmount() {
    current = null;
    B.setActiveChat(null);
  }

  // Tin nhắn mới từ phía bên kia tới qua SSE
  B.on("chat-message", data => {
    if (current && data && data.chat && String(data.chat.reportId) === String(current.reportId)) append(data.chat);
  });
  // Mất kết nối rồi nối lại: lấy bù các tin nhắn đã lỡ
  B.on("sse-connected", () => { if (current) loadAll(); });

  window.BecaChat = { mount, unmount };
})();
