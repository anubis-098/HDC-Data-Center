import { $, api, esc, readXlsx, refreshState, selectOptions, toast } from '/core.js';
import { categoryText } from '/pages/stores.js';

export function mount(host) {
  host.innerHTML = `<section class="panel pad">
    <label for="file">ไฟล์ .xlsx ที่มีหัวคอลัมน์ ST / Store Code และ Store Name (ไม่เกิน 5 MB / 10,000 แถว)</label>
    <input type="file" id="file" accept=".xlsx">
    <p class="hint">เพิ่มและอัปเดตตามรหัส Store เก็บสถานะเปิด/ปิดเดิม และไม่ลบรายการที่ไม่มีในไฟล์</p>
    <p class="form-error" role="alert"></p><div id="preview"></div></section>`;
  const target = $('#preview', host), error = $('.form-error', host);
  let workbook, sequence = 0;
  async function run(button, work) {
    error.textContent = '';
    if (button) button.disabled = true;
    try { await work(); } catch (failure) { error.textContent = failure.message; } finally { if (button) button.disabled = false; }
  }
  async function preview(sheet) {
    const current = ++sequence;
    const result = await api('/api/import/preview', { method: 'POST', body: { ...workbook, sheet } });
    if (current !== sequence) return;
    $('#result', target).innerHTML = `<p><b>ทั้งหมด ${result.total}</b> · เพิ่มใหม่ ${result.added} · เปลี่ยน ${result.changed} · ไม่เปลี่ยน ${result.unchanged}</p>
      <p><button class="btn primary" id="confirm">ยืนยันนำเข้า</button> <span class="hint">ผลตรวจหมดอายุใน 15 นาที</span></p>
      <div class="table-wrap"><table><thead><tr><th>รหัส</th><th>ชื่อ Store (10 รายการแรก)</th><th>Group / Category</th></tr></thead>
      <tbody>${result.sample.map(store => `<tr><td>${esc(store.code)}</td><td>${esc(store.name)}</td><td>${esc(categoryText(store))}</td></tr>`).join('')}</tbody></table></div>`;
    const confirm = $('#confirm', target);
    confirm.onclick = () => run(confirm, async () => {
      await api('/api/import/confirm', { method: 'POST', body: { id: result.id, version: result.version } });
      await refreshState();
      toast('นำเข้าข้อมูลสำเร็จ');
      location.hash = '#/stores';
    });
  }
  $('#file', host).onchange = event => {
    const [file] = event.target.files;
    const current = ++sequence;
    target.innerHTML = '';
    if (file) void run(null, async () => {
      const data = await readXlsx(file);
      const { sheets } = await api('/api/import/preview', { method: 'POST', body: data });
      if (current !== sequence) return;
      workbook = data;
      const master = sheets.some(sheet => /^master\s+(hle|1px)$/i.test(sheet.trim()));
      target.innerHTML = `<label for="sheet">ชีต</label><div class="actions"><select id="sheet">${selectOptions([...(master ? [['*', 'Master HLE + Master 1PX']] : []), ...sheets])}</select>
        <button class="btn" id="check">ตรวจสอบข้อมูล</button></div><div id="result"></div>`;
      const check = $('#check', target);
      $('#sheet', target).onchange = () => { sequence++; $('#result', target).innerHTML = ''; };
      check.onclick = () => run(check, () => preview($('#sheet', target).value));
    });
  };
}
