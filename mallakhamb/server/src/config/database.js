// PostgreSQL (Supabase) connection with a thin mysql2-compatible wrapper.
//
// The API was written for mysql2: `const [rows] = await pool.execute(sql, params)`,
// `result.insertId`, `conn.beginTransaction()`, `?` placeholders and `IN (?)` with
// arrays. This module keeps that calling style so the route code stays unchanged,
// and translates each call to node-postgres underneath.
const { Pool, types } = require('pg');
require('dotenv').config();

// COUNT(*) etc. come back from Postgres as BIGINT strings; mysql2 gave numbers.
types.setTypeParser(20, (v) => parseInt(v, 10));

const SCHEMA = process.env.DB_SCHEMA || 'mallakhamb';

// Serverless (Vercel) runs many small instances, so each keeps only a few connections.
const POOL_MAX = Number(process.env.DB_POOL_MAX) || (process.env.VERCEL ? 2 : 10);

function buildConfig() {
  const ssl = process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false };
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, ssl, max: POOL_MAX, idleTimeoutMillis: 10000 };
  }
  return {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'postgres',
    ssl,
    max: POOL_MAX,
    idleTimeoutMillis: 10000,
  };
}

const pgPool = new Pool(buildConfig());
pgPool.on('connect', (client) => {
  client.query(`SET search_path TO ${SCHEMA}, public`).catch(() => {});
});
pgPool.on('error', (err) => console.error('Unexpected Postgres pool error:', err.message));

// ---------------------------------------------------------------------------
// SQL translation (MySQL-style -> Postgres)
// ---------------------------------------------------------------------------

// Replace `?` with $n (expanding array params for IN (?)), and TRUE/FALSE with 1/0
// (flags are SMALLINT). Single-quoted string literals are left untouched.
function translate(sql, params = []) {
  const values = [];
  let out = '';
  let i = 0;
  let p = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") { j += 2; continue; }
        if (sql[j] === "'") break;
        j += 1;
      }
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '?') {
      const value = params[p++];
      if (Array.isArray(value)) {
        if (value.length === 0) {
          out += 'NULL';
        } else {
          out += value.map((v) => { values.push(normalize(v)); return `$${values.length}`; }).join(', ');
        }
      } else {
        values.push(normalize(value));
        out += `$${values.length}`;
      }
      i += 1;
    } else {
      // copy a run of plain SQL up to the next quote or placeholder
      let j = i;
      while (j < sql.length && sql[j] !== "'" && sql[j] !== '?') j += 1;
      out += sql.slice(i, j).replace(/\bTRUE\b/gi, '1').replace(/\bFALSE\b/gi, '0');
      i = j;
    }
  }
  return { text: out, values };
}

function normalize(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

const isInsert = (text) => /^\s*INSERT\s+INTO/i.test(text) && !/\bRETURNING\b/i.test(text);
const isSelect = (text) => /^\s*(WITH|SELECT)\b/i.test(text);

function mapError(err) {
  if (err && err.code === '23505') { err.pgCode = err.code; err.code = 'ER_DUP_ENTRY'; }
  else if (err && err.code === '23503') { err.pgCode = err.code; err.code = 'ER_ROW_IS_REFERENCED_2'; }
  return err;
}

function shape(text, result) {
  if (isSelect(text) || result.command === 'SELECT') return [result.rows, result.fields];
  const insertId = result.command === 'INSERT' && result.rows[0] ? Number(result.rows[0].id) : 0;
  return [{ insertId, affectedRows: result.rowCount, rows: result.rows }];
}

// A failed statement aborts the whole Postgres transaction, whereas MySQL lets the
// code catch e.g. a duplicate-key error and carry on. Inside a transaction, each
// write therefore runs under a savepoint that is rolled back if it fails.
async function run(client, sql, params, inTransaction) {
  let { text, values } = translate(sql, params);
  if (isInsert(text)) text += ' RETURNING id';
  const write = !isSelect(text);
  const guard = inTransaction && write;
  try {
    if (guard) await client.query('SAVEPOINT stmt');
    const result = await client.query(text, values);
    if (guard) await client.query('RELEASE SAVEPOINT stmt');
    return shape(text, result);
  } catch (err) {
    if (guard) { try { await client.query('ROLLBACK TO SAVEPOINT stmt'); } catch (_) { /* ignore */ } }
    throw mapError(err);
  }
}

class Connection {
  constructor(client) { this.client = client; this.inTransaction = false; }
  execute(sql, params) { return run(this.client, sql, params, this.inTransaction); }
  query(sql, params) { return this.execute(sql, params); }
  async beginTransaction() { await this.client.query('BEGIN'); this.inTransaction = true; }
  async commit() { await this.client.query('COMMIT'); this.inTransaction = false; }
  async rollback() { await this.client.query('ROLLBACK'); this.inTransaction = false; }
  release() {
    if (this.inTransaction) { this.client.query('ROLLBACK').catch(() => {}); this.inTransaction = false; }
    this.client.release();
  }
}

const pool = {
  execute: (sql, params) => run(pgPool, sql, params, false),
  query: (sql, params) => run(pgPool, sql, params, false),
  async getConnection() { return new Connection(await pgPool.connect()); },
  end: () => pgPool.end(),
};

const testConnection = async () => {
  try {
    const connection = await pool.getConnection();
    await connection.execute('SELECT 1');
    console.log('✅ Database connected successfully');
    connection.release();
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  }
};

module.exports = { pool, testConnection, translate };
