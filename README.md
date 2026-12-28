# Tracer

<p align="center">
  <img src="public/icons/icon512.png" width="128" height="128" alt="Tracer icon: a white pixel funnel on a blue rounded tile">
</p>

Chrome extension (Manifest V3) that intercepts network requests matching user-defined matchers and shows them in a side panel.

## Develop

```sh
pnpm install
pnpm dev      # Vite + HMR, writes dist/
```

Load it: `chrome://extensions` → enable Developer mode → **Load unpacked** → pick `dist/`. Click the toolbar icon to open the side panel.

`pnpm build` typechecks and produces a production `dist/`.

## Layout

- `manifest.config.ts` — manifest source (version comes from `package.json`)
- `public/icons/` — toolbar and store icons (16, 32, 48, 128, plus a 512 asset). `icon.svg` is the source for 128 and 512; 16, 32 and 48 leave out its grid lines, so don't re-render those from it
- `src/background/` — service worker
- `src/sidepanel/` — React side panel UI

## Commits

Git hooks (installed by `pnpm install` via lefthook):

- **pre-commit** — `biome check --write` on staged files, re-staging the fixes.
- **commit-msg** — message must follow [Conventional Commits](https://www.conventionalcommits.org): `<type>[(scope)][!]: <description>`.
- **post-commit** — bumps `package.json` (and so the manifest) version and amends it into the commit:
  `feat` → minor; `fix`, `perf`, `refactor`, `revert` → patch; `!` or a `BREAKING CHANGE:` footer → major.
  `chore`, `docs`, `style`, `test`, `build`, `ci` don't bump. Amending recomputes from the parent, so it never double-bumps. Skipped during rebase and cherry-pick.
