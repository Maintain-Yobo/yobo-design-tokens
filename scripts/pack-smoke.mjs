import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temporaryRoot = await mkdtemp(join(tmpdir(), 'yobo-design-tokens-pack-'));

try {
  const packOutput = execFileSync(
    'npm',
    ['pack', '--json', '--pack-destination', temporaryRoot],
    { encoding: 'utf8' },
  );
  const jsonStart = packOutput.lastIndexOf('\n[');
  const [{ filename }] = JSON.parse(packOutput.slice(jsonStart === -1 ? 0 : jsonStart + 1));
  const tarball = join(temporaryRoot, filename);
  const consumer = join(temporaryRoot, 'consumer');
  await mkdir(consumer);
  await writeFile(
    join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );

  execFileSync(
    'npm',
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', tarball],
    { cwd: consumer, stdio: 'pipe' },
  );
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `
        import { readFile } from 'node:fs/promises';
        const life = await import('@maintain-yobo/design-tokens/life/tokens.js');
        const pro = await import('@maintain-yobo/design-tokens/pro/tokens.js');
        if (life.tokens.color.brand.primary !== '#00405a') process.exit(1);
        if (pro.tokens.color.brand.primary !== '#0000ff') process.exit(1);
        for (const theme of ['life', 'pro']) {
          for (const artifact of ['variables.css', 'tailwind.css']) {
            const url = import.meta.resolve(
              '@maintain-yobo/design-tokens/' + theme + '/' + artifact,
            );
            if ((await readFile(new URL(url), 'utf8')).length === 0) process.exit(1);
          }
        }
      `,
    ],
    { cwd: consumer, stdio: 'pipe' },
  );

  // Run the installed bin the way consumers do: through npm's node_modules/.bin
  // link. A check that silently skips must not pass here.
  await writeFile(join(consumer, 'clean.css'), '.a { color: var(--yobo-color-action-primary); }\n');
  await writeFile(join(consumer, 'drifting.css'), '.a { color: #0000ff; }\n');
  const bin = join(consumer, 'node_modules/.bin/design-tokens');
  const check = (file) =>
    spawnSync(bin, ['check', '--theme', 'pro', file], { cwd: consumer, encoding: 'utf8' });
  const drifting = check('drifting.css');
  if (drifting.status !== 1 || !drifting.stderr.includes('brand literal #0000ff')) {
    throw new Error(`Installed bin did not reject drift:\n${drifting.stdout}${drifting.stderr}`);
  }
  const clean = check('clean.css');
  if (clean.status !== 0 || !clean.stdout.includes('pro token drift check passed (1 target(s), 1 file(s))')) {
    throw new Error(`Installed bin did not pass a clean file:\n${clean.stdout}${clean.stderr}`);
  }
  console.log(`Pack smoke test passed: ${filename}`);
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}
