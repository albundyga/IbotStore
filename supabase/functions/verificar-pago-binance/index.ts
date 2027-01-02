import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://ibotstore.san.co.ve",
  "https://albundyga.github.io",
]);

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://ibotstore.san.co.ve";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(req: Request, payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

async function verificarEnBinance(referencia: string, montoEsperado: number) {
  const mode = (Deno.env.get("BINANCE_VERIFY_MODE") || "strict").toLowerCase();
  const apiKey = Deno.env.get("BINANCE_API_KEY");
  const apiSecret = Deno.env.get("BINANCE_API_SECRET");

  // Solo permitir sandbox_stub si se habilita explícitamente fuera de producción estricta
  if (mode === "sandbox_stub") {
    return { verified: true, amount: montoEsperado, source: "sandbox_binance" };
  }

  if (!apiKey || !apiSecret) {
    throw new Error("BINANCE_CREDENTIALS_MISSING");
  }

  // Pendiente: implementar firma HMAC-SHA256 contra Binance Pay / Deposit API
  // y validar estado completado + monto.
  void referencia;
  return { verified: false, amount: 0, source: "binance_api" };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return json(req, { ok: false, message: "Método no permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json(req, { ok: false, message: "Configuración de servidor incompleta." }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const body = await req.json().catch(() => null);
    const cuotaId = String(body?.cuota_id || "").trim();
    const refLimpia = String(body?.referencia || "").trim();

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(cuotaId) || !/^[A-Za-z0-9_-]{6,128}$/.test(refLimpia)) {
      return json(req, { ok: false, message: "ID de cuota o referencia inválidos." }, 400);
    }

    // 1. Anti-duplicado rápido antes de consultar Binance
    const { data: dup, error: errDup } = await supabaseAdmin
      .from("cuotas")
      .select("id")
      .eq("referencia_pago", refLimpia)
      .neq("id", cuotaId)
      .maybeSingle();

    if (errDup) return json(req, { ok: false, message: "Error validando referencia." }, 500);
    if (dup) {
      return json(req, { ok: false, code: "DUPLICATE_REF", message: "Esta referencia ya fue acreditada." }, 409);
    }

    // 2. Leer monto esperado de la cuota
    const { data: cuota, error: errCuota } = await supabaseAdmin
      .from("cuotas")
      .select("id, numero_cuota, monto_esperado, pagada")
      .eq("id", cuotaId)
      .maybeSingle();

    if (errCuota) return json(req, { ok: false, message: "Error consultando cuota." }, 500);
    if (!cuota) return json(req, { ok: false, message: "Cuota no encontrada." }, 404);
    if (cuota.pagada) return json(req, { ok: false, message: "La cuota ya está pagada." }, 409);

    const montoEsperado = Number(cuota.monto_esperado);
    if (!Number.isFinite(montoEsperado) || montoEsperado <= 0) {
      return json(req, { ok: false, message: "Monto de cuota inválido." }, 400);
    }

    // 3. Consulta real / controlada a Binance
    const verif = await verificarEnBinance(refLimpia, montoEsperado);
    if (!verif.verified) {
      return json(req, {
        ok: false,
        code: "NOT_VERIFIED",
        message: "No se pudo confirmar el pago en Binance con esa referencia.",
      }, 422);
    }

    const montoVerificado = Number(verif.amount);
    if (!Number.isFinite(montoVerificado) || Math.abs(montoVerificado - montoEsperado) > 0.05) {
      return json(req, {
        ok: false,
        code: "AMOUNT_MISMATCH",
        message: "El monto verificado en Binance no coincide con el monto de la cuota.",
      }, 422);
    }

    // 4. Acreditación atómica en PostgreSQL
    const { data: rpcRes, error: errRpc } = await supabaseAdmin.rpc("acreditar_cuota_binance", {
      p_cuota_id: cuotaId,
      p_referencia: refLimpia,
      p_monto_verificado: montoVerificado,
      p_origen_verificacion: verif.source,
    });

    if (errRpc) {
      console.error("Error RPC acreditar_cuota_binance:", errRpc.message);
      return json(req, { ok: false, message: "Error acreditando cuota." }, 500);
    }

    const statusCode = rpcRes?.ok ? 200 : rpcRes?.code === "DUPLICATE_REF" ? 409 : 422;
    return json(req, rpcRes, statusCode);
  } catch (err) {
    console.error("Error en verificar-pago-binance:", err);
    return json(req, { ok: false, message: "Error interno al verificar el pago." }, 500);
  }
});