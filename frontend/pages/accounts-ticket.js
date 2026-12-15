import { activeOptions, api, badge, esc, openForm, selectOptions, toast } from '/core.js';
import { mountAccounts } from '/accounts-table.js';
import { autofillEmployee, employeeField } from '/employee-lookup.js';

const roles = { ADMIN: 'Administrator', MANAGER: 'Manager', SUPPORT: 'Super Admin', DEPARTMENT: 'Department' };
const password = '<label for="password">รหัสผ่าน (5–200 ตัว)</label><input id="password" name="password" type="password" required minlength="5" maxlength="200" autocomplete="new-password">';

export function mount(host, { actions }) {
  function saved() { toast('บันทึกบัญชี Ticket แล้ว'); void table.reload(); }
  function edit(account) {
    const form = openForm({
      title: account ? 'แก้ไขบัญชี Ticket' : 'เพิ่มบัญชี Ticket',
      fields: `${employeeField({ value: account?.employeeId ?? '', attributes: 'maxlength="8" pattern="[A-Za-z]{2}[0-9]{6}"', note: account ? '' : 'ไม่บังคับ กรอกแล้วดึงข้อมูลให้อัตโนมัติ' })}
        <label for="fullName">ชื่อบัญชี</label><input id="fullName" name="fullName" required maxlength="120" value="${esc(account?.fullName)}">
        <label for="email">อีเมล</label><input id="email" name="email" type="email" required maxlength="254" value="${esc(account?.email)}">
        <label for="account-username">Username</label><input id="account-username" name="username" required minlength="3" maxlength="50" autocomplete="off" value="${esc(account?.username)}">
        <label for="role">Role</label><select id="role" name="role">${selectOptions(Object.entries(roles), account?.role || 'SUPPORT')}</select>
        <label for="departmentId">UUID แผนกใน Ticket (จำเป็นสำหรับ Role Department)</label><input id="departmentId" name="departmentId" maxlength="36" value="${esc(account?.departmentId)}">
        <label for="isActive">สถานะ</label><select id="isActive" name="isActive">${activeOptions(account?.isActive ?? true)}</select>${account ? '' : password}`,
      onSubmit: async values => {
        await api('/api/ticket-accounts' + (account ? '/' + account.id : ''), { method: account ? 'PUT' : 'POST', body: { ...values, isActive: values.isActive === 'true' } });
        saved();
      },
    });
    if (!account) autofillEmployee(form, { fullName: e => e.nameEn, email: e => e.email, username: e => e.employeeId.toLowerCase() });
  }
  const reset = account => openForm({
    title: 'ตั้งรหัสผ่าน Ticket ใหม่', fields: `<p>${esc(account.username)}</p>${password}`,
    onSubmit: async values => { await api(`/api/ticket-accounts/${account.id}/password`, { method: 'POST', body: values }); saved(); },
  });
  const table = mountAccounts(host, {
    actions, endpoint: () => '/api/ticket-accounts', onAdd: edit, handlers: { edit, reset },
    headers: ['รหัสพนักงาน', 'ชื่อบัญชี', 'อีเมล', 'Username', 'Role', 'สถานะ', ''],
    row: account => `<tr><td>${esc(account.employeeId || '—')}</td><td>${esc(account.fullName)}</td><td>${esc(account.email || '—')}</td><td>${esc(account.username)}</td>
      <td>${esc(roles[account.role] || account.role)}</td><td>${badge(account.isActive)}</td>
      <td><button class="btn" data-action="edit" data-id="${esc(account.id)}">แก้ไข</button> <button class="btn" data-action="reset" data-id="${esc(account.id)}">ตั้งรหัสผ่าน</button></td></tr>`,
  });
}
