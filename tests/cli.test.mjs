import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binPath = join(packageRoot, 'bin/design-tokens.mjs');

function runCli(entry, args) {
  return spawnSync(process.execPath, [entry, ...args], { encoding: 'utf8' });
}

// Package managers never run the bin from its real path. pnpm's shim calls
// node_modules/@scope/name/bin/<file>, where the package directory is a link
// into node_modules/.pnpm; npm links node_modules/.bin/<name> to the file.
// Node resolves the main module through such links, process.argv[1] does not.
async function installLayouts(root) {
  const scopeDir = join(root, 'node_modules/@maintain-yobo');
  const binDir = join(root, 'node_modules/.bin');
  await mkdir(scopeDir, { recursive: true });
  await mkdir(binDir, { recursive: true });
  await symlink(packageRoot, join(scopeDir, 'design-tokens'), 'dir');
  await symlink(binPath, join(binDir, 'design-tokens'), 'file');
  return {
    'direct path': binPath,
    'linked package directory (pnpm)': join(scopeDir, 'design-tokens/bin/design-tokens.mjs'),
    'linked bin file (npm)': join(binDir, 'design-tokens'),
  };
}

test('check runs and fails on drift however the bin is invoked', async (context) => {
  const root = await mkdtemp(join(tmpdir(), 'yobo-token-cli-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  const cleanDir = join(root, 'clean');
  const driftingDir = join(root, 'drifting');
  await mkdir(cleanDir);
  await mkdir(driftingDir);
  await writeFile(join(cleanDir, 'app.css'), '.a { color: var(--yobo-color-action-primary); }\n');
  await writeFile(join(driftingDir, 'app.css'), '.a { color: #0000FF; }\n');

  for (const [layout, entry] of Object.entries(await installLayouts(root))) {
    const drifting = runCli(entry, ['check', '--theme', 'pro', driftingDir]);
    assert.equal(drifting.status, 1, `${layout}: drift must fail the check`);
    assert.match(drifting.stderr, /app\.css:1:\d+ brand literal #0000ff/, layout);
    assert.match(drifting.stderr, /pro token drift check failed with 1 violation\(s\)\./, layout);

    const clean = runCli(entry, ['check', '--theme', 'pro', cleanDir]);
    assert.equal(clean.status, 0, `${layout}: ${clean.stderr}`);
    assert.match(clean.stdout, /pro token drift check passed/, `${layout}: the check must run`);
  }
});

test('check reports usage errors with a non-zero exit', () => {
  const result = runCli(binPath, ['check', 'packages']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /requires --theme life or --theme pro/);
});
