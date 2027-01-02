import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://san.co.ve",
  "https://www.san.co.ve",
]);

function esOrigenPermitido(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  if (origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1")) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".san.co.ve");
  } catch {
    return false;
  }
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": esOrigenPermitido(origin) ? origin : "https://san.co.ve",
    "Access-Control-Allow-Headers": "authorization, x-client-info, x-supabase-api-version, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function texto(valor: unknown, max = 500): string {
  return String(valor ?? "").trim().slice(0, max);
}

function esEmailValido(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") {
    return jsonResponse(req, { ok: false, code: "METHOD_NOT_ALLOWED", message: "Método no permitido." }, 405);
  }

  const origin = req.headers.get("origin") || "";
  if (origin && !esOrigenPermitido(origin)) {
    return jsonResponse(req, { ok: false, code: "ORIGIN_NOT_ALLOWED", message: "Origen no permitido." }, 403);
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(req, { ok: false, code: "SERVER_CONFIG", message: "Servidor incompleto." }, 500);
  }

  const authorization = req.headers.get("authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse(req, { ok: false, code: "UNAUTHORIZED", message: "Inicia sesión nuevamente." }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
  const caller = authData?.user;
  if (authError || !caller) {
    return jsonResponse(req, { ok: false, code: "UNAUTHORIZED", message: "Sesión inválida." }, 401);
  }

  const { data: platformAdmin } = await supabaseAdmin
    .from("plataforma_admins")
    .select("user_id")
    .eq("user_id", caller.id)
    .maybeSingle();

  if (!platformAdmin) {
    return jsonResponse(req, { ok: false, code: "FORBIDDEN", message: "Solo el superadmin puede administrar tiendas." }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { ok: false, code: "INVALID_BODY", message: "Solicitud inválida." }, 400);
  }

  if (texto(body.action) !== "crear_tienda") {
    return jsonResponse(req, { ok: false, code: "UNKNOWN_ACTION", message: "Acción no reconocida." }, 400);
  }

  const nombre = texto(body.nombre, 120);
  const slug = texto(body.slug, 63).toLowerCase();
  const dominio = texto(body.dominio, 255).toLowerCase() || `${slug}.san.co.ve`;
  const categoria = texto(body.categoria, 80) || "Productos";
  const descripcion = texto(body.descripcion, 600);
  const whatsapp = texto(body.whatsapp, 30);
  const logoUrl = texto(body.logo_url, 1000);
  const colorPrimario = texto(body.color_primario, 20) || "#059669";
  const colorSecundario = texto(body.color_secundario, 20) || "#0f172a";
  const adminEmail = texto(body.admin_email, 254).toLowerCase();
  const adminPassword = String(body.admin_password ?? "");
  const concepto = texto(body.concepto, 160) || "Venta de tienda";
  const monto = Number(body.monto ?? 0);
  const duracionDias = Math.max(1, Math.trunc(Number(body.duracion_dias ?? 30) || 30));

  if (nombre.length < 2) {
    return jsonResponse(req, { ok: false, code: "INVALID_NAME", message: "El nombre de la tienda es inválido." }, 400);
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) {
    return jsonResponse(req, { ok: false, code: "INVALID_SLUG", message: "El slug solo admite minúsculas, números y guiones." }, 400);
  }
  if (!esEmailValido(adminEmail)) {
    return jsonResponse(req, { ok: false, code: "INVALID_ADMIN_EMAIL", message: "El correo del administrador no es válido." }, 400);
  }
  if (adminPassword.length < 8) {
    return jsonResponse(req, { ok: false, code: "INVALID_ADMIN_PASSWORD", message: "La contraseña del administrador debe tener al menos 8 caracteres." }, 400);
  }
  if (!Number.isFinite(monto) || monto < 0) {
    return jsonResponse(req, { ok: false, code: "INVALID_AMOUNT", message: "El monto de la venta no es válido." }, 400);
  }

  const { data: existingSlug } = await supabaseAdmin
    .from("tiendas").select("id").eq("slug", slug).maybeSingle();
  if (existingSlug) {
    return jsonResponse(req, { ok: false, code: "SLUG_EXISTS", message: "Ese slug ya está en uso." }, 409);
  }
  const { data: existingDomain } = await supabaseAdmin
    .from("tiendas").select("id").eq("dominio", dominio).maybeSingle();
  if (existingDomain) {
    return jsonResponse(req, { ok: false, code: "DOMAIN_EXISTS", message: "Ese dominio ya está asignado a otra tienda." }, 409);
  }

  let adminUserId: string | null = null;
  let tiendaId: string | null = null;

  try {
    const { data: createdUser, error: userError } = await supabaseAdmin.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: {
        nombre: `Administrador ${nombre}`,
        tienda_slug: slug,
      },
    });

    if (userError || !createdUser?.user) {
      const duplicate = /already|registered|exists/i.test(userError?.message || "");
      return jsonResponse(req, {
        ok: false,
        code: duplicate ? "ADMIN_EMAIL_EXISTS" : "AUTH_USER_ERROR",
        message: duplicate
          ? "Ese correo ya tiene una cuenta de Supabase."
          : "No se pudo crear el usuario administrador.",
      }, duplicate ? 409 : 500);
    }
    adminUserId = createdUser.user.id;

    const { data: tienda, error: tiendaError } = await supabaseAdmin
      .from("tiendas")
      .insert([{
        slug,
        nombre,
        dominio,
        activa: false,
        zona_horaria: "America/Caracas",
        admin_email: adminEmail,
      }])
      .select("id")
      .single();
    if (tiendaError || !tienda) throw new Error(tiendaError?.message || "No se pudo crear la tienda.");
    tiendaId = tienda.id;

    const { error: configError } = await supabaseAdmin.from("tienda_config").insert([{
      tienda_id: tiendaId,
      nombre,
      logo_url: logoUrl || null,
      color_primario: colorPrimario,
      color_secundario: colorSecundario,
      descripcion: descripcion || null,
      categoria,
      whatsapp: whatsapp || null,
      config_pago: {},
      detalles: {},
    }]);
    if (configError) throw new Error(`No se pudo crear la configuración: ${configError.message}`);

    const { error: memberError } = await supabaseAdmin.from("tienda_usuarios").insert([{
      tienda_id: tiendaId,
      user_id: adminUserId,
      rol: "admin",
    }]);
    if (memberError) throw new Error(`No se pudo crear la membresía: ${memberError.message}`);

    const { error: groupError } = await supabaseAdmin.from("grupos").insert([{
      tienda_id: tiendaId,
      grupo: "Por Asignar",
      activo: true,
    }]);
    if (groupError) throw new Error(`No se pudo crear el grupo inicial: ${groupError.message}`);

    const { data: venta, error: saleError } = await supabaseAdmin.from("ventas_tienda").insert([{
      tienda_id: tiendaId,
      concepto,
      monto: Math.round(monto * 100) / 100,
      moneda: "USD",
      duracion_dias: duracionDias,
      estado_pago: "pendiente",
      creado_por: caller.id,
    }]).select("id").single();
    if (saleError || !venta) throw new Error(`No se pudo crear la venta: ${saleError?.message || "sin venta"}`);

    return jsonResponse(req, {
      ok: true,
      tienda_id: tiendaId,
      venta_id: venta.id,
      slug,
      dominio,
      admin_email: adminEmail,
      activa: false,
      message: "Tienda creada. La venta quedó pendiente de pago para activarla.",
    });
  } catch (error) {
    if (tiendaId) {
      await supabaseAdmin.from("tiendas").delete().eq("id", tiendaId);
    }
    if (adminUserId) {
      await supabaseAdmin.auth.admin.deleteUser(adminUserId).catch(() => undefined);
    }
    console.error("plataforma-tiendas: error creando tienda:", error);
    return jsonResponse(req, {
      ok: false,
      code: "CREATE_STORE_ERROR",
      message: error instanceof Error ? error.message : "No se pudo crear la tienda.",
    }, 500);
  }
});
