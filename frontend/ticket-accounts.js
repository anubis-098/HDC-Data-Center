function ticketAccountsPanel() {
  return `<section class="panel">
    <div class="panel-head">
      <h2 class="panel-title">บัญชี HDC-Ticket</h2>
      <div class="actions">
        <button class="btn" id="reload-ticket-accounts">${icon('refresh')}รีเฟรช</button>
        <button class="btn primary" id="add-ticket-account">${icon('plus')}เพิ่มบัญชี Ticket</button>
      </div>
    </div>
    <p id="ticket-account-error" class="account-error" role="alert"></p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>ชื่อบัญชี</th><th>รหัสพนักงาน</th><th>อีเมล</th><th>Username</th><th>Role</th><th>สถานะใช้งาน</th><th>จัดการ</th></tr></thead>
        <tbody id="ticket-account-rows"><tr><td colspan="7" class="empty">กำลังโหลด...</td></tr></tbody>
      </table>
    </div>
  </section>`;
}

const ticketRoles = {
  ADMIN: 'Administrator',
  MANAGER: 'Manager',
  SUPPORT: 'Super Admin',
  DEPARTMENT: 'Department'
};

async function loadTicketAccounts() {
  const table = document.querySelector('#ticket-account-rows');
  const error = document.querySelector('#ticket-account-error');
  error.textContent = '';
  try {
    const accounts = await api('/api/ticket-accounts');
    if (!table.isConnected) return;
    table.innerHTML = accounts.map(a => `<tr>
      <td>${esc(a.fullName)}</td><td>${esc(a.employeeId || '—')}</td><td>${esc(a.email || '—')}</td>
      <td class="code">${esc(a.username)}</td><td>${esc(ticketRoles[a.role] || a.role)}</td><td>${badge(a.isActive)}</td>
      <td><div class="actions">
        <button class="btn" data-ticket-edit="${esc(a.id)}">แก้ไข</button>
        <button class="btn" data-ticket-password="${esc(a.id)}">ตั้งรหัสผ่านใหม่</button>
      </div></td></tr>`).join('') || '<tr><td colspan="7" class="empty">ยังไม่มีบัญชี Ticket</td></tr>';
    const byId = new Map(accounts.map(a => [a.id, a]));
    for (const button of table.querySelectorAll('[data-ticket-edit]')) {
      button.onclick = () => ticketAccountDialog(byId.get(button.dataset.ticketEdit));
    }
    for (const button of table.querySelectorAll('[data-ticket-password]')) {
      button.onclick = () => ticketAccountDialog(byId.get(button.dataset.ticketPassword), true);
    }
  } catch (e) {
    if (table.isConnected) {
      table.innerHTML = '';
      error.textContent = e.message;
    }
  }
}

function ticketAccountDialog(account, resetting = false) {
  const modal = document.querySelector('#modal');
  modal.innerHTML = `<form id="ticket-account-form">
    <h2>${resetting ? 'ตั้งรหัสผ่าน Ticket ใหม่' : account ? 'แก้ไขบัญชี Ticket' : 'เพิ่มบัญชี Ticket'}</h2>
    ${resetting ? `<p>${esc(account.username)}</p>` : `
      <label for="ticket-full-name">ชื่อบัญชี</label>
      <input id="ticket-full-name" name="fullName" required maxlength="120" value="${esc(account?.fullName || '')}">
      <label for="ticket-employee-id">รหัสพนักงาน (ไม่บังคับ)</label>
      <input id="ticket-employee-id" name="employeeId" maxlength="8" pattern="[A-Za-z]{2}[0-9]{6}" value="${esc(account?.employeeId || '')}">
      <label for="ticket-email">อีเมล</label>
      <input id="ticket-email" name="email" type="email" required maxlength="254" value="${esc(account?.email || '')}">
      <label for="ticket-username">Username</label>
      <input id="ticket-username" name="username" required minlength="3" maxlength="50" autocomplete="off" value="${esc(account?.username || '')}">
      <label for="ticket-role">Role</label>
      <select id="ticket-role" name="role">${Object.entries(ticketRoles).map(([key, label]) =>
        `<option value="${key}" ${key === (account?.role || 'SUPPORT') ? 'selected' : ''}>${label}</option>`).join('')}</select>
      <label for="ticket-department">UUID แผนกใน Ticket (จำเป็นสำหรับ Role Department)</label>
      <input id="ticket-department" name="departmentId" maxlength="36" value="${esc(account?.departmentId || '')}">
      <label for="ticket-active">สถานะใช้งาน</label>
      <select id="ticket-active" name="isActive"><option value="true">เปิดใช้งาน</option>
        <option value="false" ${account?.isActive === false ? 'selected' : ''}>ปิดใช้งาน</option></select>`}
    ${!account || resetting ? `<label for="ticket-password">รหัสผ่าน (12–200 ตัว)</label>
      <input id="ticket-password" name="password" type="password" required minlength="12" maxlength="200" autocomplete="new-password">` : ''}
    <p class="login-error" role="alert"></p>
    <div class="actions"><button class="btn" type="button" id="cancel-ticket-account">ยกเลิก</button>
    <button class="btn primary" type="submit">บันทึก</button></div>
  </form>`;
  modal.showModal();
  document.querySelector('#cancel-ticket-account').onclick = () => modal.close();
  document.querySelector('#ticket-account-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (!resetting) body.isActive = body.isActive === 'true';
    const submit = form.querySelector('[type=submit]');
    const error = form.querySelector('[role=alert]');
    submit.disabled = true;
    error.textContent = '';
    try {
      const suffix = account ? '/' + account.id + (resetting ? '/password' : '') : '';
      await api('/api/ticket-accounts' + suffix, {
        method: account && !resetting ? 'PUT' : 'POST', body: JSON.stringify(body)
      });
      modal.close();
      await loadTicketAccounts();
      toast('บันทึกบัญชี Ticket แล้ว');
    } catch (e) {
      error.textContent = e.message;
    } finally {
      submit.disabled = false;
    }
  };
}

function bindTicketAccounts() {
  document.querySelector('#add-ticket-account').onclick = () => ticketAccountDialog();
  document.querySelector('#reload-ticket-accounts').onclick = () => void loadTicketAccounts();
  void loadTicketAccounts();
}
