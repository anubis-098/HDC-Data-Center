import { $, api, esc, onAction } from '/core.js';

// Compact account table shared by the account pages.
export function mountAccounts(host, { actions, endpoint, headers, row, handlers, onAdd }) {
  host.innerHTML = `<section class="panel"><p class="form-error" role="alert"></p><div class="table-wrap fill"><table>
    <thead><tr>${headers.map(header => `<th>${esc(header)}</th>`).join('')}</tr></thead><tbody></tbody></table></div></section>`;
  actions.innerHTML = `<button class="btn" data-reload>รีเฟรช</button>${onAdd ? '<button class="btn primary" data-add>เพิ่มบัญชี</button>' : ''}`;
  const body = $('tbody', host), error = $('.form-error', host);
  let items = [], sequence = 0;
  const message = text => { body.innerHTML = `<tr><td colspan="${headers.length}" class="empty">${text}</td></tr>`; };
  async function reload() {
    const current = ++sequence;
    error.textContent = '';
    if (!items.length) message('กำลังโหลด…');
    try {
      const result = await api(endpoint());
      if (current !== sequence) return;
      items = result;
      if (items.length) body.innerHTML = items.map(row).join('');
      else message('ยังไม่มีบัญชี');
    } catch (failure) {
      if (current !== sequence) return;
      items = [];
      body.innerHTML = '';
      error.textContent = failure.message;
    }
  }
  $('[data-reload]', actions).onclick = reload;
  if (onAdd) $('[data-add]', actions).onclick = () => onAdd();
  onAction(body, Object.fromEntries(Object.entries(handlers).map(([name, handler]) =>
    [name, id => handler(items.find(item => item.id === id))])));
  void reload();
  return { reload };
}
