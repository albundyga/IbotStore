# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Flujo de trabajo en este repositorio

- El frontend es estático y se sirve con `python -m http.server 8000` desde la raíz.
- La configuración local de Supabase se creó con `npx supabase@latest init` y se enlazó al proyecto remoto con `npx supabase@latest link --project-ref nqjjnirfgnjrvrkswwqh`.
- `supabase/schemas/` se generó con `npx supabase@latest db pull --remote --yes --declarative` (no requiere Docker).
- Las Edge Functions se descargaron con `npx supabase@latest functions download --use-api`.
- **Importante:** la salida cruda de `db pull --declarative` puede incluir secretos reales (por ejemplo, un JWT de servicio dentro de un cron job o valores por defecto de configuración). Revisar y redactar esos valores antes de hacer `commit`/`push`.
- Los cambios de esquema y el despliegue de Edge Functions requieren credenciales de Supabase y, para algunas operaciones (`db push`/`db diff` con Docker), Docker Desktop.

## Endurecimiento de seguridad (2027-01-02)

- El parche [patches/20270102_security_hardening.sql](patches/20270102_security_hardening.sql) se aplicó a producción con:

  ```powershell
  npx supabase@latest db query --remote --yes --file supabase/patches/20270102_security_hardening.sql
  ```

  No requiere Docker. Después se regeneró el esquema declarativo con `npx supabase@latest db pull --remote --yes --declarative`.
- Cambios aplicados: `whatsapp_logs`, `whatsapp_sesiones` y `whatsapp_config` quedaron accesibles solo para `service_role`/`postgres`; se eliminó el INSERT anónimo directo a `clientes`; se añadieron policies de administrador para `ventas`, `cuotas`, `productos` y `grupos`; y Storage quedó con subida pública solo de cédulas y lectura/borrado/contratos solo para el administrador.
- Las funciones internas perdieron el `EXECUTE` de `PUBLIC` y `generar_cuotas_grupo` quedó restringida al administrador (con comprobación del JWT dentro de la función).
- La lectura pública de `whatsapp_config_public` sigue funcionando porque la vista es propiedad de `postgres` y solo expone campos no sensibles.
- **Despliegue de Edge Functions:** usar `--use-api` porque en este entorno no hay Docker. Respetar el `verify_jwt` de cada función: `whatsapp-webhook` y `evolution-proxy` están en `false`; `recordatorios-cuotas-diarios` está en `true`. Para redesplegar el webhook: `npx supabase@latest functions deploy whatsapp-webhook --use-api --no-verify-jwt --yes`.
- **Producción (Dashnex):** el sitio publicado en `https://ibotstore.san.co.ve` estaba desactualizado y todavía intentaba insertar directamente en `clientes`/`ventas` y consultar `cuotas` desde el portal. Con este endurecimiento, esas rutas antiguas quedan bloqueadas; hay que desplegar el frontend actual del repo, que usa la Edge Function de inscripción y las RPC `SECURITY DEFINER`, para completar la migración.

## Inscripción pública con notificaciones en servidor (2027-01-03)

- La Edge Function `registrar-inscripcion` es el único punto público de inscripción. Su directorio es `supabase/functions/registrar-inscripcion/`.
- El navegador del preinscrito sube la foto de cédula al bucket `cedulas` y luego invoca la función con la `anon key`; no necesita sesión de usuario. La función se desplegó con `--no-verify-jwt` porque es un endpoint público y se protege con validación, CORS y límite de peticiones en memoria por IP/teléfono.
- La función valida los datos, consulta el producto con `service_role`, fija el plan de **10 cuotas mensuales** y la fecha de inicio en hora de Venezuela, y ejecuta la RPC `registrar_solicitud_inscripcion` con `service_role`. El navegador ya no envía precio, cuota, frecuencia, fecha ni grupo.
- Después de que la RPC devuelve `ok: true`, la función envía dos mensajes usando los secretos `EVOLUTION_API_URL`/`EVOLUTION_API_KEY`/`EVOLUTION_INSTANCE`:
  - al **preinscrito**, confirmando que su solicitud quedó registrada y en revisión;
  - al **administrador**, con el resumen de la nueva inscripción.
- Ambos envíos se registran en `whatsapp_logs` y se reintentan una vez si fallan. La solicitud queda registrada aunque falle el envío; la respuesta incluye `notificaciones.preinscrito` y `notificaciones.admin`.
- El número del administrador se guarda en el secreto `ADMIN_WHATSAPP` (no en el frontend).
- El parche [patches/20270103_inscripcion_notificaciones.sql](patches/20270103_inscripcion_notificaciones.sql) revocó `EXECUTE` de la RPC para `anon` y `authenticated` y lo concedió a `service_role`. Llamar directo a la RPC como anónimo ya no está disponible.
- El catálogo público ya no llama a `enviarMensajeWhatsAppAPI`; por tanto no abre WhatsApp Web. Esa función queda solo para los flujos autenticados del panel admin.
- Despliegue de la función:

  ```powershell
  npx supabase@latest functions deploy registrar-inscripcion --use-api --no-verify-jwt --yes
  ```

- Pendiente opcional: la limitación de peticiones es por isolate de la Edge Function y se pierde al reciclarse; para un límite global haría falta Redis/base de datos o añadir CAPTCHA con un proveedor externo.

## Portal del preinscrito y pago de la cuota 0 (2027-01-02)

- El WhatsApp de confirmación de preinscripción incluye el enlace al portal del cliente con el teléfono en `?tel=`. El enlace usa el origen actual permitido: en GitHub Pages apunta a `https://albundyga.github.io/IbotStore/cliente.html?...` y en producción a `https://ibotstore.san.co.ve/cliente.html?...`.
- La RPC `obtener_portal_cliente` ya devuelve la venta del preinscrito (estado `por_aprobar`, grupo `Por Asignar`) y su cuota 0; no fue necesario cambiar su lógica ni relajar policies.
- En `cliente.html`, al elegir **Pago Móvil** se muestran los datos de destino `0105 Mercantil`, cédula `29660089` y teléfono `04243752291`, cada uno con botón de copiar y un botón **Copiar todos**. Los campos actuales **Banco Emisor** y **Número de Referencia** se mantienen para reportar el pago.
- El selector de Banco Emisor se amplió a 27 bancos activos de Venezuela con sus códigos, tomando como referencia el catálogo público de códigos SUDEBAN/BCV: <https://github.com/Dansware03/bancos-venezuela-codigos>.
- La aprobación de una inscripción en el panel ahora comprueba que la cuota 0 esté pagada; si existe y no está pagada, bloquea la aprobación con un aviso. El pago debe aprobarse primero desde **Por Aprobar**.

## Lector local de Mercantil y conciliación automática (2027-01-02)

- El parche [patches/20270102_mercantil_reconciliacion.sql](patches/20270102_mercantil_reconciliacion.sql) se aplicó a producción con:

  ```powershell
  npx supabase@latest db query --remote --yes --file supabase/patches/20270102_mercantil_reconciliacion.sql
  ```

  Antes conviene probarlo en una transacción que termine en `ROLLBACK` (cambiar el `COMMIT` final por `ROLLBACK` en una copia temporal).

- **Cambios en `cuotas`:** se agregaron `monto_pagado_bs numeric(14,2)`, `referencia_mercantil text` y `conciliado_en timestamptz`. El monto reportado debe ser mayor que cero.
- **Nueva tabla `movimientos_mercantil`:** guarda fecha, referencia, descripción, monto en Bs, tipo, signo (`credito` / `debito` / `desconocido`), estado de conciliación (`pendiente` / `conciliado` / `sin_coincidencia` / `ambiguo`), cuota enlazada, origen, `raw` y marcas de tiempo. La clave única es `(fecha_movimiento, referencia, monto_bs)`.
  - RLS activa: solo el administrador `aarias74@gmail.com` puede hacer `SELECT` con su sesión autenticada. `anon` no tiene acceso. La escritura y la conciliación se hacen con `service_role` desde la Edge Function.
  - Un trigger mantiene `actualizado_en` al día.
- **RPC `reportar_pago_manual_cuota`:** ahora recibe `p_monto_pagado_bs numeric` (además de los cinco parámetros anteriores). Si el monto falta o no es mayor que cero devuelve `INVALID_AMOUNT_BS`; al registrar el reporte guarda `monto_pagado_bs` y limpia `referencia_mercantil` / `conciliado_en`. La firma antigua de 5 argumentos fue eliminada y los permisos de `anon` / `authenticated` se conservaron.
- **RPC `obtener_portal_cliente`:** devuelve `monto_pagado_bs` dentro de cada cuota para que el cliente vea lo que reportó.
- **Regla de conciliación (AND):** una cuota en `en_revision` se auto-concilia únicamente si coinciden **ambos** datos:
  1. Los **últimos 4 dígitos** (solo dígitos) de la referencia reportada por el cliente.
  2. El **monto exacto** en bolívares, con dos decimales.

  Condiciones adicionales: el movimiento debe ser un **crédito** y la coincidencia debe ser **única** (un movimiento y una cuota para esa combinación). Si hay varias cuotas o movimientos para la misma clave, el movimiento queda `ambiguo`. Si no hay cuota, queda `sin_coincidencia`. Los débitos nunca se usan y los movimientos con signo `desconocido` se guardan pero no se concilian automáticamente.
- **Reintentos:** la Edge Function vuelve a evaluar todos los movimientos no conciliados y todas las cuotas en revisión en cada envío. No importa si el movimiento bancario aparece antes o después del reporte del cliente.
- **Resultado:** la cuota queda `pagada = true`, `estado_verificacion = 'aprobado_mercantil'`, con `referencia_mercantil` y `conciliado_en`. El portal muestra la etiqueta **Pagada (Mercantil ✓)**. La actualización es condicional para no acreditar dos veces la misma cuota.
- **WhatsApp de confirmación:** cuando la conciliación automática acredita una cuota, la Edge Function envía al cliente el mensaje de pago verificado usando los secretos existentes `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` y `EVOLUTION_INSTANCE`. Se envía una sola vez, solo desde la ejecución que acreditó la cuota, con dos intentos. El resultado se registra en `whatsapp_logs` con tipo `confirmacion_pago_mercantil` (`enviado` o `error`). Si el WhatsApp falla, la cuota permanece pagada y el fallo queda en el log.
- **Edge Function `mercantil-movimientos`:** desplegada con `--no-verify-jwt`, porque valida su propio header `x-reader-token` contra el secreto `MERCANTIL_READER_TOKEN`. Sin token o con token incorrecto responde 401. Acepta `POST` con `{ "movimientos": [ ... ] }` y responde solo un resumen numérico. Deploy:

  ```powershell
  npx supabase@latest functions deploy mercantil-movimientos --use-api --no-verify-jwt --yes
  ```

  El secreto se configura sin exponerlo en el chat ni en el repositorio:

  ```powershell
  npx supabase@latest secrets set --env-file <archivo-temporal-con-MERCANTIL_READER_TOKEN> --yes
  ```

- **Lector local (`tools/mercantil-reader/`):**
  - Servicio Node con `playwright-core` que usa el Google Chrome instalado y un perfil persistente en `G:\Proyectos San\.gitignore_Ibotstore\mercantil-profile`.
  - El administrador inicia sesión **manualmente** en Mercantil en Línea, navega a **Consultas → Detalle de cuenta** y pulsa Enter en la consola. El lector nunca guarda usuario, clave ni OTP, no automatiza el login y no entra a Transferencias ni Pagos.
  - Cada 60 segundos (configurable) lee la tabla visible y envía los movimientos a la Edge Function. Si la sesión expira, hay que iniciar sesión manualmente otra vez.
  - Configuración local en `G:\Proyectos San\.gitignore_Ibotstore\mercantil-reader.env` (fuera del repositorio), con `SUPABASE_URL`, `MERCANTIL_READER_TOKEN`, `MERCANTIL_LOGIN_URL` y `MERCANTIL_POLL_SECONDS`. El token no se imprime ni se sube a Git.
  - Uso: `cd tools\mercantil-reader`, `npm install` y `npm start`. Prueba del extractor con HTML sintético: `npm test`.
  - Limitaciones: lee solo la tabla visible, no pagina ni descarga el estado de cuenta. El estado de cuenta que descarga el banco es del mes vencido y sirve para auditoría posterior, no para verificación en tiempo real. Es automatización del portal web, no una API oficial; puede romperse si cambia la interfaz y debe revisarse contra los términos de Mercantil en Línea.
  - Si un movimiento queda con signo desconocido, la cuota permanece en revisión para aprobación manual. El lector no envía WhatsApp por su cuenta: lo hace la Edge Function al conciliar. El resumen del lector muestra cuántos mensajes se enviaron o fallaron.

- **Panel admin:** **Por Aprobar** muestra el monto pagado en Bs reportado por el cliente. Al rechazar un reporte se limpian `monto_pagado_bs`, `referencia_mercantil` y `conciliado_en`.
- **Pruebas realizadas:** se validó la RPC con monto en Bs, el rechazo sin monto, la autorización por token y la conciliación con tres movimientos sintéticos (solo coincidió el que tenía el monto y los últimos 4 dígitos correctos). Los datos de prueba se eliminaron y la cuota de prueba se restauró a su estado original. También se probó el envío real del WhatsApp de confirmación con una cuota temporal del cliente de prueba: Evolution API lo registró como `enviado` y los datos y logs de prueba se limpiaron.
- Recordatorio: al regenerar el esquema con `db pull --declarative`, revisar y redactar cualquier secreto que aparezca en `whatsapp_config` o `_cluster/misc.sql` antes de hacer commit.
