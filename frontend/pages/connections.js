import { api, esc, onAction, openForm, openModal, refreshState, state, time } from '/core.js';

export function mount(host) {
  const panel = document.createElement('section');
  panel.className = 'panel';
  host.append(panel);
  function render() {
    panel.innerHTML = `<p class="pad">ปลายทางอ่าน Store ด้วย <code>GET /api/v1/stores</code> · เวอร์ชันปัจจุบัน ${state.version}</p>
      <div class="table-wrap"><table><thead><tr><th>โปรเจค</th><th>API Key</th><th>เวอร์ชันที่ซิงก์</th><th>จำนวน Store</th><th>ซิงก์สำเร็จล่าสุด</th><th>เรียก API ล่าสุด</th><th></th></tr></thead>
      <tbody>${state.clients.map(client => `<tr><td>${esc(client.name)}</td><td>${client.configured ? 'สร้างแล้ว' : 'ยังไม่มี'}</td><td>${client.synced_version ?? '—'}</td><td>${client.synced_count ?? '—'}</td>
        <td>${time(client.synced_at)}</td><td>${time(client.last_used)}</td><td><button class="btn" data-action="key" data-id="${esc(client.id)}">${client.configured ? 'หมุน API Key' : 'สร้าง API Key'}</button></td></tr>`).join('')}</tbody></table></div>`;
  }
  render();
  onAction(panel, {
    key: id => openForm({
      title: 'สร้าง API Key', submit: 'สร้าง Key ใหม่',
      fields: '<p>Key เดิม (ถ้ามี) จะหยุดใช้งานทันที โปรเจคปลายทางต้องเปลี่ยนเป็น Key ใหม่</p>',
      onSubmit: async () => {
        const { key } = await api(`/api/clients/${id}/key`, { method: 'POST', body: {} });
        openModal(`<h2>เก็บ API Key นี้ไว้</h2><p>แสดงเพียงครั้งนี้ เปิดดูซ้ำไม่ได้</p><div class="key-output">${esc(key)}</div>
          <div class="actions"><button class="btn primary" data-close>บันทึก Key แล้ว</button></div>`);
        await refreshState();
        render();
      },
    }),
  });
}
