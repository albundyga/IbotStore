-- Multitienda - Paso 11: el superadmin puede operar datos de cualquier tienda
-- y el frontend filtra por la tienda activa (subdominio).
--
-- IMPORTANTE: aplicar DESPUES de desplegar el frontend con filtros por tienda.
-- Con el frontend anterior, el superadmin veria datos mezclados de todas las tiendas.
--
-- Tambien retira la policy anonima temporal de productos: el catalogo publico
-- ya se consulta por la RPC obtener_catalogo_tienda(p_slug).
--
-- Aplicar con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_multitienda_11_superadmin_rls.sql

BEGIN;

CREATE OR REPLACE FUNCTION public.puede_administrar_venta(p_venta_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.ventas v
    WHERE v.id = p_venta_id
      AND public.puede_administrar_tienda(v.tienda_id)
  );
$function$;

REVOKE ALL ON FUNCTION public.puede_administrar_venta(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.puede_administrar_venta(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS clientes_admin_all ON public.clientes;
CREATE POLICY clientes_admin_all ON public.clientes
  FOR ALL TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

DROP POLICY IF EXISTS productos_admin_all ON public.productos;
CREATE POLICY productos_admin_all ON public.productos
  FOR ALL TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

DROP POLICY IF EXISTS productos_publicos_legacy_ibotstore ON public.productos;

DROP POLICY IF EXISTS grupos_admin_all ON public.grupos;
CREATE POLICY grupos_admin_all ON public.grupos
  FOR ALL TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

DROP POLICY IF EXISTS ventas_admin_all ON public.ventas;
CREATE POLICY ventas_admin_all ON public.ventas
  FOR ALL TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

DROP POLICY IF EXISTS cuotas_admin_all ON public.cuotas;
CREATE POLICY cuotas_admin_all ON public.cuotas
  FOR ALL TO authenticated
  USING (public.puede_administrar_venta(venta_id))
  WITH CHECK (public.puede_administrar_venta(venta_id));

DROP POLICY IF EXISTS movimientos_mercantil_admin_select ON public.movimientos_mercantil;
CREATE POLICY movimientos_mercantil_admin_select ON public.movimientos_mercantil
  FOR SELECT TO authenticated
  USING (public.puede_administrar_tienda(tienda_id));

DROP POLICY IF EXISTS entregado_admin_all ON public.entregado;
CREATE POLICY entregado_admin_all ON public.entregado
  FOR ALL TO authenticated
  USING (public.puede_administrar_tienda(tienda_id))
  WITH CHECK (public.puede_administrar_tienda(tienda_id));

NOTIFY pgrst, 'reload schema';

COMMIT;
