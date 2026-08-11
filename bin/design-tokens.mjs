#!/usr/bin/env node

import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const policy = JSON.parse(
  await readFile(join(packageRoot, 'policy/drift-policy.json'), 'utf8'),
);
const skippedDirectories = new Set(['.git', 'build', 'dist', 'node_modules']);

async function sourceFiles(target) {
  const targetPath = resolve(target);
  const targetStat = await stat(targetPath);
  if (targetStat.isFile()) return [targetPath];
  if (!targetStat.isDirectory()) return [];

  const files = [];
  for (const entry of await readdir(targetPath, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory() && skippedDirectories.has(entry.name)) continue;
    const entryPath = join(targetPath, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(entryPath)));
    else if (entry.isFile()) files.push(entryPath);
  }
  return files;
}

function positionFor(source, index) {
  const before = source.slice(0, index);
  const line = before.split('\n').length;
  const previousNewline = before.lastIndexOf('\n');
  return { line, column: index - previousNewline };
}

export async function findDrift(targets) {
  const candidates = (await Promise.all(targets.map(sourceFiles)))
    .flat()
    .filter((file) => policy.scannableExtensions.includes(extname(file).toLowerCase()))
    .sort();
  const forbidden = [
    ...policy.legacyCustomPropertyPrefixes.map((value) => ({
      kind: 'legacy custom property prefix',
      value,
    })),
    ...policy.brandHexValues.map((value) => ({ kind: 'brand literal', value })),
  ];
  const violations = [];

  for (const file of candidates) {
    const source = await readFile(file, 'utf8');
    const lowerSource = source.toLowerCase();
    for (const rule of forbidden) {
      let index = lowerSource.indexOf(rule.value.toLowerCase());
      while (index !== -1) {
        violations.push({ file, ...positionFor(source, index), ...rule });
        index = lowerSource.indexOf(rule.value.toLowerCase(), index + rule.value.length);
      }
    }
  }
  return violations;
}

export async function run(argv) {
  const [command, ...args] = argv;
  if (command !== 'check') {
    throw new Error('Usage: design-tokens check --theme <life|pro> <path...>');
  }

  const themeFlag = args.indexOf('--theme');
  const theme = themeFlag === -1 ? undefined : args[themeFlag + 1];
  if (!['life', 'pro'].includes(theme)) {
    throw new Error('The check command requires --theme life or --theme pro.');
  }

  const targets = args.filter((_, index) => index !== themeFlag && index !== themeFlag + 1);
  if (targets.length === 0) throw new Error('Provide at least one file or directory to check.');

  const violations = await findDrift(targets);
  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(
        `${violation.file}:${violation.line}:${violation.column} ${violation.kind} ${violation.value}`,
      );
    }
    throw new Error(`${theme} token drift check failed with ${violations.length} violation(s).`);
  }

  console.log(`${theme} token drift check passed (${targets.length} target(s)).`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
