import { $, api, esc, selectOptions } from '/core.js';

// Server-side searched, filtered, sorted and paged table.
export function mountList(host, { endpoint, placeholder, filters, columns, row, empty, actions = {}, onFilter }) {
  host.innerHTML = `<section class="panel">
    <form class="toolbar" role="search">
      <input type="search" name="q" maxlength="100" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}">
      ${filters.map(filter => `<select name="${filter.name}" aria-label="${esc(filter.label)}"><option value="">${esc(filter.label)}: ทั้งหมด</option>${selectOptions(filter.options || [])}</select>`).join('')}
      <button type="reset" class="btn">ล้าง</button>
    </form>
    <p class="form-error" role="alert"></p>
    <div class="table-wrap fill"><table>
      <thead><tr>${columns.map(column => column.sort
        ? `<th aria-sort="none"><button type="button" data-sort="${column.sort}">${esc(column.label)}</button></th>`
        : `<th>${esc(column.label)}</th>`).join('')}</tr></thead>
      <tbody></tbody>
    </table></div>
    <div class="table-foot"><span role="status"></span><span class="pages">
      <button type="button" class="btn" data-page="-1" aria-label="หน้าก่อนหน้า">‹</button>
      <span></span>
      <button type="button" class="btn" data-page="1" aria-label="หน้าถัดไป">›</button></span></div>
  </section>`;
  const form = $('form', host), error = $('.form-error', host), body = $('tbody', host);
  let page = 1, sort = '', direction = 'asc', request, timer, items = [];

  async function reload() {
    clearTimeout(timer);
    request?.abort();
    const current = request = new AbortController();
    const params = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
    params.set('page', page);
    if (sort) { params.set('sort', sort); params.set('direction', direction); }
    try {
      const result = await api(`${endpoint}?${params}`, { signal: current.signal });
      if (current !== request) return;
      ({ items, page } = result);
      error.textContent = '';
      body.innerHTML = items.map(row).join('') || `<tr><td colspan="${columns.length}" class="empty">${esc(empty)}</td></tr>`;
      const first = (page - 1) * result.pageSize;
      $('[role=status]', host).textContent = items.length ? `${first + 1}–${first + items.length} จาก ${result.total}` : '0 รายการ';
      $('.pages span', host).textContent = `${page} / ${result.pages}`;
      $('[data-page="-1"]', host).disabled = page <= 1;
      $('[data-page="1"]', host).disabled = page >= result.pages;
    } catch (failure) {
      if (current === request && failure.name !== 'AbortError') error.textContent = failure.message;
    }
  }
  function restart() { page = 1; return reload(); }

  form.onsubmit = event => { event.preventDefault(); void restart(); };
  form.onreset = () => setTimeout(() => { onFilter?.(form); void restart(); });
  form.oninput = event => {
    if (event.target.name !== 'q') return;
    clearTimeout(timer);
    timer = setTimeout(restart, 200);
  };
  form.onchange = event => {
    if (event.target.name === 'q') return;
    onFilter?.(form, event.target.name);
    void restart();
  };
  host.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.page) { page += Number(button.dataset.page); $('.table-wrap', host).scrollTop = 0; void reload(); }
    if (button.dataset.sort) {
      direction = sort === button.dataset.sort && direction === 'asc' ? 'desc' : 'asc';
      sort = button.dataset.sort;
      for (const cell of host.querySelectorAll('th[aria-sort]'))
        cell.setAttribute('aria-sort', $('button', cell).dataset.sort === sort ? direction + 'ending' : 'none');
      void restart();
    }
    if (button.dataset.row) actions[button.dataset.action]?.(items[Number(button.dataset.row)]);
  };
  void reload();
  return { form, reload };
}
