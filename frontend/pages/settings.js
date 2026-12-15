import { $, api, esc, refreshState, state, toast } from '/core.js';

export function mount(host) {
  host.innerHTML = `<section class="panel pad"><form class="narrow">
    <label for="workspace">ชื่อพื้นที่ทำงาน</label><input id="workspace" name="workspace" value="${esc(state.workspace)}" required maxlength="80">
    <button class="btn primary" type="submit">บันทึก</button></form></section>`;
  $('form', host).onsubmit = async event => {
    event.preventDefault();
    try {
      await api('/api/settings', { method: 'PUT', body: { workspace: $('#workspace', host).value } });
      await refreshState();
      toast('บันทึกการตั้งค่าแล้ว');
    } catch (error) { toast(error.message); }
  };
}
