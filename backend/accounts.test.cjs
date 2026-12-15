const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createApp}=require('./server.cjs');
test('Administrator gateway: sessions, isolated credential, remote operations and redaction',async()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'hdc-accounts-')),secrets=path.join(directory,'secrets');fs.mkdirSync(secrets);const key='a'.repeat(64);fs.writeFileSync(path.join(secrets,'container-loading.key'),key);
 const id='f934c76d-6549-48e0-8971-353cc51e3e41',received=[];
 const remote=http.createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;received.push({url:req.url,method:req.method,authorization:req.headers.authorization,actor:req.headers['x-hdc-actor'],body:body?JSON.parse(body):undefined});res.setHeader('Content-Type','application/json');if(req.headers.authorization!=='Bearer '+key){res.writeHead(401);return res.end('{}')}if(req.method==='PUT'&&JSON.parse(body).active===false){res.writeHead(409);return res.end(JSON.stringify({detail:'Cannot disable last Administrator'}))}const account={id,username:'project-admin',active:true,password_hash:'must-never-reach-browser',password:'must-never-reach-browser'};res.writeHead(req.method==='POST'&&req.url.endsWith('/accounts')?201:200);res.end(JSON.stringify(req.method==='GET'?[account]:account))});
 await new Promise(r=>remote.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+remote.address().port;
 const app=createApp({directory,secretDirectory:secrets,origin:'http://test.local',accountTargets:{'container-loading':{name:'Container Loading',url},'tote-tracker':{name:'Tote Tracker',url}}});app.createAdmin('dc-admin','dc-test-password');await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;let cookie='';
 async function request(p,method='GET',body){const r=await fetch(base+p,{method,headers:{Cookie:cookie,Origin:'http://test.local','Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {r,data:await r.json()}}
 try{
  assert.equal((await request('/api/accounts')).r.status,401);assert.equal(received.length,0);const login=await request('/api/login','POST',{username:'dc-admin',password:'dc-test-password'});cookie=login.r.headers.get('set-cookie').split(';')[0];const config=(await request('/api/accounts')).data;assert.equal(config.projects[0].configured,true);assert.equal(config.projects[1].configured,false);assert.ok(!JSON.stringify(config).includes(key));assert.equal((await request('/api/accounts/tote-tracker')).r.status,503);
  const list=await request('/api/accounts/container-loading');assert.equal(list.r.status,200);assert.deepEqual(list.data,[{id,username:'project-admin',active:true}]);assert.equal(received[0].authorization,'Bearer '+key);assert.equal(received[0].actor,'dc-admin');assert.equal((await request('/api/accounts/other')).r.status,404);
  const password='temporary-account-password';assert.equal((await request('/api/accounts/container-loading','POST',{username:'project-admin',password})).r.status,201);assert.equal(received.at(-1).body.password,password);assert.equal((await request('/api/accounts/container-loading/'+id,'PUT',{active:false})).r.status,409);assert.equal((await request('/api/accounts/container-loading/'+id+'/password','POST',{password})).r.status,200);
  const events=app.db.prepare("SELECT * FROM audit WHERE action LIKE 'account.%'").all();assert.equal(events.length,2);assert.ok(!JSON.stringify(events).includes(password));assert.ok(!JSON.stringify(events).includes(key));assert.equal((await fetch(base+'/api/accounts/container-loading',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:'{}'})).status,403);
 }finally{await new Promise(r=>app.server.close(r));app.db.close();await new Promise(r=>remote.close(r));fs.rmSync(directory,{recursive:true,force:true})}
});

test('Attendance account gateway preserves roles and forwards versioned account updates', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hdc-attendance-accounts-'));
  const secrets = path.join(directory, 'secrets');
  fs.mkdirSync(secrets);
  const key = 'b'.repeat(64);
  fs.writeFileSync(path.join(secrets, 'hdc-attendance.key'), key);
  const received = [];
  const account = { id: 'test-id', username: 'local-user', displayName: 'Local User',
    role: 'employee', employeeId: 'E001', active: true, version: 4, password_hash: 'private' };
  const remote = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : undefined;
    received.push({ method: req.method, url: req.url, authorization: req.headers.authorization,
      actor: req.headers['x-hdc-actor'], body });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(req.method === 'GET' ? { accounts: [account] } : { ok: true }));
  });
  const originalUrl = process.env.HDC_ATTENDANCE_URL;
  const origin = 'http://test.local';
  const app = createApp({ directory, secretDirectory: secrets, origin });
  try {
    await new Promise(resolve => remote.listen(0, '127.0.0.1', resolve));
    process.env.HDC_ATTENDANCE_URL = 'http://127.0.0.1:' + remote.address().port;
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + app.server.address().port;
    assert.equal((await fetch(base + '/api/attendance-accounts')).status, 401);
    assert.equal(received.length, 0);
    app.createAdmin('dc-admin', 'dc-test-password');
    const login = await fetch(base + '/api/login', {
      method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'dc-admin', password: 'dc-test-password' }),
    });
    const headers = { Cookie: login.headers.get('set-cookie').split(';')[0],
      Origin: origin, 'Content-Type': 'application/json' };
    const list = await (await fetch(base + '/api/attendance-accounts', { headers })).json();
    assert.equal(list[0].role, 'employee');
    assert.equal(list[0].employeeId, 'E001');
    assert.equal(list[0].version, 4);
    assert.ok(!Object.hasOwn(list[0], 'password_hash'));
    const body = { id: account.id, username: account.username, active: false, version: 4, password: 'temporary' };
    const update = await fetch(base + '/api/attendance-accounts', { method: 'PUT', headers, body: JSON.stringify(body) });
    assert.equal(update.status, 200);
    assert.deepEqual(received.at(-1), { method: 'PUT', url: '/api/accounts', authorization: 'Bearer ' + key,
      actor: 'dc-admin', body });
    const audit = app.db.prepare("SELECT detail FROM audit WHERE action='attendance.account.put'").get();
    assert.equal(audit.detail, account.username);
  } finally {
    if (originalUrl === undefined) delete process.env.HDC_ATTENDANCE_URL;
    else process.env.HDC_ATTENDANCE_URL = originalUrl;
    await new Promise(resolve => app.server.close(resolve));
    await new Promise(resolve => remote.close(resolve));
    app.db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
