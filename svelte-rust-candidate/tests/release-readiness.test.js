import { describe, expect, test } from 'bun:test';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { validateOrigin } from '../src/lib/server/api.js';

const ROOT = resolve(new URL('../', import.meta.url).pathname);
const scopes = JSON.parse(readFileSync(join(ROOT, 'src/lib/scopes.json'), 'utf8'));
const provenance = JSON.parse(readFileSync(join(ROOT, 'PROVENANCE.json'), 'utf8'));
const templateMeta = JSON.parse(readFileSync(join(ROOT, 'TEMPLATE.json'), 'utf8'));
const TARGET_SLUG = (process.env.PILOT_TEMPLATE || templateMeta.slug).trim();
const FOREIGN_SLUG = templateMeta.foreignSlug;

async function freePort() {
  const s = createServer();
  await new Promise((ok, no) => s.listen(0, '127.0.0.1', ok).once('error', no));
  const p = s.address().port;
  await new Promise((ok) => s.close(ok));
  return p;
}

function findRustBin() {
  for (const rel of ['bin/brand-pilot', 'backend/target/release/brand-pilot', 'backend/target/debug/brand-pilot']) {
    const full = join(ROOT, rel);
    if (existsSync(full)) return full;
  }
  return null;
}

describe(`Release Readiness (${TARGET_SLUG}) — Package, Container, CI & Security Contracts`, () => {
  test('scoped deploy manifest, env example, README, and reversible migration plan match scopes & provenance', () => {
    const forbiddenSecretPattern = /(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|https:\/\/[a-z0-9-]+\.convex\.cloud|@gmail\.com)/i;

    const dir = join(ROOT, 'deploy/templates', TARGET_SLUG);
    const manifestPath = join(dir, 'manifest.json');
    const envPath = join(dir, '.env.example');
    const readmePath = join(dir, 'README.md');
    const migPath = join(dir, 'migration-plan.md');

    for (const p of [manifestPath, envPath, readmePath, migPath]) {
      expect(existsSync(p)).toBe(true);
      const raw = readFileSync(p, 'utf8');
      expect(forbiddenSecretPattern.test(raw)).toBe(false);
    }

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const scope = scopes[TARGET_SLUG];
    const prof = provenance.profiles[TARGET_SLUG];
    expect(manifest.slug).toBe(TARGET_SLUG);
    expect(manifest.sourceCommit).toBe(scope.commit);
    expect(manifest.sourceCommit).toBe(templateMeta.baseMainSha);
    expect(manifest.sourceRepo).toBe(`https://github.com/rahmanef63/${prof.repo}`);
    expect(manifest.runtimeRequirements.systemLibs).toContain('libwebp7');
    expect(manifest.runtimeRequirements.singleTemplateEnv).toBe(`PILOT_TEMPLATE=${TARGET_SLUG}`);
    expect(manifest.schemaTables.v1Count).toBe(scope.tables.length);
    expect(manifest.schemaTables.uncoveredCount).toBe(scope.uncovered.length);
    expect(manifest.schemaTables.v2TotalCount).toBe(scope.tables.length + scope.uncovered.length);

    const envRaw = readFileSync(envPath, 'utf8');
    expect(envRaw).toContain(`PILOT_TEMPLATE=${TARGET_SLUG}`);
    expect(envRaw).toContain('https://vercel.com/docs/environment-variables');
    expect(envRaw).toContain('https://docs.convex.dev/production/environment-variables');
    expect(envRaw).toContain('PILOT_ALLOW_STAGING_ORIGIN=0');

    const migRaw = readFileSync(migPath, 'utf8');
    expect(migRaw).toContain('ROLLBACK');
    expect(migRaw).toContain('REPLACE');
    expect(migRaw).toContain(scope.commit);
    for (const t of scope.uncovered) {
      expect(migRaw).toContain(`\`${t}\``);
    }
  });

  test('Dockerfile, .dockerignore, additive CI workflow, no added LICENSE, and release docs satisfy contracts', () => {
    expect(existsSync(join(ROOT, 'LICENSE'))).toBe(false);
    expect(existsSync(join(ROOT, 'licenses'))).toBe(false);

    const dockerfile = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('libwebp7');
    expect((dockerfile.match(/libwebp7/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('start-container.mjs');

    const dockerignore = readFileSync(join(ROOT, '.dockerignore'), 'utf8');
    expect(dockerignore).toContain('.env.*');
    expect(dockerignore).toContain('!.env.example');
    expect(dockerignore).toContain('node_modules');
    expect(dockerignore).toContain('backend/target');

    const ciPath = resolve(ROOT, '../.github/workflows/svelte-rust-candidate-ci.yml');
    expect(existsSync(ciPath)).toBe(true);
    const ci = readFileSync(ciPath, 'utf8');
    expect(ci).toContain('contents: read');
    expect(ci).toContain('libwebp7');
    expect(ci).toContain(`PILOT_TEMPLATE: ${TARGET_SLUG}`);
    expect(ci).toContain('cargo fmt --check --manifest-path backend/Cargo.toml');
    expect(ci).toContain('cargo clippy --locked --manifest-path backend/Cargo.toml --all-targets -- -D warnings');
    expect(ci).toContain('cargo test --locked --manifest-path backend/Cargo.toml');
    expect(ci).toContain('bun run test:contracts');
    expect(ci).toContain('bun run build:all');
    expect(ci).toContain('tests/release-readiness.test.js');
    expect(ci).toContain('node tests/tenant.mjs');

    expect(existsSync(join(ROOT, 'docs/LINEAGE-AND-MAPPING.md'))).toBe(true);
    expect(existsSync(join(ROOT, 'docs/RELEASE-CHECKLIST.md'))).toBe(true);
  });

  test('validateOrigin enforces loopback-only default and fail-closed HTTPS staging opt-in', () => {
    expect(validateOrigin('http://127.0.0.1:3000', false)).toBe('http://127.0.0.1:3000');
    expect(validateOrigin('https://staging.example.invalid', false)).toBeNull();
    expect(validateOrigin('http://staging.example.invalid', true)).toBeNull();
    expect(validateOrigin('https://staging.example.invalid', true)).toBe('https://staging.example.invalid');
    expect(validateOrigin('https://staging.example.invalid/path', true)).toBeNull();
    expect(validateOrigin('https://user:pass@staging.example.invalid', true)).toBeNull();
    expect(validateOrigin('javascript:alert(1)', true)).toBeNull();
  });

  test('compiled brand-pilot binary fails closed on weak/equal tokens, bad tenant, or unknown PILOT_TEMPLATE', () => {
    const bin = findRustBin();
    expect(bin).not.toBeNull();
    const validOwner = 'a'.repeat(64);
    const validEditor = 'b'.repeat(64);

    const badConfigs = [
      { PILOT_PORT: '4099', PILOT_OWNER: 'short', PILOT_EDITOR: validEditor },
      { PILOT_PORT: '4099', PILOT_OWNER: validOwner, PILOT_EDITOR: validOwner },
      { PILOT_PORT: '4099', PILOT_OWNER: validOwner, PILOT_EDITOR: validEditor, PILOT_TENANT: 'BAD TENANT' },
      { PILOT_PORT: '4099', PILOT_OWNER: validOwner, PILOT_EDITOR: validEditor, PILOT_TEMPLATE: 'does-not-exist' },
    ];
    for (const extra of badConfigs) {
      const res = spawnSync(bin, [], {
        cwd: ROOT,
        env: { PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ?? '', ...extra },
        encoding: 'utf8',
        timeout: 3000,
      });
      expect(res.status).toBe(2);
      expect(res.stderr).toContain('brand-pilot startup error:');
    }
  });

  test(`live start-container.mjs single-template runtime smoke (${TARGET_SLUG})`, async () => {
    const bin = findRustBin();
    expect(bin).not.toBeNull();
    expect(existsSync(join(ROOT, 'build/index.js'))).toBe(true);

    const owner = 'a'.repeat(64);
    const editor = 'b'.repeat(64);
    const webPort = await freePort();
    const apiPort = await freePort();
    const originUrl = `http://127.0.0.1:${webPort}`;
    const child = spawn(process.execPath, [join(ROOT, 'scripts/start-container.mjs')], {
      cwd: ROOT,
      env: {
        PATH: process.env.PATH,
        LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH ?? '',
        PILOT_BIN: bin,
        HOST: '127.0.0.1',
        PORT: String(webPort),
        ORIGIN: originUrl,
        PILOT_ALLOW_STAGING_ORIGIN: '0',
        PILOT_PORT: String(apiPort),
        PILOT_TEMPLATE: TARGET_SLUG,
        PILOT_TENANT: `${TARGET_SLUG}-smoke`,
        PILOT_OWNER: owner,
        PILOT_EDITOR: editor,
        NODE_ENV: 'production',
      },
      stdio: 'pipe',
    });

    try {
      let ok = false;
      for (let i = 0; i < 80; i++) {
        if (child.exitCode !== null) break;
        try {
          const r = await fetch(`${originUrl}/api/${TARGET_SLUG}/health`, { signal: AbortSignal.timeout(500) });
          if (r.ok) {
            const j = await r.json();
            if (j.ok === true && j.service === TARGET_SLUG && j.runtime === 'rust') {
              ok = true;
              break;
            }
          }
        } catch {}
        await pause(100);
      }
      expect(ok).toBe(true);

      const ownPub = await fetch(`${originUrl}/api/${TARGET_SLUG}/public`);
      expect(ownPub.status).toBe(200);
      expect(ownPub.headers.get('x-content-type-options')).toBe('nosniff');
      expect(ownPub.headers.get('x-frame-options')).toBe('DENY');

      const foreignHealth = await fetch(`http://127.0.0.1:${apiPort}/v1/${FOREIGN_SLUG}/health`);
      expect(foreignHealth.status).toBe(404);

      const badTok = await fetch(`http://127.0.0.1:${apiPort}/v1/${TARGET_SLUG}/public`, {
        headers: { authorization: `Bearer ${'c'.repeat(64)}` },
      });
      expect(badTok.status).toBe(401);
    } finally {
      child.kill('SIGTERM');
      await new Promise((resolveExit) => {
        const t = setTimeout(() => {
          child.kill('SIGKILL');
          resolveExit();
        }, 2000);
        child.once('exit', () => {
          clearTimeout(t);
          resolveExit();
        });
      });
    }
  });
});
