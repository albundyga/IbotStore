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
