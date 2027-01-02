CREATE OR REPLACE FUNCTION public.enforce_grupo_cupo_maximo()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  AS $function$
DECLARE
    v_grupo_nombre text;
    v_total_activas integer;
BEGIN
    -- Solo aplica cuando la venta queda en estado 'activa' y tiene grupo asignado
    IF NEW.estado = 'activa' AND NEW.grupo IS NOT NULL AND btrim(NEW.grupo) <> '' THEN
        v_grupo_nombre := btrim(NEW.grupo);

        -- Bloquea el registro del grupo (si existe) para serializar escrituras concurrentes
        PERFORM 1
        FROM public.grupos
        WHERE grupo = v_grupo_nombre
        FOR UPDATE;

        -- Al hacer UPDATE, no contar la misma fila antes de actualizar
        IF TG_OP = 'UPDATE' THEN
            SELECT COUNT(*)
            INTO v_total_activas
            FROM public.ventas
            WHERE grupo = v_grupo_nombre
              AND estado = 'activa'
              AND id <> NEW.id;
        ELSE
            SELECT COUNT(*)
            INTO v_total_activas
            FROM public.ventas
            WHERE grupo = v_grupo_nombre
              AND estado = 'activa';
        END IF;

        -- Si ya hay 10 ventas activas, impedir agregar una más
        IF v_total_activas >= 10 THEN
            RAISE EXCEPTION 'El grupo "%" ya alcanzó el cupo máximo de 10 ventas activas.', v_grupo_nombre
                USING ERRCODE = 'check_violation';
        END IF;

        -- Con esta nueva venta activa, el grupo llega a 10 -> cerrar grupo automáticamente
        IF (v_total_activas + 1) >= 10 THEN
            UPDATE public.grupos
            SET activo = false
            WHERE grupo = v_grupo_nombre
              AND activo IS DISTINCT FROM false;
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

GRANT EXECUTE ON FUNCTION "public"."enforce_grupo_cupo_maximo"() TO PUBLIC;

REVOKE ALL ON FUNCTION "public"."enforce_grupo_cupo_maximo"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."enforce_grupo_cupo_maximo"() TO "postgres";

REVOKE ALL ON FUNCTION "public"."enforce_grupo_cupo_maximo"() FROM "anon", "authenticated", "service_role";
