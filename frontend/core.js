export const state = { clients: [], groups: {}, counts: {}, workspace: 'HDC Data Center', username: '', version: 0 };
export const $ = (selector, root = document) => root.querySelector(selector);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const badge = active => `<span class="badge ${active ? '' : 'off'}">${active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span>`;
export const time = value => value ? new Date(/Z$/.test(value) ? value : value.replace(' ', 'T') + 'Z').toLocaleString('th-TH') : '—';
export const selectOptions = (values, current = '') => values.map(item => {
  const [value, label] = Array.isArray(item) ? item : [item, item];
  return `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
}).join('');
export const activeOptions = active => selectOptions([['true', 'เปิดใช้งาน'], ['false', 'ปิดใช้งาน']], active);

export function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.style.display = 'block';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { element.style.display = 'none'; }, 3500);
}

export async function api(url, { body, ...options } = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (response.ok) return result;
  if (response.status === 401 && url !== '/api/login') document.dispatchEvent(new Event('signed-out'));
  throw Object.assign(new Error(result.detail || 'ไม่สามารถดำเนินการได้'), { status: response.status });
}

export async function refreshState() {
  Object.assign(state, await api('/api/state'));
  document.dispatchEvent(new Event('state'));
}

export function openModal(html) {
  const modal = $('#modal');
  modal.innerHTML = html;
  modal.onclose = () => { modal.innerHTML = ''; };
  for (const button of modal.querySelectorAll('[data-close]')) button.onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  return modal;
}

// Opens a form; onSubmit receives its values and may throw to show an error.
export function openForm({ title, fields, submit = 'บันทึก', danger = false, onSubmit }) {
  const modal = openModal(`<form><h2>${title}</h2>${fields}
    <p class="form-error" role="alert"></p>
    <div class="actions"><button type="button" class="btn" data-close>ยกเลิก</button>
    <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${submit}</button></div></form>`);
  const form = $('form', modal);
  form.onsubmit = async event => {
    event.preventDefault();
    const button = $('[type=submit]', form);
    const error = $('.form-error', form);
    error.textContent = '';
    button.disabled = true;
    try {
      await onSubmit(Object.fromEntries(new FormData(form)), form);
      if (form.isConnected) modal.close();
    } catch (failure) {
      if (form.isConnected) error.textContent = failure.message;
      else toast(failure.message);
    } finally {
      button.disabled = false;
    }
  };
  return form;
}

export async function readXlsx(file) {
  if (!/\.xlsx$/i.test(file.name) || file.size > 5000000) throw new Error('กรุณาเลือกไฟล์ .xlsx ขนาดไม่เกิน 5 MB');
  const content = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('อ่านไฟล์ไม่ได้'));
    reader.readAsDataURL(file);
  });
  return { filename: file.name, content };
}

export function onAction(root, handlers) {
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (button && root.contains(button)) handlers[button.dataset.action]?.(button.dataset.id, button);
  });
}
