import { $, api, esc, refreshState, state, toast } from '/core.js';

const workspace = [['overview', 'ภาพรวม'], ['stores', 'ข้อมูล Store', 'stores'], ['import', 'นำเข้า Store'], ['employees', 'รายชื่อพนักงาน', 'employees'], ['connections', 'การเชื่อมต่อ API']];
const administration = [['accounts', 'บัญชีผู้ใช้'], ['history', 'ประวัติการเปลี่ยนแปลง'], ['settings', 'ตั้งค่าระบบ']];
const pages = new Map([...workspace, ...administration]);
let navigation = 0;

const links = items => items.map(([key, label, count]) =>
  `<a href="#/${key}" data-nav="${key}">${label}${count ? `<span class="count" data-count="${count}"></span>` : ''}</a>`).join('');

function showShell() {
  $('#app').innerHTML = `<div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#/overview"><img src="/branding/cj-logistics.svg" alt="CJ Logistics" width="80"><span>Data Center</span></a>
      <nav aria-label="Workspace"><small>WORKSPACE</small>${links(workspace)}</nav>
      <nav aria-label="Administration"><small>ADMINISTRATION</small>${links(administration)}</nav>
      <div class="profile"><span data-username></span><button type="button" class="btn" id="logout">ออกจากระบบ</button></div>
    </aside>
    <main><header class="heading"><h1 tabindex="-1"></h1><div class="actions" id="page-actions"></div></header><div id="page"></div></main>
  </div>`;
  $('#logout').onclick = async () => {
    try { await api('/api/logout', { method: 'POST', body: {} }); showLogin(); } catch (error) { toast(error.message); }
  };
  showState();
}

function showState() {
  if (!$('.shell')) return;
  document.title = state.workspace + ' · CJ Logistics';
  $('[data-username]').textContent = state.username;
  for (const element of document.querySelectorAll('[data-count]')) element.textContent = state.counts[element.dataset.count];
}

async function navigate() {
  if (!$('.shell')) return;
  const sequence = ++navigation;
  const [requested, section] = location.hash.replace(/^#\/?/, '').split('/');
  const name = pages.has(requested) ? requested : 'overview';
  if ($('#modal').open) $('#modal').close();
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('.heading h1').textContent = pages.get(name);
  try {
    const { mount } = await import(`/pages/${name}.js`);
    if (sequence !== navigation || !$('.shell')) return;
    // Fresh elements keep late responses from a previous page off this one.
    const host = Object.assign(document.createElement('div'), { id: 'page' });
    const actions = Object.assign(document.createElement('div'), { id: 'page-actions', className: 'actions' });
    $('#page').replaceWith(host);
    $('#page-actions').replaceWith(actions);
    window.scrollTo(0, 0);
    await mount(host, { actions, section });
  } catch (error) {
    if (sequence === navigation) toast(error.message);
  }
}

function showLogin(message = '') {
  navigation++;
  if ($('#modal').open) $('#modal').close();
  $('#app').innerHTML = `<main class="login"><form class="panel">
    <img src="/branding/cj-logistics.svg" alt="CJ Logistics" width="110"><h1>HDC Data Center</h1>
    <label for="username">ชื่อผู้ใช้</label><input id="username" name="username" autocomplete="username" required maxlength="60">
    <label for="password">รหัสผ่าน</label><input id="password" name="password" type="password" autocomplete="current-password" required maxlength="200">
    <p class="form-error" role="alert">${esc(message)}</p>
    <button class="btn primary" type="submit">เข้าสู่ระบบ</button></form></main>`;
  const form = $('.login form');
  form.onsubmit = async event => {
    event.preventDefault();
    const button = $('button', form);
    button.disabled = true;
    try {
      await api('/api/login', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
      await start();
    } catch (error) {
      if (form.isConnected) $('.form-error', form).textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
  $('#username').focus();
}

async function start() {
  await refreshState();
  showShell();
  await navigate();
}

document.addEventListener('signed-out', () => { if (!$('.login')) showLogin(); });
document.addEventListener('state', showState);
window.addEventListener('hashchange', navigate);
start().catch(error => { if (!$('.login')) showLogin(error.message); });
