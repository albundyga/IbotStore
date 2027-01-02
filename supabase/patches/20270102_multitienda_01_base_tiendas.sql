-- Multitienda - Paso 1: base de tiendas, membresias y superadmin.
--
-- Este parche es aditivo: crea las tablas nuevas y siembra la tienda actual.
-- No modifica clientes, productos, grupos, ventas, cuotas, WhatsApp ni las RLS
-- de las tablas existentes.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_01_base_tiendas.sql

BEGIN;

-- 1) Tiendas (tenants). La tienda es la identidad del negocio, no un usuario de Auth.
CREATE TABLE IF NOT EXISTS public.tiendas (
  id               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  slug             text                     NOT NULL,
  nombre           text                     NOT NULL,
  dominio          text,
  activa           boolean                  NOT NULL DEFAULT true,
  zona_horaria     text                     NOT NULL DEFAULT 'America/Caracas',
  config_publica   jsonb                    NOT NULL DEFAULT '{}'::jsonb,
  creado_en        timestamp with time zone NOT NULL DEFAULT now(),
  actualizado_en   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT tiendas_pkey PRIMARY KEY (id),
  CONSTRAINT tiendas_slug_key UNIQUE (slug),
  CONSTRAINT tiendas_dominio_key UNIQUE (dominio),
  CONSTRAINT tiendas_slug_check CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$')
);

COMMENT ON TABLE public.tiendas IS
  'Tiendas/tenants del sistema. Cada fila representa un negocio independiente.';
COMMENT ON COLUMN public.tiendas.slug IS
  'Identificador unico del subdominio. Debe ir en minusculas sin guiones al inicio/final.';
COMMENT ON COLUMN public.tiendas.dominio IS
  'Host publico principal, por ejemplo ibotstore.san.co.ve o un dominio propio.';
COMMENT ON COLUMN public.tiendas.config_publica IS
  'Configuracion publica de la tienda: logo_url, colores, redes, etc. Nunca guardar secretos aqui.';
COMMENT ON COLUMN public.tiendas.zona_horaria IS
  'Zona horaria de la tienda para fechas de cuotas, mensajes y recordatorios.';

CREATE OR REPLACE FUNCTION public.tiendas_touch_actualizado_en()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_tiendas_touch_actualizado_en ON public.tiendas;
CREATE TRIGGER trg_tiendas_touch_actualizado_en
  BEFORE UPDATE ON public.tiendas
  FOR EACH ROW
  EXECUTE FUNCTION public.tiendas_touch_actualizado_en();

-- 2) Membership: relaciona usuarios de Supabase Auth con una tienda.
--    Un mismo usuario puede pertenecer a varias tiendas; cada tienda tiene sus
--    propios administradores con permisos exclusivos sobre sus datos.
CREATE TABLE IF NOT EXISTS public.tienda_usuarios (
  tienda_id   uuid                     NOT NULL,
  user_id     uuid                     NOT NULL,
  rol         text                     NOT NULL DEFAULT 'admin',
  creado_en   timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT tienda_usuarios_pkey PRIMARY KEY (tienda_id, user_id),
  CONSTRAINT tienda_usuarios_tienda_id_fkey
    FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE,
  CONSTRAINT tienda_usuarios_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CONSTRAINT tienda_usuarios_rol_check
    CHECK (rol = ANY (ARRAY['owner'::text, 'admin'::text, 'operador'::text]))
);

CREATE INDEX IF NOT EXISTS idx_tienda_usuarios_user_id
  ON public.tienda_usuarios USING btree (user_id);

COMMENT ON TABLE public.tienda_usuarios IS
  'Membresias de usuarios de Supabase Auth a tiendas. Define quien administra cada tienda.';
COMMENT ON COLUMN public.tienda_usuarios.rol IS
  'Rol dentro de la tienda: owner, admin u operador.';

-- 3) Superadministradores de la plataforma (propietario global).
CREATE TABLE IF NOT EXISTS public.plataforma_admins (
  user_id    uuid                     NOT NULL,
  creado_en  timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT plataforma_admins_pkey PRIMARY KEY (user_id),
  CONSTRAINT plataforma_admins_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

COMMENT ON TABLE public.plataforma_admins IS
  'Usuarios con acceso global a todas las tiendas. No son administradores de una tienda concreta.';

-- 4) Funciones auxiliares de autorizacion.
--    SECURITY DEFINER permite consultar las tablas de membresia sin exponerlas
--    directamente a los clientes; search_path queda fijado para evitar secuestros.
CREATE OR REPLACE FUNCTION public.es_superadmin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.plataforma_admins pa
    WHERE pa.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.es_miembro_tienda(p_tienda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.tienda_usuarios tu
    WHERE tu.tienda_id = p_tienda_id
      AND tu.user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.puede_administrar_tienda(p_tienda_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT public.es_superadmin()
      OR public.es_miembro_tienda(p_tienda_id);
$function$;

REVOKE ALL ON FUNCTION public.es_superadmin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.es_superadmin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.es_miembro_tienda(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.es_miembro_tienda(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.puede_administrar_tienda(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.puede_administrar_tienda(uuid) TO authenticated, service_role;

-- 5) RLS de las tablas nuevas.
ALTER TABLE public.tiendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tienda_usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plataforma_admins ENABLE ROW LEVEL SECURITY;

-- Usuarios autenticados: solo leen tiendas a las que pertenecen (o todas si
-- son superadmin). Las altas y cambios de tienda se haran desde una Edge
-- Function con service_role o, en una fase posterior, desde el panel superadmin.
REVOKE ALL ON TABLE public.tiendas FROM anon, authenticated;
GRANT SELECT ON TABLE public.tiendas TO authenticated;
GRANT ALL ON TABLE public.tiendas TO service_role;

DROP POLICY IF EXISTS tiendas_select_admin ON public.tiendas;
CREATE POLICY tiendas_select_admin ON public.tiendas
  FOR SELECT
  TO authenticated
  USING (public.puede_administrar_tienda(id));

REVOKE ALL ON TABLE public.tienda_usuarios FROM anon, authenticated;
GRANT SELECT ON TABLE public.tienda_usuarios TO authenticated;
GRANT ALL ON TABLE public.tienda_usuarios TO service_role;

DROP POLICY IF EXISTS tienda_usuarios_select_admin ON public.tienda_usuarios;
CREATE POLICY tienda_usuarios_select_admin ON public.tienda_usuarios
  FOR SELECT
  TO authenticated
  USING (public.puede_administrar_tienda(tienda_id));

-- plataforma_admins es interna: no se expone a anon ni authenticated.
REVOKE ALL ON TABLE public.plataforma_admins FROM anon, authenticated;
GRANT ALL ON TABLE public.plataforma_admins TO service_role;

-- 6) Semilla: la tienda actual y su propietario.
INSERT INTO public.tiendas (slug, nombre, dominio, activa, zona_horaria, config_publica)
VALUES (
  'ibotstore',
  'IbotStore',
  'ibotstore.san.co.ve',
  true,
  'America/Caracas',
  '{"logo_url":"https://ibotstore.san.co.ve/logo.png"}'::jsonb
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.plataforma_admins (user_id)
SELECT u.id
FROM auth.users u
WHERE lower(u.email) = 'aarias74@gmail.com'
ON CONFLICT (user_id) DO NOTHING;

INSERT INTO public.tienda_usuarios (tienda_id, user_id, rol)
SELECT t.id, u.id, 'owner'
FROM public.tiendas t
JOIN auth.users u ON lower(u.email) = 'aarias74@gmail.com'
WHERE t.slug = 'ibotstore'
ON CONFLICT (tienda_id, user_id) DO NOTHING;

COMMIT;
