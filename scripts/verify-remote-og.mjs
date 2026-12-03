import { Buffer } from 'node:buffer';
import process from 'node:process';
import { resolveSiteUrl } from './site-config.mjs';
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_MAX_BYTES,
  OG_IMAGE_REL_PATH,
  OG_IMAGE_WIDTH,
  assertValidShareMetaInHtml,
  parseJpegDimensions,
} from './verify-dist-og.mjs';

const USER_AGENTS = [
  'facebookexternalhit/1.1',
  'WhatsApp/2.23.20.0',
  'Instagram',
];

function parseTargetUrlArg(argv) {
  const arg = argv.find((item) => item.startsWith('--url='));
  if (!arg) return undefined;
  return arg.slice('--url='.length).trim().replace(/\/$/, '');
}

async function verifyRemoteCrawlerHtml(siteUrl, userAgent) {
  const pageUrl = `${siteUrl}/`;
  const res = await fetch(pageUrl, {
    headers: {
      'User-Agent': userAgent,
      Accept: 'text/html,application/xhtml+xml',
    },
    redirect: 'follow',
  });

  if (res.status !== 200) {
    throw new Error(
      `❌ [${userAgent}] GET ${pageUrl} respondió HTTP ${res.status} (esperado 200).`
    );
  }

  const html = await res.text();
  const { expectedImageUrl } = assertValidShareMetaInHtml(html, siteUrl, { strict: true });
  console.log(`✅ [${userAgent}] HTML 200 OK · imagen detectada: ${expectedImageUrl}`);
  return expectedImageUrl;
}

async function verifyRemoteOgImage(imageUrl) {
  const res = await fetch(imageUrl, {
    headers: {
      'User-Agent': 'facebookexternalhit/1.1',
      Accept: 'image/jpeg,image/*',
    },
    redirect: 'follow',
  });

  if (res.status !== 200) {
    throw new Error(`❌ GET ${imageUrl} respondió HTTP ${res.status} (esperado 200).`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('image/jpeg')) {
    throw new Error(
      `❌ Content-Type inválido para ${imageUrl}: "${contentType}" (esperado image/jpeg).`
    );
  }

  const arrayBuffer = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);
  if (buf.length === 0 || buf.length > OG_IMAGE_MAX_BYTES) {
    throw new Error(
      `❌ Tamaño inválido para ${imageUrl}: ${buf.length} bytes (máximo ${OG_IMAGE_MAX_BYTES} bytes).`
    );
  }

  const dims = parseJpegDimensions(buf);
  if (!dims || dims.width !== OG_IMAGE_WIDTH || dims.height !== OG_IMAGE_HEIGHT) {
    throw new Error(
      `❌ Dimensiones inválidas para ${imageUrl}: ${dims ? `${dims.width}×${dims.height}` : 'no es JPEG'} (esperado ${OG_IMAGE_WIDTH}×${OG_IMAGE_HEIGHT}).`
    );
  }

  const sizeKb = (buf.length / 1024).toFixed(2);
  console.log(
    `✅ Imagen remota verificada: ${imageUrl} (${res.status}, ${contentType}, ${dims.width}×${dims.height} ${dims.marker}, ${sizeKb} KB)`
  );
}

async function main() {
  const siteUrl = parseTargetUrlArg(process.argv.slice(2)) || resolveSiteUrl({ strict: true });
  const expectedImageUrl = `${siteUrl}/${OG_IMAGE_REL_PATH}`;

  console.log(`🔍 Verificando metadatos remotos en ${siteUrl}/ ...`);
  for (const ua of USER_AGENTS) {
    const resolved = await verifyRemoteCrawlerHtml(siteUrl, ua);
    if (resolved !== expectedImageUrl) {
      throw new Error(`❌ [${ua}] URL inesperada: ${resolved} !== ${expectedImageUrl}`);
    }
  }

  await verifyRemoteOgImage(expectedImageUrl);
  console.log('🎉 Verificación remota de WhatsApp, Instagram y Facebook completada sin errores.');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
