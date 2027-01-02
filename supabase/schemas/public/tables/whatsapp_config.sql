CREATE TABLE "public"."whatsapp_config" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  -- Valores redactados: configurar la URL y la API key reales vía variables de entorno.
  "api_url"       text                     NOT NULL DEFAULT '<REDACTED_EVOLUTION_API_URL>'::text,
  "api_key"       text                     NOT NULL DEFAULT '<REDACTED_EVOLUTION_API_KEY>'::text,
  "instance_name" text                     NOT NULL DEFAULT 'ibotstore'::text,
  "is_connected"  boolean                  DEFAULT false,
  "updated_at"    timestamp with time zone DEFAULT now(),
  CONSTRAINT "whatsapp_config_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."whatsapp_config"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir lectura publica whatsapp_config" ON "public"."whatsapp_config"
  FOR SELECT
  TO PUBLIC
  USING (true);

CREATE POLICY "Permitir lectura/escritura autenticada" ON "public"."whatsapp_config"
  FOR ALL
  TO PUBLIC
  USING (true);

REVOKE ALL ON TABLE "public"."whatsapp_config" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_config" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_config" TO "service_role";

REVOKE ALL ON TABLE "public"."whatsapp_config" FROM "anon", "authenticated";
