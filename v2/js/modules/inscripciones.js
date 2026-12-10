import { supabaseClient } from '../config/supabase.js';
import { obtenerCatalogoProductos } from './productos.js';
import { obtenerConteoVentasActivasPorGrupo } from './grupos.js';
import { generarContratoPDF } from '../services/pdfContrato.js';
import { enviarMensajeWhatsAppAPI, enviarDocumentoWhatsAppAPI } from '../services/whatsapp.js';

const CUPO_MAXIMO_GRUPO = 10;

export async function actualizarContadorInscripciones() {
    try {
        const { data, error } = await supabaseClient
            .from('clientes')
            .select('id')
            .eq('admitido', false);

        if (error) throw error;

        const badge = document.getElementById('badge-por-admitir');
        if (!badge) return;

        if (data && data.length > 0) {
            badge.innerText = data.length;
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    } catch (err) {
        console.error('Error al contar inscripciones pendientes:', err);
    }
}

export async function abrirModalInscripciones() {
    document.getElementById('modal-inscripciones').classList.remove('hidden');
    const contenedor = document.getElementById('lista-inscripciones-pendientes');
    if (!contenedor) return;

    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-6">Cargando solicitudes y grupos...</p>';

    try {
        const [{ data: gruposActivos }, conteoActivas, { data: ventas, error }] = await Promise.all([
            supabaseClient
                .from('grupos')
                .select('grupo, activo')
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
                .eq('estado', 'por_aprobar')
        ]);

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
                opcionesGrupos += `<option value="${g.grupo}">${g.grupo} (${activos}/${CUPO_MAXIMO_GRUPO})</option>`;
            });
        }

        contenedor.innerHTML = '';
        pendientes.forEach(v => {
            const cli = v.clientes;
            const card = document.createElement('div');
            card.className = 'bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2.5';
            card.innerHTML = `
                <div class="flex justify-between items-start">
                    <div>
                        <strong class="text-white text-sm block">${cli.nombre_completo || 'Sin nombre'}</strong>
                        <span class="text-[10px] text-sky-400 font-mono">Cédula: ${cli.cedula || 'N/A'}</span>
                    </div>
                    <span class="text-emerald-400 font-bold text-xs">$${parseFloat(v.precio_acordado || 0).toFixed(2)}</span>
                </div>
                
                <div class="text-[11px] text-slate-300 space-y-0.5">
                    <p><strong>Teléfono:</strong> ${cli.telefono_whatsapp || 'N/A'}</p>
                    <p><strong>Solicitud Catálogo:</strong> ${v.grupo || 'N/A'}</p>
                    <p><strong>Dirección:</strong> ${cli.direccion || 'No especificada'}</p>
                </div>

                <div class="space-y-1 pt-1">
                    <label class="text-[10px] uppercase font-semibold text-emerald-400 block">Asignar Grupo / Tanda Definitiva:</label>
                    <select id="select-grupo-${v.id}" class="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-emerald-500">
                        ${opcionesGrupos}
                    </select>
                </div>

                <div class="flex gap-2 pt-2 border-t border-slate-800">
                    <button onclick="aprobarInscripcion('${cli.id}', '${v.id}')" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-bold transition cursor-pointer shadow">
                        Aprobar y Asignar Grupo
                    </button>
                    <button onclick="rechazarInscripcion('${cli.id}', '${v.id}')" class="bg-rose-600/80 hover:bg-rose-600 text-white px-3 py-2 rounded-lg text-xs transition cursor-pointer">
                        Rechazar
                    </button>
                </div>
            `;
            contenedor.appendChild(card);
        });
    } catch (err) {
        console.error('Error cargando inscripciones:', err);
        contenedor.innerHTML = '<p class="text-center text-xs text-rose-400 py-6">Error al cargar las solicitudes.</p>';
    }
}

export function cerrarModalInscripciones() {
    const modal = document.getElementById('modal-inscripciones');
    if (modal) modal.classList.add('hidden');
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
        // 1. Obtener la información completa de la venta y el cliente desde Supabase
        const { data: ventaInfo, error: errFetch } = await supabaseClient
            .from('ventas')
            .select(`
                *,
                clientes (*)
            `)
            .eq('id', ventaId)
            .single();

        if (errFetch || !ventaInfo) throw new Error('No se pudo recuperar la información de la venta.');

        const cli = ventaInfo.clientes;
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

        // 2. Activar la venta primero (el trigger en Supabase valida cupo < 10 y cierra el grupo al llegar a 10)
        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .update({
                estado: 'activa',
                grupo: grupoSeleccionado
            })
            .eq('id', ventaId);

        if (errVenta) throw errVenta;

        // 3. Marcar cliente como admitido (true)
        const { error: errCli } = await supabaseClient
            .from('clientes')
            .update({ admitido: true })
            .eq('id', clienteId);

        if (errCli) throw errCli;

        // 4. Generar las cuotas automáticamente si aún no estaban creadas
        const { data: cuotasExistentes } = await supabaseClient
            .from('cuotas')
            .select('id')
            .eq('venta_id', ventaId);

        if (!cuotasExistentes || cuotasExistentes.length === 0) {
            const cuotasRows = [];
            const fechaBase = new Date(fechaInicio + 'T00:00:00');

            for (let i = 1; i <= cantCuotas; i++) {
                const fechaVenc = new Date(fechaBase);
                if (frecuencia.toLowerCase().includes('quincenal')) {
                    fechaVenc.setDate(fechaBase.getDate() + (15 * (i - 1)));
                } else if (frecuencia.toLowerCase().includes('mensual')) {
                    fechaVenc.setMonth(fechaBase.getMonth() + (i - 1));
                } else {
                    fechaVenc.setDate(fechaBase.getDate() + (7 * (i - 1)));
                }

                cuotasRows.push({
                    venta_id: ventaId,
                    numero_cuota: i,
                    monto_esperado: valorCuota,
                    fecha_vencimiento: fechaVenc.toISOString().split('T')[0],
                    pagada: false
                });
            }
            await supabaseClient.from('cuotas').insert(cuotasRows);
        }

        const prodObj = obtenerCatalogoProductos().find(p => p.id == productoId);
        const nombreModelo = prodObj ? prodObj.modelo : 'Equipo de Telefonía';

        // 5. Generar el PDF nativo con jsPDF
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

        // 6. Subir el PDF al bucket 'contratos' en Supabase Storage y guardar URL
        try {
            const nombreArchivoPdf = `${Date.now()}_Contrato_${nombre.replace(/\s+/g, '_')}.pdf`;
            const { error: errUploadPdf } = await supabaseClient.storage
                .from('contratos')
                .upload(nombreArchivoPdf, pdfBlob, { contentType: 'application/pdf' });

            if (!errUploadPdf) {
                const { data: urlPdfData } = supabaseClient.storage
                    .from('contratos')
                    .getPublicUrl(nombreArchivoPdf);

                if (urlPdfData?.publicUrl) {
                    await supabaseClient
                        .from('ventas')
                        .update({ contrato_pdf: urlPdfData.publicUrl })
                        .eq('id', ventaId);
                }
            } else {
                console.warn('No se pudo archivar el PDF en Supabase Storage:', errUploadPdf.message);
            }
        } catch (storageErr) {
            console.warn('Aviso al guardar copia en Storage:', storageErr);
        }

        // 7. Mensaje de Bienvenida exacto
        const mensajeBienvenida = `¡Bienvenido(a) a IbotStore, *${nombre}*!\n\nNos complace confirmar tu registro aprobado en el *${grupoSeleccionado}* (Orden #${n_orden}) para la adquisición de tu *${nombreModelo}*.\n\nTu plan consta de *${cantCuotas} cuotas* de *$${valorCuota}* (${frecuencia}). Tu portal personal de cliente es:\nhttps://albundyga.github.io/IbotStore/cliente.html?tel=${telefono}\n\n¡Gracias por confiar en nosotros!`;

        // 8. Enviar Mensaje de Bienvenida por WhatsApp (silencioso)
        await enviarMensajeWhatsAppAPI(telefono, mensajeBienvenida, 'bienvenida_venta', true);

        // 9. Enviar PDF por WhatsApp vía Evolution API
        const pdfEnviado = await enviarDocumentoWhatsAppAPI(
            telefono,
            pdfBase64Limpio,
            `Contrato_IbotStore_${nombre.replace(/\s+/g, '_')}.pdf`,
            `📄 Contrato Oficial de Compra Programada - ${nombre}`
        );

        if (pdfEnviado) {
            alert('✅ Inscripción aprobada, grupo asignado, contrato archivado y enviado por WhatsApp.');
        } else {
            alert('⚠️ Inscripción aprobada y guardada, pero hubo un problema enviando el PDF por WhatsApp.');
        }

        abrirModalInscripciones();
        actualizarContadorInscripciones();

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
        await supabaseClient.from('ventas').delete().eq('id', ventaId);
        await supabaseClient.from('clientes').delete().eq('id', clienteId);

        alert('Solicitud rechazada y eliminada.');
        abrirModalInscripciones();
        actualizarContadorInscripciones();
    } catch (err) {
        alert('Error al rechazar: ' + err.message);
    }
}