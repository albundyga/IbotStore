CREATE TABLE "public"."cuotas" (
  "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "venta_id"            uuid                     NOT NULL,
  "numero_cuota"        integer                  NOT NULL,
  "monto_esperado"      numeric(12,2)            NOT NULL,
  "fecha_vencimiento"   date                     NOT NULL,
  "pagada"              boolean                  DEFAULT false,
  "fecha_pago"          timestamp with time zone,
  "metodo_pago"         character varying(50),
  "referencia_pago"     text,
  "comprobante_url"     text,
  "estado_verificacion" text                     DEFAULT 'pendiente'::text,
  "notificacion"        integer                  NOT NULL DEFAULT 0,
  "monto_pagado_bs"     numeric(14,2),
  "referencia_mercantil" text,
  "conciliado_en"       timestamp with time zone,
  CONSTRAINT "cuotas_monto_pagado_bs_check" CHECK ((monto_pagado_bs IS NULL) OR (monto_pagado_bs > 0)),
  CONSTRAINT "cuotas_pkey" PRIMARY KEY (id),
  CONSTRAINT "cuotas_venta_id_fkey" FOREIGN KEY (venta_id) REFERENCES public.ventas(id) ON DELETE CASCADE
);

ALTER TABLE "public"."cuotas"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_cuotas_pendientes ON public.cuotas USING btree (pagada, fecha_vencimiento)
  WHERE (pagada = false);

CREATE UNIQUE INDEX idx_cuotas_referencia_unica ON public.cuotas USING btree (referencia_pago)
  WHERE ((referencia_pago IS NOT NULL) AND (referencia_pago <> ''::text));

CREATE POLICY "cuotas_admin_all" ON "public"."cuotas"
  FOR ALL
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text))
  WITH CHECK (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cuotas" TO "authenticated";

REVOKE ALL ON TABLE "public"."cuotas" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cuotas" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."cuotas" TO "service_role";

REVOKE ALL ON TABLE "public"."cuotas" FROM "anon";
