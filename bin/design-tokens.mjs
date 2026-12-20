#!/usr/bin/env node

// Entry point only. Package managers run bins through links (pnpm's
// node_modules/.pnpm, npm's node_modules/.bin), so this file must not try to
// detect whether it is the main module: it always runs the CLI.
import { run } from './drift-check.mjs';

run(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
