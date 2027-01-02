CREATE OR REPLACE FUNCTION public.limpiar_clientes_no_admitidos()
  RETURNS void
  LANGUAGE plpgsql
  AS $function$
BEGIN
  -- Eliminar ventas asociadas a clientes no admitidos con más de 7 días
  DELETE FROM public.ventas
  WHERE cliente_id IN (
    SELECT id FROM public.clientes 
    WHERE admitido = FALSE AND fecha_creacion < NOW() - INTERVAL '7 days'
  );

  -- Eliminar los clientes no admitidos con más de 7 días
  DELETE FROM public.clientes
  WHERE admitido = FALSE AND fecha_creacion < NOW() - INTERVAL '7 days';
END;
$function$;

REVOKE ALL ON FUNCTION "public"."limpiar_clientes_no_admitidos"() FROM PUBLIC, "anon", "authenticated", "service_role";

REVOKE ALL ON FUNCTION "public"."limpiar_clientes_no_admitidos"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."limpiar_clientes_no_admitidos"() TO "postgres";
