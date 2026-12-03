import { supabaseClient } from './supabaseClient.js';
import { enviarMensajeWhatsAppAPI } from './whatsapp.js';

export async function actualizarContadorAprobaciones() {
    try {
        const { count, error } = await supabaseClient
            .from('cuotas')
            .select('id', { count: 'exact', head: true })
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
            id, numero_cuota, monto_esperado, fecha_vencimiento, metodo_pago, referencia_pago,
            ventas (
                grupo, numero_orden_entrega,
                clientes ( nombre_completo, telefono_whatsapp, cedula ),
                productos ( modelo )
            )
        `)
        .eq('pagada', false)
        .eq('estado_verificacion', 'en_revision')
        .order('fecha_vencimiento', { ascending: true });

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-rose-400 py-4">Error: ${error.message}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        contenedor.innerHTML = `
            <div class="text-center py-8 space-y-2">
                <p class="text-emerald-400 font-semibold text-xs">✅ ¡Todo al día!</p>
                <p class="text-slate-400 text-[11px]">No hay pagos pendientes de aprobación manual.</p>
            </div>
        `;
        actualizarContadorAprobaciones();
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(c => {
        const venta = c.ventas || {};
        const cliente = venta.clientes || {};
        const prod = venta.productos ? venta.productos.modelo : 'N/D';

        const card = document.createElement('div');
        card.className = "bg-slate-900 border border-amber-700/50 p-3.5 rounded-xl space-y-2.5 shadow";
        card.innerHTML = `
            <div class="flex justify-between items-start border-b border-slate-800 pb-2">
                <div>
                    <span class="text-[10px] bg-amber-950 text-amber-300 border border-amber-800 px-2 py-0.5 rounded font-bold">
                        ${venta.grupo || 'General'} • Orden #${venta.numero_orden_entrega || '0'}
                    </span>
                    <h4 class="font-bold text-white text-sm mt-1">${cliente.nombre_completo || 'Sin nombre'}</h4>
                    <p class="text-[11px] text-slate-400">C.I: ${cliente.cedula || 'N/D'} • ${prod}</p>
                </div>
                <div class="text-right">
                    <span class="text-base font-bold text-emerald-400 block">$${c.monto_esperado}</span>
                    <span class="text-[10px] text-slate-400">Cuota N° ${c.numero_cuota}</span>
                </div>
            </div>

            <div class="bg-slate-950 border border-slate-800 p-2.5 rounded-lg space-y-1 text-[11px]">
                <div class="flex justify-between">
                    <span class="text-slate-400">Método / Banco:</span>
                    <strong class="text-slate-200">${c.metodo_pago || 'N/D'}</strong>
                </div>
                <div class="flex justify-between">
                    <span class="text-slate-400">N° Referencia:</span>
                    <strong class="text-amber-300 font-mono select-all">${c.referencia_pago || 'N/D'}</strong>
                </div>
                <div class="flex justify-between">
                    <span class="text-slate-400">Vencimiento cuota:</span>
                    <span class="text-slate-300">${c.fecha_vencimiento}</span>
                </div>
            </div>

            <div class="grid grid-cols-2 gap-2 pt-1">
                <button onclick="aprobarPagoManual('${c.id}', '${cliente.telefono_whatsapp || ''}', '${(cliente.nombre_completo || '').replace(/'/g, '')}', ${c.numero_cuota}, ${c.monto_esperado}, '${(c.metodo_pago || '').replace(/'/g, '')}', '${(c.referencia_pago || '').replace(/'/g, '')}')" class="bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 shadow transition">
                    <i data-lucide="check" class="w-4 h-4"></i> Aprobar Pago
                </button>
                <button onclick="rechazarPagoManual('${c.id}', '${cliente.telefono_whatsapp || ''}', '${(cliente.nombre_completo || '').replace(/'/g, '')}', ${c.numero_cuota}, '${(c.referencia_pago || '').replace(/'/g, '')}')" class="bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-300 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1 transition">
                    <i data-lucide="x-circle" class="w-4 h-4"></i> Rechazar
                </button>
            </div>
        `;
        contenedor.appendChild(card);
    });
    lucide.createIcons();
    actualizarContadorAprobaciones();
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
        const msgRecibo = `✅ *IbotStore - Pago Verificado y Aprobado*\n\nHola *${nombreCliente}*, hemos confirmado en nuestra cuenta bancaria tu pago vía *${metodo}* (Ref: *${ref}*) correspondiente a tu cuota N° *${numCuota}* por *$${monto}*.\n\n¡Tu cuota ha sido acreditada! Gracias por tu puntualidad.`;
        await enviarMensajeWhatsAppAPI(telefono, msgRecibo, 'confirmacion_pago');
    } else {
        alert('✅ Pago aprobado y cuota acreditada.');
    }

    cargarPagosPorAprobar();
}

export async function rechazarPagoManual(cuotaId, telefono, nombreCliente, numCuota, ref) {
    if (!confirm(`¿Seguro que deseas rechazar el reporte (Ref: ${ref}) de ${nombreCliente}? La cuota volverá a estado pendiente.`)) return;

    const { error } = await supabaseClient
        .from('cuotas')
        .update({
            pagada: false,
            referencia_pago: null,
            metodo_pago: null,
            estado_verificacion: 'rechazado'
        })
        .eq('id', cuotaId);

    if (error) {
        alert('Error al rechazar el reporte: ' + error.message);
        return;
    }

    if (telefono && confirm('¿Deseas notificar al cliente por WhatsApp que su comprobante fue rechazado para que lo vuelva a enviar?')) {
        const msgRechazo = `⚠️ *IbotStore - Comprobante No Verificado*\n\nHola *${nombreCliente}*, no pudimos confirmar en nuestra cuenta bancaria el pago reportado con referencia *${ref}* para tu cuota N° *${numCuota}*.\n\nPor favor verifica los datos de la transferencia y vuelve a reportarlo desde tu portal de cliente.`;
        await enviarMensajeWhatsAppAPI(telefono, msgRechazo, 'rechazo_pago');
    } else {
        alert('Reporte rechazado. La cuota volvió a estar disponible para reportar.');
    }

    cargarPagosPorAprobar();
}
