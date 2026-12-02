/** Tops Agent document branding and a finite set of public brand assets. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** The existing Web service owns origin checks, index admission and API authentication. */
export const inject = ['webServer'];

const TITLE = 'Tops Agent';
const ASSETS = [
  ['tops-mark.svg', 'image/svg+xml'],
  ['manrope.ttf', 'font/ttf'],
  ['Manrope-OFL.txt', 'text/plain; charset=utf-8'],
  ['favicon.svg', 'image/svg+xml'],
  ['favicon-dark.svg', 'image/svg+xml'],
  ['icon-192.png', 'image/png'],
  ['icon-512.png', 'image/png'],
  ['icon-maskable-512.png', 'image/png'],
  ['apple-touch-icon.png', 'image/png'],
  ['manifest.webmanifest', 'application/manifest+json'],
];

/** Return one quoted HTML attribute from the application's own index markup. */
function attribute(tag, name) {
  return new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(tag)?.[2];
}

/** Replace product document metadata without modifying boot scripts or body content. */
function brandIndex(html) {
  const head = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(html);
  if (!head) throw new Error('tops-agent: the Web index is missing its head element');
  let content = head[1].replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '');
  content = content.replace(/<(?:link|meta)\b[^>]*>/gi, tag => {
    const rel = attribute(tag, 'rel')?.toLowerCase().split(/\s+/) ?? [];
    const name = attribute(tag, 'name')?.toLowerCase();
    if (rel.some(value => ['icon', 'shortcut', 'manifest', 'apple-touch-icon', 'mask-icon'].includes(value))) return '';
    if (['application-name', 'apple-mobile-web-app-title', 'theme-color', 'viewport'].includes(name)) return '';
    return tag;
  });
  content = content.replace(/<style data-tops-boot>[\s\S]*?<\/style>/gi, '');
  const metadata = [
    `<title>${TITLE}</title>`,
    `<meta name="application-name" content="${TITLE}">`,
    `<meta name="apple-mobile-web-app-title" content="${TITLE}">`,
    // ThemePresenter creates and updates the sole theme-color tag after hydration.
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    '<style data-tops-boot>@font-face{font-family:"Tops Manrope";src:url("tops-agent/manrope.ttf") format("truetype");font-weight:200 800;font-style:normal;font-display:swap}body{background:#FFFFFF}body[data-ds-dark-theme]{background:#14171C}[data-dsh-boot]>div>:first-child{display:flex;align-items:center;gap:10px;letter-spacing:0;font-family:"Tops Manrope",system-ui,sans-serif}[data-dsh-boot]>div>:first-child:before{content:"";width:28px;height:28px;background:url("tops-agent/favicon.svg") center/contain no-repeat}body[data-ds-dark-theme] [data-dsh-boot]>div>:first-child:before{background-image:url("tops-agent/favicon-dark.svg")}</style>',
    '<link rel="manifest" href="tops-agent/manifest.webmanifest">',
    '<link rel="icon" type="image/svg+xml" href="tops-agent/favicon.svg" media="(prefers-color-scheme: light)">',
    '<link rel="icon" type="image/svg+xml" href="tops-agent/favicon-dark.svg" media="(prefers-color-scheme: dark)">',
    '<link rel="apple-touch-icon" href="tops-agent/apple-touch-icon.png">',
  ].join('\n');
  const openingTag = /^<head\b[^>]*>/i.exec(head[0])[0];
  const brandedHead = `${openingTag}${content}\n${metadata}\n</head>`;
  return html.slice(0, head.index) + brandedHead + html.slice(head.index + head[0].length);
}

/** Register static product assets and an index transform; no session or settings writes. */
export function apply(ctx) {
  // Read only this fixed list. Request paths never become filesystem paths.
  const assets = ASSETS.map(([filename, type]) => {
    const bytes = readFileSync(new URL(`../assets/${filename}`, import.meta.url));
    return { filename, type, bytes, etag: `"${createHash('sha256').update(bytes).digest('hex')}"` };
  });
  for (const asset of assets) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: `/tops-agent/${asset.filename}`,
      resource: async request => {
        if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {
          status: 405, headers: { allow: 'GET, HEAD' },
        });
        const headers = {
          'content-type': asset.type,
          'cache-control': 'no-cache',
          etag: asset.etag,
          'x-content-type-options': 'nosniff',
        };
        if (asset.type === 'image/svg+xml') headers['content-security-policy'] = "script-src 'none'";
        if (request.headers.get('if-none-match') === asset.etag) return new Response(null, { status: 304, headers });
        return new Response(request.method === 'HEAD' ? null : asset.bytes, { status: 200, headers });
      },
    }), `tops-agent: ${asset.filename}`);
  }
  ctx.effect(() => ctx.webServer.tapIndex(brandIndex), 'tops-agent: document metadata');
}
