const fs = require('node:fs');
const { createApp } = require('./server.cjs');

function main() {
  if (process.stdin.isTTY) throw new Error('Pipe the Ticket account export into this command.');
  const rows = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  const app = createApp();
  try {
    console.log(JSON.stringify(app.importTicketAccounts(rows)));
  } finally {
    app.db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof SyntaxError ? 'Invalid Ticket account export.' : error.message);
  process.exitCode = 1;
}
