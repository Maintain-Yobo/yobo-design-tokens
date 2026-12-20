# `@maintain-yobo/design-tokens`

The single source of truth for the shared YOBO design language. Version 1 exposes two separately built themes while keeping every consumer-facing token name semantic and product-neutral.

## Install and use

Install the public package from MAINTAIN's GitHub Packages registry, then choose exactly one theme per application entry point. The source repository and package are public because the emitted design tokens are already delivered to every website visitor; no credential or private application data belongs in this repository.

Plain CSS:

```css
@import '@maintain-yobo/design-tokens/life/variables.css';

.login {
  color: var(--yobo-color-login-foreground);
  background: linear-gradient(
    145deg,
    var(--yobo-color-login-background-start),
    var(--yobo-color-login-background-end)
  );
}
```

Tailwind CSS v4:

```css
@import 'tailwindcss';
@import '@maintain-yobo/design-tokens/pro/variables.css';
@import '@maintain-yobo/design-tokens/pro/tailwind.css';
```

`tailwind.css` contains an `@theme static` block. It creates semantic utilities such as `bg-brand-primary`, `text-text-muted`, `text-digital-blue`, `rounded-md`, and `p-md`. It references the custom properties from `variables.css`, so import the variables first.

JavaScript and TypeScript:

```ts
import tokens from '@maintain-yobo/design-tokens/pro/tokens.js';

const loginGradient = `linear-gradient(145deg, ${tokens.color.login.backgroundStart}, ${tokens.color.login.backgroundEnd})`;
```

The JavaScript object is deeply frozen and the adjacent declaration file preserves its nested, read-only shape.

## Public exports

Each theme provides:

- `@maintain-yobo/design-tokens/life/variables.css`
- `@maintain-yobo/design-tokens/life/tailwind.css`
- `@maintain-yobo/design-tokens/life/tokens.js`
- the same three exports below `/pro/`

Raw DTCG sources are available as `/tokens/foundation.json`, `/tokens/life.json`, and `/tokens/pro.json`. The machine-readable drift policy is exported as `/policy.json`.

The stable semantic roles include `color.brand`, `color.relatedBrand`, `color.digital`, `color.background`, `color.surface`, `color.text`, `color.border`, `color.action`, the complete `color.login` context, and `gradient.staticLight`/`gradient.staticDark`. Typography, radii, and spacing use the same product-neutral structure.

## Guard consumers against drift

The package ships one central checker. It rejects the known legacy `--color-yobo-*` names and hard-coded distinctive brand hex values, recursively skipping generated/dependency directories.

```sh
npx design-tokens check --theme life packages/react-router/app packages/payload/src
npx design-tokens check --theme pro packages/react-router/app packages/payload/src
```

Pass explicit consumer source paths; do not point it at this package's token source. A passing run names how many files it scanned, so a run that scanned nothing is visible.

## Source and build contract

- `tokens/foundation.tokens.json` owns primitive values.
- `tokens/themes/*.tokens.json` contains aliases only. A theme never repeats a raw value.
- `npm run build` runs Style Dictionary 5.5.1 and replaces `dist/` deterministically.
- `npm test` validates DTCG shape and aliases, identifier collisions, approved brand values, WCAG AA login contrast, deterministic output, and the drift checker, including the CLI run through linked paths the way pnpm and npm install it.
- `npm run check` builds and runs the full test suite.
- `npm run pack:check` creates the real tarball in an isolated temporary directory, installs it into an empty consumer, resolves/imports every public artifact class, and runs the installed `design-tokens` bin against a clean and a drifting file.

The v1 source uses the supported DTCG subset of `$type`, `$value`, inherited types, and curly-brace aliases. Colors intentionally remain hex strings because this matches the current applications and Style Dictionary 5.5.1 builds them reliably. It does not claim the structured color-object representation from the DTCG 2025.10 format; adopting that representation requires an explicitly tested migration.

Generated files are committed for review and package consumption. Never edit `dist/` directly.

## Release and SemVer contract

Releases are immutable, public GitHub Packages artifacts. CI must pass `npm ci`, `npm run check`, `npm run build`, and `npm run pack:check` before publication. The release workflow runs for `v*` tags, refuses a tag that is not exactly `v<package.json version>`, repeats the checks and pack smoke test, and publishes through its repository-scoped `GITHUB_TOKEN`. It uses no PAT, VPS secret, or application secret.

Consumer workflows authenticate with their own repository `GITHUB_TOKEN` and `packages: read`; this source repository never distributes a long-lived registry credential. Public visibility removes private-package storage billing and cross-repository access grants while the pinned package version keeps production builds reproducible.

- **Major:** remove or rename an export/token, change a token type or meaning, change an existing resolved token value, or change the emitted CSS/JS contract.
- **Minor:** add a backward-compatible token, theme, or artifact.
- **Patch:** documentation, tests, build fixes, and output changes that do not alter the public names, types, or resolved values.

This intentionally treats visual changes as breaking: applications can upgrade without receiving an unreviewed rebrand.
