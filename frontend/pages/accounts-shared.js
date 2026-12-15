import { activeOptions, api, badge, esc, openForm, state, toast } from '/core.js';
import { mountAccounts } from '/accounts-table.js';
import { autofillEmployee, employeeField } from '/employee-lookup.js';

const projectName = id => state.clients.find(client => client.id === id)?.name || id;
const password = `<label for="password">รหัสผ่าน (5–200 ตัว)</label><input id="password" name="password" type="password" required minlength="5" maxlength="200" autocomplete="new-password">
  <label for="confirmation">ยืนยันรหัสผ่าน</label><input id="confirmation" name="confirmation" type="password" required minlength="5" maxlength="200" autocomplete="new-password">`;
function checkedPassword(values) {
  if (values.password !== values.confirmation) throw new Error('รหัสผ่านยืนยันไม่ตรงกัน');
  return values.password;
}

export function mount(host, { actions }) {
  function saved() { toast('บันทึกบัญชีกลางแล้ว'); void table.reload(); }
  function edit(account) {
    const form = openForm({
      title: account ? 'แก้ไขบัญชีกลาง' : 'เพิ่มบัญชี Administrator กลาง',
      fields: `${account ? '' : employeeField({ note: 'ไม่บังคับ ใช้เติมชื่อบัญชีเท่านั้น ไม่ได้บันทึกไว้กับบัญชี' })}
        <label for="account-username">ชื่อบัญชี</label><input id="account-username" name="username" required maxlength="60" autocomplete="off" value="${esc(account?.username)}">
        <fieldset><legend>เข้าใช้งานโปรเจค</legend>${state.clients.map(client => `<label><input type="checkbox" name="projects" value="${esc(client.id)}" ${!account || account.projects.includes(client.id) ? 'checked' : ''}> ${esc(client.name)}</label>`).join('')}</fieldset>
        ${account ? `<label for="active">สถานะ</label><select id="active" name="active">${activeOptions(account.active)}</select>` : password}
        <p class="hint">${account ? 'การบันทึกจะให้บัญชีนี้เข้าสู่ระบบใหม่ทั้งสองโปรเจค' : 'หากชื่อซ้ำกับบัญชีเดิม ให้เชื่อมบัญชีเดิมก่อนเข้าสู่ระบบ'}</p>`,
      onSubmit: async (values, element) => {
        const projects = new FormData(element).getAll('projects');
        if (!projects.length) throw new Error('กรุณาเลือกอย่างน้อยหนึ่งโปรเจค');
        const body = { username: values.username.trim(), projects, ...(account ? { active: values.active === 'true' } : { password: checkedPassword(values) }) };
        await api('/api/shared-accounts' + (account ? '/' + account.id : ''), { method: account ? 'PUT' : 'POST', body });
        saved();
      },
    });
    if (!account) autofillEmployee(form, { username: e => e.employeeId.toLowerCase() });
  }
  const reset = account => openForm({
    title: 'ตั้งรหัสผ่านกลางใหม่', fields: `<p>${esc(account.username)}</p>${password}<p class="hint">บัญชีนี้ต้องเข้าสู่ระบบใหม่ทั้งสองโปรเจค</p>`,
    onSubmit: async values => { await api(`/api/shared-accounts/${account.id}/password`, { method: 'POST', body: { password: checkedPassword(values) } }); saved(); },
  });
  const table = mountAccounts(host, {
    actions, endpoint: () => '/api/shared-accounts', onAdd: edit, handlers: { edit, reset }, headers: ['ชื่อบัญชี', 'โปรเจคที่เข้าได้', 'สถานะ', ''],
    row: account => `<tr><td>${esc(account.username)}</td><td>${account.projects.map(id => esc(projectName(id))).join(', ')}</td><td>${badge(account.active)}</td>
      <td><button class="btn" data-action="edit" data-id="${esc(account.id)}">แก้ไข</button> <button class="btn" data-action="reset" data-id="${esc(account.id)}">ตั้งรหัสผ่าน</button></td></tr>`,
  });
}
