CREATE TABLE "public"."whatsapp_logs" (
  "id"               uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "cliente_telefono" text                     NOT NULL,
  "mensaje"          text                     NOT NULL,
  "tipo"             text                     DEFAULT 'recordatorio_cuota'::text,
  "estado"           text                     DEFAULT 'enviado'::text,
  "respuesta_api"    jsonb,
  "created_at"       timestamp with time zone DEFAULT now(),
  CONSTRAINT "whatsapp_logs_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."whatsapp_logs"
  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Permitir lectura/escritura logs" ON "public"."whatsapp_logs"
  FOR ALL
  TO PUBLIC
  USING (true);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_logs" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."whatsapp_logs" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_logs" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_logs" TO "service_role";
