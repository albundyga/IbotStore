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

REVOKE ALL ON FUNCTION "public"."generar_cuotas_grupo"(text, date, integer) FROM PUBLIC, "anon";

GRANT EXECUTE ON FUNCTION "public"."generar_cuotas_grupo"(text, date, integer) TO "authenticated";

REVOKE ALL ON FUNCTION "public"."generar_cuotas_grupo"(text, date, integer) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."generar_cuotas_grupo"(text, date, integer) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."generar_cuotas_grupo"(text, date, integer) TO "service_role";
