import { supabaseClient } from '../config/supabase.js';
import { getTiendaId, getTiendaNombre } from '../config/tienda.js';
import { enviarMensajeWhatsAppAPI } from '../services/whatsapp.js';
import { escaparHtml } from '../utils/seguridad.js';

export async function actualizarContadorAprobaciones() {
    try {
        const { count, error } = await supabaseClient
            .from('cuotas')
            .select('id, ventas!inner(tienda_id)', { count: 'exact', head: true })
            .eq('ventas.tienda_id', getTiendaId())
            .eq('pagada', false)
            .eq('estado_verificacion', 'en_revision');

        const badge = document.getElementById('badge-por-aprobar');
        if (!badge) return;

        if (!error && count && count > 0) {
            badge.innerText = count;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    } catch (e) {
        console.warn('Error contando pagos por aprobar:', e);
    }
}

export function abrirModalAprobaciones() {
    document.getElementById('modal-aprobaciones').classList.remove('hidden');
    cargarPagosPorAprobar();
}

export function cerrarModalAprobaciones() {
    document.getElementById('modal-aprobaciones').classList.add('hidden');
}

export async function cargarPagosPorAprobar() {
    const contenedor = document.getElementById('lista-pagos-por-aprobar');
    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-6">Consultando reportes pendientes...</p>';

    const { data, error } = await supabaseClient
        .from('cuotas')
        .select(`
            id, numero_cuota, monto_esperado, fecha_vencimiento, metodo_pago, referencia_pago, monto_pagado_bs,
            ventas!inner (
                tienda_id,
                grupo, numero_orden_entrega,
                clientes ( nombre_completo, telefono_whatsapp, cedula ),
                productos ( modelo )
            )
        `)
        .eq('ventas.tienda_id', getTiendaId())
        .eq('pagada', false)
        .eq('estado_verificacion', 'en_revision')
        .order('fecha_vencimiento', { ascending: true });

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-rose-400 py-4">Error: ${escaparHtml(error.message)}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        contenedor.innerHTML = `
            <div class="text-center py-8 space-y-2">
                <p class="text-emerald-400 font-semibold text-xs">✅ ¡Todo al día!</p>
                <p class="text-slate-400 text-[11px]">No hay pagos pendientes de aprobación manual.</p>
            </div>
        `;
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(c => {
        const venta = c.ventas || {};
        const cliente = venta.clientes || {};
        const prod = venta.productos ? venta.productos.modelo : 'N/D';
        const grupo = escaparHtml(venta.grupo || 'General');
        const orden = escaparHtml(venta.numero_orden_entrega || '0');
        const nombreSeguro = escaparHtml(cliente.nombre_completo || 'Sin nombre');
        const cedula = escaparHtml(cliente.cedula || 'N/D');
        const producto = escaparHtml(prod);
        const monto = escaparHtml(c.monto_esperado);
        const numeroCuota = escaparHtml(c.numero_cuota);
        const fechaVencimiento = escaparHtml(c.fecha_vencimiento);
        const metodoSeguro = escaparHtml(c.metodo_pago || 'N/D');
        const referenciaSegura = escaparHtml(c.referencia_pago || 'N/D');
        const montoBsTexto =
            c.monto_pagado_bs === null || c.monto_pagado_bs === undefined
                ? 'No informado'
                : 'Bs ' + Number(c.monto_pagado_bs).toLocaleString('es-VE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                  });
        const montoBsSeguro = escaparHtml(montoBsTexto);

        const card = document.createElement('div');
        card.className = 'bg-slate-900 border border-amber-700/50 p-3.5 rounded-xl space-y-2.5 shadow';
        card.innerHTML = `
            <div class="flex justify-between items-start border-b border-slate-800 pb-2">
                <div>
                    <span class="text-[10px] bg-amber-950 text-amber-300 border border-amber-800 px-2 py-0.5 rounded font-bold">
                        ${grupo} • Orden #${orden}
                    </span>
                    <h4 class="font-bold text-white text-sm mt-1">${nombreSeguro}</h4>
                    <p class="text-[11px] text-slate-400">C.I: ${cedula} • ${producto}</p>
                </div>
                <div class="text-right">
                    <span class="text-base font-bold text-emerald-400 block">$${monto}</span>
                    <span class="text-[10px] text-slate-400">Cuota N° ${numeroCuota}</span>
                </div>
            </div>

            <div class="bg-slate-950 border border-slate-800 p-2.5 rounded-lg space-y-1 text-[11px]">
                <div class="flex justify-between">
                    <span class="text-slate-400">Método / Banco:</span>
                    <strong class="text-slate-200">${metodoSeguro}</strong>
                </div>
                <div class="flex justify-between">
                    <span class="text-slate-400">N° Referencia:</span>
                    <strong class="text-amber-300 font-mono select-all">${referenciaSegura}</strong>
                </div>
                <div class="flex justify-between">
                    <span class="text-slate-400">Monto pagado en Bs:</span>
                    <strong class="text-emerald-300">${montoBsSeguro}</strong>
                </div>
                <div class="flex justify-between">
                    <span class="text-slate-400">Vencimiento cuota:</span>
                    <span class="text-slate-300">${fechaVencimiento}</span>
                </div>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-1">
                <button type="button" data-action="aprobar" class="bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow transition">
                    <i data-lucide="check" class="w-4 h-4"></i> Aprobar Pago
                </button>
                <button type="button" data-action="rechazar" class="bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-300 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition">
                    <i data-lucide="x-circle" class="w-4 h-4"></i> Rechazar
                </button>
            </div>
        `;
        card.querySelector('[data-action="aprobar"]').addEventListener('click', () => {
            aprobarPagoManual(
                c.id,
                cliente.telefono_whatsapp || '',
                cliente.nombre_completo || '',
                c.numero_cuota,
                c.monto_esperado,
                c.metodo_pago || '',
                c.referencia_pago || ''
            );
        });
        card.querySelector('[data-action="rechazar"]').addEventListener('click', () => {
            rechazarPagoManual(
                c.id,
                cliente.telefono_whatsapp || '',
                cliente.nombre_completo || '',
                c.numero_cuota,
                c.referencia_pago || ''
            );
        });
        contenedor.appendChild(card);
    });
    window.lucide.createIcons();
}

export async function aprobarPagoManual(cuotaId, telefono, nombreCliente, numCuota, monto, metodo, ref) {
    if (!confirm(`¿Confirmas que verificaste en el banco la referencia ${ref} por $${monto} de ${nombreCliente}?`)) return;

    const { error } = await supabaseClient
        .from('cuotas')
        .update({
            pagada: true,
            fecha_pago: new Date().toISOString(),
            estado_verificacion: 'aprobado_manual'
        })
        .eq('id', cuotaId);

    if (error) {
        alert('Error al aprobar el pago: ' + error.message);
        return;
    }

    if (telefono) {
        const msgRecibo = `✅ *${getTiendaNombre()} - Pago Verificado y Aprobado*\n\nHola *${nombreCliente}*, hemos confirmado en nuestra cuenta bancaria tu pago vía *${metodo}* (Ref: *${ref}*) correspondiente a tu cuota N° *${numCuota}* por *$${monto}*.\n\n¡Tu cuota ha sido acreditada! Gracias por tu puntualidad.`;
        await enviarMensajeWhatsAppAPI(telefono, msgRecibo, 'confirmacion_pago');
    } else {
        alert('✅ Pago aprobado y cuota acreditada.');
    }

    await Promise.all([
        cargarPagosPorAprobar(),
        cargarCuotasPendientes(),
        actualizarContadorAprobaciones()
    ]);
}

export async function rechazarPagoManual(cuotaId, telefono, nombreCliente, numCuota, ref) {
    if (!confirm(`¿Seguro que deseas rechazar el reporte (Ref: ${ref}) de ${nombreCliente}? La cuota volverá a estado pendiente.`)) return;

    const { error } = await supabaseClient
        .from('cuotas')
        .update({
            pagada: false,
            referencia_pago: null,
            metodo_pago: null,
            monto_pagado_bs: null,
            referencia_mercantil: null,
            conciliado_en: null,
            estado_verificacion: 'rechazado'
        })
        .eq('id', cuotaId);

    if (error) {
        alert('Error al rechazar el reporte: ' + error.message);
        return;
    }

    if (telefono && confirm('¿Deseas notificar al cliente por WhatsApp que su comprobante fue rechazado para que lo vuelva a enviar?')) {
        const msgRechazo = `⚠️ *${getTiendaNombre()} - Comprobante No Verificado*\n\nHola *${nombreCliente}*, no pudimos confirmar en nuestra cuenta bancaria el pago reportado con referencia *${ref}* para tu cuota N° *${numCuota}*.\n\nPor favor verifica los datos de la transferencia y vuelve a reportarlo desde tu portal de cliente.`;
        await enviarMensajeWhatsAppAPI(telefono, msgRechazo, 'rechazo_pago');
    } else {
        alert('Reporte rechazado. La cuota volvió a estar disponible para reportar.');
    }

    await Promise.all([
        cargarPagosPorAprobar(),
        actualizarContadorAprobaciones()
    ]);
}

export async function cargarCuotasPendientes() {
    const contenedor = document.getElementById('lista-cuotas');
    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Buscando cobros...</p>';

    const { data, error } = await supabaseClient
        .from('cuotas')
        .select(`
            id, numero_cuota, monto_esperado, fecha_vencimiento, pagada, estado_verificacion, monto_pagado_bs,
            ventas!inner (
                tienda_id,
                grupo, numero_orden_entrega,
                clientes ( nombre_completo, telefono_whatsapp, cedula ),
                productos ( modelo )
            )
        `)
        .eq('ventas.tienda_id', getTiendaId())
        .eq('pagada', false)
        .order('fecha_vencimiento', { ascending: true })
        .limit(30);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${escaparHtml(error.message)}</p>`;
        return;
    }

    document.getElementById('contador-pendientes').innerText = `${data.length} pendientes`;
    if (data.length === 0) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-8">¡Excelente! No hay cuotas pendientes.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(cuota => {
        const venta = cuota.ventas || {};
        const cliente = venta.clientes || {};
        const producto = venta.productos || {};
        const nombreGrupo = escaparHtml(venta.grupo || 'General');
        const orden = escaparHtml(venta.numero_orden_entrega || 'N/D');
        const nombreCliente = escaparHtml(cliente.nombre_completo || 'Sin nombre');
        const cedula = escaparHtml(cliente.cedula || 'N/D');
        const nombreProducto = escaparHtml(producto.modelo || 'N/D');
        const numeroCuota = escaparHtml(cuota.numero_cuota);
        const monto = escaparHtml(cuota.monto_esperado);
        const fechaVencimiento = escaparHtml(cuota.fecha_vencimiento);
        const enRevision = cuota.estado_verificacion === 'en_revision';
        const montoBsTexto =
            cuota.monto_pagado_bs === null || cuota.monto_pagado_bs === undefined
                ? ''
                : 'Bs ' + Number(cuota.monto_pagado_bs).toLocaleString('es-VE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                  });

        const tRec = `🔔 *${getTiendaNombre()} - Recordatorio de Cuota*\n\nHola *${cliente.nombre_completo}*, te recordamos tu cuota N° *${cuota.numero_cuota}* por *$${cuota.monto_esperado}* con vencimiento el *${cuota.fecha_vencimiento}*.\n¡Atentos a tu pago!`;
        const tCon = `✅ *${getTiendaNombre()} - Pago Recibido*\n\nHola *${cliente.nombre_completo}*, confirmamos recibido el pago de tu cuota N° *${cuota.numero_cuota}* por *$${cuota.monto_esperado}*.\n¡Gracias por tu puntualidad!`;

        const card = document.createElement('div');
        card.className = 'bg-slate-800 border border-slate-700/60 p-4 rounded-xl shadow-md space-y-2';
        card.innerHTML = `
            <div class="flex justify-between items-center border-b border-slate-700/50 pb-2">
                <span class="text-xs bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                    <i data-lucide="layers" class="w-3 h-3"></i> ${nombreGrupo}
                </span>
                <span class="text-xs text-slate-400">Orden #${orden}</span>
            </div>
            <div class="flex justify-between items-start pt-1">
                <div>
                    <div class="flex items-center gap-1.5">
                        <span class="text-xs text-emerald-400 font-semibold">Cuota ${numeroCuota}</span>
                        ${enRevision ? '<span class="text-[9px] bg-amber-950 text-amber-300 border border-amber-700 px-1.5 py-0.2 rounded font-bold">En Revisión</span>' : ''}
                    </div>
                    <h3 class="font-bold text-base text-white mt-0.5">${nombreCliente}</h3>
                    <p class="text-xs text-slate-400">Cédula: ${cedula} | Prod: ${nombreProducto}</p>
                    ${enRevision && montoBsTexto ? `<p class="text-xs text-sky-300 mt-0.5">Monto reportado: ${escaparHtml(montoBsTexto)}</p>` : ''}
                </div>
                <div class="text-right">
                    <span class="text-base font-bold text-white">$${monto}</span>
                    <p class="text-xs text-slate-400 mt-0.5">Vence: ${fechaVencimiento}</p>
                </div>
            </div>
            
            <button type="button" data-action="marcar-pagada" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-sm font-medium transition flex items-center justify-center gap-1 shadow">
                <i data-lucide="check-circle" class="w-4 h-4"></i> Registrar Pago
            </button>

            <div class="grid grid-cols-2 gap-2 mt-2">
                <button type="button" data-action="recordar" class="bg-slate-700 hover:bg-slate-600 text-slate-200 hover:text-white py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition cursor-pointer">
                    <i data-lucide="message-circle" class="w-4 h-4 text-amber-400"></i> Recordar
                </button>
                <button type="button" data-action="avisar-pago" class="bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-800/60 text-emerald-300 py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition cursor-pointer">
                    <i data-lucide="send" class="w-4 h-4 text-emerald-400"></i> Avisar Pago
                </button>
            </div>
        `;
        card.querySelector('[data-action="marcar-pagada"]').addEventListener('click', () => marcarPagada(cuota.id));
        card.querySelector('[data-action="recordar"]').addEventListener('click', () => {
            enviarMensajeWhatsAppAPI(cliente.telefono_whatsapp, tRec, 'recordatorio_cuota');
        });
        card.querySelector('[data-action="avisar-pago"]').addEventListener('click', () => {
            enviarMensajeWhatsAppAPI(cliente.telefono_whatsapp, tCon, 'confirmacion_pago');
        });
        contenedor.appendChild(card);
    });
    window.lucide.createIcons();
}

export async function marcarPagada(cuotaId) {
    if (!confirm('¿Confirmas que recibiste el pago de esta cuota?')) return;
    const { error } = await supabaseClient
        .from('cuotas')
        .update({
            pagada: true,
            fecha_pago: new Date().toISOString(),
            estado_verificacion: 'aprobado_manual'
        })
        .eq('id', cuotaId);
    if (error) alert('Error: ' + error.message);
    else await cargarCuotasPendientes();
}
