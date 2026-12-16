const { listPage, search } = require('./listing.cjs');
const { readWorkbook } = require('./xlsx.cjs');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const thai = /\p{Script=Thai}/u;
// Written in the Email and CJ ID columns for people who have none.
const placeholder = /^(?:n|n\/a|-|not used?)$/i;
const normalize = value => value.toLowerCase().replace(/[\s._-]/g, '');

// Excel header (normalized) and database column for each field.
const fields = {
  employeeId: ['empid', 'employee_id'],
  nameEn: ['displayname', 'name_en'],
  nameTh: ['ชื่อนามสกุล', 'name_th'],
  status: ['status', 'status'],
  site: ['site', 'site'],
  department: ['dep', 'department'],
  position: ['position', 'position'],
  jobLevel: ['joblevel', 'job_level'],
  startDate: ['startdate', 'start_date'],
  costCenter: ['ficostcenter', 'cost_center'],
  email: ['email', 'email'],
  cjId: ['cjid', 'cj_id'],
};
const columnOf = field => fields[field][1];
const selected = Object.keys(fields).map(field => `${columnOf(field)} AS ${field}`).join(',');
const filters = ['status', 'department', 'position', 'jobLevel', 'site'];
const sortable = ['employeeId', 'nameEn', 'status', 'department', 'position', 'jobLevel', 'startDate'];

function dateText(value) {
  if (/^\d+(?:\.\d+)?$/.test(value) && Number(value) < 100000)
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86400000).toISOString().slice(0, 10);
  return value.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? value;
}

function employeeSheets(workbook) {
  const found = [];
  let unreadable;
  for (const { name } of workbook.sheets) {
    let rows;
    // Other sheets may hold cells this reader rejects; they must not block the employee sheets.
    try { rows = workbook.rows(name); } catch (error) { unreadable ??= error; continue; }
    const [header = {}, ...data] = rows;
    const columns = Object.entries(fields)
      .map(([field, [title]]) => [field, Object.keys(header).find(key => normalize(header[key].value) === title)])
      .filter(([, column]) => column);
    const present = new Map(columns);
    if (present.has('employeeId') && present.has('nameEn')) found.push({ name, columns, rows: data });
  }
  if (!found.length) throw unreadable ?? Error('ไม่พบชีตที่มีหัวคอลัมน์ Emp. ID และ Display Name');
  return found;
}

// Reads the named sheet, or the first employee sheet. Rows without a valid Emp. ID are skipped and reported.
function employeeRecords(workbook, sheetName) {
  const sheets = employeeSheets(workbook);
  const sheet = sheetName ? sheets.find(({ name }) => name === sheetName) : sheets[0];
  if (!sheet) throw Error('ไม่พบชีตพนักงานที่เลือกในไฟล์');
  const records = new Map();
  const skipped = [];
  sheet.rows.forEach((row, index) => {
    const cells = sheet.columns.map(([field, column]) => [field, row[column]]);
    if (cells.every(([, cell]) => !cell?.value && !cell?.formula)) return;
    const line = `แถวข้อมูลที่ ${index + 1}`;
    const record = {};
    for (const [field, cell] of cells) {
      if (cell?.formula) throw Error(`${line}: ไม่รองรับสูตร`);
      record[field] = (cell?.value || '').trim().replace(/\s+/g, ' ');
      if (record[field].length > 200) throw Error(`${line}: ข้อความยาวเกิน 200 ตัวอักษร`);
    }
    record.employeeId = record.employeeId.toUpperCase();
    if (!/^[A-Z0-9]{8}$/.test(record.employeeId)) {
      skipped.push({ row: index + 1, employeeId: record.employeeId, name: record.nameEn });
      return;
    }
    if (record.startDate) record.startDate = dateText(record.startDate);
    for (const field of ['email', 'cjId']) if (placeholder.test(record[field])) record[field] = '';
    if (!record.nameEn || record.nameEn.length > 120 || thai.test(record.nameEn)) throw Error(`${line}: Display Name ต้องเป็นชื่อภาษาอังกฤษ`);
    if (records.has(record.employeeId)) throw Error(`${line}: Emp. ID ซ้ำในไฟล์`);
    records.set(record.employeeId, record);
  });
  if (!records.size) throw Error('ไม่พบข้อมูลพนักงานที่มี Emp. ID ถูกต้อง (ตัวอักษรอังกฤษหรือตัวเลข 8 ตัว) ในชีตนี้');
  return { sheet: sheet.name, sheets: sheets.map(({ name }) => name), skipped, records: [...records.values()] };
}

function createEmployees({ db, audit, readBody, json }) {
  db.exec('CREATE TABLE IF NOT EXISTS employees(employee_id TEXT PRIMARY KEY, name_en TEXT NOT NULL)');
  const existing = new Set(db.prepare('PRAGMA table_info(employees)').all().map(column => column.name));
  for (const [, column] of Object.values(fields))
    if (!existing.has(column)) db.exec(`ALTER TABLE employees ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);

  const find = employeeId => db.prepare(`SELECT ${selected} FROM employees WHERE employee_id=?`).get(employeeId);
  const count = () => db.prepare('SELECT count(*) AS n FROM employees').get().n;

  function contact(employeeId) {
    const employee = find(employeeId);
    const account = db.prepare('SELECT full_name AS name, email FROM ticket_accounts WHERE employee_id=?').get(employeeId);
    const name = employee?.nameEn || account?.name;
    return { name: name && !thai.test(name) ? name : null, email: employee?.email || account?.email || null };
  }

  function importEmployees(records, apply, actor = 'local-import') {
    db.exec('BEGIN IMMEDIATE');
    try {
      const changes = { added: 0, changed: 0 };
      const names = Object.keys(records[0]);
      const columns = names.map(columnOf);
      const upsert = db.prepare(`INSERT INTO employees(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})
        ON CONFLICT(employee_id) DO UPDATE SET ${columns.slice(1).map(column => `${column}=excluded.${column}`).join(',')}`);
      for (const record of records) {
        const previous = find(record.employeeId);
        if (previous && names.every(name => previous[name] === record[name])) continue;
        changes[previous ? 'changed' : 'added']++;
        if (apply) upsert.run(...names.map(name => record[name]));
      }
      if (apply) audit(actor, 'นำเข้ารายชื่อพนักงาน', `${records.length} คน · เพิ่ม ${changes.added} · แก้ไข ${changes.changed}`);
      const result = {
        total: records.length, ...changes, unchanged: records.length - changes.added - changes.changed,
        notInFile: count() - records.length + (apply ? 0 : changes.added), applied: apply,
      };
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function list(params) {
    const conditions = search(params.get('q'), ['employee_id', 'name_en', 'name_th', 'email', 'cj_id', 'position']);
    for (const field of filters) {
      const value = params.get(field);
      if (value) conditions.push({ sql: `${columnOf(field)}=?`, args: [value] });
    }
    const sort = sortable.includes(params.get('sort')) ? params.get('sort') : 'employeeId';
    const direction = params.get('direction') === 'desc' ? 'DESC' : 'ASC';
    return listPage(db, {
      table: 'employees', columns: selected, conditions, page: params.get('page'),
      orderBy: `${columnOf(sort)} COLLATE NOCASE ${direction}, employee_id`,
    });
  }

  function options() {
    return Object.fromEntries(filters.map(field => [field,
      db.prepare(`SELECT DISTINCT ${columnOf(field)} AS value FROM employees WHERE ${columnOf(field)}<>'' ORDER BY 1 COLLATE NOCASE`)
        .all().map(row => row.value)]));
  }

  async function admin(req, res, url, user) {
    const endpoint = url.pathname;
    if (!/^\/api\/employees(?:\/|$)/.test(endpoint)) return false;
    if (endpoint === '/api/employees/import' && req.method === 'POST') {
      const body = await readBody(req);
      if (typeof body.filename !== 'string' || !/\.xlsx$/i.test(body.filename) || typeof body.content !== 'string') fail(422, 'กรุณาเลือกไฟล์ .xlsx');
      const data = Buffer.from(body.content, 'base64');
      if (data.length > 5000000) fail(413, 'ไฟล์ต้องไม่เกิน 5 MB');
      if (body.sheet !== undefined && typeof body.sheet !== 'string') fail(422, 'ชื่อชีตไม่ถูกต้อง');
      let parsed;
      try { parsed = employeeRecords(readWorkbook(data), body.sheet); } catch (error) { fail(422, error.message); }
      const { records, ...source } = parsed;
      json(res, { ...importEmployees(records, body.apply === true, user), ...source });
      return true;
    }
    if (req.method !== 'GET') fail(405, 'Method not allowed');
    if (endpoint === '/api/employees') { json(res, list(url.searchParams)); return true; }
    if (endpoint === '/api/employees/options') { json(res, options()); return true; }
    const employee = find(endpoint.slice('/api/employees/'.length));
    if (!employee) fail(404, 'ไม่พบรหัสพนักงานนี้');
    json(res, employee);
    return true;
  }

  return { admin, count, contact, importEmployees };
}

module.exports = { createEmployees, employeeRecords };
