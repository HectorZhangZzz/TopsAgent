# Tops Agent UI

Presentation package for the tested DeepSeek Harness `0.2.2-rc.1` runtime. The client half supplies the A light / B dark presentation; the host half supplies document metadata and public brand assets. The existing Harness services continue to own authentication, model configuration, conversations and task execution.

The built-in Light, Dark and System preferences remain the theme controls. A uses the white / brand-blue palette; B uses the graphite / blue-gray palette. Model, provider, protocol and account names retain their actual identities. Presentation changes do not rename or replace the underlying model services.

## Host entry

Mount `lib/index.js` through the existing Loader, with this directory's `package.json` next to it. It requires the existing `webServer` service. The manifest declares the separate `./client` export so the built client-module registry can discover `lib/client.js`; a full Harness rebuild is unnecessary.

The host entry registers **10 exact public paths** under `/tops-agent/`: the original standalone mark, light/dark favicons, three PWA icons, an Apple touch icon, the web manifest, the Manrope font and its OFL license text. It does not mount a directory or accept a file path. Like the existing favicon assets, these brand files are public. Index, API, WebSocket and workspace access remain owned by their existing services.

The `webServer.tapIndex` transform supplies the initial `Tops Agent` title, application names, relative brand-resource links, cold-start artwork styling and one `viewport` declaration with `viewport-fit=cover`. Relative resource URLs and the manifest's `../` start URL retain the application mount when a prefix-stripping proxy is used; no launch token is saved in the manifest. The native theme presenter owns the live browser `theme-color` metadata and derives it from the computed body background.

Cold-start background colors and the Manrope wordmark font are available before the presentation plugin loads. Narrow-screen CSS adds safe-area insets and touch-friendly sizing while retaining Harness's existing drawer, focus, keyboard and panel behavior. Its version-specific CSS-module selectors must be reviewed when the upstream client changes.

The sidebar brand slots use content-driven height with a 32px minimum and a 1.5 wordmark line height. This replaces the upstream 24px slot height so the `g` descender remains visible at browser zoom and in the mobile drawer.

All registrations return effect-owned disposers. GET and HEAD responses support ETag revalidation; unsupported methods return 405. SVGs carry `script-src 'none'` and `nosniff` headers.

## Controlled compiled overrides

The current release generates **9 controlled replacement files** from pristine `0.2.2-rc.1` npm artifacts:

| Owner | Adaptation |
| --- | --- |
| `ui-layout` | Runtime browser title suffix |
| `ui-conversation`, `ui-sidebar`, `ui-settings-models`, `ui-agent-preset`, `ui-plugin-manager`, `ui-trajectory` | Scoped Chinese and English presentation dictionaries |
| `ui-theme` | Validated operation-icon artwork for both built-in themes before the first snapshot |
| Web frontend bootstrap | Cold-start `Tops Agent` wordmark and loading hint |

The bootstrap change preserves the spinner, loader lifecycle, plugin identifiers and failure reports. The dictionary changes stay within exact named locale entries; they do not perform a global brand-name replacement across model or account copy.

`scripts/build-overrides.mjs` checks the pinned package versions and audited anchor counts, writes to a separate output directory, and records each file's before/after SHA-256 in `manifest.json`. `scripts/apply-overrides.py` validates all generated checksums and installed files before applying changes. A target must match the recorded upstream hash or the already-installed output hash; unknown content is rejected. Originals are backed up, individual files are installed by atomic rename, and a handled installation exception restores files already changed.

An upstream upgrade requires a new pristine npm snapshot, review of theme/slot/icon interfaces, dictionaries, the boot page and mobile selectors, then regeneration and validation of the manifest. Preserve the version, occurrence-count and hash checks; do not reuse a release manifest for a different upstream build.

## Validation

```sh
node --test tests/host.test.mjs tests/client.test.mjs
TOPS_UPSTREAM_DIR=/path/to/pristine/node_modules node --test tests/overrides.test.mjs
```

The host tests cover document metadata with preserved boot state, finite resource routing, GET/HEAD/405/304 responses, SVG headers, a credential-free manifest and registration disposal. Client and override tests cover the brand plugin, palette contrast, version/anchor/hash checks and built-in theme preference behavior. The real-artifact override tests require `TOPS_UPSTREAM_DIR`; without it those cases skip. These checks do not replace built-runtime HTTP and browser checks of cold loading, Light/Dark/System, refresh persistence and narrow-screen input.

## Brand asset regeneration

The deployed host has no rendering dependency. To regenerate its PNGs in an isolated build-tool directory:

```sh
npm install --prefix /tmp/tops-agent-brand-render --no-audit --no-fund @resvg/resvg-js@2.6.2
node scripts/build-brand-assets.mjs /tmp/tops-agent-brand-render/package.json
```

The source is `assets/tops-mark.svg`, copied without geometry changes from the supplied [TOPS-VIS-SUMMARY reference](https://www.figma.com/design/kxTyMa09UH1h3rrZ1dxGir/TOPS-VIS-SUMMARY?node-id=1-222). That Figma file remains a read-only reference. The selected interface uses A blue `#3461B5` and B accent `#A8BDD9`; these are product theme colors, not a declaration of a company-wide final brand standard. Manrope is bundled for the product wordmark with `assets/Manrope-OFL.txt`; operation-icon source and full license text are retained in `assets/icons.json`. See `THIRD_PARTY_NOTICES.md` and `LICENSE`.
