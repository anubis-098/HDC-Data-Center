const fs = require('node:fs/promises');
const path = require('node:path');

function attendanceAccounts({ secretDirectory, audit, readBody, json }) {
  return async function handle(req, res, pathname, user) {
    if (pathname !== '/api/attendance-accounts') return false;
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(req.method)) {
      json(res, { detail: 'Method not allowed' }, 405);
      return true;
    }
    const key = (await fs.readFile(path.join(secretDirectory, 'hdc-attendance.key'), 'utf8')
      .catch(() => '')).trim();
    if (!/^[a-f0-9]{64}$/.test(key)) {
      json(res, { detail: 'HDC Attendance account integration is not configured' }, 503);
      return true;
    }
    const body = req.method === 'GET' ? undefined : await readBody(req, 4000);
    let response, payload;
    try {
      const base = process.env.HDC_ATTENDANCE_URL || 'http://hdc-attendance-web:3000';
      response = await fetch(new URL('/api/accounts', base), {
        method: req.method,
        headers: {
          Authorization: 'Bearer ' + key,
          'X-HDC-Actor': encodeURIComponent(user),
          'Content-Type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      payload = await response.json();
    } catch {
      json(res, { detail: 'HDC Attendance is unavailable' }, 503);
      return true;
    }
    if (!response.ok) {
      const rejected = [400, 409].includes(response.status);
      json(res, { detail: rejected ? payload.error : 'HDC Attendance rejected the connection' }, rejected ? response.status : 502);
      return true;
    }
    if (req.method === 'GET') {
      const accounts = payload.accounts.map(({ id, username, displayName, email, role, employeeId, active, version }) =>
        ({ id, username, displayName, email, role, employeeId, active, version }));
      json(res, accounts);
    } else {
      audit(user, 'attendance.account.' + req.method.toLowerCase(), String(body.username || body.id || '').slice(0, 100));
      json(res, { ok: true });
    }
    return true;
  };
}

module.exports = { attendanceAccounts };
