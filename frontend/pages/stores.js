import { $, activeOptions, api, badge, esc, openForm, refreshState, selectOptions, state, toast } from '/core.js';
import { mountList } from '/list.js';

export const categoryText = store => store.memberships.map(item => `${item.group} / ${item.category}`).join(' · ') || 'ยังไม่จัดกลุ่ม';

function mountMemberships(host, initial) {
  const links = initial.map(item => ({ ...item }));
  function render() {
    host.innerHTML = `<label>Group / Category</label>${links.map((link, index) => `<div class="membership-row">
      <select data-group="${index}" aria-label="Group ${index + 1}" required><option value="">เลือก Group</option>${selectOptions(Object.keys(state.groups), link.group)}</select>
      <select data-category="${index}" aria-label="Category ${index + 1}" required ${link.group ? '' : 'disabled'}><option value="">เลือก Category</option>${selectOptions(state.groups[link.group] || [], link.category)}</select>
      <button type="button" class="btn" data-remove="${index}" aria-label="ลบกลุ่ม ${index + 1}">×</button></div>`).join('')}
      <button type="button" class="btn" data-add ${links.length >= 15 ? 'disabled' : ''}>+ เพิ่ม Group / Category</button>`;
  }
  host.onchange = ({ target }) => {
    if (target.dataset.group) { links[target.dataset.group] = { group: target.value, category: '' }; render(); }
    if (target.dataset.category) links[target.dataset.category].category = target.value;
  };
  host.onclick = ({ target }) => {
    if (target.dataset.remove) { links.splice(Number(target.dataset.remove), 1); render(); }
    if ('add' in target.dataset) { links.push({ group: '', category: '' }); render(); }
  };
  render();
  return links;
}

export function mount(host, { actions }) {
  async function changed(message) {
    toast(message);
    await Promise.all([refreshState(), list.reload()]);
    remove.disabled = !state.counts.stores;
  }
  function edit(store) {
    const form = openForm({
      title: store ? 'แก้ไข Store' : 'เพิ่ม Store',
      fields: `<label for="code">รหัส Store</label><input id="code" name="code" pattern="[A-Za-z0-9_\\-]{1,30}" maxlength="30" required value="${esc(store?.code)}" ${store ? 'readonly' : ''}>
        <label for="name">ชื่อ Store</label><input id="name" name="name" required maxlength="160" value="${esc(store?.name)}">
        <div id="memberships"></div>
        <label for="active">สถานะ</label><select id="active" name="active">${activeOptions(store?.active ?? true)}</select>`,
      onSubmit: async values => {
        const body = { code: values.code.trim(), name: values.name.trim(), active: values.active === 'true', memberships };
        await api(store ? '/api/stores/' + encodeURIComponent(store.code) : '/api/stores', { method: store ? 'PUT' : 'POST', body });
        void changed('บันทึก Store แล้ว');
      },
    });
    const memberships = mountMemberships($('#memberships', form), store?.memberships || []);
  }
  function deleteAll() {
    const version = state.version;
    openForm({
      title: 'ลบ Store ทั้งหมด', submit: 'ลบ Store ทั้งหมด', danger: true,
      fields: `<p>ลบ Store ทั้งหมด ${state.counts.stores} รายการ และหยุดแสดงเป็นตัวเลือกในทั้งสองโปรเจคหลังซิงก์ ประวัติงานและรูปภาพเดิมยังคงอยู่</p>
        <label for="confirmation">พิมพ์ DELETE ALL STORES เพื่อยืนยัน</label><input id="confirmation" name="confirmation" pattern="DELETE ALL STORES" autocomplete="off" spellcheck="false" required>`,
      onSubmit: async ({ confirmation }) => {
        const { deleted } = await api('/api/stores/delete-all', { method: 'POST', body: { confirmation, version } });
        void changed(`ลบ Store แล้ว ${deleted} รายการ`);
      },
    });
  }
  actions.innerHTML = '<button class="btn danger">ลบทั้งหมด</button><a class="btn" href="#/import">นำเข้า Store</a><button class="btn primary">เพิ่ม Store</button>';
  const [remove, add] = actions.querySelectorAll('button');
  remove.disabled = !state.counts.stores;
  remove.onclick = deleteAll;
  add.onclick = () => edit();
  const list = mountList(host, {
    endpoint: '/api/stores', placeholder: 'ค้นหารหัส ชื่อ หรือกลุ่ม', empty: 'ไม่พบ Store ที่ตรงกับการค้นหา',
    filters: [
      { name: 'group', label: 'Group', options: Object.keys(state.groups) },
      { name: 'category', label: 'Category' },
      { name: 'status', label: 'สถานะ', options: [['active', 'เปิดใช้งาน'], ['inactive', 'ปิดใช้งาน']] },
    ],
    onFilter: (form, name) => {
      if (name && name !== 'group') return;
      const { group, category } = form.elements;
      category.innerHTML = `<option value="">Category: ทั้งหมด</option>${selectOptions(state.groups[group.value] || [])}`;
      category.disabled = !group.value;
    },
    columns: [{ label: 'รหัส' }, { label: 'ชื่อ Store' }, { label: 'Group / Category' }, { label: 'สถานะ' }, { label: '' }],
    row: (store, index) => `<tr><td><b>${esc(store.code)}</b></td><td>${esc(store.name)}</td><td>${esc(categoryText(store))}</td><td>${badge(store.active)}</td>
      <td><button class="btn" data-row="${index}" data-action="edit" aria-label="แก้ไข Store ${esc(store.code)}">แก้ไข</button></td></tr>`,
    actions: { edit },
  });
  list.form.elements.category.disabled = true;
}
