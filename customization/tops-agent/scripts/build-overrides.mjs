#!/usr/bin/env node
/** Generate pinned, reviewable npm client overrides without changing their inputs. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const UPSTREAM_VERSION = '0.2.2-rc.1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICONS_PATH = path.join(ROOT, 'assets/icons.json');
const SCOPE = '@deepseek-ai';
const sha256 = value => createHash('sha256').update(value).digest('hex');
const pkgPath = name => `${SCOPE}/dsh-client-${name}`;
const clientPath = name => `${pkgPath(name)}/lib/client.js`;

/** Apply one audited occurrence count or stop before writing any output. */
function replaceExact(source, before, after, description, expected = 1) {
  const found = source.split(before).length - 1;
  if (found !== expected) {
    throw new Error(`${description}: expected ${expected} anchor occurrence(s), found ${found}`);
  }
  return { text: source.split(before).join(after), patch: { description, expectedCount: expected, actualCount: found } };
}

/** Keep a copy change inside one exact built-in language dictionary. */
function patchDictionary(source, locale, fields, description) {
  const startAnchor = `\t\tconst ${locale} = {\n`;
  const count = source.split(startAnchor).length - 1;
  if (count !== 1) throw new Error(`${description}: expected one ${locale} dictionary, found ${count}`);
  const start = source.indexOf(startAnchor);
  const end = source.indexOf('\n\t\t};', start + startAnchor.length);
  if (end < 0) throw new Error(`${description}: dictionary end anchor is missing`);
  const endOffset = end + '\n\t\t};'.length;
  let body = source.slice(start, endOffset);
  const patches = [];
  for (const [key, from, to] of fields) {
    const keyToken = key.includes('.') ? JSON.stringify(key) : key;
    const prefix = `\t\t\t${keyToken}: `;
    const result = replaceExact(body, prefix + JSON.stringify(from), prefix + JSON.stringify(to), `${description}: ${locale}.${key}`);
    body = result.text;
    patches.push(result.patch);
  }
  return { text: source.slice(0, start) + body + source.slice(endOffset), patches };
}

const LOCALE_PATCHES = {
  'ui-conversation': {
    zh: [
      ['hero.headline', '探索未至之境', '从想法到行动'],
      ['placeholder.hero', '描述你想要构建的内容, / 调用指令, @ 文件或对话', '描述你想完成的事，/ 选择指令，@ 引用文件或对话'],
      ['placeholder.default', '发消息或创建任务, / 调用指令, @ 文件或对话', '描述任务，或输入 / 选择指令、@ 引用文件或对话'],
    ],
    en: [
      ['hero.headline', 'Into the Unknown', 'From idea to action'],
      ['placeholder.hero', 'Describe what you want to build, / commands, @ files or sessions', 'Describe what you want to accomplish, / commands, @ files or conversations'],
      ['placeholder.default', 'Message or run a task, / commands, @ files or sessions', 'Describe a task, / commands, @ files or conversations'],
    ],
  },
  'ui-sidebar': {
    zh: [['session.new', '新会话', '新建对话'], ['session.new.label', '新建会话', '新建对话']],
    en: [['session.new', 'New Session', 'New conversation'], ['session.new.label', 'New session', 'New conversation']],
  },
  'ui-settings-models': {
    zh: [['nav', '模型', '模型服务'], ['title', '模型', '模型服务']],
    en: [['nav', 'Models', 'Model services'], ['title', 'Models', 'Model services']],
  },
  'ui-agent-preset': {
    zh: [['nav', 'Agent 预设', '工作模式']],
    en: [['nav', 'Agent presets', 'Work modes']],
  },
  'ui-plugin-manager': {
    zh: [['panel', '插件', '插件中心'], ['title', '插件', '插件中心'], ['crumbRoot', '插件', '插件中心']],
    en: [['panel', 'Plugins', 'Plugin center'], ['title', 'Plugins', 'Plugin center'], ['crumbRoot', 'Plugins', 'Plugin center']],
  },
  'ui-trajectory': {
    zh: [
      ['view.trajectory', '轨迹', '执行记录'], ['toolbar.aria', '轨迹工具栏', '执行记录工具栏'],
      ['toolbar.search', '搜索轨迹', '搜索执行记录'], ['history.loadingTrajectory', '正在加载轨迹…', '正在加载执行记录…'],
      ['timeline.aria', '轨迹时间线', '执行记录时间线'],
    ],
    en: [
      ['view.trajectory', 'Trajectory', 'Execution log'], ['toolbar.aria', 'Trajectory toolbar', 'Execution log toolbar'],
      ['toolbar.search', 'Search trajectory', 'Search execution log'], ['history.loadingTrajectory', 'Loading trajectory…', 'Loading execution log…'],
      ['timeline.aria', 'Trajectory timeline', 'Execution log timeline'],
    ],
  },
};

async function assertVersion(upstreamDir, packageRelative) {
  const value = JSON.parse(await readFile(path.join(upstreamDir, packageRelative, 'package.json'), 'utf8'));
  if (value.version !== UPSTREAM_VERSION) {
    throw new Error(`Unsupported upstream version for ${packageRelative}: ${value.version}; expected ${UPSTREAM_VERSION}`);
  }
}

/** Resolve actual glyphs from the installed static registry without executing its bootstrap. */
async function readRegistry(upstreamDir) {
  const root = `${SCOPE}/dsh-web-frontend`;
  await assertVersion(upstreamDir, root);
  const html = await readFile(path.join(upstreamDir, root, 'dist/index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="(\.\/assets\/index-[A-Za-z0-9_-]+\.js)"[^>]*><\/script>/gu)];
  if (scripts.length !== 1) throw new Error(`Expected one frontend registry bootstrap, found ${scripts.length}`);
  const relative = `${root}/dist/${scripts[0][1].slice(2)}`;
  const text = await readFile(path.join(upstreamDir, relative), 'utf8');
  const symbolFactories = [...text.matchAll(/return`dsw-icon-\$\{[\w$]+\}-\$\{[\w$]+\}`/gu)];
  if (symbolFactories.length !== 1) throw new Error('Static icon symbol-id factory anchor is missing or ambiguous');
  const glyphs = new Set([...text.matchAll(/"([a-z][a-z0-9-]+)":\{size:\d+/gu)].map(match => match[1]));
  if (glyphs.size < 50) throw new Error(`Static icon registry is unexpectedly small: ${glyphs.size} glyphs`);
  return { relative, sha256: sha256(text), glyphs };
}

function buildIconMap(assets, registry) {
  if (!assets._mapping || !assets._strokeWidths || typeof assets._license !== 'string') {
    throw new Error('Icon asset mapping, stroke widths, or license is missing');
  }
  const map = {};
  for (const [glyph, name] of Object.entries(assets._mapping)) {
    if (!registry.glyphs.has(glyph)) throw new Error(`Unknown upstream icon glyph: ${glyph}`);
    const svg = assets[name];
    if (typeof svg !== 'string' || !/<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u.test(svg)
      || !/<svg\b[^>]*viewBox="0 0 24 24"/u.test(svg) || /<(?:style|script)\b/iu.test(svg)
      || !svg.includes('currentColor')) throw new Error(`Invalid Lucide SVG asset: ${name}`);
    for (const [weight, width] of Object.entries(assets._strokeWidths)) {
      if (!['regular', 'medium'].includes(weight) || !Number.isFinite(width) || width <= 0) throw new Error(`Invalid icon weight: ${weight}`);
      const id = `dsw-icon-${glyph}-${weight}`;
      for (const match of svg.matchAll(/\bid="([^"]+)"/gu)) {
        if (!match[1].startsWith(`${id}-`)) throw new Error(`Icon ${name} has an unscoped element id: ${match[1]}`);
      }
      map[id] = replaceExact(svg, 'stroke-width="2"', `stroke-width="${width}"`, `Lucide ${name} ${weight} stroke`).text;
    }
  }
  if (Object.keys(map).length !== Object.keys(assets._mapping).length * 2) throw new Error('Each glyph requires both regular and medium artwork');
  return map;
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

/** Resolve existing ancestors so an output symlink cannot point back into the source. */
async function physicalPath(candidate) {
  const missing = [];
  let existing = path.resolve(candidate);
  while (true) {
    try {
      return path.join(await realpath(existing), ...missing.reverse());
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(existing);
      if (parent === existing) throw error;
      missing.push(path.basename(existing));
      existing = parent;
    }
  }
}

/**
 * Build controlled replacement files. All validation finishes before output writes.
 * @param {{upstreamDir:string,outDir:string}} options Node modules source and separate output folder.
 * @returns {Promise<object>} Deterministic manifest for this generated overlay.
 */
export async function buildOverrides({ upstreamDir, outDir }) {
  const sourceRoot = await realpath(upstreamDir);
  const outputRoot = await physicalPath(outDir);
  if (isWithin(sourceRoot, outputRoot)) throw new Error('Output directory must be outside the upstream node_modules tree');
  const assetsText = await readFile(ICONS_PATH, 'utf8');
  const assets = JSON.parse(assetsText);
  const packageNames = ['dsh', 'dsh-client-ui-layout', 'dsh-client-ui-theme', ...Object.keys(LOCALE_PATCHES).map(name => `dsh-client-${name}`)];
  for (const name of packageNames) await assertVersion(sourceRoot, `${SCOPE}/${name}`);
  const registry = await readRegistry(sourceRoot);
  const icons = buildIconMap(assets, registry);
  const generated = [];
  const add = async (relative, transform) => {
    const before = await readFile(path.join(sourceRoot, relative), 'utf8');
    const { text, patches } = transform(before);
    if (text === before) throw new Error(`Override produced no change: ${relative}`);
    generated.push({ relative, before, text, patches });
  };
  await add(clientPath('ui-layout'), before => {
    const result = replaceExact(before, 'const productTitle = "DeepSeek Harness";', 'const productTitle = "Tops Agent";', 'Product browser title');
    return { text: result.text, patches: [result.patch] };
  });
  for (const [name, locales] of Object.entries(LOCALE_PATCHES)) {
    await add(clientPath(name), before => {
      let text = before;
      const patches = [];
      for (const [locale, fields] of Object.entries(locales)) {
        const result = patchDictionary(text, locale, fields, `${name} product UI labels`);
        text = result.text;
        patches.push(...result.patches);
      }
      return { text, patches };
    });
  }
  await add(clientPath('ui-theme'), before => {
    replaceExact(before, 'function validateIcons({ id, icons }) {', 'function validateIcons({ id, icons }) {', 'Official icon validator');
    replaceExact(before, 'Object.hasOwn(_deepseek_ai_dsh_client_ui_primitives.ICON_SYMBOLS, name)', 'Object.hasOwn(_deepseek_ai_dsh_client_ui_primitives.ICON_SYMBOLS, name)', 'Official icon registry validation');
    const anchor = '\t\t\t\tthis.media = typeof matchMedia === "undefined" ? void 0 : matchMedia("(prefers-color-scheme: dark)");\n\t\t\t\tthis.snapshot = this.buildSnapshot();';
    const replacement = '\t\t\t\tthis.media = typeof matchMedia === "undefined" ? void 0 : matchMedia("(prefers-color-scheme: dark)");\n'
      + `\t\t\t\tconst topsAgentIcons = ${JSON.stringify(icons)};\n`
      + '\t\t\t\tthis.themes = this.themes.map(theme => Object.freeze({ ...theme, icons: validateIcons({ id: theme.id, icons: topsAgentIcons }) }));\n'
      + '\t\t\t\tthis.snapshot = this.buildSnapshot();';
    const result = replaceExact(before, anchor, replacement, 'Validated Tops operation icons on both built-in themes before the first snapshot');
    return { text: result.text, patches: [result.patch] };
  });
  await add(registry.relative, before => {
    if (sha256(before) !== registry.sha256) throw new Error('Static bootstrap changed while generating overrides');
    const wordmark = replaceExact(before,
      'this.wordmark=cr(ar.wordmark,"HARNESS")',
      'this.wordmark=cr(ar.wordmark,"Tops Agent")',
      'Cold-start product wordmark');
    const hint = replaceExact(wordmark.text,
      'this.hint=cr(ar.hint,"Loading plugins…")',
      'this.hint=cr(ar.hint,"正在加载插件…")',
      'Cold-start plugin loading hint');
    return { text: hint.text, patches: [wordmark.patch, hint.patch] };
  });
  const manifest = {
    schemaVersion: 1,
    product: 'Tops Agent',
    upstreamVersion: UPSTREAM_VERSION,
    inputs: {
      iconAssets: { path: 'assets/icons.json', sha256: sha256(assetsText), license: assets._license_url },
      iconRegistry: { path: registry.relative, sha256: registry.sha256 },
    },
    iconReplacement: { glyphCount: Object.keys(assets._mapping).length, symbolCount: Object.keys(icons).length, weights: assets._strokeWidths },
    overrides: generated.map(file => ({ path: file.relative, beforeSha256: sha256(file.before), afterSha256: sha256(file.text), patches: file.patches })),
  };
  for (const file of generated) {
    const destination = await physicalPath(path.dirname(path.join(outputRoot, file.relative)));
    if (isWithin(sourceRoot, destination)) throw new Error('Output package directory resolves inside the upstream tree');
  }
  for (const file of generated) {
    const destination = path.join(outputRoot, file.relative);
    await mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.tmp-${process.pid}`;
    await writeFile(temporary, file.text, { flag: 'wx' });
    await rename(temporary, destination);
  }
  await mkdir(outputRoot, { recursive: true });
  const temporaryManifest = path.join(outputRoot, `manifest.json.tmp-${process.pid}`);
  await writeFile(temporaryManifest, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  await rename(temporaryManifest, path.join(outputRoot, 'manifest.json'));
  return manifest;
}

function cliOptions(args) {
  const values = {};
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    if (!['--upstream-dir', '--out-dir'].includes(key) || !args[index + 1] || args[index + 1].startsWith('--') || values[key]) {
      throw new Error('Usage: build-overrides.mjs --upstream-dir <node_modules> --out-dir <release/overrides>');
    }
    values[key] = args[index + 1];
  }
  if (!values['--upstream-dir'] || !values['--out-dir']) throw new Error('Both --upstream-dir and --out-dir are required');
  return { upstreamDir: values['--upstream-dir'], outDir: values['--out-dir'] };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const manifest = await buildOverrides(cliOptions(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify({ upstreamVersion: manifest.upstreamVersion, overrideFiles: manifest.overrides.length, iconSymbols: manifest.iconReplacement.symbolCount })}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
