/** Verify the built overlay without opening a session or contacting a provider. */
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [baseline, overlay] = process.argv.slice(2).map(value => path.resolve(value));
const require = createRequire(path.join(baseline, '.tops-test.cjs'));
const upstream = name => import(pathToFileURL(require.resolve('@deepseek-ai/' + name)).href);
const { Context } = await upstream('cordis');
const { remoteMethods } = await upstream('dsh-typert-protocol');
const { validateTypertManifest } = await upstream('dsh-typert-loader');
const scratch = await mkdtemp(path.join(tmpdir(), 'tops-mode-'));
const scope = '@deepseek-ai/dsh-agent-preset-registry';
try {
  // Import the replacement in its real package context, including its nested Zod.
  const registryPath = path.join(scratch, 'registry');
  await mkdir(registryPath);
  await cp(path.join(overlay, scope, 'lib'), path.join(registryPath, 'lib'), {recursive:true});
  await cp(path.join(baseline, scope, 'package.json'), path.join(registryPath, 'package.json'));
  await symlink(path.join(baseline, scope, 'node_modules'), path.join(registryPath, 'node_modules'));
  await symlink(baseline, path.join(scratch, 'node_modules'));
  const { AgentPresetRegistry: Registry, agentPresetProjectionDefinition: projection } =
    await import(pathToFileURL(path.join(registryPath, 'lib/index.js')));
  const { TYPERT } = await import(pathToFileURL(path.join(registryPath, 'lib/typert.host.js')));
  validateTypertManifest(scope, TYPERT);
  assert.deepEqual(TYPERT.invocations.map(value => value.method), ['list']);
  assert.throws(() => Registry.Config({default: 'ptc'}));
  const context = new Context();
  try {
    const registry = new Registry(context, Registry.Config({default: 'standard'}));
    assert.deepEqual(remoteMethods(registry).map(marker => marker.exportName), ['list']);
    assert.equal(registry.defaultId, 'standard');
    assert.equal(projection.init({agentPreset:'standard'}), 'standard');
    assert.equal(projection.apply('standard', {type:'turn/start'}), 'standard');
    for (const id of ['ptc', 'minimal', 'cordis', 'third-party']) {
      await assert.rejects(registry.register({id, plugins:[]}), /supports only the standard preset/);
      await assert.rejects(registry.resolve(id), e => e.code === 'agent-preset/not-found');
    }
  } finally {
    await context.fiber.dispose();
  }
  const at = suffix => readFile(path.join(overlay, '@deepseek-ai', suffix), 'utf8');
  const conversation = await at('dsh-client-ui-conversation/lib/client.js');
  assert.doesNotMatch(conversation, /hero\.preview|previewBadge/);
  assert.match(conversation, /children: t\("hero\.headline"\)/);
  const models = await at('dsh-client-ui-settings-models/lib/client.js');
  assert.doesNotMatch(models, /welcome-notice|WelcomeNotice|welcomeBody|预览版说明/);
  assert.match(models, /\}, ModelsSection\)\)/);
  const standard = await at('dsh-web-app/presets/standard.patch.yml');
  assert.doesNotMatch(standard, /tool-plugin-(market|manager)|id: (delegation|tool-workflow|tool-subagent)/);
  assert.ok(standard.includes('You are Tops Agent, a coding and task assistant on the EA6530 development board, powered by the {{model}} model.'));
  for (const tool of ['tool-fs','tool-bash','tool-schedule','tool-web']) {
    assert.ok(standard.includes('id: ' + tool + '\n'));
  }
  console.log('Verified one preset, history projection, source and strict RPCs, preview removal, and standard tools.');
} finally {
  await rm(scratch, {recursive:true, force:true});
}
