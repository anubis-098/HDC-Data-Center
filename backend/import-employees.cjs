const fs = require('node:fs');
const { createApp } = require('./server.cjs');
const { employeeRecords } = require('./employees.cjs');
const { readWorkbook } = require('./xlsx.cjs');

function main() {
  const filename = process.argv[2];
  if (!filename?.toLowerCase().endsWith('.xlsx')) throw Error('Usage: node backend/import-employees.cjs Employees.xlsx [--sheet=NAME] [--apply]');
  const data = fs.readFileSync(filename);
  if (data.length > 5000000) throw Error('Maximum 5 MB');
  const sheetName = process.argv.find(argument => argument.startsWith('--sheet='))?.slice('--sheet='.length);
  const { records, ...source } = employeeRecords(readWorkbook(data), sheetName);
  const app = createApp();
  try {
    console.log(JSON.stringify({ ...app.importEmployees(records, process.argv.includes('--apply')), ...source }));
  } finally {
    app.db.close();
  }
}

try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
