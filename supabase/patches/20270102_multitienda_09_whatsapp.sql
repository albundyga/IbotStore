-- Multitienda - Paso 9: configuracion, sesiones y logs de WhatsApp por tienda.
--
-- Cambios:
--   1. whatsapp_config.tienda_id, una configuracion por tienda e instance_name unico.
--   2. whatsapp_sesiones.tienda_id y unicidad (tienda_id, telefono).
--   3. whatsapp_logs.tienda_id e indice por tienda/fecha.
--   4. Vista whatsapp_config_public agrega tienda_id sin exponer api_key/api_url.
--
-- Las tablas siguen privadas: solo service_role/postgres. Las Edge Functions
-- deberan filtrar por tienda en el siguiente bloque de trabajo.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_09_whatsapp.sql

BEGIN;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda semilla ibotstore.';
  END IF;
END;
$do$;

-- 1) whatsapp_config: una configuracion por tienda.
ALTER TABLE public.whatsapp_config
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.whatsapp_config
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.whatsapp_config ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.whatsapp_config
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_config_tienda_id_fkey'
      AND conrelid = 'public.whatsapp_config'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_config
      ADD CONSTRAINT whatsapp_config_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_config_tienda_id_key'
      AND conrelid = 'public.whatsapp_config'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_config
      ADD CONSTRAINT whatsapp_config_tienda_id_key UNIQUE (tienda_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_config_instance_name_key'
      AND conrelid = 'public.whatsapp_config'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_config
      ADD CONSTRAINT whatsapp_config_instance_name_key UNIQUE (instance_name);
  END IF;
END;
$do$;

COMMENT ON COLUMN public.whatsapp_config.tienda_id IS
  'Tienda duena de la instancia de Evolution API. Una configuracion por tienda.';

-- 2) whatsapp_sesiones: misma conversacion puede existir en dos tiendas.
ALTER TABLE public.whatsapp_sesiones
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.whatsapp_sesiones
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.whatsapp_sesiones ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.whatsapp_sesiones
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_sesiones_tienda_id_fkey'
      AND conrelid = 'public.whatsapp_sesiones'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_sesiones
      ADD CONSTRAINT whatsapp_sesiones_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_sesiones_tienda_telefono_key'
      AND conrelid = 'public.whatsapp_sesiones'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_sesiones
      ADD CONSTRAINT whatsapp_sesiones_tienda_telefono_key UNIQUE (tienda_id, telefono);
  END IF;
END;
$do$;

ALTER TABLE public.whatsapp_sesiones
  DROP CONSTRAINT IF EXISTS whatsapp_sesiones_telefono_key;

COMMENT ON COLUMN public.whatsapp_sesiones.tienda_id IS
  'Tienda duena de la sesion de WhatsApp. La unicidad es por tienda + telefono.';

-- 3) whatsapp_logs.
ALTER TABLE public.whatsapp_logs
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.whatsapp_logs
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.whatsapp_logs ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.whatsapp_logs
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'whatsapp_logs_tienda_id_fkey'
      AND conrelid = 'public.whatsapp_logs'::regclass
  ) THEN
    ALTER TABLE public.whatsapp_logs
      ADD CONSTRAINT whatsapp_logs_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE CASCADE;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_tienda_fecha
  ON public.whatsapp_logs USING btree (tienda_id, created_at DESC);

COMMENT ON COLUMN public.whatsapp_logs.tienda_id IS
  'Tienda que origino el mensaje de WhatsApp.';

-- 4) La vista publica conserva solo campos no sensibles y agrega tienda_id.
CREATE OR REPLACE VIEW public.whatsapp_config_public AS
  SELECT id,
         instance_name,
         is_connected,
         updated_at,
         tienda_id
  FROM public.whatsapp_config;

NOTIFY pgrst, 'reload schema';

COMMIT;
