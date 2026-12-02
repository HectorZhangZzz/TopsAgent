/** Regenerate brand images from the unchanged TOPS reference geometry. */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

// Optional argument is the package.json of an isolated build-tool installation.
const require = createRequire(process.argv[2] ?? import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const directory = new URL('../assets/', import.meta.url);
const mark = readFileSync(new URL('tops-mark.svg', directory), 'utf8');
for (const [filename, color] of [['favicon.svg', '#3461B5'], ['favicon-dark.svg', '#A8BDD9']]) {
  writeFileSync(new URL(filename, directory), mark.replaceAll('fill="white"', `fill="${color}"`));
}
const inner = mark.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
for (const [filename, size, background, foreground] of [
  ['icon-192.png', 192, '#FFFFFF', '#3461B5'],
  ['icon-512.png', 512, '#FFFFFF', '#3461B5'],
  ['icon-maskable-512.png', 512, '#3461B5', '#FFFFFF'],
  ['apple-touch-icon.png', 180, '#FFFFFF', '#3461B5'],
]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512"><rect width="512" height="512" fill="${background}"/><g transform="translate(96 103) scale(7.2727272727)">${inner.replaceAll('fill="white"', `fill="${foreground}"`)}</g></svg>`;
  writeFileSync(new URL(filename, directory), new Resvg(svg).render().asPng());
}
