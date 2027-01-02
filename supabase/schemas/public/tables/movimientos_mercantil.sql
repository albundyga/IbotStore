CREATE TABLE "public"."movimientos_mercantil" (
  "id"                  uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "fecha_movimiento"    date                     NOT NULL,
  "referencia"          text                     NOT NULL,
  "descripcion"         text,
  "monto_bs"            numeric(14,2)            NOT NULL,
  "tipo"                text                     NOT NULL DEFAULT 'movimiento'::text,
  "signo"               text                     NOT NULL DEFAULT 'desconocido'::text,
  "estado_conciliacion" text                     NOT NULL DEFAULT 'pendiente'::text,
  "cuota_id"            uuid,
  "origen"              text                     NOT NULL DEFAULT 'lector_local'::text,
  "raw"                 jsonb,
  "creado_en"           timestamp with time zone NOT NULL DEFAULT now(),
  "actualizado_en"      timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "movimientos_mercantil_estado_check" CHECK ((estado_conciliacion = ANY (ARRAY['pendiente'::text, 'conciliado'::text, 'sin_coincidencia'::text, 'ambiguo'::text]))),
  CONSTRAINT "movimientos_mercantil_monto_check" CHECK (monto_bs > 0),
  CONSTRAINT "movimientos_mercantil_signo_check" CHECK ((signo = ANY (ARRAY['credito'::text, 'debito'::text, 'desconocido'::text]))),
  CONSTRAINT "movimientos_mercantil_pkey" PRIMARY KEY (id),
  CONSTRAINT "movimientos_mercantil_unico" UNIQUE (fecha_movimiento, referencia, monto_bs),
  CONSTRAINT "movimientos_mercantil_cuota_id_fkey" FOREIGN KEY (cuota_id) REFERENCES public.cuotas(id) ON DELETE SET NULL
);

ALTER TABLE "public"."movimientos_mercantil"
  ENABLE ROW LEVEL SECURITY;

CREATE INDEX idx_movimientos_mercantil_estado ON public.movimientos_mercantil USING btree (estado_conciliacion, signo);

CREATE INDEX idx_movimientos_mercantil_fecha ON public.movimientos_mercantil USING btree (fecha_movimiento DESC);

CREATE INDEX idx_movimientos_mercantil_cuota ON public.movimientos_mercantil USING btree (cuota_id)
  WHERE (cuota_id IS NOT NULL);

CREATE TRIGGER trg_movimientos_mercantil_touch
  BEFORE UPDATE ON public.movimientos_mercantil
  FOR EACH ROW
  EXECUTE FUNCTION public.movimientos_mercantil_touch();

CREATE POLICY "movimientos_mercantil_admin_select" ON "public"."movimientos_mercantil"
  FOR SELECT
  TO "authenticated"
  USING (((auth.jwt() ->> 'email'::text) = 'aarias74@gmail.com'::text));

GRANT SELECT ON TABLE "public"."movimientos_mercantil" TO "authenticated";

REVOKE ALL ON TABLE "public"."movimientos_mercantil" FROM "postgres";

GRANT ALL ON TABLE "public"."movimientos_mercantil" TO "postgres";

GRANT ALL ON TABLE "public"."movimientos_mercantil" TO "service_role";

REVOKE ALL ON TABLE "public"."movimientos_mercantil" FROM "anon";
