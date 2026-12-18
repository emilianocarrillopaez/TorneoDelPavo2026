# Guía Rápida del Organizador (Panel Admin) — Torneo del Pavo 2.0

Esta guía explica paso a paso cómo operar el torneo desde el panel de administración sin necesidad de conocimientos técnicos.

---

## 1. Cómo entrar y salir del panel

1. Abre la página del torneo y entra a **`/admin`** (`https://torneodelpavo2026.clubdongonzalo.workers.dev/admin`), o haz clic en el botón **Admin** en la parte inferior de la página.
2. Presiona **Iniciar sesión con Google** y elige la cuenta Gmail autorizada del comité.
   - *Nota:* si usas un correo que no ha sido autorizado, verás un aviso indicando que no tiene permisos.
3. Por seguridad, si dejas el panel abierto sin actividad durante **30 minutos**, la sesión se cierra automáticamente.
4. Al terminar de trabajar en una computadora compartida, presiona el botón rojo **Salir** en la esquina superior derecha.

---

## 2. Cómo revisar comprobantes y aprobar pagos

1. Entra a la pestaña **Inscritos y Recibos** (subvista **Activos**).
2. En la columna **Recibo (Solo Admin)** verás el botón azul **Ver Foto** junto a cada participante que subió su comprobante (imagen o PDF).
3. Haz clic en **Ver Foto**. Dentro del visor puedes:
   - Hacer zoom o **Rotar** si la foto salió volteada.
   - Presionar **Descargar** para guardar el archivo en tu computadora.
   - Presionar **Copiar Link Admin** si deseas compartir la referencia interna con otro miembro del comité autorizado.
   - Presionar **Reemplazar** si el jugador te envió un comprobante más claro por WhatsApp.
4. Si el pago es válido:
   - Presiona el botón amarillo **Aprobar y siguiente**: marcará al jugador como **Pagado** y abrirá automáticamente el siguiente comprobante pendiente.
   - También puedes usar el botón **Marcar Pagado** (o revertirlo a *Pendiente* si hubo un error).
5. **Aprobación en lote:** si revisaste varios pagos juntos, marca sus casillas a la izquierda de la tabla y presiona **Marcar pagados (lote)** en la barra amarilla superior.

---

## 3. Cómo dar de alta o editar un participante manualmente

- **Registrar manualmente (ej. pago en efectivo en mesa o conversión de lista de espera):**
  1. Presiona el botón amarillo **Nuevo** en la barra superior de **Inscritos y Recibos** (o el botón **Convertir** dentro de *Lista de espera*).
  2. Llena los datos del jugador (incluida opcionalmente su **Academia o club**), elige la **Forma de pago** (**Transferencia** o **Efectivo**), estatus de pago y adjunta recibo si aplica.
  3. Presiona guardar. Si registras a un menor de edad, el sistema te pedirá confirmar el permiso del padre o tutor.
- **Activar y confirmar pagos en efectivo (público):**
  1. Por defecto, el pago en efectivo está **apagado** en el formulario público. Para habilitarlo, entra a **Convocatoria**, activa **Pago en efectivo: Activado**, revisa las **Indicaciones para pago en efectivo** (dónde, a quién y hasta cuándo) y guarda.
  2. Todos los registros públicos en efectivo nacen siempre como **Pendiente** y muestran la etiqueta **Efectivo** en la tabla.
  3. Usa el filtro **Efectivo pendiente** en **Inscritos y Recibos** para revisar quién falta de liquidar.
  4. Una vez recibido el dinero, presiona **Confirmar pago en efectivo** directamente en la fila del participante (quedará registrado tu nombre y hora de confirmación).
- **Corregir datos de un inscrito:**
  1. En la fila del jugador, haz clic en el icono de lápiz (**Editar**) a la derecha.
  2. Corrige el nombre, **Academia o club**, forma de pago, categoría, teléfono o estatus y guarda.
  3. Si necesitas revisar qué cambios se hicieron y quién aprobó un pago o marcó una constancia como enviada, presiona el icono de reloj (**Historial**).

---

## 3B. Constancias de registro en PDF (individual y en lote)

> **Aclaración técnica importante:** una página web gratuita **no puede enviar mensajes de WhatsApp por sí sola** (eso exige la API oficial de WhatsApp Business y un servidor con costo y verificación). La solución es **semiautomática**: la constancia PDF se genera localmente en el navegador y se comparte con un toque hacia WhatsApp.

- **Constancia individual:**
  1. En la columna **Acciones** de **Inscritos y Recibos**, haz clic en el botón **Constancia** del participante.
  2. Verás su estado actual (*Pago en revisión (transferencia)*, *Pago en efectivo pendiente de confirmar* o *Pago confirmado*).
  3. Usa **Descargar PDF** (`constancia-<FOLIO>.pdf`), **Compartir archivo** (desde celular o navegador compatible) o **Enviar por WhatsApp** (abre `wa.me` al número del jugador con mensaje prellenado; solo toca enviar y adjunta el PDF).
  4. Presiona **Marcar constancia como enviada** para guardar fecha y responsable en la bitácora del participante.
- **Constancias en lote (PDF múltiple):**
  1. Selecciona varios jugadores con las casillas de la izquierda (o usa los filtros visibles).
  2. Presiona **Constancias (PDF múltiple)** en la barra superior o de selección.
  3. El sistema genera un solo archivo PDF con una página por persona, mostrando el progreso (*«Procesados X de Y»*) sin congelar la pantalla.

---

## 4. Cómo agregar o quitar administradores (árbitros y tesoreros)

1. Ve a la pestaña **Accesos Admin**.
2. En **Autorizar Nuevo Administrador (Acceso con Google)** escribe:
   - **Correo de Google** exacto de la persona.
   - **Nombre completo**.
   - **Rol** (ejemplo: *Árbitro*, *Tesorero*, *Registro*).
3. Presiona **Autorizar Administrador**. Esa persona podrá entrar de inmediato a `/admin` con su propia cuenta de Google.
4. Para quitarle acceso a alguien cuando termine su función, haz clic en el bote de basura rojo (**Revocar acceso**) junto a su correo y confirma. *(El sistema impide eliminar al último administrador activo para que no pierdas el acceso).*

---

## 5. Cómo manejar la Lista de espera

Cuando se alcanza el cupo máximo (100 lugares por defecto), el formulario público registra a los interesados en **Lista de espera**:

1. En **Inscritos y Recibos**, entra a la subvista **Lista de espera**.
2. Si se libera un lugar (por baja o cancelación), presiona el número de **WhatsApp** del primer interesado para abrir un mensaje listo con su folio.
3. Cambia su columna **Estatus** de *En espera* a **Contactado**, o presiona el botón amarillo **Convertir** para darlo de alta como participante (se copiarán automáticamente sus datos, incluida su academia si la capturó, y la entrada quedará marcada como **Convertido**).
4. Para mantener limpia la lista después de varios días o al cerrar el evento, presiona **Vaciar convertidos / antiguos** para borrar las entradas ya atendidas o de más de 14 días.

---

## 6. Posibles duplicados y «Liberar correo/WhatsApp»

El sistema bloquea automáticamente inscripciones repetidas con el mismo correo o teléfono. Sin embargo, si alguien se registró dos veces con ligeras variaciones o si un jugador borrado necesita volver a inscribirse:

- **Detectar duplicados:** si aparece la etiqueta roja **Posibles duplicados**, presiona el botón **Posibles duplicados** en los filtros para revisar solo esos casos y enviar el repetido a la papelera.
- **Liberar correo/WhatsApp:** si borraste a alguien por error o desea volver a usar su propio correo/WhatsApp en el formulario público:
  1. Presiona **Liberar correo/WhatsApp** en la barra **Operación, privacidad y respaldo**.
  2. Escribe exactamente el correo electrónico o el número de WhatsApp de 10 dígitos y confirma. Eso desbloquea esos datos para una nueva inscripción.

---

## 7. Cómo exportar listas (PDF, Excel, CSV y sistema Suizo)

En la barra superior de **Inscritos y Recibos**, usa los filtros (categoría, pago —incluido **Efectivo pendiente**—, **academia/club**, recibo o búsqueda sin distinción de acentos ni mayúsculas) si deseas exportar solo un subgrupo, o marca casillas específicas. Luego presiona:

- **PDF:** genera un reporte listo para imprimir o compartir en WhatsApp con el comité (incluye academia y forma de pago).
- **Excel:** descarga el libro `.xlsx` con hojas separadas de participantes, estadísticas y recaudación (incluye academia y forma de pago).
- **CSV:** tabla plana compatible con cualquier hoja de cálculo.
- **Suizo:** descarga un archivo limpio con nombre, club/academia, categoría y estatus listo para importar en programas de emparejamiento (como Swiss-Manager o Vega).

---

## 8. Check-in el día del torneo (desde celular o tablet)

1. Abre `/admin` en una tablet o celular en la mesa de registro del club.
2. Usa el buscador superior para escribir el apellido o folio del jugador que llega.
3. En la columna **Check-in**, toca la pastilla gris **Pendiente**: cambiará de inmediato a azul **Presente** con la hora exacta de llegada.
4. Si tocaste por error al jugador equivocado, vuelve a tocar **Presente** para regresarlo a *Pendiente*.

---

## 9. Papelera, Respaldo JSON, Purga y Anonimización

### Papelera (borrar y recuperar)
- Para dar de baja a alguien sin perder su historial de inmediato, presiona el icono rojo **Mover a papelera**. Si estaba en el padrón público, saldrá de la vista pública al instante.
- En la subvista **Papelera** puedes presionar **Restaurar** si fue un error, o **Eliminar definitivo** para borrarlo por completo junto con su comprobante.

### Respaldo, Purga y Anonimización (en «Operación, privacidad y respaldo»)
1. **Sincronizar padrón:** úsalo solo si notas un aviso de desfase entre el total interno y el padrón público.
2. **Respaldo JSON:** descarga un archivo completo de respaldo en tu computadora. Hazlo **antes** del torneo y **antes** de purgar o anonimizar.
3. **Purgar comprobantes:** elimina definitivamente las fotos y PDFs de pago almacenados en `/comprobantes` conservando los nombres y folios de los jugadores.
4. **Anonimizar post-torneo:** reemplaza correos, teléfonos y fechas de nacimiento por datos anónimos en el padrón interno y cierra la recolección, manteniendo únicamente estadísticas y resultados históricos conforme al Aviso de Privacidad.

---

## 10. Convocatoria y Patrocinadores

- **Pestaña Convocatoria:** actualiza sede, costo, cupo, datos bancarios, **Concepto de transferencia (leyenda pública)** (máx. 500 caracteres), **Indicaciones generales de pago**, fecha límite o los textos de premiación y reglamento.
  - **Contador público visible/oculto:** usa el botón **Contador público: Visible / Oculto** en la parte superior para mostrar u ocultar cifras numéricas de inscritos, lugares disponibles y barra de porcentaje en la vista pública. *(Nota: ocultar el número solo lo oculta en la interfaz; si el padrón sigue siendo público, cualquiera puede contar nombres manualmente. Las vistas de administración siempre muestran los números completos).*
  - **Pago en efectivo:** usa el interruptor **Pago en efectivo: Activado / Apagado** en la tarjeta correspondiente y edita las **Indicaciones para pago en efectivo** (máx. 500 caracteres).
  - Puedes usar los interruptores superiores (**Inscripciones Abiertas / Cerradas** y **Lista de espera activa / desactivada**) para abrir o pausar el formulario al instante.
  - El botón **Restaurar valores por defecto** recupera los textos base y los patrocinadores originales **sin borrar** tus datos bancarios reales, tu WhatsApp ni tus ajustes actuales de contador/efectivo/concepto.
  - Presiona siempre **Guardar Cambios de Convocatoria** al terminar.
- **Pestaña Patrocinadores:** usa **Agregar Patrocinador** para subir un logotipo nuevo (`JPG`, `PNG` o `WEBP`), cambiar el orden en el carrusel o usar el icono del ojo para ocultar temporalmente a un patrocinador sin eliminarlo.

---

## 11. Privacidad del padrón público (`/participantes`) en Google y cómo revertirla

Por diseño de privacidad, aunque cualquier visitante con el enlace puede consultar el padrón desde la página principal (`/participantes`), esta ruta **no aparece en resultados de Google ni otros buscadores**:
- Incluye la cabecera HTTP `X-Robots-Tag: noindex, nofollow`.
- No se lista en `sitemap.xml` ni se bloquea en `robots.txt` (para permitir que los buscadores lean el `noindex`).

**Por qué se hizo así:** aunque los nombres están abreviados (`Apellido P. I.`), el listado incluye a **menores de edad**, por lo que evitar su indexación permanente en buscadores reduce exposición innecesaria fuera del torneo.

**Cómo revertirlo si el comité decide permitir indexación en Google:**
1. En `scripts/security-headers.mjs`, elimina los bloques `/participantes` y `/participantes/*` con `X-Robots-Tag: noindex, nofollow`.
2. En `scripts/generate-seo-files.mjs`, vuelve a incluir `Allow: /participantes` en `robots.txt` y la entrada `<url>` de `/participantes` en `sitemap.xml`.
3. Ejecuta `bun run build` y sube el cambio a la rama `main` para redesplegar en Cloudflare Workers.

---

## 12. Horarios, edades máximas, tabla de premios y revisión de categorías

Desde la actualización de la convocatoria (**Torneo del Pavo 2026**):

- **Horarios (entrada e inicio):** en **Convocatoria**, ajusta **Hora de entrada** y **Inicio 1.ª ronda**. Si ambos coinciden (por ejemplo, `16:00`), la página muestra una sola línea (*«Hora de entrada e inicio: 4:00 p.m.»*). Si difieren, muestra ambas líneas por separado. La cuenta regresiva toma la hora de entrada.
- **Categorías y edades máximas:** edita **Edad máx. Infantil** (`3–17`, por defecto `12`) y **Edad máx. Juvenil** (`4–18`, por defecto `18`, siempre mayor que Infantil). Al guardar, el sistema recalcula automáticamente las fechas de corte para la fecha del torneo. Los jugadores con Elo FIDE deben registrarse en **Libre** sin importar su edad, y los menores de 18 años requieren nombre y autorización de tutor en las tres categorías.
- **Tabla de premiación estructurada:** edita los montos y el tipo (**`efectivo`** o **`en premios`**) de cada lugar en **Infantil**, **Juvenil** y **Libre**. El total general (por defecto **`$12,000`**: `$2,500 en efectivo` + `$9,500 en premios`) y los subtotales se calculan automáticamente; si falta algún monto, el total se oculta hasta completarlo. El campo de texto antiguo de premiación quedó oculto para evitar discrepancias.
- **Botón «Aplicar nueva convocatoria»:** dentro de **Convocatoria**, muestra una comparativa entre lo guardado actualmente en Firestore y los valores oficiales nuevos (horario `4:00 p.m.`, edades `12`/`18`, fechas de corte y premios por `$12,000`). Al confirmar, actualiza solo esos campos **sin tocar** CLABE, banco, titular, WhatsApp, cupo ni interruptores de pago o contador. Es seguro presionarlo solo una vez tras publicar la actualización.
- **Pestaña «Revisar categorías» (en *Inscritos y Recibos*):** lista únicamente a los inscritos activos en **Infantil** o **Juvenil** cuya edad ya no coincide con los límites vigentes (la categoría **Libre** admite cualquier edad y nunca se marca). Ningún registro se cambia solo: presiona **Cambiar a Infantil / Juvenil / Libre** en cada caso que desees reclasificar manualmente (se actualizan tanto el padrón privado como el público y queda huella en el historial).


