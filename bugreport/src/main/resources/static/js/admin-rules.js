(() => {
  const token = localStorage.getItem("token");
  let user = {};
  try { user = JSON.parse(localStorage.getItem("authUser") || "{}"); } catch (_) { /* invalid local session */ }
  if (!token || user.role !== "ADMIN") {
    location.href = "/login.html";
    return;
  }

  const endpoint = "/api/admin/ai/rules";
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const form = document.getElementById("rule-form");
  const list = document.getElementById("rules");
  const status = document.getElementById("status");
  const submit = document.getElementById("save-rule");
  const fields = {
    name: document.getElementById("name"),
    keywords: document.getElementById("keywords"),
    finding: document.getElementById("finding")
  };
  const ruleId = document.getElementById("rule-id");
  const enabled = document.getElementById("enabled");
  let cachedRules = [];
  let busy = false;

  function setStatus(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
  }

  function clearErrors() {
    Object.entries(fields).forEach(([name, field]) => {
      field.removeAttribute("aria-invalid");
      document.getElementById(`${name}-error`).textContent = "";
    });
  }

  function validate() {
    clearErrors();
    const values = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value.trim()]));
    const errors = {};
    if (!values.name) errors.name = "Vui lòng nhập tên rule.";
    else if (values.name.length > 200) errors.name = "Tên rule tối đa 200 ký tự.";

    if (!values.keywords) errors.keywords = "Nhập ít nhất một từ khóa.";
    else if (values.keywords.length > 2000) errors.keywords = "Danh sách từ khóa tối đa 2000 ký tự.";
    else {
      const terms = values.keywords.split(",").map(term => term.trim());
      if (terms.some(term => !term)) errors.keywords = "Ngăn cách từ khóa bằng dấu phẩy; không để mục rỗng.";
      else if (new Set(terms.map(term => term.toLocaleLowerCase())).size !== terms.length) errors.keywords = "Từ khóa không được trùng lặp.";
    }

    if (!values.finding) errors.finding = "Vui lòng nhập nội dung phân tích.";
    else if (values.finding.length > 2000) errors.finding = "Nội dung phân tích tối đa 2000 ký tự.";

    Object.entries(errors).forEach(([name, message]) => {
      fields[name].setAttribute("aria-invalid", "true");
      document.getElementById(`${name}-error`).textContent = message;
    });
    return Object.keys(errors).length === 0 ? values : null;
  }

  function updateCounters() {
    document.getElementById("name-count").textContent = fields.name.value.length;
    document.getElementById("keywords-count").textContent = fields.keywords.value.length;
    document.getElementById("finding-count").textContent = fields.finding.value.length;
  }

  function resetForm() {
    form.reset();
    ruleId.value = "";
    enabled.checked = true;
    submit.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Lưu rule';
    document.getElementById("form-title").textContent = "Tạo rule mới";
    clearErrors();
    updateCounters();
    setStatus("Form đã được làm mới.");
  }

  async function request(url, options = {}) {
    const response = await fetch(url, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    if (!response.ok) {
      const text = await response.text();
      let message = text || `Yêu cầu thất bại (HTTP ${response.status}).`;
      try {
        const body = JSON.parse(text);
        if (body.errors) {
          Object.entries(body.errors).forEach(([key, value]) => {
            const field = fields[key];
            if (field) {
              field.setAttribute("aria-invalid", "true");
              document.getElementById(`${key}-error`).textContent = value;
            }
          });
          message = body.message || message;
        } else if (body.message) message = body.message;
      } catch (_) { /* response is plain text */ }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  function renderRules(rules) {
    list.replaceChildren();
    if (!rules.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.innerHTML = '<i class="fa-solid fa-filter-circle-xmark empty-icon" aria-hidden="true"></i><p>Chưa có rule nào. Hãy tạo rule đầu tiên.</p>';
      list.append(empty);
      return;
    }

    rules.forEach(rule => {
      const card = document.createElement("article");
      card.className = "rule-card";
      const content = document.createElement("div");
      content.className = "rule-content";
      const titleRow = document.createElement("div");
      titleRow.className = "rule-title-row";
      const title = document.createElement("h3");
      title.textContent = rule.name;
      const badge = document.createElement("span");
      badge.className = `badge ${rule.enabled ? "badge-enabled" : "badge-disabled"}`;
      badge.textContent = rule.enabled ? "Đang bật" : "Đã tắt";
      titleRow.append(title, badge);
      const keywords = document.createElement("p");
      keywords.className = "rule-meta";
      keywords.innerHTML = '<i class="fa-solid fa-tags" aria-hidden="true"></i> ';
      const keywordText = document.createElement("span");
      keywordText.textContent = rule.keywords;
      keywords.append(keywordText);
      const finding = document.createElement("p");
      finding.className = "rule-finding";
      finding.textContent = rule.finding;
      content.append(titleRow, keywords, finding);

      const actions = document.createElement("div");
      actions.className = "rule-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-ghost";
      edit.dataset.edit = rule.id;
      edit.setAttribute("aria-label", `Sửa rule ${rule.name}`);
      edit.innerHTML = '<i class="fa-solid fa-pen-to-square" aria-hidden="true"></i><span>Sửa</span>';
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-danger";
      remove.dataset.delete = rule.id;
      remove.setAttribute("aria-label", `Xóa rule ${rule.name}`);
      remove.innerHTML = '<i class="fa-solid fa-trash" aria-hidden="true"></i><span>Xóa</span>';
      actions.append(edit, remove);
      card.append(content, actions);
      list.append(card);
    });
  }

  async function loadRules() {
    list.innerHTML = '<p class="muted loading"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Đang tải danh sách rule…</p>';
    try {
      cachedRules = await request(endpoint);
      renderRules(cachedRules);
    } catch (error) {
      list.innerHTML = "";
      const message = document.createElement("p");
      message.className = "error-state";
      message.textContent = error.message || "Không thể tải danh sách rule.";
      list.append(message);
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const values = validate();
    if (!values) {
      setStatus("Có trường chưa hợp lệ. Vui lòng kiểm tra lại.", "error");
      fields[Object.keys(fields).find(key => fields[key].getAttribute("aria-invalid"))]?.focus();
      return;
    }

    busy = true;
    submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Đang lưu…';
    const id = ruleId.value;
    try {
      await request(id ? `${endpoint}/${encodeURIComponent(id)}` : endpoint, {
        method: id ? "PUT" : "POST",
        body: JSON.stringify({ ...values, enabled: enabled.checked })
      });
      resetForm();
      setStatus(id ? "Đã cập nhật rule thành công." : "Đã tạo rule thành công.", "success");
      await loadRules();
    } catch (error) {
      setStatus(error.message || "Không thể lưu rule.", "error");
    } finally {
      busy = false;
      submit.disabled = false;
      if (ruleId.value) submit.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Cập nhật rule';
      else submit.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Lưu rule';
    }
  });

  list.addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit]");
    const remove = event.target.closest("[data-delete]");
    if (edit) {
      const rule = cachedRules.find(item => String(item.id) === edit.dataset.edit);
      if (!rule) return;
      ruleId.value = rule.id;
      fields.name.value = rule.name || "";
      fields.keywords.value = rule.keywords || "";
      fields.finding.value = rule.finding || "";
      enabled.checked = Boolean(rule.enabled);
      document.getElementById("form-title").textContent = "Chỉnh sửa rule";
      submit.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Cập nhật rule';
      clearErrors();
      updateCounters();
      setStatus(`Đang chỉnh sửa rule #${rule.id}.`);
      form.scrollIntoView({ behavior: "smooth", block: "start" });
      fields.name.focus({ preventScroll: true });
      return;
    }
    if (remove) {
      const rule = cachedRules.find(item => String(item.id) === remove.dataset.delete);
      if (!rule || !window.confirm(`Xóa rule “${rule.name}”? Hành động này không thể hoàn tác.`)) return;
      remove.disabled = true;
      try {
        await request(`${endpoint}/${encodeURIComponent(rule.id)}`, { method: "DELETE" });
        if (String(ruleId.value) === String(rule.id)) resetForm();
        setStatus("Đã xóa rule.", "success");
        await loadRules();
      } catch (error) {
        setStatus(error.message || "Không thể xóa rule.", "error");
        remove.disabled = false;
      }
    }
  });

  Object.values(fields).forEach(field => {
    field.addEventListener("input", () => {
      updateCounters();
      if (field.getAttribute("aria-invalid")) validate();
    });
  });
  document.getElementById("reset").addEventListener("click", resetForm);
  document.getElementById("refresh-rules").addEventListener("click", loadRules);
  updateCounters();
  loadRules();
})();
