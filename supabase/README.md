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
- **Producción (Dashnex):** el sitio publicado en `https://ibotstore.san.co.ve` estaba desactualizado y todavía intentaba insertar directamente en `clientes`/`ventas` y consultar `cuotas` desde el portal. Con este endurecimiento, esas rutas antiguas quedan bloqueadas; hay que desplegar el frontend actual del repo, que usa las RPC `SECURITY DEFINER`, para completar la migración.
