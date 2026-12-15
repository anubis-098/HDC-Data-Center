const fs = require('node:fs');
const { createApp } = require('./server.cjs');
const { employeeRecords } = require('./employees.cjs');
const { readWorkbook } = require('./xlsx.cjs');

function main() {
  const filename = process.argv[2];
  if (!filename?.toLowerCase().endsWith('.xlsx')) throw Error('Usage: node backend/import-employees.cjs Employees.xlsx [--apply]');
  const data = fs.readFileSync(filename);
  if (data.length > 5000000) throw Error('Maximum 5 MB');
  const records = employeeRecords(readWorkbook(data));
  const app = createApp();
  try {
    console.log(JSON.stringify(app.importEmployees(records, process.argv.includes('--apply'))));
  } finally {
    app.db.close();
  }
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
