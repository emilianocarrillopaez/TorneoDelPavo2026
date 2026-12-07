# Seguridad y Privacidad — Torneo del Pavo 2.0

Este documento describe el modelo de amenazas, las defensas aplicadas en Firestore Rules y Cloudflare Workers (Static Assets), y los riesgos residuales aceptados para la operación del torneo.

---

## 1. Activos Protegidos y Modelo de Amenazas

El sistema procesa información sensible de participantes (incluidos **menores de edad**):
- **Datos personales privados (`/participantes`):** nombre completo, fecha de nacimiento, correo electrónico, WhatsApp y nombre/autorización de madre, padre o tutor.
- **Comprobantes de pago (`/comprobantes`):** imágenes JPG/PNG/WEBP y PDFs almacenados como `data:` URLs verificadas en cliente y reglas.
- **Lista de espera (`/lista_espera`):** solicitudes de contacto cuando se llena el cupo.
- **Control administrativo (`/admins`, `/admins_by_email`):** privilegios otorgados únicamente por documentos Firestore (sin correos ni contraseñas en el código).

**Amenazas principales cubiertas:**
1. Lectura o enumeración pública de datos personales o comprobantes.
2. Falsificación de estatus `pagado`, cupo (`totalInscritos`), fechas límite o edad para categoría `Juvenil`.
3. Inyección de scripts (`XSS`), archivos HTML camuflados como recibos (`data:text/html`), o fórmulas ejecutables al exportar a Excel/CSV.
4. Robo o filtración accidental de credenciales administrativas o bancarias en el repositorio.

---

## 2. Qué Protege Cada Regla de Firestore (`firestore.rules`)

- **Denegación por defecto (`/{document=**}`):** cualquier ruta no declarada queda cerrada.
- **`/participantes/{id}`:**
  - Lectura (`get`, `list`), actualización y borrado exclusivos para `isAdmin()` (exige `email_verified == true` y documento activo en `/admins` o `/admins_by_email`).
  - Creación pública con **dos ramas excluyentes**:
    - *Transferencia (`metodoPago` ausente o `'transferencia'`):* registro abierto + `request.time <= fechaLimiteTimestamp`, `estatusPago == 'pendiente'`, `tieneRecibo == true`, liga 1:1 con comprobante nuevo (`!exists` / `existsAfter` + `reciboId`).
    - *Efectivo (`metodoPago == 'efectivo'`):* solo si `configuracion/general.permitirPagoEfectivo == true`; `estatusPago == 'pendiente'`, `tieneRecibo == false`, sin `reciboId` ni `reciboNombreArchivo`, y `efectivoRecibidoPor` opcional validado (1–80 caracteres alfabéticos).
  - En ambas ramas se exige documento coherente en `/participantes_publicos`, `website == ''` (honeypot), cero campos de auditoría admin (`pagadoPor`, `pagadoEn`, `constanciaEnviadaEn`, `constanciaEnviadaPor`, `historial`, `asistencia`, `eliminado`), consentimiento de aviso de privacidad, autorización de tutor para menores de 18 años (`fechaCorteMayoriaEdad`), coherencia de categoría `Juvenil` (`fechaCorteJuvenil`), validación Unicode de nombres (`\p{L}`) y campo opcional `academia` sanitizado (2–80 caracteres sin símbolos de inyección ni URLs).
- **`/participantes_publicos/{id}`:**
  - Lectura pública sanitizada sin correo, WhatsApp, fecha de nacimiento, tutor, recibo, método de pago ni `academia`.
  - Para menores de edad, las reglas prohíben publicar el campo `edad` (solo se permite `rangoEdad`).
  - Se contrastan con el documento privado `folio`, `categoria`, `estatusPago`, `fechaRegistro` y la primera palabra del nombre (`validatePublicRosterMatch`).
- **`/comprobantes/{id}`:** lectura y gestión solo para `isAdmin()`. Creación ligada 1:1 a participante nuevo (`!exists`) cuyo `metodoPago` no sea `'efectivo'`, peso `<= 950,000` bytes/caracteres y prefijo MIME base64 estricto (`jpg`, `png`, `webp`, `pdf`).
- **`/registro_llaves/{hashId}`:** sin lectura ni actualización (`allow get, list, update: if false`) para evitar enumeración de correos o teléfonos. Creación exige ID SHA-256 de 64 caracteres, registro abierto y participante nuevo en el mismo batch.
- **`/lista_espera/{esperaId}`:** lectura, edición y purga solo para `isAdmin()`. Creación pública exige ID determinista SHA-256 de 64 hexadecimales (derivado del correo normalizado), registro abierto, `habilitarListaEspera != false`, consentimiento de menor, coherencia de categoría y `academia` opcional validada.
- **`/configuracion/general` y `/patrocinadores`:** lectura pública, escritura exclusiva de `isAdmin()`, validando URLs seguras (`https://` o `#`), límites de longitud (`conceptoTransferencia <= 60`, `indicacionesEfectivo <= 500`, `indicacionesPago <= 1000`) e interruptores booleanos (`mostrarContadorPublico`, `permitirPagoEfectivo`).

---

## 2B. Generación local de Constancias PDF en el navegador

- **Cero almacenamiento de PDFs o envío de PII por red:** las constancias `constancia-<FOLIO>.pdf` se generan únicamente en la memoria del navegador con `jspdf` (importado bajo demanda, solo texto y formas geométricas, sin HTML externo ni llamadas a servidores de terceros).
- **Auditoría restringida:** los campos opcionales `constanciaEnviadaEn` y `constanciaEnviadaPor` están incluidos en `hasNoAdminAuditFields(data)`, por lo que el público jamás puede escribirlos al registrarse.
- **Sin re-descarga anónima sin sesión:** el jugador descarga o comparte su constancia inmediatamente al concluir el registro con los datos recién capturados; no existe consulta pública de PDFs por folio (evita exposición de datos personales).
- **Gestión segura de memoria y consola:** los `URL.createObjectURL` se revocan tras disparar la descarga, la CSP vigente no se afloja y los textos de usuario pasan por sanitización previa para que símbolos extraños no rompan el documento.

---

## 3. Qué Protege Cada Cabecera HTTP (`scripts/security-headers.mjs` → `public/_headers`)

Todas las cabeceras de producción y vista previa local provienen de un solo archivo (`scripts/security-headers.mjs`):

- **`Content-Security-Policy`:**
  - `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.
  - `script-src` sin `'unsafe-inline'` ni `'unsafe-eval'`; restringido a `'self'`, Google Sign-In (`apis.google.com`) y reCAPTCHA Enterprise (`www.google.com/recaptcha/`, `www.gstatic.com/recaptcha/`).
  - `frame-src` permite `blob:` (visor aislado de PDFs en `<iframe sandbox="">`), Google Auth y reCAPTCHA.
  - `upgrade-insecure-requests` activo en producción HTTPS (Cloudflare Workers).
- **`Cross-Origin-Opener-Policy`:** **no se configura `same-origin`** de forma intencional para no romper la ventana emergente de Google Sign-In.
- **`X-Frame-Options: DENY`**: bloquea *clickjacking* en navegadores antiguos.
- **`X-Content-Type-Options: nosniff`**: evita interpretación errónea de MIME types.
- **`Referrer-Policy: strict-origin-when-cross-origin`** y **`Permissions-Policy`** (cámara, micrófono, geolocalización, pagos y USB deshabilitados).
- **`Strict-Transport-Security: max-age=31536000; includeSubDomains`** en Cloudflare Workers.
- **`X-Robots-Tag: noindex, nofollow`** en `/admin`, `/admin/*`, `/participantes` y `/participantes/*` (y exclusión de `/participantes` de `sitemap.xml` y `robots.txt`) para evitar que los buscadores indexen el padrón público con nombres abreviados (incluidos menores de edad); si el comité decide revertirlo, el procedimiento está en [`docs/GUIA-ADMIN.md`](docs/GUIA-ADMIN.md).

---

## 4. Riesgos Residuales Aceptados

| Riesgo residual | Razón técnica | Mitigación activa |
|---|---|---|
| **Llaves `/registro_llaves` no verificables por hash en servidor** | Firestore Rules no dispone de función nativa `sha256()` para comparar el ID de 64 hex con `correo`/`whatsapp`. | `R3` obliga a crear un participante nuevo en el mismo batch con registro abierto; el panel admin detecta posibles duplicados (`findPossibleDuplicates`) y permite liberar llaves. |
| **Spam o relleno de `/lista_espera`** | Las reglas tampoco pueden contar documentos globales ni validar criptográficamente el hash del correo en el servidor. | ID determinista evita repetición del mismo correo desde el cliente legítimo; App Check (reCAPTCHA Enterprise) mitiga bots; botón admin **«Vaciar convertidos / antiguos»** permite limpieza rápida. |
| **Riesgo de abuso/ocupación de cupo en registros en efectivo** | Registrarse en efectivo no requiere subir comprobante ni pago inmediato, por lo que un usuario malintencionado podría apartar varios lugares hasta agotar el cupo. | Interruptor `permitirPagoEfectivo` apagado por defecto; estatus nace siempre como `pendiente`; WhatsApp obligatorio de 10 dígitos para verificar identidad; App Check (reCAPTCHA Enterprise) cuando se active; filtro **«Efectivo pendiente»** + borrado en lote en admin. **Decisión pendiente del organizador:** definir si los registros en efectivo pendientes cuentan para el cupo y en cuántos días se liberan si no liquidan. |
| **Limitación del contador público oculto (`mostrarContadorPublico: false`)** | Ocultar los contadores numéricos en `Navbar`, `Hero`, `InfoSection`, `ParticipantsPage` y `RegistrationForm` únicamente oculta cifras en la interfaz. | Mientras `/participantes_publicos` permanezca con lectura pública, cualquier visitante puede contar manualmente los nombres listados. **Decisión pendiente del organizador:** resolver si el padrón seguirá siendo público o se restringirá. |
| **Datos bancarios públicos por diseño** | Para recibir transferencias, CLABE, banco, titular y WhatsApp deben mostrarse al público tras configurarlos. | Mientras sigan valores de ejemplo (`000000000000000000`), el formulario se bloquea automáticamente (`paymentConfig.ts`). Ningún dato bancario real vive en el repositorio. |
| **Límites de cuota gratuita (Spark)** | Sin tarjeta ni plan Blaze, superar 50,000 lecturas o 20,000 escrituras diarias devolverá `resource-exhausted` (sin cobros sorpresa). | Listener del padrón pausado en segundo plano, caché breve de 60 s, consulta acotada a 500 registros y plan de contingencia en `docs/PLAN-DE-CAPACIDAD.md`. |

---

## 5. Reporte de Incidentes y Cierre Post-Torneo

- Si detectas una vulnerabilidad, filtración o comportamiento anómalo, sigue de inmediato [`docs/RUNBOOK-INCIDENTES.md`](docs/RUNBOOK-INCIDENTES.md) (cerrar inscripciones desde `/admin` → *Convocatoria*, revisar accesos y contactar al responsable técnico del club).
- **Cierre obligatorio post-evento:** dentro del plazo indicado en el Aviso de Privacidad tras el **19 de diciembre de 2026**, descarga el respaldo interno seguro, ejecuta **«Purgar comprobantes»** y después **«Anonimizar post-torneo»** en el panel admin.
