import { api, esc, state, time } from '/core.js';
import { activityRows } from '/pages/history.js';

export async function mount(host) {
  const { counts, clients, version } = state;
  const stats = [['พนักงาน', counts.employees, 'employees'], ['Store ทั้งหมด', counts.stores, 'stores'], ['Store เปิดใช้งาน', counts.activeStores, 'stores'], ['เวอร์ชันข้อมูล Store', version, 'connections']];
  host.innerHTML = `<div class="stats">${stats.map(([label, value, page]) => `<a class="panel" href="#/${page}"><span>${label}</span><strong>${value}</strong></a>`).join('')}</div>
    <section class="panel"><h2>การซิงก์ Store</h2><div class="table-wrap"><table>
      <thead><tr><th>โปรเจค</th><th>สถานะ</th><th>จำนวน Store</th><th>ซิงก์ล่าสุด</th></tr></thead>
      <tbody>${clients.map(client => {
        const synced = client.synced_at && client.synced_version === version;
        return `<tr><td>${esc(client.name)}</td><td><span class="badge ${synced ? '' : 'off'}">${synced ? 'ซิงก์แล้ว' : client.synced_at ? 'รออัปเดต' : 'รอซิงก์'}</span></td><td>${client.synced_count ?? '—'}</td><td>${time(client.synced_at)}</td></tr>`;
      }).join('')}</tbody></table></div></section>
    <section class="panel"><h2>กิจกรรมล่าสุด</h2><div class="table-wrap"><table><tbody id="recent"></tbody></table></div></section>`;
  host.querySelector('#recent').innerHTML = activityRows(await api('/api/activities?limit=8'));
}
