-- La inscripción pública pasa a ejecutarse desde la Edge Function
-- registrar-inscripcion con service_role. Así toda inscripción exitosa
-- puede disparar las notificaciones al preinscrito y al administrador.

BEGIN;

REVOKE ALL ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.registrar_solicitud_inscripcion(
  text, text, text, text, text, text, uuid, text, numeric, integer, numeric, text, date
) TO service_role;

COMMIT;
