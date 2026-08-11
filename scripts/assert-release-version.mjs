const tag = process.argv[2] ?? process.env.GITHUB_REF_NAME;
const { version } = await import('../package.json', { with: { type: 'json' } }).then(
  (module) => module.default,
);
const expectedTag = `v${version}`;

if (tag !== expectedTag) {
  console.error(`Release tag ${tag ?? '<missing>'} does not match package version ${expectedTag}.`);
  process.exitCode = 1;
} else {
  console.log(`Release tag ${tag} matches package version ${version}.`);
}
