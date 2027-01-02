CREATE OR REPLACE FUNCTION public.movimientos_mercantil_touch ()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'public', 'pg_temp'
  AS $function$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION "public"."movimientos_mercantil_touch"() FROM PUBLIC, "anon", "authenticated";
