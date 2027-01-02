import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MAX_MOVIMIENTOS = 500;
const SIGNOS = new Set(["credito", "debito", "desconocido"]);
const TIPO_LOG_CONFIRMACION = "confirmacion_pago_mercantil";

type Signo = "credito" | "debito" | "desconocido";

interface MovimientoNormalizado {
  fecha_movimiento: string;
  referencia: string;
  descripcion: string | null;
  monto_bs: number;
  signo: Signo;
  tipo: string;
  origen: string;
}

interface MovimientoRow {
  id: string;
  fecha_movimiento: string;
  referencia: string;
  monto_bs: number | string;
  signo: Signo;
  estado_conciliacion: string;
}

interface CuotaRow {
  id: string;
  venta_id: string;
  numero_cuota: number;
  monto_esperado: number | string;
  metodo_pago: string | null;
  referencia_pago: string;
  monto_pagado_bs: number | string;
  ventas: unknown;
}

interface Resumen {
  recibidos: number;
  guardados: number;
  invalidos: number;
  ignorados: number;
  conciliados: number;
  ambiguos: number;
  sin_coincidencia: number;
  cuotas_pendientes: number;
  notificaciones_enviadas: number;
  notificaciones_fallidas: number;
  errores: number;
}

function respuesta(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function tokensIguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function fechaValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
}

function normalizarMovimiento(
  entrada: unknown,
): { ok: true; valor: MovimientoNormalizado } | { ok: false; error: string } {
  if (!entrada || typeof entrada !== "object") {
    return { ok: false, error: "Movimiento inválido" };
  }

  const m = entrada as Record<string, unknown>;

  const fecha = String(m.fecha_movimiento ?? "").trim();
  if (!fechaValida(fecha)) return { ok: false, error: "Fecha inválida" };

  const referencia = String(m.referencia ?? "").replace(/\s+/g, "").trim();
  if (!/^[A-Za-z0-9]{4,64}$/.test(referencia)) {
    return { ok: false, error: "Referencia inválida" };
  }

  const monto = Number(m.monto_bs);
  if (!Number.isFinite(monto) || monto <= 0 || monto > 999999999999.99) {
    return { ok: false, error: "Monto inválido" };
  }
  const montoRedondeado = Math.round(monto * 100) / 100;
  if (montoRedondeado <= 0) return { ok: false, error: "Monto inválido" };

  const signoRaw = String(m.signo ?? "desconocido").trim().toLowerCase();
  const signo: Signo = SIGNOS.has(signoRaw) ? (signoRaw as Signo) : "desconocido";

  const descripcionRaw = String(m.descripcion ?? "").replace(/\s+/g, " ").trim();
  const descripcion = descripcionRaw ? descripcionRaw.slice(0, 300) : null;

  const tipoRaw = String(m.tipo ?? "")
    .replace(/[^\p{L}\p{N}_ -]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

  return {
    ok: true,
    valor: {
      fecha_movimiento: fecha,
      referencia,
      descripcion,
      monto_bs: montoRedondeado,
      signo,
      tipo: tipoRaw || signo,
      origen: "lector_local",
    },
  };
}

// Regla de conciliación: monto en Bs idéntico (2 decimales) + últimos 4 dígitos
// de la referencia. Ambos datos son obligatorios.
function claveConciliacion(monto: unknown, referencia: unknown): string | null {
  const n = Number(monto);
  if (!Number.isFinite(n) || n <= 0) return null;

  const digitos = String(referencia ?? "").replace(/\D/g, "");
  if (digitos.length < 4) return null;

  return `${n.toFixed(2)}|${digitos.slice(-4)}`;
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function normalizarTelefonoVE(valor: unknown): string | null {
  const digitos = String(valor ?? "").replace(/\D/g, "");
  if (/^04\d{9}$/.test(digitos)) return `58${digitos.slice(1)}`;
  if (/^58\d{10}$/.test(digitos)) return digitos;
  if (/^0058\d{10}$/.test(digitos)) return digitos.slice(2);
  return null;
}

function formatearMontoBs(valor: number): string {
  try {
    return valor.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  } catch {
    return valor.toFixed(2);
  }
}

function obtenerClienteDeCuota(cuota: CuotaRow): { nombre: string; telefono: string } {
  const venta = first(
    cuota.ventas as Record<string, unknown> | Array<Record<string, unknown>> | null,
  );
  const cliente = venta
    ? first(venta.clientes as Record<string, unknown> | Array<Record<string, unknown>> | null)
    : null;

  return {
    nombre: String(cliente?.nombre_completo ?? "").trim(),
    telefono: String(cliente?.telefono_whatsapp ?? "").trim(),
  };
}

function construirMensajeConfirmacion(cuota: CuotaRow, nombre: string): string {
  const numeroCuota = cuota.numero_cuota;
  const montoUsd = Number(cuota.monto_esperado).toFixed(2);
  const montoBs = formatearMontoBs(Number(cuota.monto_pagado_bs));
  const metodo = String(cuota.metodo_pago || "Pago Móvil").trim();
  const referencia = String(cuota.referencia_pago || "").trim();
  const nombreCliente = nombre || "cliente";

  return (
    `✅ *IbotStore - Pago Verificado y Aprobado*\n\n` +
    `Hola *${nombreCliente}*, hemos confirmado en nuestra cuenta bancaria Mercantil tu pago vía *${metodo}* ` +
    `(Ref: *${referencia}*) correspondiente a tu cuota N° *${numeroCuota}* por *$${montoUsd}* ` +
    `(monto pagado: *Bs ${montoBs}*).\n\n` +
    `¡Tu cuota ha sido acreditada! Gracias por tu puntualidad.`
  );
}

async function registrarLogWhatsApp(
  supabaseAdmin: ReturnType<typeof createClient>,
  destino: string,
  texto: string,
  estado: "enviado" | "error",
  respuesta: unknown,
) {
  try {
    await supabaseAdmin.from("whatsapp_logs").insert([{
      cliente_telefono: destino || "sin_telefono",
      mensaje: texto.slice(0, 4000),
      tipo: TIPO_LOG_CONFIRMACION,
      estado,
      respuesta_api: respuesta,
    }]);
  } catch (error) {
    console.warn("No se pudo registrar log de WhatsApp:", error);
  }
}

async function enviarTextoEvolution(params: {
  supabaseAdmin: ReturnType<typeof createClient>;
  url: string;
  key: string;
  instance: string;
  destino: string;
  texto: string;
}): Promise<boolean> {
  const { supabaseAdmin, url, key, instance, destino, texto } = params;
  let ultimoError = "Error desconocido";

  for (let intento = 1; intento <= 2; intento++) {
    let respuesta: Record<string, unknown> | null = null;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);

      try {
        const res = await fetch(`${url}/message/sendText/${encodeURIComponent(instance)}`, {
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
          await registrarLogWhatsApp(supabaseAdmin, destino, texto, "enviado", respuesta);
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

  await registrarLogWhatsApp(supabaseAdmin, destino, texto, "error", { error: ultimoError });
  return false;
}

async function notificarPagoConciliado(params: {
  supabaseAdmin: ReturnType<typeof createClient>;
  cuota: CuotaRow;
  evolutionUrl: string;
  evolutionKey: string;
  evolutionInstance: string;
}): Promise<boolean> {
  const { supabaseAdmin, cuota, evolutionUrl, evolutionKey, evolutionInstance } = params;
  const cliente = obtenerClienteDeCuota(cuota);
  const texto = construirMensajeConfirmacion(cuota, cliente.nombre);
  const destino = normalizarTelefonoVE(cliente.telefono);

  if (!destino) {
    await registrarLogWhatsApp(supabaseAdmin, cliente.telefono || "sin_telefono", texto, "error", {
      error: "Teléfono del cliente inválido o no disponible",
    });
    return false;
  }

  if (!evolutionUrl || !evolutionKey) {
    await registrarLogWhatsApp(supabaseAdmin, destino, texto, "error", {
      error: "Evolution API no configurada",
    });
    return false;
  }

  return await enviarTextoEvolution({
    supabaseAdmin,
    url: evolutionUrl,
    key: evolutionKey,
    instance: evolutionInstance,
    destino,
    texto,
  });
}

serve(async (req) => {
  if (req.method !== "POST") {
    return respuesta({ ok: false, error: "Método no permitido" }, 405);
  }

  const tokenEsperado = Deno.env.get("MERCANTIL_READER_TOKEN") || "";
  const tokenRecibido = req.headers.get("x-reader-token") || "";
  if (!tokenEsperado) {
    return respuesta({ ok: false, error: "Falta configurar MERCANTIL_READER_TOKEN" }, 500);
  }
  if (!tokenRecibido || !tokensIguales(tokenRecibido, tokenEsperado)) {
    return respuesta({ ok: false, error: "No autorizado" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) {
    return respuesta({ ok: false, error: "Configuración de Supabase incompleta" }, 500);
  }

  const evolutionUrl = (Deno.env.get("EVOLUTION_API_URL") || Deno.env.get("EVOLUTION_URL") || "")
    .replace(/\/+$/, "");
  const evolutionKey = Deno.env.get("EVOLUTION_API_KEY") || "";
  const evolutionInstance = Deno.env.get("EVOLUTION_INSTANCE") || "ibotstore";

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return respuesta({ ok: false, error: "JSON inválido" }, 400);
  }

  const lista = (body as { movimientos?: unknown })?.movimientos;
  if (!Array.isArray(lista)) {
    return respuesta({ ok: false, error: "Se esperaba un arreglo 'movimientos'" }, 400);
  }
  if (lista.length > MAX_MOVIMIENTOS) {
    return respuesta({ ok: false, error: `Máximo ${MAX_MOVIMIENTOS} movimientos por envío` }, 413);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const resumen: Resumen = {
    recibidos: lista.length,
    guardados: 0,
    invalidos: 0,
    ignorados: 0,
    conciliados: 0,
    ambiguos: 0,
    sin_coincidencia: 0,
    cuotas_pendientes: 0,
    notificaciones_enviadas: 0,
    notificaciones_fallidas: 0,
    errores: 0,
  };

  // Normalizar y deduplicar por la clave única de la tabla.
  const porClave = new Map<string, MovimientoNormalizado>();
  for (const item of lista) {
    const resultado = normalizarMovimiento(item);
    if (!resultado.ok) {
      resumen.invalidos += 1;
      continue;
    }
    const clave = `${resultado.valor.fecha_movimiento}|${resultado.valor.referencia}|${resultado.valor.monto_bs.toFixed(2)}`;
    porClave.set(clave, resultado.valor);
  }
  const filas = [...porClave.values()];

  if (filas.length > 0) {
    // No se envían estado_conciliacion ni cuota_id: un movimiento ya conciliado
    // conserva su estado. Solo se refrescan los datos descriptivos.
    const { error: upsertError } = await supabase
      .from("movimientos_mercantil")
      .upsert(filas, { onConflict: "fecha_movimiento,referencia,monto_bs" });

    if (upsertError) {
      return respuesta(
        { ok: false, error: "No se pudieron guardar los movimientos", detalle: upsertError.message },
        500,
      );
    }
    resumen.guardados = filas.length;
  }

  // 1) Movimientos pendientes de conciliar (solo créditos).
  const { data: movimientosData, error: movimientosError } = await supabase
    .from("movimientos_mercantil")
    .select("id, fecha_movimiento, referencia, monto_bs, signo, estado_conciliacion")
    .eq("signo", "credito")
    .neq("estado_conciliacion", "conciliado")
    .order("fecha_movimiento", { ascending: false })
    .limit(1000);

  if (movimientosError) {
    return respuesta(
      { ok: false, error: "No se pudieron consultar los movimientos", detalle: movimientosError.message },
      500,
    );
  }

  // 2) Cuotas manuales en revisión que ya tienen monto en Bs.
  const { data: cuotasData, error: cuotasError } = await supabase
    .from("cuotas")
    .select(`
      id, venta_id, numero_cuota, monto_esperado, metodo_pago, referencia_pago, monto_pagado_bs,
      ventas (
        clientes ( nombre_completo, telefono_whatsapp )
      )
    `)
    .eq("pagada", false)
    .eq("estado_verificacion", "en_revision")
    .not("referencia_pago", "is", null)
    .not("monto_pagado_bs", "is", null)
    .gt("monto_pagado_bs", 0)
    .limit(1000);

  if (cuotasError) {
    return respuesta(
      { ok: false, error: "No se pudieron consultar las cuotas", detalle: cuotasError.message },
      500,
    );
  }

  const movimientos = (movimientosData || []) as unknown as MovimientoRow[];
  const cuotas = (cuotasData || []) as unknown as CuotaRow[];
  resumen.cuotas_pendientes = cuotas.length;

  const movimientosPorClave = new Map<string, MovimientoRow[]>();
  for (const movimiento of movimientos) {
    const clave = claveConciliacion(movimiento.monto_bs, movimiento.referencia);
    if (!clave) {
      resumen.ignorados += 1;
      continue;
    }
    const grupo = movimientosPorClave.get(clave) || [];
    grupo.push(movimiento);
    movimientosPorClave.set(clave, grupo);
  }

  const cuotasPorClave = new Map<string, CuotaRow[]>();
  for (const cuota of cuotas) {
    const clave = claveConciliacion(cuota.monto_pagado_bs, cuota.referencia_pago);
    if (!clave) continue;
    const grupo = cuotasPorClave.get(clave) || [];
    grupo.push(cuota);
    cuotasPorClave.set(clave, grupo);
  }

  // 3) Conciliar: solo coincidencia única (1 movimiento y 1 cuota) por clave.
  for (const [clave, grupoMovimientos] of movimientosPorClave) {
    const grupoCuotas = cuotasPorClave.get(clave) || [];
    const ids = grupoMovimientos.map((m) => m.id);

    if (grupoCuotas.length === 0) {
      const { error } = await supabase
        .from("movimientos_mercantil")
        .update({ estado_conciliacion: "sin_coincidencia" })
        .in("id", ids)
        .neq("estado_conciliacion", "conciliado");
      if (error) resumen.errores += 1;
      else resumen.sin_coincidencia += grupoMovimientos.length;
      continue;
    }

    if (grupoMovimientos.length !== 1 || grupoCuotas.length !== 1) {
      const { error } = await supabase
        .from("movimientos_mercantil")
        .update({ estado_conciliacion: "ambiguo" })
        .in("id", ids)
        .neq("estado_conciliacion", "conciliado");
      if (error) resumen.errores += 1;
      else resumen.ambiguos += grupoMovimientos.length;
      continue;
    }

    const movimiento = grupoMovimientos[0];
    const cuota = grupoCuotas[0];
    const ahora = new Date().toISOString();

    // Actualización condicional para evitar acreditar dos veces una cuota.
    const { data: cuotaActualizada, error: updateError } = await supabase
      .from("cuotas")
      .update({
        pagada: true,
        fecha_pago: ahora,
        estado_verificacion: "aprobado_mercantil",
        referencia_mercantil: movimiento.referencia,
        conciliado_en: ahora,
      })
      .eq("id", cuota.id)
      .eq("pagada", false)
      .eq("estado_verificacion", "en_revision")
      .select("id");

    if (updateError) {
      resumen.errores += 1;
      continue;
    }

    const acreditoEstaEjecucion = Array.isArray(cuotaActualizada) && cuotaActualizada.length === 1;
    let conciliadaAhora = acreditoEstaEjecucion;

    // Si otra ejecución concurrente acreditó la cuota primero, verificar que
    // haya sido por este mismo movimiento antes de marcarlo conciliado.
    if (!conciliadaAhora) {
      const { data: cuotaActual } = await supabase
        .from("cuotas")
        .select("pagada, estado_verificacion, referencia_mercantil")
        .eq("id", cuota.id)
        .maybeSingle();

      conciliadaAhora =
        cuotaActual?.pagada === true &&
        cuotaActual?.estado_verificacion === "aprobado_mercantil" &&
        cuotaActual?.referencia_mercantil === movimiento.referencia;
    }

    if (!conciliadaAhora) {
      resumen.errores += 1;
      continue;
    }

    const { error: movimientoError } = await supabase
      .from("movimientos_mercantil")
      .update({ estado_conciliacion: "conciliado", cuota_id: cuota.id })
      .eq("id", movimiento.id)
      .neq("estado_conciliacion", "conciliado");

    if (movimientoError) resumen.errores += 1;
    else resumen.conciliados += 1;

    // La confirmación al cliente se envía una sola vez: solo la ejecución que
    // acreditó la cuota. Si falla el WhatsApp, la cuota permanece pagada.
    if (acreditoEstaEjecucion) {
      const notificada = await notificarPagoConciliado({
        supabaseAdmin: supabase,
        cuota,
        evolutionUrl,
        evolutionKey,
        evolutionInstance,
      });

      if (notificada) resumen.notificaciones_enviadas += 1;
      else resumen.notificaciones_fallidas += 1;
    }
  }

  return respuesta({ ok: true, resumen });
});
