import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  QA_APP,
  QA_API,
  QA_FIXTURE_PREFIX,
  requireLocalQa,
  allowedQaRequest,
  installQaNetworkGuard,
  assertQaTenant,
} from '../e2e/qa-safety.mjs';

const org = '11111111-1111-4111-8111-111111111111';
const unrelated = '22222222-2222-4222-8222-222222222222';
const env = {
  E2E_QA_LOCAL: '1',
  PLAYWRIGHT_BASE_URL: QA_APP,
  VITE_SUPABASE_URL: QA_API,
  E2E_QA_ORG_ID: org,
  E2E_LOGIN_EMAIL: 'qa@example.com',
  E2E_LOGIN_PASSWORD: 'fictional-password',
};
const contact = {
  organization_id: org,
  name: QA_FIXTURE_PREFIX + 'test',
  email: 'qa-fixture@example.com',
};

test('local guard accepts only explicitly configured test identity and exact endpoints', () => {
  assert.equal(requireLocalQa(env, QA_APP), org);
  for (const changes of [
    { E2E_QA_LOCAL: undefined },
    { PLAYWRIGHT_BASE_URL: 'https://cukaipro.vvsdigitalsolutions.com' },
    { VITE_SUPABASE_URL: 'https://prod.example.com' },
    { VITE_SUPABASE_URL: 'http://127.0.0.1:54321.evil.test' },
    { E2E_QA_ORG_ID: '' },
    { E2E_QA_ORG_ID: 'not-a-uuid' },
    { E2E_LOGIN_EMAIL: 'real-customer@example.net' },
    { E2E_LOGIN_PASSWORD: '' },
  ])
    assert.throws(() => requireLocalQa({ ...env, ...changes }, QA_APP));
  assert.throws(() => requireLocalQa(env, 'https://cukaipro.vvsdigitalsolutions.com'));
});

test('request guard denies remote hosts even with local frontend, blocks non-fixture mutations', () => {
  assert.equal(allowedQaRequest(QA_APP + '/', 'GET', undefined, org), true);
  assert.equal(
    allowedQaRequest(QA_API + '/auth/v1/token?grant_type=password', 'POST', {}, org),
    true
  );
  assert.equal(allowedQaRequest(QA_API + '/rest/v1/invoices', 'GET', undefined, org), true);
  assert.equal(allowedQaRequest(QA_API + '/rest/v1/contacts', 'POST', contact, org), true);
  for (const [url, method, body] of [
    ['https://prod.example.com/rest/v1/contacts', 'POST', contact],
    ['https://prod.example.com/auth/v1/token', 'POST', {}],
    [QA_API + '/rest/v1/contacts', 'POST', { ...contact, organization_id: unrelated }],
    [QA_API + '/rest/v1/contacts', 'POST', { ...contact, email: 'real@example.com' }],
    [QA_API + '/rest/v1/contacts', 'POST', [contact, contact]],
    [QA_API + '/rest/v1/contacts', 'POST', null],
    [QA_API + '/rest/v1/contacts', 'DELETE', undefined],
    [QA_API + '/rest/v1/invoices', 'POST', contact],
    [QA_API + '/functions/v1/myinvois-submit', 'POST', {}],
    [QA_API + '/auth/v1/signup', 'POST', {}],
    [QA_APP + '/api/send', 'POST', {}],
  ])
    assert.equal(allowedQaRequest(url, method, body, org), false);
});

test('network guard aborts a redirect without following it and never fetches remote URL', async () => {
  let handler;
  const context = {
    routeWebSocket: async () => {},
    route: async (_pattern, fn) => {
      handler = fn;
    },
  };
  await installQaNetworkGuard(context, org);
  let aborts = 0,
    fetches = 0,
    fulfills = 0;
  const routeFor = (url, status, headers) => ({
    request: () => ({ url: () => url, method: () => 'GET', postDataJSON: () => null }),
    abort: async () => {
      aborts++;
    },
    fetch: async (options) => {
      assert.equal(options.maxRedirects, 0);
      fetches++;
      return { status: () => status, headers: () => headers };
    },
    fulfill: async () => {
      fulfills++;
    },
  });
  await handler(routeFor('https://prod.example.com/', 200, {}));
  await handler(routeFor(QA_APP + '/', 302, { location: 'https://prod.example.com/' }));
  await handler(routeFor(QA_APP + '/', 200, {}));
  assert.deepEqual({ aborts, fetches, fulfills }, { aborts: 2, fetches: 2, fulfills: 1 });
});

test('active tenant must match declared test tenant', async () => {
  await assertQaTenant({ evaluate: async () => org }, org);
  await assert.rejects(assertQaTenant({ evaluate: async () => unrelated }, org));
  await assert.rejects(assertQaTenant({ evaluate: async () => null }, org));
});

test('seed runner refuses missing/invalid target before invoking psql and uses fixed loopback', () => {
  const temp = mkdtempSync(join(tmpdir(), 'cukai-qa-'));
  try {
    const stub = join(temp, 'psql');
    writeFileSync(
      stub,
      '#!/bin/sh\nprintf "%s\\n" "$@"\n[ -z "${PGHOSTADDR:-}" ] && [ -z "${PGSERVICE:-}" ]\n'
    );
    chmodSync(stub, 0o755);
    const run = (...args) =>
      spawnSync('bash', ['scripts/seed-local-qa.sh', ...args], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: temp + ':' + process.env.PATH,
          PGHOSTADDR: '203.0.113.1',
          PGSERVICE: 'production',
        },
      });
    for (const args of [
      [],
      ['--disposable-local'],
      ['--disposable-local', 'invalid'],
      ['--disposable-local', org, 'extra'],
    ]) {
      const result = run(...args);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
    }
    const result = run('--disposable-local', org);
    assert.equal(result.status, 0, result.stderr);
    for (const arg of [
      '--host=127.0.0.1',
      '--port=54322',
      '--dbname=postgres',
      '--set=qa_org_id=' + org,
      '--set=qa_seed_confirm=LOCAL_DISPOSABLE_QA',
    ]) {
      assert.ok(result.stdout.split('\n').includes(arg));
    }
    assert.ok(!result.stdout.includes('203.0.113.1'));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test('seed SQL is guarded before inserts and reset guide contains no destructive SQL', () => {
  const source = readFileSync('supabase/seed_data.sql', 'utf8');
  const docs = readFileSync('docs/SEED_DATA.md', 'utf8');
  assert.match(source, /\\set ON_ERROR_STOP on/);
  assert.match(source, /BEGIN;[\s\S]*COMMIT;/);
  assert.ok(
    source.indexOf('QA organization already contains records') <
      source.indexOf('INSERT INTO contacts')
  );
  assert.match(source, /business_name = 'CukaiPro QA Disposable'/);
  assert.doesNotMatch(source, /\b(?:DELETE\s+FROM|TRUNCATE\s+TABLE)\b/i);
  assert.doesNotMatch(docs, /\b(?:DELETE\s+FROM|TRUNCATE\s+TABLE)\b/i);
});

// Real embedded PostgreSQL engine, synthetic minimal schema. This validates the
// guard and transaction semantics, not CukaiPro's full deployed schema.
test('seed transaction refuses wrong/occupied targets, protects canaries and rolls back failures', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const source = readFileSync('supabase/seed_data.sql', 'utf8');
  const fields = new Map();
  for (const match of source.matchAll(/INSERT INTO\s+(\w+)\s*\(([^)]+)\)/gi)) {
    const set = fields.get(match[1]) || new Set();
    for (const col of match[2].split(',').map((s) => s.trim())) set.add(col);
    fields.set(match[1], set);
  }
  const uuidColumns = new Set([
    'organization_id',
    'contact_id',
    'quotation_id',
    'credit_note_id',
    'account_id',
    'transaction_id',
  ]);
  const occupied = '33333333-3333-4333-8333-333333333333';
  const rollbackOrg = '44444444-4444-4444-8444-444444444444';
  try {
    await db.exec('CREATE TABLE organizations(id uuid primary key, business_name text not null)');
    for (const [table, set] of fields) {
      const definitions = [
        'id uuid primary key default gen_random_uuid()',
        ...[...set]
          .filter((c) => c !== 'id')
          .map((c) => c + (uuidColumns.has(c) ? ' uuid' : ' text')),
      ];
      await db.exec('CREATE TABLE ' + table + '(' + definitions.join(',') + ')');
    }
    await db.query('INSERT INTO organizations VALUES ($1,$2),($3,$4),($5,$6),($7,$8)', [
      org,
      'CukaiPro QA Disposable',
      unrelated,
      'Unrelated synthetic tenant',
      occupied,
      'CukaiPro QA Disposable',
      rollbackOrg,
      'CukaiPro QA Disposable',
    ]);
    await db.query('INSERT INTO contacts(organization_id,name) VALUES ($1,$2),($3,$4)', [
      unrelated,
      'unrelated canary',
      occupied,
      'occupied QA canary',
    ]);
    const sql = (id, marker = 'LOCAL_DISPOSABLE_QA') =>
      source
        .replace(/^\\set.*$/m, '')
        .replace(":'qa_org_id'", "'" + id + "'")
        .replace(":'qa_seed_confirm'", "'" + marker + "'");
    const rejectSeed = async (query, pattern) => {
      try {
        await assert.rejects(db.exec(query), pattern);
      } finally {
        await db.exec('ROLLBACK');
      }
    };
    const contacts = async (id) =>
      (await db.query('SELECT count(*)::int n FROM contacts WHERE organization_id = $1', [id]))
        .rows[0].n;
    await rejectSeed(sql(unrelated), /expected a newly created disposable QA organization/);
    await rejectSeed(sql(occupied), /QA organization already contains records/);
    await rejectSeed(sql(org, 'WRONG'), /Seed disabled/);
    await db.exec(sql(org));
    assert.equal(await contacts(org), 3);
    await rejectSeed(sql(org), /QA organization already contains records/);
    assert.equal(await contacts(org), 3);
    // Force a late fixture insert to fail after contacts have been inserted.
    await db.exec(
      "ALTER TABLE ea_forms ADD CONSTRAINT qa_forced_failure CHECK (organization_id <> '44444444-4444-4444-8444-444444444444')"
    );
    await rejectSeed(sql(rollbackOrg), /qa_forced_failure/);
    assert.equal(await contacts(rollbackOrg), 0);
    const canaries = await db.query(
      'SELECT name FROM contacts WHERE organization_id IN ($1,$2) ORDER BY name',
      [unrelated, occupied]
    );
    assert.deepEqual(
      canaries.rows.map((r) => r.name),
      ['occupied QA canary', 'unrelated canary']
    );
  } finally {
    await db.close();
  }
});
