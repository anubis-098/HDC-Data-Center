const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { argon2Sync } = require('node:crypto');
const { createApp } = require('./server.cjs');

test('Ticket accounts migrate without replacing IDs or credentials and only Data Center can edit them', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hdc-ticket-test-'));
  const serviceKey = 'b'.repeat(64);
  fs.writeFileSync(path.join(directory, 'hdc-ticket.key'), serviceKey);
  const app = createApp({ directory, origin: 'http://test.local', secretDirectory: directory });
  app.createAdmin('dc-admin', 'data-center-secret');
  const password = 'legacy-ticket-password';
  const salt = Buffer.from('test-salt-123456');
  const parameters = { message: Buffer.from(password), nonce: salt, memory: 1024, passes: 2, parallelism: 1, tagLength: 32 };
  const tag = argon2Sync('argon2id', parameters);
  const id = 'f21eed76-7742-4c7f-93c8-1881676a1c00';
  const legacy = {
    id, username: 'existing', fullName: 'Existing Ticket User', employeeId: null,
    email: null, role: 'ADMIN', isActive: true,
    passwordHash: '$argon2id$v=19$m=1024,t=2,p=1$' + salt.toString('base64').replace(/=+$/, '') +
      '$' + tag.toString('base64').replace(/=+$/, '')
  };
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const machine = '/api/identity/ticket-accounts';
  async function request(endpoint, method = 'GET', data, headers = {}) {
    return fetch(base + endpoint, { method, headers: {
      Origin: 'http://test.local', 'Content-Type': 'application/json', ...headers
    }, body: data && JSON.stringify(data) });
  }
  try {
    assert.deepEqual(app.importTicketAccounts([legacy]), { inserted: 1, skipped: 0 });
    assert.deepEqual(app.importTicketAccounts([{ ...legacy, fullName: 'Do not overwrite' }]), { inserted: 0, skipped: 1 });
    const login = await request('/api/login', 'POST', { username: 'dc-admin', password: 'data-center-secret' });
    const admin = { Cookie: login.headers.get('set-cookie').split(';')[0] };
    const service = { Authorization: 'Bearer ' + serviceKey };
    assert.equal((await request(machine)).status, 401);
    assert.equal((await request('/api/ticket-accounts', 'GET', null, service)).status, 401);
    assert.equal((await request(machine + '/' + id, 'PUT', legacy, service)).status, 404);
    const result = await request(machine + '/login', 'POST', { username: 'EXISTING', password }, service);
    assert.equal(result.status, 200);
    const identity = await result.json();
    assert.equal(identity.id, id);
    assert.equal(identity.fullName, legacy.fullName);
    assert.equal(identity.revision, 1);
    assert.equal(identity.passwordHash, undefined);
    assert.doesNotMatch(app.db.prepare('SELECT password_hash FROM ticket_accounts WHERE id=?').get(id).password_hash, /^\$argon2/);
    const update = { ...legacy, fullName: 'Updated Ticket User', email: 'admin@example.test' };
    assert.equal((await request('/api/ticket-accounts/' + id, 'PUT', { ...update, isActive: false }, admin)).status, 409);
    assert.equal((await request('/api/ticket-accounts/' + id, 'PUT', update, admin)).status, 200);
    assert.equal((await (await request(machine + '/' + id, 'GET', null, service)).json()).revision, 2);
    const newAccount = { fullName: 'New Account', username: 'new.account', email: 'new@example.test',
      role: 'SUPPORT', isActive: false, password: 'initial-password' };
    assert.equal((await request('/api/ticket-accounts', 'POST', { ...newAccount, email: '' }, admin)).status, 422);
    assert.equal((await request('/api/ticket-accounts', 'POST', newAccount, admin)).status, 201);
    assert.equal((await request(machine + '/login', 'POST', newAccount, service)).status, 401);
    const fromTicket = { ...newAccount, username: 'ticket.created', isActive: true, actorId: id, password: 'qa-05' };
    assert.equal((await request(machine, 'POST', fromTicket)).status, 401);
    assert.equal((await request(machine, 'POST', { ...fromTicket, actorId: null }, service)).status, 403);
    assert.equal((await request(machine, 'POST', { ...fromTicket, password: 'qa04' }, service)).status, 422);
    const created = await request(machine, 'POST', fromTicket, service);
    assert.equal(created.status, 201);
    const createdAccount = await created.json();
    assert.equal(createdAccount.passwordHash, undefined);
    const departmentChange = { actorId: id, departmentId: '22222222-2222-4222-8222-222222222222' };
    const departmentEndpoint = machine + '/' + createdAccount.id + '/department';
    assert.equal((await request(departmentEndpoint, 'POST', { ...departmentChange, actorId: createdAccount.id }, service)).status, 403);
    const assigned = await request(departmentEndpoint, 'POST', departmentChange, service);
    assert.equal(assigned.status, 200);
    assert.deepEqual(await assigned.json(), { ...createdAccount, departmentId: departmentChange.departmentId, revision: createdAccount.revision + 1 });
    assert.equal((await request(machine, 'POST', { ...fromTicket, actorId: createdAccount.id }, service)).status, 403);
    assert.equal((await request(machine, 'POST', {
      ...fromTicket, username: 'department.user', email: 'department@example.test',
      role: 'DEPARTMENT', departmentId: '11111111-1111-4111-8111-111111111111', actorId: createdAccount.id,
    }, service)).status, 201);
    assert.equal((await request(machine, 'POST', fromTicket, service)).status, 409);
    const createdLogin = await request(machine + '/login', 'POST', fromTicket, service);
    assert.equal(createdLogin.status, 200);
    assert.equal((await createdLogin.json()).id, createdAccount.id);
    assert.equal((await request('/api/ticket-accounts/' + id + '/password', 'POST', { password: 'qa04' }, admin)).status, 422);
    assert.equal((await request('/api/ticket-accounts/' + id + '/password', 'POST', { password: 'qa-06' }, admin)).status, 200);
    assert.equal((await request(machine + '/login', 'POST', { username: legacy.username, password }, service)).status, 401);
    assert.equal((await request(machine + '/login', 'POST', { username: legacy.username, password: 'qa-06' }, service)).status, 200);
    for (let attempt = 0; attempt < 15; attempt++)
      assert.equal((await request(machine + '/login', 'POST', { username: legacy.username, password }, service)).status, 401);
    assert.equal((await request(machine + '/login', 'POST', { username: legacy.username, password: 'qa-06' }, service)).status, 429);
    assert.equal((await request('/api/ticket-accounts/' + id + '/password', 'POST', { password: 'qa-07' }, admin)).status, 200);
    assert.equal((await request(machine + '/login', 'POST', { username: legacy.username, password: 'qa-07' }, service)).status, 200);
  } finally {
    await new Promise(resolve => app.server.close(resolve));
    app.db.close();
    for (const file of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, file));
    fs.rmdirSync(directory);
  }
});
