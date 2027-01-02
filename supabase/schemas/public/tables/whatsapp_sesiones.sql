CREATE TABLE "public"."whatsapp_sesiones" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "telefono"              text                     NOT NULL,
  "nombre_contacto"       text,
  "bienvenida_enviada_en" timestamp with time zone,
  "bot_pausado_hasta"     timestamp with time zone,
  "pausado_por_humano"    boolean                  NOT NULL DEFAULT false,
  "ultimo_mensaje_en"     timestamp with time zone NOT NULL DEFAULT now(),
  "ultimo_intento_faq"    text,
  "created_at"            timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "whatsapp_sesiones_pkey" PRIMARY KEY (id),
  CONSTRAINT "whatsapp_sesiones_telefono_key" UNIQUE (telefono)
);

ALTER TABLE "public"."whatsapp_sesiones"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_whatsapp_sesiones_telefono ON public.whatsapp_sesiones USING btree (telefono);

CREATE POLICY "Permitir acceso completo whatsapp_sesiones" ON "public"."whatsapp_sesiones"
  FOR ALL
  TO PUBLIC
  USING (true)
  WITH CHECK (true);

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_sesiones" TO "anon", "authenticated";

REVOKE ALL ON TABLE "public"."whatsapp_sesiones" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_sesiones" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."whatsapp_sesiones" TO "service_role";
