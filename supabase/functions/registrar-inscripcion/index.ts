import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = new Set([
  "https://ibotstore.san.co.ve",
  "https://albundyga.github.io",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://localhost:8000",
  "http://localhost:8765",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5500",
  "http://127.0.0.1:8000",
  "http://127.0.0.1:8765",
]);

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function esOrigenPermitido(origin: string): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.hostname.endsWith(".san.co.ve");
  } catch {
    return false;
  }
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = esOrigenPermitido(origin) ? origin : "https://ibotstore.san.co.ve";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function buildSiteBase(req: Request, dominio = "ibotstore.san.co.ve"): string {
  const origin = req.headers.get("origin") || "";
  if (origin === "https://albundyga.github.io") {
    return "https://albundyga.github.io/IbotStore";
  }
  if (origin.startsWith("http://localhost") || origin.startsWith("http://127.0.0.1")) {
    return origin;
  }
  return dominio ? `https://${dominio}` : "https://ibotstore.san.co.ve";
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...buildCorsHeaders(req), "Content-Type": "application/json" },
  });
}

function permitirPorLimite(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);

  if (!entry || now >= entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    if (rateBuckets.size > 5000) {
      for (const [bucketKey, bucket] of rateBuckets) {
        if (bucket.resetAt <= now) rateBuckets.delete(bucketKey);
      }
    }
    return true;
  }

  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

function textoRequerido(valor: unknown, minimo: number, maximo: number): string | null {
  const texto = String(valor ?? "").trim();
  if (texto.length < minimo || texto.length > maximo) return null;
  return texto;
}

function limpiarCedula(valor: unknown): string {
  return String(valor ?? "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 50);
}

function normalizarTelefonoVE(valor: unknown): string | null {
  const digitos = String(valor ?? "").replace(/\D/g, "");

  if (/^04\d{9}$/.test(digitos)) {
    return `58${digitos.slice(1)}`;
  }
  if (/^58\d{10}$/.test(digitos)) {
    return digitos;
  }
  if (/^0058\d{10}$/.test(digitos)) {
    return digitos.slice(2);
  }
  return null;
}

function validarEmailEntrada(valor: unknown): { ok: boolean; value: string | null } {
  const email = String(valor ?? "").trim();
  if (!email) return { ok: true, value: null };
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, value: null };
  }
  return { ok: true, value: email };
}

function fechaHoyVenezuela(): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const anio = partes.find((p) => p.type === "year")?.value;
  const mes = partes.find((p) => p.type === "month")?.value;
  const dia = partes.find((p) => p.type === "day")?.value;
  return `${anio}-${mes}-${dia}`;
}

function esFotoCedulaValida(fotoUrl: string, cedulaLimpia: string, supabaseUrl: string): boolean {
  const prefix = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/cedulas/`;
  if (!fotoUrl.startsWith(prefix)) return false;

  const nombreArchivo = fotoUrl.slice(prefix.length);
  return (
    nombreArchivo.startsWith(`${cedulaLimpia}_`) &&
    nombreArchivo.length > 0 &&
    nombreArchivo.length <= 255 &&
    !nombreArchivo.includes("/") &&
    !nombreArchivo.includes("..") &&
    !/[\r\n]/.test(nombreArchivo)
  );
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

async function registrarLog(
  supabaseAdmin: ReturnType<typeof createClient>,
  tiendaId: string,
  destino: string,
  texto: string,
  tipo: string,
  estado: string,
  respuesta: unknown,
) {
  try {
    await supabaseAdmin.from("whatsapp_logs").insert([{
      tienda_id: tiendaId,
      cliente_telefono: destino,
      mensaje: texto,
      tipo,
      estado,
      respuesta_api: respuesta,
    }]);
  } catch (error) {
    console.warn("No se pudo registrar log de WhatsApp:", error);
  }
}

async function enviarTextoEvolution(params: {
  supabaseAdmin: ReturnType<typeof createClient>;
  tiendaId: string;
  url: string;
  key: string;
  instance: string;
  destino: string;
  texto: string;
  tipo: string;
}): Promise<boolean> {
  const { supabaseAdmin, tiendaId, url, key, instance, destino, texto, tipo } = params;
  let ultimoError = "Error desconocido";

  for (let intento = 1; intento <= 2; intento++) {
    let respuesta: Record<string, unknown> | null = null;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);

      try {
        const res = await fetch(`${url}/message/sendText/${instance}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": key,
          },
          body: JSON.stringify({ number: destino, text: texto, delay: 1200 }),
          signal: controller.signal,
        });

        try {
          respuesta = await res.json();
        } catch {
          respuesta = { rawStatus: res.status, rawStatusText: res.statusText };
        }

        if (res.ok && !respuesta?.error) {
          await registrarLog(supabaseAdmin, tiendaId, destino, texto, tipo, "enviado", respuesta);
          return true;
        }

        ultimoError = String(respuesta?.error || respuesta?.message || `HTTP ${res.status}`);
      } finally {
        clearTimeout(timer);
      }
    } catch (error) {
      ultimoError = error instanceof Error ? error.message : String(error);
    }

    if (intento < 2) await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  await registrarLog(supabaseAdmin, tiendaId, destino, texto, tipo, "error", { error: ultimoError });
  return false;
}

Deno.serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, {
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      message: "Método no permitido.",
    }, 405);
  }

  const origin = req.headers.get("origin") || "";
  if (origin && !esOrigenPermitido(origin)) {
    return jsonResponse(req, {
      ok: false,
      code: "ORIGIN_NOT_ALLOWED",
      message: "Origen no permitido.",
    }, 403);
  }

  try {
    const forwarded = req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "desconocida";
    const ip = forwarded.split(",")[0].trim() || "desconocida";

    if (!permitirPorLimite(`ip:${ip}`, 20, 10 * 60_000)) {
      return jsonResponse(req, {
        ok: false,
        code: "RATE_LIMITED",
        message: "Demasiadas solicitudes. Intenta nuevamente en unos minutos.",
      }, 429);
    }

    const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const evolutionUrl = (Deno.env.get("EVOLUTION_API_URL") || Deno.env.get("EVOLUTION_URL") || "").replace(/\/+$/, "");
    const evolutionKey = Deno.env.get("EVOLUTION_API_KEY") || "";

    if (!supabaseUrl || !serviceRoleKey) {
      console.error("registrar-inscripcion: configuración de entorno incompleta");
      return jsonResponse(req, {
        ok: false,
        code: "SERVER_CONFIG",
        message: "El servicio de inscripciones no está configurado correctamente.",
      }, 500);
    }

    let body: Record<string, unknown>;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(req, {
        ok: false,
        code: "INVALID_BODY",
        message: "Solicitud inválida.",
      }, 400);
    }

    if (!body || typeof body !== "object") {
      return jsonResponse(req, {
        ok: false,
        code: "INVALID_BODY",
        message: "Solicitud inválida.",
      }, 400);
    }

    const tiendaSlug = String(body.tienda_slug ?? "ibotstore").trim().toLowerCase() || "ibotstore";
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(tiendaSlug)) {
      return jsonResponse(req, {
        ok: false,
        code: "INVALID_STORE",
        message: "La tienda indicada no es válida.",
      }, 400);
    }

    const nombre = textoRequerido(body.nombre, 3, 120);
    const cedulaLimpia = limpiarCedula(body.cedula);
    const telefono = normalizarTelefonoVE(body.telefono);
    const direccion = textoRequerido(body.direccion, 1, 300);
    const email = validarEmailEntrada(body.email);
    const productoId = String(body.producto_id ?? "").trim();
    const fotoUrl = String(body.foto_url ?? "").trim();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!nombre) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "El nombre completo no es válido." });
    }
    if (cedulaLimpia.length < 5 || cedulaLimpia.length > 20) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "La cédula no es válida." });
    }
    if (!telefono) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "El teléfono debe tener formato venezolano válido." });
    }
    if (!direccion) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "La dirección no es válida." });
    }
    if (!email.ok) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "El correo electrónico no tiene un formato válido." });
    }
    if (!uuidRegex.test(productoId)) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "No se seleccionó un producto válido." });
    }
    if (!esFotoCedulaValida(fotoUrl, cedulaLimpia, supabaseUrl)) {
      return jsonResponse(req, { ok: false, code: "INVALID_INPUT", message: "La foto de la cédula no es válida." });
    }

    if (!permitirPorLimite(`tel:${telefono}`, 5, 10 * 60_000)) {
      return jsonResponse(req, {
        ok: false,
        code: "RATE_LIMITED",
        message: "Demasiadas solicitudes para este teléfono. Intenta nuevamente en unos minutos.",
      }, 429);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: tienda, error: tiendaError } = await supabaseAdmin
      .from("tiendas")
      .select("id, slug, nombre, dominio, activa")
      .eq("slug", tiendaSlug)
      .eq("activa", true)
      .maybeSingle();

    if (tiendaError) {
      console.error("registrar-inscripcion: error consultando tienda:", tiendaError.message);
      return jsonResponse(req, {
        ok: false,
        code: "STORE_QUERY_ERROR",
        message: "No se pudo validar la tienda seleccionada.",
      }, 500);
    }

    if (!tienda) {
      return jsonResponse(req, {
        ok: false,
        code: "STORE_NOT_FOUND",
        message: "La tienda indicada no existe o no está activa.",
      }, 404);
    }

    const { data: tiendaConfig } = await supabaseAdmin
      .from("tienda_config")
      .select("nombre, whatsapp, categoria")
      .eq("tienda_id", tienda.id)
      .maybeSingle();

    const { data: whatsappConfig } = await supabaseAdmin
      .from("whatsapp_config")
      .select("instance_name, is_connected")
      .eq("tienda_id", tienda.id)
      .maybeSingle();

    const { data: producto, error: productoError } = await supabaseAdmin
      .from("productos")
      .select("id, modelo, precio_referencia, activo")
      .eq("id", productoId)
      .eq("tienda_id", tienda.id)
      .maybeSingle();

    if (productoError) {
      console.error("registrar-inscripcion: error consultando producto:", productoError.message);
      return jsonResponse(req, {
        ok: false,
        code: "PRODUCT_QUERY_ERROR",
        message: "No se pudo validar el producto seleccionado.",
      }, 500);
    }

    if (!producto || producto.activo === false) {
      return jsonResponse(req, {
        ok: false,
        code: "PRODUCT_NOT_FOUND",
        message: "El producto seleccionado no está disponible.",
      });
    }

    const precio = Number(producto.precio_referencia);
    if (!Number.isFinite(precio) || precio <= 0) {
      return jsonResponse(req, {
        ok: false,
        code: "INVALID_PRODUCT_PRICE",
        message: "El producto no tiene un precio válido.",
      });
    }

    const fechaInicio = fechaHoyVenezuela();
    const { data: rpcRes, error: rpcError } = await supabaseAdmin.rpc("registrar_solicitud_inscripcion", {
      p_tienda_id: tienda.id,
      p_nombre_completo: nombre,
      p_cedula: cedulaLimpia,
      p_telefono_whatsapp: telefono,
      p_direccion: direccion,
      p_email: email.value,
      p_foto_cedula: fotoUrl,
      p_producto_id: productoId,
      p_grupo: "Por Asignar",
      p_precio_acordado: 0,
      p_cantidad_cuotas: 10,
      p_valor_cuota: 0,
      p_frecuencia: "Mensual",
      p_fecha_inicio: fechaInicio,
    });

    if (rpcError) {
      console.error("registrar-inscripcion: error en RPC:", rpcError.message);
      return jsonResponse(req, {
        ok: false,
        code: "RPC_ERROR",
        message: "No se pudo registrar la solicitud. Intenta nuevamente.",
      }, 500);
    }

    if (!rpcRes || rpcRes.ok !== true) {
      return jsonResponse(req, {
        ok: false,
        code: rpcRes?.code || "INVALID_INPUT",
        message: rpcRes?.message || "No se pudo completar la solicitud.",
      });
    }

    let ventaInfo: any = null;
    try {
      const { data, error } = await supabaseAdmin
        .from("ventas")
        .select(`
          numero_orden_entrega,
          precio_acordado,
          cantidad_cuotas,
          valor_cuota,
          frecuencia,
          grupo,
          clientes ( nombre_completo, cedula, telefono_whatsapp, direccion, email, foto_cedula ),
          productos ( modelo )
        `)
        .eq("id", rpcRes.venta_id)
        .eq("tienda_id", tienda.id)
        .maybeSingle();

      if (error) console.warn("registrar-inscripcion: no se pudo leer la venta creada:", error.message);
      else ventaInfo = data;
    } catch (error) {
      console.warn("registrar-inscripcion: excepción leyendo la venta creada:", error);
    }

    const clienteInfo = first<any>(ventaInfo?.clientes) || {};
    const productoInfo = first<any>(ventaInfo?.productos) || {};
    const telefonoCliente = normalizarTelefonoVE(clienteInfo.telefono_whatsapp || telefono) || telefono;
    const nombreCliente = String(clienteInfo.nombre_completo || nombre).trim();
    const modelo = String(productoInfo.modelo || producto.modelo || "Producto").trim();
    const cedulaFinal = String(clienteInfo.cedula || cedulaLimpia);
    const direccionFinal = String(clienteInfo.direccion || direccion);
    const emailFinal = clienteInfo.email || email.value || "";
    const fotoFinal = String(clienteInfo.foto_cedula || fotoUrl);
    const orden = ventaInfo?.numero_orden_entrega ?? rpcRes.numero_orden_entrega ?? "";
    const monto = Number(ventaInfo?.precio_acordado ?? precio);
    const cuota = Number(ventaInfo?.valor_cuota ?? (monto / 10));

    const nombreTienda = String(tiendaConfig?.nombre || tienda.nombre || "Tienda").trim();
    const baseSitio = buildSiteBase(req, tienda.dominio || "ibotstore.san.co.ve");
    const enlacePortal = `${baseSitio}/cliente.html?tel=${encodeURIComponent(telefonoCliente)}&tienda=${encodeURIComponent(tienda.slug)}`;

    const mensajePreinscrito = `¡Hola, ${nombreCliente}! 👋\n\n` +
      `Recibimos tu solicitud de inscripción en *${nombreTienda}* para el producto *${modelo}*.\n\n` +
      `Tu solicitud quedó registrada y está *en revisión*. Puedes consultar tu solicitud y tu cuota de inscripción en tu portal:\n${enlacePortal}\n\n` +
      `Te avisaremos por aquí cuando sea aprobada y se te asigne un grupo.\n\n` +
      `¡Gracias por confiar en nosotros!`;

    const mensajeAdmin = `*¡NUEVA INSCRIPCIÓN DESDE EL CATÁLOGO!*\n\n` +
      `📱 *Producto:* ${modelo}\n` +
      `💰 *Precio Ref:* $${monto.toFixed(2)} (Cuota est.: $${cuota.toFixed(2)})\n` +
      `🧾 *Solicitud:* #${orden}\n` +
      `👤 *Cliente:* ${nombreCliente}\n` +
      `🪪 *Cédula:* ${cedulaFinal}\n` +
      `📞 *Teléfono:* ${telefonoCliente}\n` +
      `📍 *Dirección:* ${direccionFinal}\n` +
      `📧 *Correo:* ${emailFinal || "No proporcionado"}\n` +
      `🖼️ *Cédula Adjunta:* ${fotoFinal}\n\n` +
      `_La solicitud ha sido registrada con estado pendiente de aprobación._`;

    let notificadoPreinscrito = false;
    let notificadoAdmin = false;
    const evolutionInstance = String(whatsappConfig?.instance_name || "");
    const adminPhone = normalizarTelefonoVE(tiendaConfig?.whatsapp || Deno.env.get("ADMIN_WHATSAPP") || "");
    const puedeNotificar = Boolean(evolutionInstance && evolutionUrl && evolutionKey);

    if (puedeNotificar) {
      notificadoPreinscrito = await enviarTextoEvolution({
        supabaseAdmin,
        tiendaId: tienda.id,
        url: evolutionUrl,
        key: evolutionKey,
        instance: evolutionInstance,
        destino: telefonoCliente,
        texto: mensajePreinscrito,
        tipo: "confirmacion_solicitud_inscripcion",
      });

      if (adminPhone) {
        notificadoAdmin = await enviarTextoEvolution({
          supabaseAdmin,
          tiendaId: tienda.id,
          url: evolutionUrl,
          key: evolutionKey,
          instance: evolutionInstance,
          destino: adminPhone,
          texto: mensajeAdmin,
          tipo: "nueva_inscripcion_catalogo",
        });
      }
    }

    return jsonResponse(req, {
      ok: true,
      message: `¡Solicitud enviada con éxito, ${nombreCliente}!\nTu inscripción para ${modelo} ha sido registrada correctamente.`,
      cliente_id: rpcRes.cliente_id,
      venta_id: rpcRes.venta_id,
      numero_orden_entrega: rpcRes.numero_orden_entrega,
      notificaciones: {
        preinscrito: notificadoPreinscrito,
        admin: notificadoAdmin,
      },
    });
  } catch (error) {
    console.error("registrar-inscripcion: error no controlado:", error);
    return jsonResponse(req, {
      ok: false,
      code: "INTERNAL_ERROR",
      message: "No se pudo procesar la solicitud. Intenta nuevamente.",
    }, 500);
  }
});
