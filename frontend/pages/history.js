import { api, esc, time } from '/core.js';

export const activityRows = items => items.map(item =>
  `<tr><td>${time(item.time)}</td><td>${esc(item.actor)}</td><td>${esc(item.title)}</td><td class="wrap">${esc(item.detail)}</td></tr>`).join('') ||
  '<tr><td colspan="4" class="empty">ยังไม่มีกิจกรรม</td></tr>';

export async function mount(host) {
  const rows = activityRows(await api('/api/activities'));
  host.innerHTML = `<section class="panel"><div class="table-wrap fill"><table>
    <thead><tr><th>เวลา</th><th>ผู้ทำรายการ</th><th>รายการ</th><th>รายละเอียด (ล่าสุด 100 รายการ)</th></tr></thead>
    <tbody>${rows}</tbody></table></div></section>`;
}
