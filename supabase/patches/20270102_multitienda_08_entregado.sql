-- Multitienda - Paso 8: Dispositivos_Entregados -> entregado, con tienda_id.
--
-- La tabla no tiene referencias en el codigo actual. Se renombra a entregado,
-- se le agrega tienda_id con backfill a ibotstore y RLS por membresia.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_08_entregado.sql

BEGIN;

-- 1) Renombrar tabla, secuencia de identidad y PK.
DO $do$
BEGIN
  IF to_regclass('public."Dispositivos_Entregados"') IS NOT NULL
     AND to_regclass('public.entregado') IS NULL THEN
    ALTER TABLE public."Dispositivos_Entregados" RENAME TO entregado;
  END IF;
END;
$do$;

DO $do$
BEGIN
  IF to_regclass('public."Dispositivos_Entregados_id_seq"') IS NOT NULL
     AND to_regclass('public.entregado_id_seq') IS NULL THEN
    ALTER SEQUENCE public."Dispositivos_Entregados_id_seq" RENAME TO entregado_id_seq;
  END IF;
END;
$do$;

DO $do$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Dispositivos_Entregados_pkey'
      AND conrelid = 'public.entregado'::regclass
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'entregado_pkey'
      AND conrelid = 'public.entregado'::regclass
  ) THEN
    ALTER TABLE public.entregado
      RENAME CONSTRAINT "Dispositivos_Entregados_pkey" TO entregado_pkey;
  END IF;
END;
$do$;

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

-- 2) tienda_id, backfill y default temporal.
ALTER TABLE public.entregado
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.entregado
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id FROM public.tiendas WHERE slug = 'ibotstore';
  EXECUTE format(
    'ALTER TABLE public.entregado ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.entregado
  ALTER COLUMN tienda_id SET NOT NULL;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'entregado_tienda_id_fkey'
      AND conrelid = 'public.entregado'::regclass
  ) THEN
    ALTER TABLE public.entregado
      ADD CONSTRAINT entregado_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_entregado_tienda_id
  ON public.entregado USING btree (tienda_id);

COMMENT ON TABLE public.entregado IS
  'Dispositivos entregados. Cada registro pertenece a una tienda.';
COMMENT ON COLUMN public.entregado.tienda_id IS
  'Tienda duena del registro de dispositivo entregado.';

-- Sincronizar la secuencia de identidad con los IDs existentes. La tabla
-- historica tenia la secuencia desfasada y los INSERT podian chocar con la PK.
DO $do$
DECLARE
  v_max_id bigint;
BEGIN
  SELECT COALESCE(MAX(id), 0) INTO v_max_id FROM public.entregado;

  IF v_max_id > 0 THEN
    PERFORM setval('public.entregado_id_seq', v_max_id, true);
  ELSE
    PERFORM setval('public.entregado_id_seq', 1, false);
  END IF;
END;
$do$;

-- 3) RLS y permisos para administradores de tienda.
ALTER TABLE public.entregado ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS entregado_admin_all ON public.entregado;
CREATE POLICY entregado_admin_all ON public.entregado
  FOR ALL
  TO authenticated
  USING (public.es_miembro_tienda(tienda_id))
  WITH CHECK (public.es_miembro_tienda(tienda_id));

REVOKE ALL ON TABLE public.entregado FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.entregado TO authenticated;

REVOKE ALL ON TABLE public.entregado FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.entregado TO service_role;

REVOKE ALL ON SEQUENCE public.entregado_id_seq FROM anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.entregado_id_seq TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
