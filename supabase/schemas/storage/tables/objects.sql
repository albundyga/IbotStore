CREATE POLICY "Permiso_Insercion_Contrato 1shncnr_0" ON "storage"."objects"
  FOR INSERT
  TO "anon", "authenticated"
  WITH CHECK ((bucket_id = 'contratos'::text));

CREATE POLICY "Permiso_Insercion_Contrato 1shncnr_1" ON "storage"."objects"
  FOR SELECT
  TO "anon", "authenticated"
  USING ((bucket_id = 'contratos'::text));

CREATE POLICY "Permitir borrado de cedulas" ON "storage"."objects"
  FOR DELETE
  TO PUBLIC
  USING ((bucket_id = 'cedulas'::text));

CREATE POLICY "Permitir borrado de contratos" ON "storage"."objects"
  FOR DELETE
  TO PUBLIC
  USING ((bucket_id = 'contratos'::text));

CREATE POLICY "Permitir lectura publica de cedulas" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'cedulas'::text));

CREATE POLICY "Permitir subida publica de cedulas" ON "storage"."objects"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((bucket_id = 'cedulas'::text));
