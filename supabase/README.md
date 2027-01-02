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
