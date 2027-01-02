CREATE POLICY "admin_delete_archivos" ON "storage"."objects"
  FOR DELETE
  TO "authenticated"
  USING (((bucket_id = ANY (ARRAY['cedulas'::text, 'contratos'::text])) AND ((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text)));

CREATE POLICY "admin_insert_contratos" ON "storage"."objects"
  FOR INSERT
  TO "authenticated"
  WITH CHECK (((bucket_id = 'contratos'::text) AND ((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text)));

CREATE POLICY "admin_select_archivos" ON "storage"."objects"
  FOR SELECT
  TO "authenticated"
  USING (((bucket_id = ANY (ARRAY['cedulas'::text, 'contratos'::text])) AND ((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text)));

CREATE POLICY "cedulas_insert_publico" ON "storage"."objects"
  FOR INSERT
  TO "anon", "authenticated"
  WITH CHECK ((bucket_id = 'cedulas'::text));
