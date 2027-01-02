-- Multitienda - Paso 2: tienda_id en clientes y RLS por pertenencia.
--
-- Este parche es aditivo sobre los datos existentes: los clientes actuales se
-- asignan a la tienda ibotstore. El default de tienda_id apunta temporalmente
-- a ibotstore para que las inscripciones y el frontend actuales sigan
-- funcionando mientras se migran las funciones y las demas tablas.
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_02_clientes.sql

BEGIN;

-- 1) Verificar que exista la tienda semilla.
DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id
  FROM public.tiendas
  WHERE slug = 'ibotstore';

  IF v_tienda_id IS NULL THEN
    RAISE EXCEPTION 'No existe la tienda semilla ibotstore (ejecutar primero el paso 1).';
  END IF;
END;
$do$;

-- 2) Agregar la clave de tienda y asignar los clientes existentes.
ALTER TABLE public.clientes
  ADD COLUMN IF NOT EXISTS tienda_id uuid;

UPDATE public.clientes
SET tienda_id = (SELECT id FROM public.tiendas WHERE slug = 'ibotstore')
WHERE tienda_id IS NULL;

-- Default temporal para compatibilidad con codigo que todavia no envia tienda_id.
-- Se eliminara cuando frontend, RPC y Edge Functions envien la tienda explicita.
DO $do$
DECLARE
  v_tienda_id uuid;
BEGIN
  SELECT id INTO v_tienda_id
  FROM public.tiendas
  WHERE slug = 'ibotstore';

  EXECUTE format(
    'ALTER TABLE public.clientes ALTER COLUMN tienda_id SET DEFAULT %L::uuid',
    v_tienda_id
  );
END;
$do$;

ALTER TABLE public.clientes
  ALTER COLUMN tienda_id SET NOT NULL;

-- 3) Integridad referencial e indice.
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'clientes_tienda_id_fkey'
      AND conrelid = 'public.clientes'::regclass
  ) THEN
    ALTER TABLE public.clientes
      ADD CONSTRAINT clientes_tienda_id_fkey
      FOREIGN KEY (tienda_id) REFERENCES public.tiendas(id) ON DELETE RESTRICT;
  END IF;
END;
$do$;

CREATE INDEX IF NOT EXISTS idx_clientes_tienda_id
  ON public.clientes USING btree (tienda_id);

COMMENT ON COLUMN public.clientes.tienda_id IS
  'Tienda duena del cliente. Determina el aislamiento multi-tienda.';

-- 4) Reemplazar la RLS por correo fijo por pertenencia a la tienda.
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin authenticated full access clientes" ON public.clientes;
DROP POLICY IF EXISTS clientes_admin_all ON public.clientes;

CREATE POLICY clientes_admin_all ON public.clientes
  FOR ALL
  TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

-- clientes_service_role_all y los GRANT existentes se conservan.
-- registro publico, portal y webhook siguen entrando por funciones
-- SECURITY DEFINER / service_role, por lo que no dependen de esta RLS.

COMMIT;
