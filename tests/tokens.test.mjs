import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { findDrift } from '../bin/design-tokens.mjs';
import { buildAll } from '../scripts/build.mjs';
import {
  assertNoNameCollisions,
  collectTokens,
  createTokenMap,
  cssVariableName,
  readTokenFile,
  referencePattern,
  resolveSemanticTokens,
  tailwindVariableName,
} from '../scripts/token-utils.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const foundationPath = join(packageRoot, 'tokens/foundation.tokens.json');
const themePath = (theme) => join(packageRoot, `tokens/themes/${theme}.tokens.json`);
const foundation = await readTokenFile(foundationPath);
const themes = Object.fromEntries(
  await Promise.all(
    ['life', 'pro'].map(async (theme) => [theme, await readTokenFile(themePath(theme))]),
  ),
);

function tokenAt(tokens, path) {
  const token = tokens.find((candidate) => candidate.path.join('.') === `semantic.${path}`);
  assert.ok(token, `Missing semantic.${path}`);
  return token.value;
}

function relativeLuminance(hex) {
  const channels = hex
    .slice(1, 7)
    .match(/.{2}/g)
    .map((channel) => Number.parseInt(channel, 16) / 255)
    .map((channel) =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(left, right) {
  const [lighter, darker] = [relativeLuminance(left), relativeLuminance(right)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

async function directorySnapshot(directory) {
  const snapshot = new Map();
  async function visit(current, prefix = '') {
    for (const entry of (await readdir(current, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const absolute = join(current, entry.name);
      const relative = join(prefix, entry.name);
      if (entry.isDirectory()) await visit(absolute, relative);
      else snapshot.set(relative, await readFile(absolute, 'utf8'));
    }
  }
  await visit(directory);
  return snapshot;
}

test('sources use typed DTCG leaves and themes contain aliases only', () => {
  for (const [documentName, document] of [
    ['foundation', foundation],
    ...Object.entries(themes),
  ]) {
    const tokens = collectTokens(document);
    assert.ok(tokens.length > 0, `${documentName} has no tokens`);
    for (const token of tokens) {
      assert.ok(token.type, `${documentName}:${token.path.join('.')} has no inherited $type`);
    }
  }

  const foundationMap = createTokenMap(foundation);
  for (const [theme, document] of Object.entries(themes)) {
    for (const token of collectTokens(document)) {
      assert.equal(
        typeof token.value,
        'string',
        `${theme}:${token.path.join('.')} must be an alias string`,
      );
      const matches = [...token.value.matchAll(referencePattern)];
      assert.equal(matches.length, 1, `${theme}:${token.path.join('.')} must have one alias`);
      assert.equal(matches[0][0], token.value, `${theme}:${token.path.join('.')} must be a pure alias`);
      assert.ok(
        foundationMap.has(matches[0][1]),
        `${theme}:${token.path.join('.')} has missing foundation alias ${matches[0][1]}`,
      );
    }
  }
});

test('public identifiers are semantic, product-neutral, and collision-free', () => {
  const publicPathsByTheme = new Map();

  for (const [theme, document] of Object.entries(themes)) {
    const tokens = resolveSemanticTokens(foundation, document);
    publicPathsByTheme.set(
      theme,
      tokens.map((token) => token.path.slice(1).join('.')).sort(),
    );
    for (const token of tokens) {
      assert.equal(token.path[0], 'semantic');
      assert.doesNotMatch(token.path.slice(1).join('.'), /(^|\.)(life|pro)(\.|$)/i);
    }
    assertNoNameCollisions(tokens, cssVariableName, `${theme} CSS`);
    assertNoNameCollisions(tokens, tailwindVariableName, `${theme} Tailwind`);
  }

  assert.deepEqual(
    publicPathsByTheme.get('life'),
    publicPathsByTheme.get('pro'),
    'Life and Pro must expose the same public token shape',
  );
});

test('brand values and shared neutral roles match the current applications', () => {
  const life = resolveSemanticTokens(foundation, themes.life);
  const pro = resolveSemanticTokens(foundation, themes.pro);

  assert.equal(tokenAt(life, 'color.brand.primary'), '#00405a');
  assert.equal(tokenAt(life, 'color.brand.primaryDark'), '#002a3b');
  assert.equal(tokenAt(life, 'color.brand.accent'), '#ffe880');
  assert.equal(tokenAt(life, 'color.brand.accentHover'), '#ffd633');
  assert.equal(tokenAt(life, 'color.relatedBrand.highlight'), '#656de0');

  assert.equal(tokenAt(pro, 'color.brand.primary'), '#0000ff');
  assert.equal(tokenAt(pro, 'color.brand.primaryDark'), '#000080');
  assert.equal(tokenAt(pro, 'color.digital.blue'), '#4d4dff');
  assert.equal(tokenAt(pro, 'color.brand.highlight'), '#656de0');
  assert.equal(tokenAt(pro, 'color.relatedBrand.highlight'), '#ffe880');
  assert.equal(tokenAt(pro, 'color.text.muted'), '#c2c2c2');
  assert.equal(tokenAt(pro, 'color.text.subtle'), '#878787');
  assert.equal(tokenAt(pro, 'color.text.inactive'), '#a9a9a9');
  assert.equal(tokenAt(pro, 'color.surface.elevated'), '#333333');
});

test('central login combinations meet WCAG AA contrast', () => {
  for (const [theme, document] of Object.entries(themes)) {
    const tokens = resolveSemanticTokens(foundation, document);
    const checks = [
      ['foreground/background start', 'color.login.foreground', 'color.login.backgroundStart'],
      ['foreground/background end', 'color.login.foreground', 'color.login.backgroundEnd'],
      ['action', 'color.login.actionForeground', 'color.login.action'],
      ['action hover', 'color.login.actionForeground', 'color.login.actionHover'],
    ];

    for (const [label, foregroundPath, backgroundPath] of checks) {
      const foreground = tokenAt(tokens, foregroundPath);
      const background = tokenAt(tokens, backgroundPath);
      const ratio = contrastRatio(foreground, background);
      assert.ok(ratio >= 4.5, `${theme} ${label} contrast ${ratio.toFixed(2)} is below 4.5`);
    }
  }
});

test('Style Dictionary emits deterministic complete artifacts', async (context) => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'yobo-design-tokens-'));
  context.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const first = join(temporaryRoot, 'first');
  const second = join(temporaryRoot, 'second');

  await buildAll(first);
  await buildAll(second);
  const firstSnapshot = await directorySnapshot(first);
  const secondSnapshot = await directorySnapshot(second);
  assert.deepEqual(firstSnapshot, secondSnapshot);

  assert.deepEqual([...firstSnapshot.keys()], [
    'life/tailwind.css',
    'life/tokens.d.ts',
    'life/tokens.js',
    'life/variables.css',
    'pro/tailwind.css',
    'pro/tokens.d.ts',
    'pro/tokens.js',
    'pro/variables.css',
  ]);
  assert.match(firstSnapshot.get('pro/tailwind.css'), /@theme static \{/);
  assert.match(firstSnapshot.get('pro/variables.css'), /--yobo-gradient-static-light:/);
  assert.doesNotMatch(firstSnapshot.get('pro/variables.css'), /--color-yobo-/);
});

test('drift checker catches legacy names and hard-coded brand values', async (context) => {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'yobo-token-drift-'));
  context.after(() => rm(temporaryRoot, { recursive: true, force: true }));
  const cleanFile = join(temporaryRoot, 'clean.css');
  const driftingFile = join(temporaryRoot, 'drifting.css');
  const driftingSvg = join(temporaryRoot, 'drifting.svg');
  await writeFile(cleanFile, '.button { color: var(--yobo-color-action-primary); }\n');
  await writeFile(driftingFile, '.old { color: #4D4DFF; background: var(--color-yobo-blue); }\n');
  await writeFile(driftingSvg, '<svg><path fill="#FFE880" /></svg>\n');

  assert.deepEqual(await findDrift([cleanFile]), []);
  const violations = await findDrift([driftingFile]);
  assert.equal(violations.length, 2);
  assert.deepEqual(
    violations.map(({ kind }) => kind).sort(),
    ['brand literal', 'legacy custom property prefix'],
  );

  const svgViolations = await findDrift([temporaryRoot]);
  assert.equal(svgViolations.filter(({ file }) => file === driftingSvg).length, 1);
});
