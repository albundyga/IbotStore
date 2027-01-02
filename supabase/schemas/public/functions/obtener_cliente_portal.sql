CREATE OR REPLACE FUNCTION public.obtener_cliente_portal (
  p_telefono text
)
  RETURNS TABLE (
    id                uuid,
    cedula            character varying,
    nombre_completo   character varying,
    telefono_whatsapp character varying
  )
  LANGUAGE sql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  WITH entrada AS (
    SELECT regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g') AS digitos
  )
  SELECT
    c.id,
    c.cedula,
    c.nombre_completo,
    c.telefono_whatsapp
  FROM public.clientes c
  CROSS JOIN entrada e
  WHERE length(e.digitos) >= 7
    AND (
      regexp_replace(coalesce(c.telefono_whatsapp, ''), '\D', '', 'g') = e.digitos
      OR right(regexp_replace(coalesce(c.telefono_whatsapp, ''), '\D', '', 'g'), 10) = right(e.digitos, 10)
    )
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION "public"."obtener_cliente_portal"(text) FROM PUBLIC, "service_role";

GRANT EXECUTE ON FUNCTION "public"."obtener_cliente_portal"(text) TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."obtener_cliente_portal"(text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."obtener_cliente_portal"(text) TO "postgres";
