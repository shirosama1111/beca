(() => {
  const B = window.Beca;
  if (!B.guard(["ADMIN"])) return;
  B.mountNav();

  const endpoint = "/api/admin/ai/rules";
  const $ = id => document.getElementById(id);
  const form = $("rule-form"), list = $("rules"), status = $("status"), submit = $("save-rule");
  const ruleId = $("rule-id"), enabled = $("enabled");
  const DEFAULT_OPTIONS = {
    severities: [
      { value: "LOW", label: "Thấp", description: "Ảnh hưởng nhỏ, có cách khắc phục tạm, không chặn người dùng." },
      { value: "MEDIUM", label: "Trung bình", description: "Ảnh hưởng một phần chức năng nhưng vẫn dùng được." },
      { value: "HIGH", label: "Cao", description: "Chức năng quan trọng lỗi, nhiều người dùng bị ảnh hưởng." },
      { value: "CRITICAL", label: "Nghiêm trọng", description: "Hệ thống ngừng hoạt động, mất/lộ dữ liệu hoặc lỗ hổng bảo mật." }],
    categories: [
      { value: "UI", label: "Giao diện" }, { value: "API", label: "API / Mạng" }, { value: "PERFORMANCE", label: "Hiệu năng" },
      { value: "SECURITY", label: "Bảo mật / Phân quyền" }, { value: "DATABASE", label: "Cơ sở dữ liệu" },
      { value: "LOGIC", label: "Logic / Null" }, { value: "OTHER", label: "Khác" }],
    keywordSuggestions: {
      UI: ["layout", "css", "button", "responsive", "overflow", "không hiển thị", "ko hiện", "render"],
      API: ["failed to fetch", "timeout", "500", "404", "cors", "connection refused", "bad gateway"],
      PERFORMANCE: ["slow", "latency", "memory leak", "high cpu", "outofmemory", "lag", "chậm"],
      SECURITY: ["unauthorized", "forbidden", "token expired", "permission denied", "xss", "csrf", "401", "403"],
      DATABASE: ["sql", "deadlock", "constraint violation", "database", "duplicate key", "lock wait"],
      LOGIC: ["nullpointerexception", "null pointer", "undefined is not", "cannot read properties", "typeerror"],
      OTHER: ["exception", "error", "crash", "freeze"]},
    findingTemplates: {
      UI: ["Có dấu hiệu lỗi hiển thị giao diện; kiểm tra CSS, layout và kích thước màn hình.", "Thành phần giao diện không phản hồi; kiểm tra sự kiện click và trạng thái disabled."],
      API: ["Có dấu hiệu lỗi gọi API; kiểm tra endpoint, mã HTTP trả về, CORS và timeout.", "Dịch vụ phía sau không phản hồi; kiểm tra trạng thái server và kết nối mạng."],
      PERFORMANCE: ["Có dấu hiệu chậm hoặc tốn tài nguyên; xem metrics CPU/RAM và log tại thời điểm lỗi.", "Nghi ngờ rò rỉ bộ nhớ; kiểm tra các vòng lặp, listener và cache không được giải phóng."],
      SECURITY: ["Có dấu hiệu lỗi xác thực/phân quyền; kiểm tra token, vai trò và thời hạn phiên.", "Có thể có rủi ro bảo mật; cần xem xét ngay và hạn chế quyền truy cập liên quan."],
      DATABASE: ["Có dấu hiệu lỗi cơ sở dữ liệu; kiểm tra truy vấn, constraint và transaction.", "Nghi ngờ khóa/deadlock; kiểm tra thứ tự truy cập bảng và thời gian giữ transaction."],
      LOGIC: ["Có dấu hiệu null/undefined; kiểm tra dữ liệu đầu vào và vị trí stack trace.", "Luồng xử lý trả kết quả sai; kiểm tra điều kiện rẽ nhánh và dữ liệu đầu vào."],
      OTHER: ["Chưa xác định rõ nguyên nhân; cần thêm log và các bước tái hiện."]}
  };
  let options = DEFAULT_OPTIONS;
  let cachedRules = [], busy = false;
  let selectedKeywords = [];

  const sevLabel = value => (options.severities.find(s => s.value === value) || {}).label || value;
  const catLabel = value => (options.categories.find(c => c.value === value) || {}).label || value;

  function setStatus(message, kind = "info") { status.textContent = message; status.dataset.kind = kind; }
  function setError(name, message) { const el = $(`${name}-error`); if (el) el.textContent = message || ""; }
  function clearErrors() { ["name", "severity", "category", "keywords", "finding"].forEach(n => setError(n, "")); }

  /* ── hiển thị các lựa chọn ── */
  function renderSeverity(selected) {
    $("severity-picker").innerHTML = options.severities.map(s => `
      <label class="sev-option ${B.esc(s.value)}"><input type="radio" name="severity" value="${B.esc(s.value)}" ${s.value === selected ? "checked" : ""}>
        <span class="sev-card"><b>${B.esc(s.label)}</b><small>${B.esc(s.description)}</small></span></label>`).join("");
  }
  function renderCategory(selected) {
    $("category").innerHTML = '<option value="">— Chọn nhóm lỗi —</option>' +
      options.categories.map(c => `<option value="${B.esc(c.value)}" ${c.value === selected ? "selected" : ""}>${B.esc(c.label)}</option>`).join("");
  }
  function renderTemplates() {
    const category = $("category").value;
    const items = options.findingTemplates[category] || [];
    $("template").innerHTML = category
      ? '<option value="">— Chọn mẫu nội dung —</option>' + items.map((t, i) => `<option value="${i}">${B.esc(t)}</option>`).join("") + '<option value="custom">Tự nhập nội dung khác</option>'
      : '<option value="">Hãy chọn nhóm lỗi trước</option>';
  }
  function renderKeywords() {
    const category = $("category").value;
    const suggestions = options.keywordSuggestions[category] || [];
    const has = k => selectedKeywords.some(x => x.toLowerCase() === k.toLowerCase());
    $("kw-suggest").innerHTML = category
      ? suggestions.map(k => `<button type="button" class="chip ${has(k) ? "on" : ""}" data-kw="${B.esc(k)}">${B.esc(k)}</button>`).join("")
      : '<span class="hint">Chọn nhóm lỗi để xem từ khóa gợi ý.</span>';
    $("kw-selected").innerHTML = selectedKeywords.length
      ? selectedKeywords.map(k => `<button type="button" class="chip on custom" data-remove="${B.esc(k)}" title="Bấm để bỏ">${B.esc(k)}</button>`).join("")
      : '<span class="hint">Chưa chọn từ khóa nào.</span>';
  }
  function toggleKeyword(word) {
    const index = selectedKeywords.findIndex(x => x.toLowerCase() === word.toLowerCase());
    if (index >= 0) selectedKeywords.splice(index, 1); else selectedKeywords.push(word);
    setError("keywords", ""); renderKeywords();
  }
  function addCustomKeyword() {
    const input = $("kw-custom");
    const value = input.value.trim().replace(/,/g, " ").replace(/\s+/g, " ");
    if (!value) return;
    if (!selectedKeywords.some(x => x.toLowerCase() === value.toLowerCase())) selectedKeywords.push(value);
    input.value = ""; setError("keywords", ""); renderKeywords();
  }

  function values() {
    const picked = form.querySelector('input[name="severity"]:checked');
    return { name: $("name").value.trim(), severity: picked ? picked.value : "", category: $("category").value,
      keywords: selectedKeywords.join(", "), finding: $("finding").value.trim() };
  }
  function validate() {
    clearErrors();
    const v = values(), errors = {};
    if (!v.name) errors.name = "Vui lòng nhập tên rule.";
    if (!v.severity) errors.severity = "Hãy chọn một mức độ.";
    if (!v.category) errors.category = "Hãy chọn nhóm lỗi.";
    if (!selectedKeywords.length) errors.keywords = "Chọn hoặc thêm ít nhất một từ khóa.";
    if (!v.finding) errors.finding = "Hãy chọn mẫu nội dung hoặc nhập nội dung.";
    Object.entries(errors).forEach(([k, m]) => setError(k, m));
    return Object.keys(errors).length ? null : v;
  }

  function resetForm(message = "Form đã được làm mới.") {
    form.reset(); ruleId.value = ""; enabled.checked = true; selectedKeywords = [];
    renderSeverity(""); renderCategory(""); renderTemplates(); renderKeywords(); clearErrors();
    submit.innerHTML = '<i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> Lưu rule';
    $("form-title").textContent = "Tạo rule mới";
    if (message) setStatus(message);
  }

  /* ── danh sách rule ── */
  function renderRules(rules) {
    list.replaceChildren();
    if (!rules.length) { list.innerHTML = '<div class="empty-state"><i class="fa-solid fa-filter-circle-xmark empty-icon"></i><p>Chưa có rule nào. Hãy tạo rule đầu tiên.</p></div>'; return; }
    rules.forEach(rule => {
      const card = document.createElement("article");
      card.className = "rule-card";
      card.innerHTML = `
        <div class="rule-content">
          <div class="rule-title-row"><h3>${B.esc(rule.name)}</h3>
            <span class="sev-badge sev-${B.esc(rule.severity)}">${B.esc(sevLabel(rule.severity))}</span>
            <span class="badge" style="background:var(--surface-2);color:var(--text-muted)">${B.esc(catLabel(rule.category))}</span>
            <span class="${rule.enabled ? "badge-enabled" : "badge-disabled"}">${rule.enabled ? "Đang bật" : "Đã tắt"}</span></div>
          <p class="rule-meta"><i class="fa-solid fa-tags" aria-hidden="true"></i><span>${B.esc(rule.keywords)}</span></p>
          <p class="rule-finding">${B.esc(rule.finding)}</p></div>
        <div class="rule-actions">
          <button type="button" class="btn btn-ghost" data-edit="${B.esc(rule.id)}"><i class="fa-solid fa-pen-to-square"></i><span>Sửa</span></button>
          <button type="button" class="btn btn-danger" data-delete="${B.esc(rule.id)}"><i class="fa-solid fa-trash"></i><span>Xóa</span></button></div>`;
      list.append(card);
    });
  }
  async function loadRules() {
    list.innerHTML = '<p class="muted loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách rule…</p>';
    try { cachedRules = await B.api(endpoint); renderRules(cachedRules); }
    catch (error) { list.innerHTML = `<p class="error-state">${B.esc(error.message || "Không thể tải danh sách rule.")}</p>`; }
  }

  /* ── sự kiện ── */
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy) return;
    const v = validate();
    if (!v) { setStatus("Còn mục chưa chọn. Vui lòng kiểm tra lại.", "error"); return; }
    busy = true; submit.disabled = true;
    submit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu…';
    const id = ruleId.value;
    try {
      await B.api(id ? `${endpoint}/${encodeURIComponent(id)}` : endpoint, { method: id ? "PUT" : "POST", body: JSON.stringify({ ...v, enabled: enabled.checked }) });
      resetForm("");
      setStatus(id ? "Đã cập nhật rule thành công." : "Đã tạo rule thành công.", "success");
      await loadRules();
    } catch (error) { setStatus(error.message || "Không thể lưu rule.", "error"); }
    finally {
      busy = false; submit.disabled = false;
      submit.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> ${ruleId.value ? "Cập nhật rule" : "Lưu rule"}`;
    }
  });
  form.addEventListener("change", event => {
    if (event.target.name === "severity") setError("severity", "");
    if (event.target.id === "category") { setError("category", ""); renderTemplates(); renderKeywords(); }
    if (event.target.id === "template") {
      const items = options.findingTemplates[$("category").value] || [];
      const value = event.target.value;
      if (value === "custom") { $("finding").value = ""; $("finding").focus(); }
      else if (value !== "") { $("finding").value = items[Number(value)] || ""; setError("finding", ""); }
    }
  });
  $("finding").addEventListener("input", () => setError("finding", ""));
  $("name").addEventListener("input", () => setError("name", ""));
  const needCategory = e => {
    if ($("category").value) return;
    e.preventDefault(); setError("category", "Hãy chọn nhóm lỗi trước để hiện mẫu nội dung và từ khóa gợi ý.");
    $("category").focus();
  };
  $("template").addEventListener("mousedown", needCategory);
  $("template").addEventListener("keydown", e => { if (["Enter", " ", "ArrowDown"].includes(e.key)) needCategory(e); });
  $("kw-suggest").addEventListener("click", e => { const b = e.target.closest("[data-kw]"); if (b) toggleKeyword(b.dataset.kw); });
  $("kw-selected").addEventListener("click", e => { const b = e.target.closest("[data-remove]"); if (b) toggleKeyword(b.dataset.remove); });
  $("kw-add").addEventListener("click", addCustomKeyword);
  $("kw-custom").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addCustomKeyword(); } });

  list.addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit]"), remove = event.target.closest("[data-delete]");
    if (edit) {
      const rule = cachedRules.find(r => String(r.id) === edit.dataset.edit);
      if (!rule) return;
      ruleId.value = rule.id; $("name").value = rule.name || ""; enabled.checked = Boolean(rule.enabled);
      selectedKeywords = (rule.keywords || "").split(",").map(k => k.trim()).filter(Boolean);
      renderSeverity(rule.severity); renderCategory(rule.category); renderTemplates(); renderKeywords();
      $("finding").value = rule.finding || ""; clearErrors();
      $("form-title").textContent = "Chỉnh sửa rule";
      submit.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Cập nhật rule';
      setStatus(`Đang chỉnh sửa rule #${rule.id}.`);
      form.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (remove) {
      const rule = cachedRules.find(r => String(r.id) === remove.dataset.delete);
      if (!rule || !window.confirm(`Xóa rule “${rule.name}”? Hành động này không thể hoàn tác.`)) return;
      remove.disabled = true;
      try {
        await B.api(`${endpoint}/${encodeURIComponent(rule.id)}`, { method: "DELETE" });
        if (String(ruleId.value) === String(rule.id)) resetForm("");
        setStatus("Đã xóa rule.", "success"); await loadRules();
      } catch (error) { setStatus(error.message || "Không thể xóa rule.", "error"); remove.disabled = false; }
    }
  });
  $("reset").addEventListener("click", () => resetForm());
  $("refresh-rules").addEventListener("click", loadRules);

  $("kw-suggest").addEventListener("click", () => { if (!$("category").value) { setError("category", "Hãy chọn nhóm lỗi trước để hiện từ khóa gợi ý."); $("category").focus(); } });
  (async () => {
    resetForm("");
    try {
      const remote = await B.api(`${endpoint}/options`);
      if (remote && remote.severities && remote.severities.length && remote.categories && remote.categories.length) {
        options = { ...DEFAULT_OPTIONS, ...remote };
        resetForm("");
      }
    } catch (error) { /* dùng danh sách lựa chọn mặc định */ }
    loadRules();
  })();
})();
