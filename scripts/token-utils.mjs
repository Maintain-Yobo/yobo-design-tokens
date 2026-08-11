import { readFile } from 'node:fs/promises';

export const referencePattern = /\{([^{}]+)\}/g;

export async function readTokenFile(filePath) {
  return JSON.parse(await readFile(filePath, 'utf8'));
}

export function collectTokens(root) {
  const tokens = [];

  function visit(node, path = [], inheritedType) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;

    const type = node.$type ?? inheritedType;
    if (Object.hasOwn(node, '$value')) {
      tokens.push({
        path,
        type,
        value: node.$value,
        description: node.$description,
      });
      return;
    }

    for (const [key, value] of Object.entries(node)) {
      if (!key.startsWith('$')) visit(value, [...path, key], type);
    }
  }

  visit(root);
  return tokens;
}

export function createTokenMap(...documents) {
  return new Map(
    documents
      .flatMap(collectTokens)
      .map((token) => [token.path.join('.'), token]),
  );
}

export function resolveTokenValue(token, tokenMap, resolving = new Set()) {
  const tokenPath = token.path.join('.');
  if (resolving.has(tokenPath)) {
    throw new Error(`Circular token reference: ${[...resolving, tokenPath].join(' -> ')}`);
  }

  if (typeof token.value !== 'string') return token.value;

  const matches = [...token.value.matchAll(referencePattern)];
  if (matches.length === 0) return token.value;

  const nextResolving = new Set(resolving).add(tokenPath);
  const resolveReference = (reference) => {
    const referencedToken = tokenMap.get(reference);
    if (!referencedToken) {
      throw new Error(`${tokenPath} references missing token ${reference}`);
    }
    return resolveTokenValue(referencedToken, tokenMap, nextResolving);
  };

  if (matches.length === 1 && matches[0][0] === token.value) {
    return resolveReference(matches[0][1]);
  }

  return token.value.replace(referencePattern, (_, reference) => {
    const resolved = resolveReference(reference);
    return Array.isArray(resolved) ? resolved.join(', ') : String(resolved);
  });
}

export function resolveSemanticTokens(foundation, theme) {
  const tokenMap = createTokenMap(foundation, theme);
  return collectTokens(theme)
    .filter((token) => token.path[0] === 'semantic')
    .map((token) => ({
      ...token,
      value: resolveTokenValue(token, tokenMap),
    }));
}

export function toKebab(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export function cssVariableName(path) {
  return `--yobo-${path.slice(1).map(toKebab).join('-')}`;
}

export function tailwindVariableName(path) {
  const [category, group, ...rest] = path.slice(1);
  const suffix = [group, ...rest].map(toKebab).join('-');

  if (category === 'color') return `--color-${suffix}`;
  if (category === 'gradient') return `--background-image-${suffix}`;
  if (category === 'radius') return `--radius-${suffix}`;
  if (category === 'spacing') return `--spacing-${suffix}`;
  if (category === 'font' && group === 'family') return `--font-${rest.map(toKebab).join('-')}`;
  if (category === 'font' && group === 'size') return `--text-${rest.map(toKebab).join('-')}`;
  if (category === 'font' && group === 'weight') {
    return `--font-weight-${rest.map(toKebab).join('-')}`;
  }

  throw new Error(`No Tailwind namespace mapping for ${path.join('.')}`);
}

export function assertNoNameCollisions(tokens, nameFactory, label) {
  const owners = new Map();
  for (const token of tokens) {
    const name = nameFactory(token.path);
    const owner = owners.get(name);
    if (owner) {
      throw new Error(`${label} collision: ${owner} and ${token.path.join('.')} both emit ${name}`);
    }
    owners.set(name, token.path.join('.'));
  }
}

export function nestedTokenObject(tokens) {
  const root = {};
  for (const token of tokens) {
    const path = token.path.slice(1);
    let cursor = root;
    for (const segment of path.slice(0, -1)) cursor = cursor[segment] ??= {};
    cursor[path.at(-1)] = token.value;
  }
  return root;
}
