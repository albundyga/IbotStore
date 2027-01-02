-- Endurecimiento de seguridad para IbotStore
-- Aplicado con:
--   npx supabase@latest db query --remote --yes --file supabase/patches/20270102_security_hardening.sql
--
-- Objetivos:
--   1. Cerrar el acceso anónimo a datos internos de WhatsApp y a la configuración.
--   2. Eliminar el borrado/lectura/inserción pública indiscriminada en Storage.
--   3. Añadir las policies de administrador que faltaban en ventas/cuotas/productos/grupos.
--   4. Revocar EXECUTE a PUBLIC en funciones internas y proteger generar_cuotas_grupo.

BEGIN;

-- 1) Datos internos de WhatsApp: solo service_role / postgres deben acceder.
DROP POLICY IF EXISTS "Permitir lectura/escritura logs" ON public.whatsapp_logs;
REVOKE ALL ON TABLE public.whatsapp_logs FROM anon, authenticated;

DROP POLICY IF EXISTS "Permitir acceso completo whatsapp_sesiones" ON public.whatsapp_sesiones;
REVOKE ALL ON TABLE public.whatsapp_sesiones FROM anon, authenticated;

-- 2) whatsapp_config contiene credenciales; el frontend solo usa la vista pública.
DROP POLICY IF EXISTS "Permitir lectura publica whatsapp_config" ON public.whatsapp_config;
DROP POLICY IF EXISTS "Permitir lectura/escritura autenticada" ON public.whatsapp_config;
REVOKE ALL ON TABLE public.whatsapp_config FROM anon, authenticated;

-- 3) clientes: la inscripción pública entra por la RPC SECURITY DEFINER,
--    no por INSERT anónimo directo a la tabla.
DROP POLICY IF EXISTS "clientes_anon_insert_only" ON public.clientes;
REVOKE ALL ON TABLE public.clientes FROM anon;

-- 4) Policies de administrador para las tablas que usa el panel.
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ventas_admin_all" ON public.ventas;
CREATE POLICY "ventas_admin_all" ON public.ventas
  FOR ALL
  TO authenticated
  USING ((auth.jwt() ->> 'email') = 'aarias74@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'aarias74@gmail.com');

ALTER TABLE public.cuotas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "cuotas_admin_all" ON public.cuotas;
CREATE POLICY "cuotas_admin_all" ON public.cuotas
  FOR ALL
  TO authenticated
  USING ((auth.jwt() ->> 'email') = 'aarias74@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'aarias74@gmail.com');

ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "productos_admin_all" ON public.productos;
CREATE POLICY "productos_admin_all" ON public.productos
  FOR ALL
  TO authenticated
  USING ((auth.jwt() ->> 'email') = 'aarias74@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'aarias74@gmail.com');

ALTER TABLE public.grupos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "grupos_admin_all" ON public.grupos;
CREATE POLICY "grupos_admin_all" ON public.grupos
  FOR ALL
  TO authenticated
  USING ((auth.jwt() ->> 'email') = 'aarias74@gmail.com')
  WITH CHECK ((auth.jwt() ->> 'email') = 'aarias74@gmail.com');
REVOKE ALL ON TABLE public.grupos FROM anon;

-- 5) Storage: la subida pública de cédulas sigue permitida para la inscripción,
--    pero leer/listar/borrar/contratos queda solo para el administrador.
DROP POLICY IF EXISTS "Permiso_Insercion_Contrato 1shncnr_0" ON storage.objects;
DROP POLICY IF EXISTS "Permiso_Insercion_Contrato 1shncnr_1" ON storage.objects;
DROP POLICY IF EXISTS "Permitir borrado de cedulas" ON storage.objects;
DROP POLICY IF EXISTS "Permitir borrado de contratos" ON storage.objects;
DROP POLICY IF EXISTS "Permitir lectura publica de cedulas" ON storage.objects;
DROP POLICY IF EXISTS "Permitir subida publica de cedulas" ON storage.objects;

CREATE POLICY "cedulas_insert_publico" ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'cedulas');

CREATE POLICY "admin_select_archivos" ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id IN ('cedulas', 'contratos')
    AND (auth.jwt() ->> 'email') = 'aarias74@gmail.com'
  );

CREATE POLICY "admin_insert_contratos" ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'contratos'
    AND (auth.jwt() ->> 'email') = 'aarias74@gmail.com'
  );

CREATE POLICY "admin_delete_archivos" ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id IN ('cedulas', 'contratos')
    AND (auth.jwt() ->> 'email') = 'aarias74@gmail.com'
  );

-- 6) Funciones internas: quitar EXECUTE a PUBLIC (el GRANT a PUBLIC seguía activo
--    aunque se hubiera revocado a anon/authenticated/service_role).
REVOKE ALL ON FUNCTION public.enforce_grupo_cupo_maximo() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.fn_generar_cuotas_venta() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.normalizar_telefono_cliente() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.eliminar_foto_cliente_storage() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.limpiar_clientes_no_admitidos() FROM PUBLIC, anon, authenticated, service_role;

-- generar_cuotas_grupo es SECURITY DEFINER: la restringimos al administrador
-- (o service_role) y añadimos la comprobación dentro de la función.
CREATE OR REPLACE FUNCTION public.generar_cuotas_grupo (
  p_grupo_nombre text,
  p_fecha_inicio date,
  p_total_cuotas integer DEFAULT 10
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  AS $function$
DECLARE
  v_venta RECORD;
  v_i integer;
  v_fecha date;
  v_anio integer;
  v_mes integer;
  v_ultimo_dia integer;
  v_monto_cuota numeric;
  v_cuotas_a_generar integer;
BEGIN
  IF NOT (
    COALESCE(auth.jwt() ->> 'email', '') = 'aarias74@gmail.com'
    OR COALESCE(auth.jwt() ->> 'role', '') = 'service_role'
  ) THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- 1. Candado: evitar generar cuotas > 0 dos veces para el mismo grupo
  IF EXISTS (
    SELECT 1
    FROM public.cuotas c
    JOIN public.ventas v ON v.id = c.venta_id
    WHERE v.grupo = p_grupo_nombre
      AND c.numero_cuota > 0
  ) THEN
    RAISE EXCEPTION 'El grupo "%" ya tiene cuotas generadas (numero_cuota > 0).', p_grupo_nombre;
  END IF;

  -- 2. Generar cuotas 1..N para cada venta activa del grupo
  FOR v_venta IN
    SELECT id, precio_acordado, cantidad_cuotas, valor_cuota
    FROM public.ventas
    WHERE grupo = p_grupo_nombre
      AND estado = 'activa'
  LOOP
    v_cuotas_a_generar := GREATEST(COALESCE(v_venta.cantidad_cuotas, p_total_cuotas), 1);

    v_monto_cuota := COALESCE(
      NULLIF(v_venta.valor_cuota, 0),
      ROUND(v_venta.precio_acordado / v_cuotas_a_generar, 2)
    );

    -- Cuota 1: exactamente la fecha ingresada por el administrador
    v_fecha := p_fecha_inicio;

    FOR v_i IN 1..v_cuotas_a_generar LOOP
      INSERT INTO public.cuotas (
        venta_id,
        numero_cuota,
        monto_esperado,
        fecha_vencimiento,
        pagada
      )
      VALUES (
        v_venta.id,
        v_i,
        v_monto_cuota,
        v_fecha,
        false
      );

      -- Calcular la siguiente fecha (15 o último día del mes)
      v_anio := EXTRACT(YEAR FROM v_fecha)::integer;
      v_mes  := EXTRACT(MONTH FROM v_fecha)::integer;
      v_ultimo_dia := EXTRACT(
        DAY FROM (make_date(v_anio, v_mes, 1) + INTERVAL '1 month' - INTERVAL '1 day')
      )::integer;

      IF EXTRACT(DAY FROM v_fecha)::integer < 15 THEN
        v_fecha := make_date(v_anio, v_mes, 15);
      ELSIF EXTRACT(DAY FROM v_fecha)::integer < v_ultimo_dia THEN
        v_fecha := make_date(v_anio, v_mes, v_ultimo_dia);
      ELSE
        IF v_mes = 12 THEN
          v_anio := v_anio + 1;
          v_mes  := 1;
        ELSE
          v_mes  := v_mes + 1;
        END IF;
        v_fecha := make_date(v_anio, v_mes, 15);
      END IF;
    END LOOP;
  END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.generar_cuotas_grupo(text, date, integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.generar_cuotas_grupo(text, date, integer) TO authenticated, service_role;

COMMIT;
