import { api, esc, openForm, readXlsx, refreshState, selectOptions, toast } from '/core.js';
import { mountList } from '/list.js';

const filters = [['status', 'สถานะ'], ['department', 'แผนก'], ['position', 'ตำแหน่ง'], ['jobLevel', 'ระดับ'], ['site', 'Site']];

export async function mount(host, { actions }) {
  actions.innerHTML = '<input type="file" accept=".xlsx" hidden aria-label="ไฟล์รายชื่อพนักงาน"><button class="btn primary">นำเข้า .xlsx</button>';
  const [file, button] = actions.children;
  const list = mountList(host, {
    endpoint: '/api/employees', placeholder: 'ค้นหารหัส ชื่อ อีเมล CJ ID หรือตำแหน่ง', empty: 'ไม่พบพนักงาน',
    filters: filters.map(([name, label]) => ({ name, label })),
    columns: [
      { label: 'รหัส', sort: 'employeeId' }, { label: 'ชื่ออังกฤษ', sort: 'nameEn' }, { label: 'ชื่อไทย' }, { label: 'สถานะ', sort: 'status' },
      { label: 'แผนก', sort: 'department' }, { label: 'ตำแหน่ง', sort: 'position' }, { label: 'ระดับ', sort: 'jobLevel' }, { label: 'เริ่มงาน', sort: 'startDate' },
      { label: 'อีเมล' }, { label: 'CJ ID' }, { label: 'Site' }, { label: 'Cost Center' },
    ],
    row: employee => `<tr><td><b>${esc(employee.employeeId)}</b></td><td>${esc(employee.nameEn)}</td><td>${esc(employee.nameTh)}</td>
      <td>${employee.status ? `<span class="badge ${employee.status.toLowerCase() === 'active' ? '' : 'off'}">${esc(employee.status)}</span>` : ''}</td>
      ${['department', 'position', 'jobLevel', 'startDate', 'email', 'cjId', 'site', 'costCenter'].map(field => `<td>${esc(employee[field])}</td>`).join('')}</tr>`,
  });

  async function loadOptions() {
    const options = await api('/api/employees/options');
    for (const [name, label] of filters) {
      const select = list.form.elements[name], current = select.value;
      select.innerHTML = `<option value="">${label}: ทั้งหมด</option>${selectOptions(options[name], current)}`;
      select.hidden = options[name].length < 2 && !select.value;
    }
  }

  button.onclick = () => file.click();
  file.onchange = async () => {
    const [chosen] = file.files;
    if (!chosen) return;
    button.disabled = true;
    try {
      const workbook = await readXlsx(chosen);
      const preview = await api('/api/employees/import', { method: 'POST', body: workbook });
      if (!host.isConnected) return;
      openForm({
        title: 'นำเข้ารายชื่อพนักงาน', submit: 'ยืนยันนำเข้า',
        fields: `<p class="wrap">${esc(chosen.name)}</p><p><b>ในไฟล์ ${preview.total} คน</b><br>เพิ่มใหม่ ${preview.added} · แก้ไข ${preview.changed} · ไม่เปลี่ยน ${preview.unchanged}</p>
          ${preview.notInFile ? `<p class="hint">มี ${preview.notInFile} คนในระบบที่ไม่อยู่ในไฟล์ ข้อมูลเดิมจะคงไว้</p>` : ''}`,
        onSubmit: async () => {
          const result = await api('/api/employees/import', { method: 'POST', body: { ...workbook, apply: true } });
          toast(`นำเข้าแล้ว · เพิ่ม ${result.added} · แก้ไข ${result.changed}`);
          void Promise.all([refreshState(), loadOptions()]).then(list.reload).catch(error => toast(error.message));
        },
      });
    } catch (error) { toast(error.message); } finally { file.value = ''; button.disabled = false; }
  };
  await loadOptions();
}
