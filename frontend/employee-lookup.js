import { $, api, esc } from '/core.js';

export const employeeField = ({ value = '', note = '', attributes = 'maxlength="8"' } = {}) => `
  <label for="employee-id">รหัสพนักงาน</label>
  <input id="employee-id" class="employee-id" name="employeeId" autocomplete="off" placeholder="TH000000" value="${esc(value)}" ${attributes}>
  <p class="hint" id="employee-result" role="status">${esc(note)}</p>`;

// fill maps an input name to the value taken from the employee record.
// Values typed by the administrator are kept; filled values follow the employee ID.
export function autofillEmployee(form, fill) {
  const input = form.elements.employeeId;
  const result = $('#employee-result', form);
  const filled = new Map();
  let current = '', request;

  function clear() {
    for (const [name, value] of filled) if (form.elements[name].value === value) form.elements[name].value = '';
    filled.clear();
  }
  input.addEventListener('input', async () => {
    const id = input.value.trim().toUpperCase();
    if (id === current) return;
    current = id;
    request?.abort();
    clear();
    result.className = 'hint';
    result.textContent = '';
    if (!/^[A-Z0-9]{8}$/.test(id)) return;
    result.textContent = 'กำลังค้นหา…';
    request = new AbortController();
    try {
      const employee = await api('/api/employees/' + id, { signal: request.signal });
      if (id !== current) return;
      for (const [name, read] of Object.entries(fill)) {
        const field = form.elements[name], value = read(employee) || '';
        if (!value || field.value) continue;
        field.value = value;
        filled.set(name, value);
      }
      const resigned = employee.status && employee.status.toLowerCase() !== 'active';
      result.className = resigned ? 'hint warning' : 'hint found';
      result.textContent = [employee.nameTh, employee.position, employee.department, resigned && `สถานะ: ${employee.status}`].filter(Boolean).join(' · ') || employee.nameEn;
    } catch (error) {
      if (id !== current || error.name === 'AbortError') return;
      result.className = 'hint warning';
      result.textContent = error.status === 404 ? 'ไม่พบในรายชื่อพนักงาน กรอกข้อมูลเองได้' : error.message;
    }
  });
  input.focus();
}
