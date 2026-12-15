import { $, activeOptions, api, badge, esc, openForm, selectOptions, toast } from '/core.js';
import { mountAccounts } from '/accounts-table.js';
import { autofillEmployee, employeeField } from '/employee-lookup.js';

const roles = { super_admin: 'Super Admin', supervisor: 'Supervisor', guest: 'Guest', employee: 'Employee' };

export function mount(host, { actions }) {
  function edit(account) {
    const form = openForm({
      title: account ? 'แก้ไขบัญชี HDC Attendance' : 'เพิ่มบัญชี HDC Attendance',
      fields: `${employeeField({ value: account?.employeeId ?? '', attributes: 'maxlength="100"', note: 'ระบบ Attendance บันทึกรหัสเฉพาะสิทธิ์ Employee' })}
        <label for="account-username">Username</label><input id="account-username" name="username" required minlength="3" maxlength="64" autocomplete="off" value="${esc(account?.username)}">
        <label for="displayName">ชื่อแสดง</label><input id="displayName" name="displayName" required maxlength="100" value="${esc(account?.displayName)}">
        <label for="email">อีเมล</label><input id="email" name="email" type="email" maxlength="254" value="${esc(account?.email)}">
        <label for="role">สิทธิ์</label><select id="role" name="role">${selectOptions(Object.entries(roles), account?.role || 'supervisor')}</select>
        <label for="active">สถานะ</label><select id="active" name="active">${activeOptions(account?.active ?? true)}</select>
        <label for="password">${account ? 'รหัสผ่านใหม่ (เว้นว่างเพื่อคงรหัสเดิม)' : 'รหัสผ่าน (อย่างน้อย 6 ตัว)'}</label>
        <input id="password" name="password" type="password" minlength="6" maxlength="256" autocomplete="new-password" ${account ? '' : 'required'}>`,
      onSubmit: async values => {
        const body = { ...values, employeeId: values.employeeId.trim(), active: values.active === 'true', ...(account && { id: account.id, version: account.version }) };
        if (/^[a-z]{2}\d{6}$/i.test(body.employeeId)) body.employeeId = body.employeeId.toUpperCase();
        await api('/api/attendance-accounts', { method: account ? 'PUT' : 'POST', body });
        toast('บันทึกบัญชี HDC Attendance แล้ว');
        void table.reload();
      },
    });
    const role = $('#role', form);
    role.onchange = () => { form.elements.employeeId.required = role.value === 'employee'; };
    role.onchange();
    if (!account) autofillEmployee(form, { username: e => e.employeeId.toLowerCase(), displayName: e => e.nameEn, email: e => e.email });
  }
  const table = mountAccounts(host, {
    actions, endpoint: () => '/api/attendance-accounts', onAdd: edit, handlers: { edit },
    headers: ['รหัสพนักงาน', 'Username', 'ชื่อแสดง', 'อีเมล', 'สิทธิ์', 'สถานะ', ''],
    row: account => `<tr><td>${esc(account.employeeId || '—')}</td><td>${esc(account.username)}</td><td>${esc(account.displayName)}</td><td>${esc(account.email || '—')}</td>
      <td>${esc(roles[account.role] || account.role)}</td><td>${badge(account.active)}</td>
      <td><button class="btn" data-action="edit" data-id="${esc(account.id)}">แก้ไข / ตั้งรหัสผ่าน</button></td></tr>`,
  });
}
