CREATE OR REPLACE FUNCTION public.fn_generar_cuotas_venta()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
DECLARE
    v_monto_apartado NUMERIC := 0;
BEGIN
    -- Solo generar Cuota 0 al insertar una venta (o al pasar a activa si no existía)
    IF TG_OP = 'UPDATE' AND OLD.estado = 'activa' THEN
        RETURN NEW;
    END IF;

    IF NEW.producto_id IS NOT NULL THEN
        SELECT COALESCE(p."ApartadoDeCupo", 0)
        INTO v_monto_apartado
        FROM public.productos p
        WHERE p.id = NEW.producto_id;
    END IF;

    IF COALESCE(v_monto_apartado, 0) > 0 THEN
        INSERT INTO public.cuotas (
            venta_id,
            numero_cuota,
            monto_esperado,
            fecha_vencimiento,
            pagada
        )
        SELECT
            NEW.id,
            0,
            v_monto_apartado,
            COALESCE(NEW.fecha_inicio, CURRENT_DATE),
            FALSE
        WHERE NOT EXISTS (
            SELECT 1
            FROM public.cuotas c
            WHERE c.venta_id = NEW.id
              AND c.numero_cuota = 0
        );
    END IF;

    RETURN NEW;
END;
$function$;

GRANT EXECUTE ON FUNCTION "public"."fn_generar_cuotas_venta"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."fn_generar_cuotas_venta"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."fn_generar_cuotas_venta"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."fn_generar_cuotas_venta"() FROM "anon", "authenticated", "service_role";
