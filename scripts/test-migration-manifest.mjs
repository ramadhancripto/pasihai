#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const migDir = path.join(root, 'supabase/migrations');
const fixDir = path.join(root, 'supabase/fixes');
const preflightPath = path.join(root, 'supabase/verify/reconcile-preflight.sql');

// 1. Validate numbered migrations exist, no duplicate numeric prefixes, only known gaps (021, 039, 040)
const files = fs.readdirSync(migDir).filter((f) => /^\d+/.test(f) && f.endsWith('.sql')).sort();
assert.ok(files.length >= 75, `Expected >= 75 numbered migrations, found ${files.length}`);

const prefixes = new Set();
const nums = new Set();
for (const f of files) {
  const m = f.match(/^(\d+[a-z]?)_/);
  assert.ok(m, `Unexpected migration filename format: ${f}`);
  assert.ok(!prefixes.has(m[1]), `Duplicate migration prefix: ${m[1]}`);
  prefixes.add(m[1]);
  nums.add(Number.parseInt(m[1], 10));
  const sql = fs.readFileSync(path.join(migDir, f), 'utf8');
  assert.ok(!/\bCOMMIT\s*\(\s*\)\s*;/.test(sql), `Invalid COMMIT(); syntax in ${f}`);
}

const maxNum = Math.max(...nums);
assert.equal(maxNum, 83, `Expected max migration 083, got ${maxNum}`);
const gaps = [];
for (let i = 1; i <= maxNum; i++) {
  if (!nums.has(i)) gaps.push(i);
}
assert.deepEqual(gaps, [21, 39, 40], `Unexpected migration numbering gaps: ${gaps.join(', ')}`);

// 1b. Security invariants for 082 & 083 (RLS, FORCE RLS, search_path, no anon GRANT ALL)
for (const secFile of ['082_business_module.sql', '083_live_contract_completions.sql']) {
  const sql = fs.readFileSync(path.join(migDir, secFile), 'utf8');
  assert.ok(/ENABLE ROW LEVEL SECURITY/i.test(sql), `${secFile} missing ENABLE ROW LEVEL SECURITY`);
  assert.ok(/FORCE ROW LEVEL SECURITY/i.test(sql), `${secFile} missing FORCE ROW LEVEL SECURITY`);
  assert.ok(/SET search_path TO ''/i.test(sql), `${secFile} missing SET search_path TO ''`);
  assert.ok(/REVOKE ALL/i.test(sql), `${secFile} missing REVOKE ALL`);
  assert.ok(!/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)\b[^\n;]*\bTO\s+anon\b/i.test(sql), `${secFile} grants write access to anon`);
  assert.ok(/BEGIN;/i.test(sql) && /COMMIT;\s*$/i.test(sql.trim()), `${secFile} must be wrapped in BEGIN..COMMIT`);
}

// 2. Verify preflight SQL is strictly read-only (strip comments and single-quoted string literals first)
const preflight = fs.readFileSync(preflightPath, 'utf8')
  .replace(/--[^\n]*/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/'(?:''|[^'])*'/g, "''");
const forbidden = /\b(INSERT|UPDATE|DELETE|TRUNCATE|DROP|ALTER|CREATE|GRANT|REVOKE|COPY|VACUUM|EXECUTE|COMMIT|ROLLBACK)\b/i;
const hit = preflight.match(forbidden);
assert.equal(hit, null, `reconcile-preflight.sql must be strictly read-only; found "${hit?.[0]}"`);

// 3. Verify review-only proposed hardening scripts stay wrapped in ROLLBACK;
for (const reviewFile of ['084_security_and_contract_hardening_PROPOSED.sql', 'poll_vote_atomic_PROPOSED.sql']) {
  const sql = fs.readFileSync(path.join(fixDir, reviewFile), 'utf8').trim();
  assert.ok(/ROLLBACK;\s*$/i.test(sql), `${reviewFile} must end with ROLLBACK; until approved`);
}

console.log(`✓ Migration manifest & reconciliation safety checks passed (${files.length} migrations, gaps=${gaps.join('/')}, preflight read-only)`);
