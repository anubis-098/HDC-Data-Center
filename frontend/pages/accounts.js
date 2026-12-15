import { $ } from '/core.js';

const sections = [['ticket', 'HDC-Ticket'], ['attendance', 'HDC Attendance'], ['shared', 'Administrator กลาง'], ['legacy', 'บัญชีเดิม / เชื่อมบัญชี']];

export async function mount(host, { actions, section }) {
  const current = sections.some(([key]) => key === section) ? section : 'ticket';
  host.innerHTML = `<nav class="tabs" aria-label="ประเภทบัญชี">${sections.map(([key, label]) =>
    `<a href="#/accounts/${key}" ${key === current ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav><div></div>`;
  const page = await import(`/pages/accounts-${current}.js`);
  if (host.isConnected) await page.mount($('div', host), { actions });
}
