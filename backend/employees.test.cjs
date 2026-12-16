const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { employeeRecords } = require('./employees.cjs');
const { createApp } = require('./server.cjs');

const row = (...values) => Object.fromEntries(values.map((value, index) => ['ABCDEFG'[index], { value, formula: false }]));
const workbook = (...rows) => ({ sheets: [{ name: 'other' }, { name: 'staff' }], rows: name => name === 'staff' ? rows : [row('Phone')] });
const header = row('Emp. ID', 'ชื่อ-นามสกุล', 'Display Name', 'Start Date', 'Salary');

test('employee rows keep only known columns', () => {
  assert.deepEqual(employeeRecords(workbook(header, row(' th000001 ', 'สมชาย  ใจดี', 'MR.  SOMCHAI JAIDEE', '45292', '1'), {})).records,
    [{ employeeId: 'TH000001', nameEn: 'MR. SOMCHAI JAIDEE', nameTh: 'สมชาย ใจดี', startDate: '2024-01-01' }]);
  assert.throws(() => employeeRecords(workbook(header, row('TH1', '', 'A'))), /Emp\. ID/);
  assert.throws(() => employeeRecords(workbook(header, row('TH000001', '', 'สมชาย'))), /แถวข้อมูลที่ 1/);
  assert.throws(() => employeeRecords(workbook(header, row('TH000001', '', 'A'), row('TH000001', '', 'B'))), /ซ้ำ/);
  assert.throws(() => employeeRecords(workbook(row('Phone'))), /ไม่พบชีต/);
});

test('employee sheets can be chosen; invalid IDs are reported and placeholder emails are dropped', () => {
  const titles = row('Emp. ID', 'Display Name', 'Email', 'CJ ID');
  const content = {
    cdc: [titles, row('DMIT', 'Shared PC', 'N', 'N'), row('TH000001', 'A', 'N', 'N'), row('TH000002', 'B', 'Not Use', 'Not Used'), row('TH000003', 'C', 'c@example.com', 'c.id')],
    hdc: [titles, row('TH000009', 'D', '', '')],
  };
  const book = {
    sheets: [{ name: 'broken' }, { name: 'cdc' }, { name: 'hdc' }],
    rows: name => { if (!content[name]) throw Error('Error or boolean cells are not supported'); return content[name]; },
  };
  const first = employeeRecords(book);
  assert.deepEqual([first.sheet, first.sheets], ['cdc', ['cdc', 'hdc']]);
  assert.deepEqual(first.skipped, [{ row: 1, employeeId: 'DMIT', name: 'Shared PC' }]);
  assert.deepEqual(first.records.map(record => [record.employeeId, record.email, record.cjId]),
    [['TH000001', '', ''], ['TH000002', '', ''], ['TH000003', 'c@example.com', 'c.id']]);
  assert.deepEqual(employeeRecords(book, 'hdc').records.map(record => record.employeeId), ['TH000009']);
  assert.throws(() => employeeRecords(book, 'broken'), /ชีต/);
});

test('an Administrator can search, filter, sort and look up employees; older tables are upgraded', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hdc-employee-test-'));
  const old = new DatabaseSync(path.join(directory, 'hdc.sqlite'));
  old.exec("CREATE TABLE employees(employee_id TEXT PRIMARY KEY, name_en TEXT NOT NULL); INSERT INTO employees VALUES('TH000900','OLD NAME')");
  old.close();
  const app = createApp({ directory, origin: 'http://test.local' });
  app.createAdmin('admin', 'test-password-123');
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  let cookie = '';
  const request = async (route, body) => {
    const response = await fetch(base + route, { method: body ? 'POST' : 'GET', headers: { Origin: 'http://test.local', Cookie: cookie }, body: body && JSON.stringify(body) });
    return { response, status: response.status, data: await response.json() };
  };
  try {
    for (const route of ['/api/employees', '/api/employees/options', '/api/employees/TH000900']) assert.equal((await request(route)).status, 401);
    assert.equal((await request('/api/employees/import', { filename: 'a.xlsx', content: '' })).status, 401);
    cookie = (await request('/api/login', { username: 'admin', password: 'test-password-123' })).response.headers.get('set-cookie').split(';')[0];
    const records = Array.from({ length: 60 }, (_, index) => ({
      employeeId: 'TH' + String(index + 1).padStart(6, '0'), nameEn: 'PERSON ' + index, nameTh: 'คนที่ ' + index,
      status: index < 3 ? 'Resign' : 'Active', department: index % 2 ? 'Operations' : 'Support', email: index ? '' : 'a_b@example.com',
    }));
    const preview = app.importEmployees(records, false);
    const result = app.importEmployees(records, true);
    assert.deepEqual({ ...preview, applied: true }, result);
    assert.deepEqual(result, { total: 60, added: 60, changed: 0, unchanged: 0, notInFile: 1, applied: true });
    const list = async query => (await request('/api/employees?' + new URLSearchParams(query))).data;
    const all = await list({});
    assert.deepEqual([all.total, all.items.length, all.pages], [61, 50, 2]);
    assert.equal((await list({ page: 99 })).items.length, 11);
    assert.deepEqual((await list({ q: 'คนที่ 59' })).items.map(item => item.employeeId), ['TH000059', 'TH000060']);
    assert.equal((await list({ q: 'a_b' })).total, 1);
    assert.equal((await list({ q: '%' })).total, 0);
    assert.equal((await list({ status: 'Resign', department: 'Support' })).total, 2);
    assert.equal((await list({ sort: 'employeeId', direction: 'desc' })).items[0].employeeId, 'TH000900');
    assert.equal((await list({ sort: 'x; DROP TABLE employees' })).total, 61);
    assert.deepEqual((await request('/api/employees/options')).data.department, ['Operations', 'Support']);
    assert.equal((await request('/api/employees/TH000001')).data.email, 'a_b@example.com');
    assert.equal((await request('/api/employees/TH999999')).status, 404);
    assert.equal((await request('/api/employees/import', { filename: 'a.xlsx', content: 'eA==' })).status, 422);
    app.importEmployees([{ employeeId: 'TH000001', nameEn: 'NEW' }], true);
    assert.deepEqual([(await request('/api/employees/TH000001')).data.nameEn, (await request('/api/employees/TH000001')).data.email], ['NEW', 'a_b@example.com']);
    assert.equal((await request('/api/state')).data.counts.employees, 61);
  } finally {
    await new Promise(resolve => app.server.close(resolve));
    app.db.close();
    fs.rmSync(directory, { recursive: true });
  }
});

test('Ticket can look up one employee name and email with its service credential', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hdc-employee-test-'));
  const key = 'c'.repeat(64);
  fs.writeFileSync(path.join(directory, 'hdc-ticket.key'), key);
  const app = createApp({ directory, origin: 'http://test.local', secretDirectory: directory });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const lookup = (id, authorization = 'Bearer ' + key) =>
    fetch(`http://127.0.0.1:${app.server.address().port}/api/identity/ticket-accounts/employees/${id}`, { headers: { authorization } });
  const contact = async id => (await lookup(id)).json();
  const name = async id => (await contact(id)).name;
  try {
    const records = [{ employeeId: 'TH000001', nameEn: 'SOMCHAI JAIDEE' }];
    assert.deepEqual(app.importEmployees(records, false), { total: 1, added: 1, changed: 0, unchanged: 0, notInFile: 0, applied: false });
    assert.equal(await name('TH000001'), null);
    app.importEmployees(records, true);
    assert.equal((await lookup('TH000001', '')).status, 401);
    assert.equal(await name('TH000001'), 'SOMCHAI JAIDEE');
    assert.equal(app.importEmployees([{ employeeId: 'TH000001', nameEn: 'SOMCHAI DEEJAI' }], true).changed, 1);
    assert.equal(await name('TH000001'), 'SOMCHAI DEEJAI');
    const account = app.db.prepare("INSERT INTO ticket_accounts VALUES(?,?,?,NULL,?,'SUPPORT',1,NULL,'x',1)");
    account.run('a', 'Account Only', 'account.only', 'TH000002');
    account.run('b', 'ชื่อไทย', 'thai.only', 'TH000003');
    assert.equal(await name('TH000002'), 'Account Only');
    assert.equal(await name('TH000003'), null);
    assert.deepEqual(await contact('TH999999'), { name: null, email: null });
    assert.equal((await contact('TH000001')).email, null);
    app.db.prepare("UPDATE ticket_accounts SET email='account@example.com' WHERE id='a'").run();
    assert.equal((await contact('TH000002')).email, 'account@example.com');
    app.importEmployees([{ employeeId: 'TH000002', nameEn: 'DIRECTORY NAME', email: 'directory@example.com' }], true);
    assert.deepEqual(await contact('TH000002'), { name: 'DIRECTORY NAME', email: 'directory@example.com' });
  } finally {
    await new Promise(resolve => app.server.close(resolve));
    app.db.close();
    fs.rmSync(directory, { recursive: true });
  }
});
