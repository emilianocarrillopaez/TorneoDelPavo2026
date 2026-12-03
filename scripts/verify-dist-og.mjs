import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { resolveFbAppId, resolveSiteUrl, validateFbAppId } from './site-config.mjs';

export const OG_IMAGE_REL_PATH = 'img/og-convocatoria-v4.jpg';
export const OLD_OG_IMAGE_REL_PATHS = [
  'img/cartel-2026-og.jpg',
  'img/og-convocatoria-v2.jpg',
  'img/og-convocatoria-v3.jpg',
];
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;
export const OG_IMAGE_MAX_BYTES = 300 * 1024; // 300 KiB (307,200 bytes)

/**
 * Extrae ancho, alto y tipo de cuadro SOF desde los bytes de un JPEG.
 * @param {Buffer} buf
 * @returns {{ width: number; height: number; marker: string; isProgressive: boolean } | null}
 */
export function parseJpegDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return null;
  // SOI = FF D8, seguido de marcador FF
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    return null;
  }

  let offset = 2;
  while (offset < buf.length) {
    // Saltar bytes de relleno 0xFF
    while (offset < buf.length && buf[offset] === 0xff) {
      offset++;
    }
    if (offset >= buf.length) break;

    const marker = buf[offset];
    offset++;

    // Marcadores sin payload: SOI (D8), EOI (D9), TEM (01), RST0-RST7 (D0-D7)
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) {
      // Fin de imagen o Start Of Scan (ya pasaron los encabezados SOF)
      break;
    }

    if (offset + 2 > buf.length) break;
    const segmentLength = buf.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buf.length) {
      break;
    }

    const isSofMarker =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSofMarker) {
      if (offset + 7 > buf.length) return null;
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      const isProgressive =
        marker === 0xc2 || marker === 0xc6 || marker === 0xca || marker === 0xce;
      const markerName = `SOF${marker - 0xc0}`;
      return { width, height, marker: markerName, isProgressive };
    }

    offset += segmentLength;
  }

  return null;
}

/**
 * Valida que la imagen OG exista, sea JPEG real (no WebP/PNG/SVG/GIF),
 * mida exactamente 1200x630 y pese 300 KB o menos.
 */
export function assertValidOgImage(
  imagePath,
  {
    maxBytes = OG_IMAGE_MAX_BYTES,
    expectedWidth = OG_IMAGE_WIDTH,
    expectedHeight = OG_IMAGE_HEIGHT,
  } = {}
) {
  if (!fs.existsSync(imagePath)) {
    throw new Error(
      `❌ Error de compilación: No se encontró la imagen obligatoria para compartir en "${imagePath}". Debe existir en public/${OG_IMAGE_REL_PATH} en formato JPEG (${expectedWidth}×${expectedHeight} px, máximo 300 KB).`
    );
  }

  const buf = fs.readFileSync(imagePath);
  if (buf.length === 0) {
    throw new Error(`❌ Error de compilación: La imagen "${imagePath}" está vacía.`);
  }

  const sizeKb = (buf.length / 1024).toFixed(2);
  if (buf.length > maxBytes) {
    throw new Error(
      `❌ Error de compilación: La imagen "${imagePath}" pesa ${sizeKb} KB (${buf.length} bytes) y supera el máximo permitido de 300 KB (${maxBytes} bytes).`
    );
  }

  const dims = parseJpegDimensions(buf);
  if (!dims) {
    throw new Error(
      `❌ Error de compilación: La imagen "${imagePath}" no es un archivo JPEG válido (no uses WebP, PNG, SVG ni GIF para la tarjeta al compartir).`
    );
  }

  if (dims.width !== expectedWidth || dims.height !== expectedHeight) {
    throw new Error(
      `❌ Error de compilación: La imagen "${imagePath}" mide ${dims.width}×${dims.height} px; debe medir exactamente ${expectedWidth}×${expectedHeight} px.`
    );
  }

  let progressiveWarning = null;
  if (dims.isProgressive) {
    progressiveWarning = `⚠️  Advertencia: La imagen "${imagePath}" es un JPEG progresivo (${dims.marker}). Se recomienda guardarla como JPEG baseline no progresivo (SOF0) para máxima compatibilidad con WhatsApp y otros rastreadores.`;
    console.warn(progressiveWarning);
  }

  return {
    bytes: buf.length,
    sizeKb: Number(sizeKb),
    width: dims.width,
    height: dims.height,
    marker: dims.marker,
    isProgressive: dims.isProgressive,
    progressiveWarning,
  };
}

/**
 * Extrae atributos name/property/content de las etiquetas <meta ...> en HTML.
 * @param {string} html
 * @returns {Array<{ property?: string; name?: string; content: string }>}
 */
export function extractMetaTags(html) {
  const tags = [];
  const metaRegex = /<meta\b([^>]*)>/gi;
  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs = match[1];
    const readAttr = (attrName) => {
      const attrRegex = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
      const m = attrRegex.exec(attrs);
      return m ? (m[1] ?? m[2] ?? '') : undefined;
    };
    const property = readAttr('property');
    const name = readAttr('name');
    const content = readAttr('content') ?? '';
    if (property || name) {
      tags.push({ property, name, content });
    }
  }
  return tags;
}

/**
 * Valida las etiquetas Open Graph, Twitter Card y JSON-LD dentro del HTML compilado.
 * @param {string} html
 * @param {string} expectedSiteUrl
 * @param {{ strict?: boolean; expectedFbAppId?: string }} [options]
 */
export function assertValidShareMetaInHtml(
  html,
  expectedSiteUrl,
  { strict = true, expectedFbAppId = undefined } = {}
) {
  if (!html || typeof html !== 'string') {
    throw new Error('❌ Error de compilación: El HTML compilado está vacío o es inválido.');
  }
  if (html.includes('%VITE_SITE_URL%')) {
    throw new Error(
      '❌ Error de compilación: dist/index.html todavía contiene el marcador sin resolver "%VITE_SITE_URL%".'
    );
  }

  const normalizedSiteUrl = String(expectedSiteUrl || '').trim().replace(/\/$/, '');
  const expectedImageUrl = `${normalizedSiteUrl}/${OG_IMAGE_REL_PATH}`;
  const metas = extractMetaTags(html);

  const byProperty = (prop) => metas.filter((m) => m.property === prop);
  const byName = (name) => metas.filter((m) => m.name === name);

  const requiredUniqueProperties = [
    'og:type',
    'og:site_name',
    'og:locale',
    'og:url',
    'og:title',
    'og:description',
    'og:image',
    'og:image:url',
    'og:image:secure_url',
    'og:image:type',
    'og:image:width',
    'og:image:height',
    'og:image:alt',
  ];
  for (const prop of requiredUniqueProperties) {
    const list = byProperty(prop);
    if (list.length !== 1) {
      throw new Error(
        `❌ Error de compilación: Se esperaba exactamente 1 etiqueta "${prop}" en dist/index.html y se encontraron ${list.length}.`
      );
    }
  }

  const requiredUniqueNames = [
    'twitter:card',
    'twitter:url',
    'twitter:title',
    'twitter:description',
    'twitter:image',
    'twitter:image:alt',
  ];
  for (const name of requiredUniqueNames) {
    const list = byName(name);
    if (list.length !== 1) {
      throw new Error(
        `❌ Error de compilación: Se esperaba exactamente 1 etiqueta "${name}" en dist/index.html y se encontraron ${list.length}.`
      );
    }
  }

  const ogImage = byProperty('og:image')[0].content;
  const ogImageUrl = byProperty('og:image:url')[0].content;
  const ogImageSecure = byProperty('og:image:secure_url')[0].content;
  const twitterImage = byName('twitter:image')[0].content;

  for (const [label, urlValue] of [
    ['og:image', ogImage],
    ['og:image:url', ogImageUrl],
    ['og:image:secure_url', ogImageSecure],
    ['twitter:image', twitterImage],
  ]) {
    if (strict && !urlValue.startsWith('https://')) {
      throw new Error(
        `❌ Error de compilación: La etiqueta "${label}" debe usar URL absoluta con https:// (actual: "${urlValue}").`
      );
    }
    if (
      strict &&
      /localhost|127\.0\.0\.1|pages\.dev|cartel-2026-og\.jpg|og-convocatoria-v2\.jpg|og-convocatoria-v3\.jpg/i.test(
        urlValue
      )
    ) {
      throw new Error(
        `❌ Error de compilación: La etiqueta "${label}" apunta a un dominio o imagen prohibida ("${urlValue}").`
      );
    }
    if (urlValue !== expectedImageUrl) {
      throw new Error(
        `❌ Error de compilación: "${label}" debe coincidir exactamente con "${expectedImageUrl}" (actual: "${urlValue}").`
      );
    }
  }

  if (byProperty('og:url')[0].content !== `${normalizedSiteUrl}/`) {
    throw new Error(
      `❌ Error de compilación: "og:url" debe ser "${normalizedSiteUrl}/" (actual: "${byProperty('og:url')[0].content}").`
    );
  }
  if (byName('twitter:url')[0].content !== `${normalizedSiteUrl}/`) {
    throw new Error(
      `❌ Error de compilación: "twitter:url" debe ser "${normalizedSiteUrl}/" (actual: "${byName('twitter:url')[0].content}").`
    );
  }
  for (const [label, val] of [
    ['og:title', byProperty('og:title')[0].content],
    ['og:description', byProperty('og:description')[0].content],
    ['twitter:title', byName('twitter:title')[0].content],
    ['twitter:description', byName('twitter:description')[0].content],
  ]) {
    if (!val.trim()) {
      throw new Error(`❌ Error de compilación: La etiqueta "${label}" no puede estar vacía.`);
    }
  }
  if (byProperty('og:image:type')[0].content !== 'image/jpeg') {
    throw new Error('❌ Error de compilación: "og:image:type" debe ser "image/jpeg".');
  }
  if (
    byProperty('og:image:width')[0].content !== String(OG_IMAGE_WIDTH) ||
    byProperty('og:image:height')[0].content !== String(OG_IMAGE_HEIGHT)
  ) {
    throw new Error(
      `❌ Error de compilación: "og:image:width" y "og:image:height" deben ser ${OG_IMAGE_WIDTH} y ${OG_IMAGE_HEIGHT}.`
    );
  }
  if (byName('twitter:card')[0].content !== 'summary_large_image') {
    throw new Error('❌ Error de compilación: "twitter:card" debe ser "summary_large_image".');
  }

  const fbAppIdTags = byProperty('fb:app_id');
  if (fbAppIdTags.length > 1) {
    throw new Error(
      `❌ Error de compilación: Se esperaba como máximo 1 etiqueta "fb:app_id" en dist/index.html y se encontraron ${fbAppIdTags.length}.`
    );
  }
  if (fbAppIdTags.length === 1) {
    const check = validateFbAppId(fbAppIdTags[0].content);
    if (!check.valid) {
      throw new Error(
        `❌ Error de compilación: La etiqueta "fb:app_id" en dist/index.html es inválida (${check.reason}).`
      );
    }
    if (expectedFbAppId && check.appId !== expectedFbAppId) {
      throw new Error(
        `❌ Error de compilación: "fb:app_id" debe coincidir con "${expectedFbAppId}" (actual: "${check.appId}").`
      );
    }
  } else if (expectedFbAppId) {
    throw new Error(
      `❌ Error de compilación: Se configuró fbAppId/VITE_FB_APP_ID ("${expectedFbAppId}") pero falta la etiqueta "fb:app_id" en dist/index.html.`
    );
  }

  // Validar JSON-LD SportsEvent
  const jsonLdMatch = html.match(
    /<script[^>]*id=["']sports-event-jsonld["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!jsonLdMatch) {
    throw new Error(
      '❌ Error de compilación: No se encontró el bloque JSON-LD "sports-event-jsonld" en dist/index.html.'
    );
  }
  let parsedLd;
  try {
    parsedLd = JSON.parse(jsonLdMatch[1]);
  } catch (err) {
    throw new Error(
      `❌ Error de compilación: El JSON-LD "sports-event-jsonld" no es JSON válido (${err instanceof Error ? err.message : String(err)}).`,
      { cause: err }
    );
  }
  const ldImages = Array.isArray(parsedLd.image) ? parsedLd.image : [parsedLd.image];
  if (
    !ldImages.includes(expectedImageUrl) ||
    ldImages.some((u) =>
      /cartel-2026-og\.jpg|og-convocatoria-v2\.jpg|og-convocatoria-v3\.jpg/i.test(String(u))
    )
  ) {
    throw new Error(
      `❌ Error de compilación: La propiedad "image" del JSON-LD SportsEvent debe apuntar a "${expectedImageUrl}" (actual: ${JSON.stringify(ldImages)}).`
    );
  }

  return { expectedImageUrl };
}

/**
 * Ejecuta la verificación completa sobre dist/.
 * @param {{ distDir?: string; expectedSiteUrl?: string; expectedFbAppId?: string; strict?: boolean }} [options]
 */
export function verifyBuiltShareArtifacts({
  distDir = path.resolve(process.cwd(), 'dist'),
  expectedSiteUrl = undefined,
  expectedFbAppId = resolveFbAppId(),
  strict = true,
} = {}) {
  const siteUrl = expectedSiteUrl || resolveSiteUrl({ strict });
  const distImagePath = path.join(distDir, OG_IMAGE_REL_PATH);

  const imageStats = assertValidOgImage(distImagePath);

  for (const oldRel of OLD_OG_IMAGE_REL_PATHS) {
    const oldImagePath = path.join(distDir, oldRel);
    if (fs.existsSync(oldImagePath)) {
      throw new Error(
        `❌ Error de compilación: Sigue existiendo la imagen obsoleta "${oldImagePath}" dentro de dist/. Elimínala de public/img/.`
      );
    }
  }

  const distHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(distHtmlPath)) {
    throw new Error(`❌ Error de compilación: No se encontró "${distHtmlPath}".`);
  }

  const html = fs.readFileSync(distHtmlPath, 'utf8');
  const { expectedImageUrl } = assertValidShareMetaInHtml(html, siteUrl, {
    strict,
    expectedFbAppId,
  });

  return { imageStats, expectedImageUrl, siteUrl, fbAppId: expectedFbAppId };
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  const allowLocalEmulators = process.env.VITE_USE_FIRESTORE_EMULATOR === 'true';
  const strict = !allowLocalEmulators;
  const { imageStats, expectedImageUrl } = verifyBuiltShareArtifacts({ strict });
  const encodingLabel = imageStats.isProgressive
    ? `progresivo (${imageStats.marker})`
    : `baseline (${imageStats.marker})`;
  console.log(
    `✅ Tarjeta OG verificada: ${expectedImageUrl} (${imageStats.width}×${imageStats.height} JPEG ${encodingLabel}, ${imageStats.sizeKb} KB)`
  );
}
