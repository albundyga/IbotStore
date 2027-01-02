import { supabaseClient } from '../config/supabase.js';
import {
    getTiendaId,
    getTiendaNombre,
    getTiendaNombreArchivo,
    construirUrlPortal
} from '../config/tienda.js';
import { obtenerCatalogoProductos } from './productos.js';
import { obtenerConteoVentasActivasPorGrupo } from './grupos.js';
import { generarContratoPDF } from '../services/pdfContrato.js';
import { enviarMensajeWhatsAppAPI, enviarDocumentoWhatsAppAPI } from '../services/whatsapp.js';
import { escaparHtml } from '../utils/seguridad.js';

const CUPO_MAXIMO_GRUPO = 10;

export async function actualizarContadorInscripciones() {
    try {
        const { count, error } = await supabaseClient
            .from('ventas')
            .select('id, clientes!inner(admitido)', { count: 'exact', head: true })
            .eq('tienda_id', getTiendaId())
            .eq('estado', 'por_aprobar')
            .eq('clientes.admitido', false);

        if (error) throw error;

        const badge = document.getElementById('badge-por-admitir');
        if (!badge) return;

        const total = count || 0;
        if (total > 0) {
            badge.textContent = String(total);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    } catch (err) {
        console.error('Error al contar inscripciones pendientes:', err);
    }
}

export async function cargarInscripcionesPendientes() {
    const contenedor = document.getElementById('lista-inscripciones-pendientes');
    if (!contenedor) return;

    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-6">Cargando solicitudes y grupos...</p>';

    try {
        const [{ data: gruposActivos, error: errGrupos }, conteoActivas, { data: ventas, error }] = await Promise.all([
            supabaseClient
                .from('grupos')
                .select('grupo, activo')
                .eq('tienda_id', getTiendaId())
                .eq('activo', true)
                .order('grupo'),
            obtenerConteoVentasActivasPorGrupo(),
            supabaseClient
                .from('ventas')
                .select(`
                    id,
                    grupo,
                    numero_orden_entrega,
                    precio_acordado,
                    cantidad_cuotas,
                    valor_cuota,
                    frecuencia,
                    fecha_inicio,
                    producto_id,
                    clientes (id, nombre_completo, cedula, telefono_whatsapp, direccion, email, admitido)
                `)
                .eq('tienda_id', getTiendaId())
                .eq('estado', 'por_aprobar')
        ]);

        if (errGrupos) throw errGrupos;
        if (error) throw error;

        const pendientes = ventas ? ventas.filter(v => v.clientes && v.clientes.admitido === false) : [];

        if (pendientes.length === 0) {
            contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-6">No hay solicitudes de inscripción pendientes.</p>';
            return;
        }

        const gruposConCupo = (gruposActivos || []).filter(
            g => (conteoActivas[g.grupo] || 0) < CUPO_MAXIMO_GRUPO
        );

        let opcionesGrupos = '<option value="">Seleccione grupo con cupo disponible...</option>';
        if (gruposConCupo.length > 0) {
            gruposConCupo.forEach(g => {
                const activos = conteoActivas[g.grupo] || 0;
                opcionesGrupos += `<option value="${escaparHtml(g.grupo)}">${escaparHtml(g.grupo)} (${activos}/${CUPO_MAXIMO_GRUPO})</option>`;
            });
        }

        contenedor.innerHTML = '';
        pendientes.forEach(v => {
            const cli = v.clientes;
            const idVentaHtml = escaparHtml(v.id);
            const card = document.createElement('div');
            card.className = 'bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2.5';
            card.innerHTML = `
                <div class="flex justify-between items-start">
                    <div>
                        <strong class="text-white text-sm block">${escaparHtml(cli.nombre_completo || 'Sin nombre')}</strong>
                        <span class="text-[10px] text-sky-400 font-mono">Cédula: ${escaparHtml(cli.cedula || 'N/A')}</span>
                    </div>
                    <span class="text-emerald-400 font-bold text-xs">$${Number(v.precio_acordado || 0).toFixed(2)}</span>
                </div>

                <div class="text-[11px] text-slate-300 space-y-0.5">
                    <p><strong>Teléfono:</strong> ${escaparHtml(cli.telefono_whatsapp || 'N/A')}</p>
                    <p><strong>Solicitud Catálogo:</strong> ${escaparHtml(v.grupo || 'N/A')}</p>
                    <p><strong>Dirección:</strong> ${escaparHtml(cli.direccion || 'No especificada')}</p>
                </div>

                <div class="space-y-1 pt-1">
                    <label class="text-[10px] uppercase font-semibold text-emerald-400 block">Asignar Grupo / Tanda Definitiva:</label>
                    <select id="select-grupo-${idVentaHtml}" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-emerald-500">
                        ${opcionesGrupos}
                    </select>
                </div>

                <div class="flex gap-2 pt-2 border-t border-slate-800">
                    <button type="button" data-action="aprobar" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold transition cursor-pointer shadow">
                        Aprobar y Asignar Grupo
                    </button>
                    <button type="button" data-action="rechazar" class="bg-rose-600/80 hover:bg-rose-600 text-white px-3 py-2 rounded-lg text-xs transition cursor-pointer">
                        Rechazar
                    </button>
                </div>
            `;
            card.querySelector('[data-action="aprobar"]').addEventListener('click', () => {
                aprobarInscripcion(cli.id, v.id);
            });
            card.querySelector('[data-action="rechazar"]').addEventListener('click', () => {
                rechazarInscripcion(cli.id, v.id);
            });
            contenedor.appendChild(card);
        });
    } catch (err) {
        console.error('Error cargando inscripciones:', err);
        contenedor.innerHTML = '<p class="text-center text-xs text-rose-400 py-6">Error al cargar las solicitudes.</p>';
    }
}

export async function abrirModalInscripciones() {
    document.getElementById('modal-inscripciones')?.classList.remove('hidden');
    await cargarInscripcionesPendientes();
}

export function cerrarModalInscripciones() {
    document.getElementById('modal-inscripciones')?.classList.add('hidden');
}

export async function aprobarInscripcion(clienteId, ventaId) {
    return aprobarInscripcionConGrupo(clienteId, ventaId);
}

export async function aprobarInscripcionConGrupo(clienteId, ventaId) {
    const selectGrupo = document.getElementById(`select-grupo-${ventaId}`);
    const grupoSeleccionado = selectGrupo ? selectGrupo.value : '';

    if (!grupoSeleccionado) {
        alert('Por favor, selecciona un grupo o tanda para asignar al cliente antes de aprobar.');
        return;
    }

    if (!confirm(`¿Deseas aprobar la inscripción y asignar al participante al grupo "${grupoSeleccionado}"?`)) return;

    try {
        const { data: ventaInfo, error: errFetch } = await supabaseClient
            .from('ventas')
            .select(`
                *,
                clientes (*)
            `)
            .eq('id', ventaId)
            .eq('tienda_id', getTiendaId())
            .single();

        if (errFetch || !ventaInfo) throw new Error('No se pudo recuperar la información de la venta.');

        const cli = ventaInfo.clientes;
        if (!cli) throw new Error('No se pudo recuperar la información del cliente.');

        const { data: cuotaInscripcion, error: errCuotaInscripcion } = await supabaseClient
            .from('cuotas')
            .select('id, pagada')
            .eq('venta_id', ventaId)
            .eq('numero_cuota', 0)
            .maybeSingle();

        if (errCuotaInscripcion) {
            throw new Error('No se pudo verificar el pago de la cuota de inscripción.');
        }

        if (cuotaInscripcion && cuotaInscripcion.pagada !== true) {
            alert('No se puede aprobar la inscripción: la cuota de inscripción (cuota 0) aún no ha sido pagada y verificada.');
            return;
        }

        const nombre = cli.nombre_completo;
        const cedula = cli.cedula;
        const telefono = cli.telefono_whatsapp;
        const direccion = cli.direccion;
        const email = cli.email;
        const n_orden = ventaInfo.numero_orden_entrega || '1';
        const precioTotal = ventaInfo.precio_acordado;
        const cantCuotas = ventaInfo.cantidad_cuotas;
        const valorCuota = ventaInfo.valor_cuota;
        const frecuencia = ventaInfo.frecuencia;
        const fechaInicio = ventaInfo.fecha_inicio;
        const productoId = ventaInfo.producto_id;

        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .update({
                estado: 'activa',
                grupo: grupoSeleccionado
            })
            .eq('id', ventaId)
            .eq('tienda_id', getTiendaId());

        if (errVenta) throw errVenta;

        const { error: errCli } = await supabaseClient
            .from('clientes')
            .update({ admitido: true })
            .eq('id', clienteId)
            .eq('tienda_id', getTiendaId());

        if (errCli) throw errCli;

        const prodObj = obtenerCatalogoProductos().find(p => p.id == productoId);
        const nombreModelo = prodObj ? prodObj.modelo : 'Producto';

        const { pdfBase64Limpio, pdfBlob } = generarContratoPDF({
            nombre,
            cedula,
            direccion,
            telefono,
            email,
            nombreModelo,
            frecuencia,
            cantCuotas,
            valorCuota,
            precioTotal,
            fechaInicio
        });

        try {
            const nombreArchivoPdf = `${Date.now()}_Contrato_${String(nombre).replace(/\s+/g, '_')}.pdf`;
            const { error: errUploadPdf } = await supabaseClient.storage
                .from('contratos')
                .upload(nombreArchivoPdf, pdfBlob, { contentType: 'application/pdf' });

            if (!errUploadPdf) {
                const { data: urlPdfData } = supabaseClient.storage
                    .from('contratos')
                    .getPublicUrl(nombreArchivoPdf);

                if (urlPdfData?.publicUrl) {
                    const { error: errUrl } = await supabaseClient
                        .from('ventas')
                        .update({ contrato_pdf: urlPdfData.publicUrl })
                        .eq('id', ventaId)
                        .eq('tienda_id', getTiendaId());
                    if (errUrl) console.warn('Aviso guardando contrato_pdf:', errUrl.message);
                }
            } else {
                console.warn('No se pudo archivar el PDF en Supabase Storage:', errUploadPdf.message);
            }
        } catch (storageErr) {
            console.warn('Aviso al guardar copia en Storage:', storageErr);
        }

        const mensajeBienvenida = `¡Bienvenido(a) a ${getTiendaNombre()}, *${nombre}*!\n\nNos complace confirmar tu registro aprobado en el *${grupoSeleccionado}* (Orden #${n_orden}) para la adquisición de tu *${nombreModelo}*.\n\nTu plan consta de *${cantCuotas} cuotas* de *$${valorCuota}* (${frecuencia}). Tu portal personal de cliente es:\n${construirUrlPortal(telefono)}\n\n¡Gracias por confiar en nosotros!`;

        await enviarMensajeWhatsAppAPI(telefono, mensajeBienvenida, 'bienvenida_venta', true);

        const pdfEnviado = await enviarDocumentoWhatsAppAPI(
            telefono,
            pdfBase64Limpio,
            `Contrato_${getTiendaNombreArchivo()}_${String(nombre).replace(/\s+/g, '_')}.pdf`,
            `📄 Contrato Oficial de Compra Programada - ${nombre}`
        );

        if (pdfEnviado) {
            alert('✅ Inscripción aprobada, grupo asignado, contrato archivado y enviado por WhatsApp.');
        } else {
            alert('⚠️ Inscripción aprobada y guardada, pero hubo un problema enviando el PDF por WhatsApp.');
        }

        await Promise.all([
            cargarInscripcionesPendientes(),
            actualizarContadorInscripciones()
        ]);

        if (typeof window.cargarCuotasPendientes === 'function') {
            window.cargarCuotasPendientes();
        }
    } catch (err) {
        alert('Error al aprobar: ' + err.message);
    }
}

export async function rechazarInscripcion(clienteId, ventaId) {
    if (!confirm('¿Estás seguro de rechazar y eliminar esta solicitud?')) return;

    try {
        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .delete()
            .eq('id', ventaId)
            .eq('tienda_id', getTiendaId());
        if (errVenta) throw errVenta;

        const { error: errCli } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId)
            .eq('tienda_id', getTiendaId());
        if (errCli) throw errCli;

        alert('Solicitud rechazada y eliminada.');
        await Promise.all([
            cargarInscripcionesPendientes(),
            actualizarContadorInscripciones()
        ]);
    } catch (err) {
        alert('Error al rechazar: ' + err.message);
    }
}
