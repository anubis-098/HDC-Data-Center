import { api, badge, esc, openForm, selectOptions, state, toast } from '/core.js';
import { mountAccounts } from '/accounts-table.js';

export function mount(host, { actions }) {
  let project = state.clients[0].id;
  async function link(legacy) {
    const target = project;
    try {
      const available = (await api('/api/shared-accounts')).filter(account => account.active && account.projects.includes(target));
      if (!host.isConnected) return;
      if (!available.length) throw new Error('กรุณาสร้างบัญชีกลางที่มีสิทธิ์ในโปรเจคนี้ก่อน');
      const preferred = available.find(account => account.username === legacy.username) || available[0];
      openForm({
        title: 'เชื่อมบัญชีเดิม', submit: 'ยืนยันเชื่อมบัญชี',
        fields: `<p>${esc(state.clients.find(client => client.id === target).name)} · ${esc(legacy.username)}</p>
          <label for="identity">ใช้บัญชีกลาง</label><select id="identity" name="identity">${selectOptions(available.map(account => [account.id, account.username]), preferred.id)}</select>
          <p class="hint">หลังเชื่อม ให้ใช้ชื่อและรหัสผ่านของบัญชีกลาง บัญชีเดิมจะออกจากระบบ และประวัติงานจะยังคงอยู่</p>`,
        onSubmit: async ({ identity }) => {
          await api(`/api/shared-accounts/${identity}/link`, { method: 'POST', body: { project: target, local_id: legacy.id } });
          toast('เชื่อมบัญชีแล้ว');
          void table.reload();
        },
      });
    } catch (error) { toast(error.message); }
  }
  const table = mountAccounts(host, {
    actions, endpoint: () => '/api/accounts/' + project, handlers: { link }, headers: ['ชื่อบัญชีเดิม', 'สถานะ', 'บัญชีกลาง', ''],
    row: account => `<tr><td>${esc(account.username)}</td><td>${badge(account.active)}</td><td>${account.central_id ? 'เชื่อมแล้ว' : 'ยังไม่เชื่อม'}</td>
      <td>${account.central_id ? '' : `<button class="btn" data-action="link" data-id="${esc(account.id)}">เชื่อมบัญชีกลาง</button>`}</td></tr>`,
  });
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'โปรเจคของบัญชีเดิม');
  select.innerHTML = selectOptions(state.clients.map(client => [client.id, client.name]), project);
  select.onchange = () => { project = select.value; void table.reload(); };
  actions.prepend(select);
}
