const pageSize = 50;

// Every word must match at least one of the columns.
function search(text, columns) {
  const words = (text || '').trim().slice(0, 100).split(/\s+/).filter(Boolean).slice(0, 8);
  return words.map(word => ({
    sql: '(' + columns.map(column => `${column} LIKE ? ESCAPE '\\'`).join(' OR ') + ')',
    args: columns.map(() => '%' + word.replace(/[\\%_]/g, '\\$&') + '%'),
  }));
}

function listPage(db, { table, columns = '*', conditions, orderBy, page }) {
  const where = conditions.length ? ' WHERE ' + conditions.map(condition => condition.sql).join(' AND ') : '';
  const args = conditions.flatMap(condition => condition.args);
  const total = db.prepare(`SELECT count(*) AS n FROM ${table}${where}`).get(...args).n;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.trunc(Number(page)) || 1), pages);
  const items = db.prepare(`SELECT ${columns} FROM ${table}${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...args, pageSize, (current - 1) * pageSize);
  return { items, total, page: current, pages, pageSize };
}

module.exports = { listPage, search };
