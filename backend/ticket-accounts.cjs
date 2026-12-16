const { randomUUID, timingSafeEqual, argon2 } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const roles = ['ADMIN', 'MANAGER', 'SUPPORT', 'DEPARTMENT'];
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const legacyHash = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]{11,86})\$([A-Za-z0-9+/]{22,86})$/;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };

function legacyParameters(hash) {
  const m = typeof hash === 'string' && hash.match(legacyHash);
  if (!m) return null;
  const [, memory, passes, parallelism, salt, tag] = m;
  const expected = Buffer.from(tag, 'base64');
  if (+parallelism < 1 || +parallelism > 8 || +memory < 8 * +parallelism || +memory > 262144 || +passes < 1 || +passes > 10) return null;
  return { memory: +memory, passes: +passes, parallelism: +parallelism, nonce: Buffer.from(salt, 'base64'), tagLength: expected.length, expected };
}

function fields(input, importing = false) {
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : '';
  const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const employeeId = typeof input.employeeId === 'string' ? input.employeeId.trim().toUpperCase() : '';
  const departmentId = input.departmentId || null;
  if (!fullName || fullName.length > 120) fail(422, 'กรุณาระบุชื่อบัญชีไม่เกิน 120 ตัวอักษร');
  if (!/^[a-z0-9._-]{3,50}$/.test(username)) fail(422, 'Username ต้องยาว 3–50 ตัว ใช้ a-z, 0-9, จุด, ขีดกลาง หรือขีดล่าง');
  if ((!importing || email) && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) fail(422, 'กรุณาระบุอีเมลที่ถูกต้อง');
  if (employeeId && !/^[A-Z]{2}\d{6}$/.test(employeeId)) fail(422, 'รหัสพนักงานต้องเป็นตัวอักษร 2 ตัว ตามด้วยตัวเลข 6 หลัก');
  if (!roles.includes(input.role) || typeof input.isActive !== 'boolean') fail(422, 'Role หรือสถานะไม่ถูกต้อง');
  if ((departmentId && !uuid.test(departmentId)) || (!importing && input.role === 'DEPARTMENT' && !departmentId)) fail(422, 'กรุณาระบุ UUID ของแผนก');
  return { fullName, username, email: email || null, employeeId: employeeId || null, role: input.role, isActive: input.isActive, departmentId };
}

function createTicketAccounts({ db, englishName, secretDirectory, passwordHash, matches, audit, readBody, json }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ticket_accounts (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    username TEXT NOT NULL UNIQUE,
    email TEXT,
    employee_id TEXT UNIQUE,
    role TEXT NOT NULL CHECK(role IN ('ADMIN','MANAGER','SUPPORT','DEPARTMENT')),
    active INTEGER NOT NULL CHECK(active IN (0,1)),
    department_id TEXT,
    password_hash TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1
  );
  CREATE UNIQUE INDEX IF NOT EXISTS ticket_active_manager_email
  ON ticket_accounts(lower(email)) WHERE active=1 AND role='MANAGER';`);

  const get = id => db.prepare('SELECT * FROM ticket_accounts WHERE id=?').get(id);
  const publicAccount = row => ({
    id: row.id, fullName: row.full_name, username: row.username, email: row.email,
    employeeId: row.employee_id, role: row.role, isActive: Boolean(row.active),
    departmentId: row.department_id, revision: row.revision
  });
  const values = a => [a.fullName, a.username, a.email, a.employeeId, a.role, Number(a.isActive), a.departmentId];
  const listing = () => db.prepare('SELECT * FROM ticket_accounts ORDER BY full_name, username').all().map(publicAccount);

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      if (/UNIQUE constraint failed: ticket_accounts\.|UNIQUE constraint failed: index 'ticket_active_manager_email'/.test(error.message))
        fail(409, 'Username รหัสพนักงาน หรืออีเมลของ Manager ซ้ำ');
      throw error;
    }
  }

  function insert(id, account, hash) {
    db.prepare(`INSERT INTO ticket_accounts
      (id,full_name,username,email,employee_id,role,active,department_id,password_hash)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id, ...values(account), hash);
  }

  function importAccounts(rows) {
    if (!Array.isArray(rows)) fail(422, 'Expected an array of Ticket accounts');
    return transaction(() => {
      let inserted = 0;
      for (const row of rows) {
        if (!row || typeof row.id !== 'string' || !uuid.test(row.id)) fail(422, 'Invalid Ticket account ID');
        if (get(row.id)) continue;
        if (!legacyParameters(row.passwordHash)) fail(422, 'Unsupported Ticket password hash for ' + row.id);
        insert(row.id, fields(row, true), row.passwordHash);
        inserted++;
      }
      if (inserted) audit('migration', 'ticket-account.import', String(inserted));
      return { inserted, skipped: rows.length - inserted };
    });
  }

  const hashPassword = value => {
    if (typeof value !== 'string' || value.length < 5 || value.length > 200) fail(422, 'รหัสผ่านต้องยาว 5–200 ตัว');
    return passwordHash(value);
  };

  function createAccount(body, actor) {
    const account = fields(body);
    const hash = hashPassword(body.password);
    return transaction(() => {
      const id = randomUUID();
      insert(id, account, hash);
      audit(actor, 'ticket-account.create', id);
      return publicAccount(get(id));
    });
  }

  async function admin(req, res, endpoint, user) {
    if (!/^\/api\/ticket-accounts(?:\/|$)/.test(endpoint)) return false;
    const match = endpoint.match(/^\/api\/ticket-accounts(?:\/([a-f0-9-]{36})(\/password)?)?$/);
    if (!match || (match[1] && !uuid.test(match[1]))) fail(404, 'ไม่พบบัญชี');
    const [, id, password] = match;
    if (!id && req.method === 'GET') { json(res, listing()); return true; }
    if (!id && req.method === 'POST') {
      const body = await readBody(req, 4000);
      json(res, createAccount(body, user), 201);
      return true;
    }
    if (id && ((!password && req.method === 'PUT') || (password && req.method === 'POST'))) {
      const body = await readBody(req, 4000);
      const saved = transaction(() => {
        const previous = get(id);
        if (!previous) fail(404, 'ไม่พบบัญชี');
        if (password) {
          db.prepare('UPDATE ticket_accounts SET password_hash=?,revision=revision+1 WHERE id=?').run(hashPassword(body.password), id);
        } else {
          const account = fields(body);
          if (previous.active && previous.role === 'ADMIN' && (!account.isActive || account.role !== 'ADMIN') &&
              !db.prepare("SELECT 1 FROM ticket_accounts WHERE id<>? AND role='ADMIN' AND active=1").get(id)) {
            fail(409, 'Ticket ต้องมี Administrator ที่เปิดใช้งานอย่างน้อยหนึ่งบัญชี');
          }
          db.prepare(`UPDATE ticket_accounts SET full_name=?,username=?,email=?,employee_id=?,role=?,active=?,department_id=?,
            revision=revision+1 WHERE id=?`).run(...values(account), id);
        }
        audit(user, password ? 'ticket-account.password' : 'ticket-account.update', id);
        return publicAccount(get(id));
      });
      // A new password must work at once, even if the old one used up the login attempts.
      if (password) attempts.delete(saved.username);
      json(res, saved);
      return true;
    }
    fail(405, 'Method not allowed');
  }

  const attempts = new Map();
  function throttle(name) {
    const now = Date.now();
    if (attempts.size >= 10000) {
      for (const [key, limit] of attempts) if (limit.until <= now) attempts.delete(key);
      if (attempts.size >= 10000 && !attempts.has(name)) fail(429, 'ลองเข้าสู่ระบบอีกครั้งในภายหลัง');
    }
    const existing = attempts.get(name);
    const limit = existing?.until > now ? existing : { count: 0, until: now + 600000 };
    if (limit.count >= 15) fail(429, 'ลองเข้าสู่ระบบอีกครั้งในภายหลัง');
    limit.count++;
    attempts.set(name, limit);
  }

  async function machine(req, res, endpoint) {
    let key;
    try { key = fs.readFileSync(path.join(secretDirectory, 'hdc-ticket.key'), 'utf8').trim(); } catch {}
    const header = req.headers.authorization || '';
    if (!/^[a-f0-9]{64}$/.test(key || '') || !/^Bearer [a-f0-9]{64}$/.test(header) ||
        !timingSafeEqual(Buffer.from(key), Buffer.from(header.slice(7)))) fail(401, 'Invalid Ticket service credential');
    if (req.method === 'GET' && endpoint === '/api/identity/ticket-accounts') return json(res, listing());
    const employeeId = endpoint.match(/^\/api\/identity\/ticket-accounts\/employees\/([A-Z0-9]{8})$/)?.[1];
    if (req.method === 'GET' && employeeId) return json(res, { name: englishName(employeeId) });
    if (req.method === 'POST' && endpoint === '/api/identity/ticket-accounts') {
      const body = await readBody(req, 4000);
      const actor = typeof body.actorId === 'string' && uuid.test(body.actorId) ? get(body.actorId) : null;
      if (!actor?.active || (actor.role !== 'ADMIN' && !(actor.role === 'SUPPORT' && body.role === 'DEPARTMENT')))
        fail(403, 'ไม่มีสิทธิ์สร้างบัญชีประเภทนี้');
      return json(res, createAccount(body, 'ticket:' + actor.id), 201);
    }
    const departmentTarget = endpoint.match(/^\/api\/identity\/ticket-accounts\/([a-f0-9-]{36})\/department$/)?.[1];
    if (departmentTarget && req.method === 'POST') {
      const body = await readBody(req, 4000);
      const saved = transaction(() => {
        const actor = typeof body.actorId === 'string' && uuid.test(body.actorId) ? get(body.actorId) : null;
        if (!actor?.active || actor.role !== 'ADMIN') fail(403, 'ไม่มีสิทธิ์กำหนดแผนก');
        if (typeof body.departmentId !== 'string' || !uuid.test(body.departmentId)) fail(422, 'กรุณาระบุ UUID ของแผนก');
        const target = get(departmentTarget);
        if (!target) fail(422, 'ไม่พบบัญชี');
        if (target.department_id === body.departmentId) return publicAccount(target);
        db.prepare('UPDATE ticket_accounts SET department_id=?,revision=revision+1 WHERE id=?').run(body.departmentId, target.id);
        audit('ticket:' + actor.id, 'ticket-account.department', target.id);
        return publicAccount(get(target.id));
      });
      return json(res, saved);
    }
    const id = endpoint.match(/^\/api\/identity\/ticket-accounts\/([a-f0-9-]{36})$/)?.[1];
    if (id && req.method === 'GET') {
      const account = get(id);
      if (!account) fail(404, 'ไม่พบบัญชี');
      return json(res, publicAccount(account));
    }
    if (req.method === 'POST' && endpoint === '/api/identity/ticket-accounts/login') {
      const body = await readBody(req, 4000);
      const name = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      if (!/^[a-z0-9._-]{3,50}$/.test(name) || typeof body.password !== 'string' ||
          body.password.length < 1 || body.password.length > 256) fail(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      throttle(name);
      const account = db.prepare('SELECT * FROM ticket_accounts WHERE username=?').get(name);
      if (!account?.active) fail(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      const legacy = legacyParameters(account.password_hash);
      let valid;
      if (legacy) {
        const { expected, ...parameters } = legacy;
        const actual = await promisify(argon2)('argon2id', { ...parameters, message: Buffer.from(body.password) });
        valid = timingSafeEqual(actual, expected);
      } else {
        valid = matches(body.password, account.password_hash);
      }
      const current = get(account.id);
      if (!valid || !current?.active || current.revision !== account.revision) fail(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      if (legacy) {
        db.prepare('UPDATE ticket_accounts SET password_hash=? WHERE id=? AND password_hash=?')
          .run(passwordHash(body.password), account.id, account.password_hash);
      }
      attempts.delete(name);
      return json(res, publicAccount(current));
    }
    fail(404, 'Not found');
  }

  return { admin, machine, importAccounts };
}

module.exports = { createTicketAccounts };
