import { supabaseClient } from '../config/supabase.js';
import { getTiendaId, getTiendaNombre } from '../config/tienda.js';
import { actualizarContadorAprobaciones } from './cuotas.js';
import { abrirFichaClienteDesdeData } from './grupos.js';
import { escaparHtml } from '../utils/seguridad.js';

let resultadosBusquedaActual = [];

function esUrlSegura(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const parsed = new URL(url, window.location.origin);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

export function abrirModalBuscador() {
    document.getElementById('modal-buscador')?.classList.remove('hidden');
    const input = document.getElementById('input-buscar-cliente');
    const resultados = document.getElementById('resultados-busqueda-cliente');
    if (input) input.value = '';
    if (resultados) {
        resultados.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe un nombre para buscar...</p>';
        setTimeout(() => input.focus(), 100);
    }
}

export function cerrarModalBuscador() {
    document.getElementById('modal-buscador')?.classList.add('hidden');
}

export function abrirFichaClienteBuscador(indexCliente, indexVenta = 0) {
    const cliente = resultadosBusquedaActual[indexCliente];
    if (!cliente) return;

    const venta = (cliente.ventas && cliente.ventas[indexVenta]) || null;
    abrirFichaClienteDesdeData(cliente, venta);
}

window.abrirFichaClienteBuscador = abrirFichaClienteBuscador;

export async function buscarClienteFiltro() {
    const input = document.getElementById('input-buscar-cliente');
    const contenedor = document.getElementById('resultados-busqueda-cliente');
    if (!input || !contenedor) return;

    const query = input.value.trim();
    if (query.length < 2) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe al menos 2 letras...</p>';
        return;
    }

    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Buscando...</p>';

    const { data, error } = await supabaseClient
        .from('clientes')
        .select(`
            id, nombre_completo, cedula, telefono_whatsapp, direccion, email, foto_cedula, fecha_registro,
            ventas (
                id, grupo, numero_orden_entrega, precio_acordado, cantidad_cuotas, valor_cuota, frecuencia, fecha_inicio, estado, contrato_pdf,
                productos ( modelo ),
                cuotas ( id, numero_cuota, monto_esperado, fecha_vencimiento, pagada, fecha_pago, metodo_pago, referencia_pago )
            )
        `)
        .eq('tienda_id', getTiendaId())
        .ilike('nombre_completo', `%${query}%`)
        .limit(10);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${escaparHtml(error.message)}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        resultadosBusquedaActual = [];
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">No se encontraron clientes.</p>';
        return;
    }

    resultadosBusquedaActual = data;
    contenedor.innerHTML = '';

    data.forEach((cliente, idxCliente) => {
        const card = document.createElement('div');
        card.className = 'bg-slate-900 border border-slate-700 hover:border-sky-500/60 p-3 rounded-xl space-y-2 transition';

        const telDigitos = String(cliente.telefono_whatsapp || '').replace(/\D/g, '');
        const telCodificado = encodeURIComponent(cliente.telefono_whatsapp || '');
        const contratosUrls = (cliente.ventas || []).map(v => v.contrato_pdf).filter(Boolean).join(',');

        const nombreSeguro = escaparHtml(cliente.nombre_completo || 'Sin nombre');
        const cedulaSegura = escaparHtml(cliente.cedula || 'N/D');
        const telSeguro = escaparHtml(cliente.telefono_whatsapp || 'N/D');
        const dirSegura = escaparHtml(cliente.direccion || 'N/D');

        const headerRow = document.createElement('div');
        headerRow.className = 'flex justify-between items-start gap-2';

        const infoBtn = document.createElement('div');
        infoBtn.className = 'cursor-pointer flex-1';
        infoBtn.innerHTML = `
            <h4 class="font-bold text-white text-xs hover:text-sky-300 transition">${nombreSeguro}</h4>
            <p class="text-[10px] text-slate-400">Cédula: ${cedulaSegura} | Tel: ${telSeguro}</p>
        `;
        infoBtn.addEventListener('click', () => abrirFichaClienteBuscador(idxCliente, 0));

        const accionesDiv = document.createElement('div');
        accionesDiv.className = 'flex gap-1.5 shrink-0';

        const btnFicha = document.createElement('button');
        btnFicha.type = 'button';
        btnFicha.className = 'bg-sky-950 text-sky-300 border border-sky-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-sky-900 transition';
        btnFicha.title = 'Abrir ficha completa';
        btnFicha.textContent = '🪪 Ficha';
        btnFicha.addEventListener('click', () => abrirFichaClienteBuscador(idxCliente, 0));

        const linkChat = document.createElement('a');
        linkChat.className = 'bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1';
        linkChat.target = '_blank';
        linkChat.rel = 'noopener noreferrer';
        linkChat.textContent = '💬 Chat';
        linkChat.href = telDigitos
            ? `https://api.whatsapp.com/send?phone=${telDigitos}&text=${encodeURIComponent(`Hola ${cliente.nombre_completo || ''}, nos comunicamos de ${getTiendaNombre()}.`)}`
            : '#';

        const btnEliminar = document.createElement('button');
        btnEliminar.type = 'button';
        btnEliminar.className = 'bg-rose-950 text-rose-400 border border-rose-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-900 transition';
        btnEliminar.title = 'Eliminar cliente y datos';
        btnEliminar.textContent = '🗑️';
        btnEliminar.addEventListener('click', () => {
            eliminarClienteCompleto(
                cliente.id,
                cliente.foto_cedula || '',
                contratosUrls,
                cliente.cedula || ''
            );
        });

        accionesDiv.append(btnFicha, linkChat, btnEliminar);
        headerRow.append(infoBtn, accionesDiv);

        const bodyDiv = document.createElement('div');
        bodyDiv.className = 'mt-1';

        const dirSpan = document.createElement('span');
        dirSpan.className = 'text-[10px] text-slate-400 block cursor-pointer';
        dirSpan.textContent = `Dir: ${dirSegura}`;
        dirSpan.addEventListener('click', () => abrirFichaClienteBuscador(idxCliente, 0));
        bodyDiv.appendChild(dirSpan);

        if (cliente.ventas && cliente.ventas.length > 0) {
            cliente.ventas.forEach((v, idxVenta) => {
                const prodModelo = escaparHtml(v.productos ? v.productos.modelo : 'N/D');
                const grupoSeguro = escaparHtml(v.grupo || 'General');
                const ordenSegura = escaparHtml(v.numero_orden_entrega ?? 'N/D');
                const cuotasPendientes = v.cuotas ? v.cuotas.filter(c => !c.pagada).length : 0;

                const ventaCard = document.createElement('div');
                ventaCard.className = 'bg-slate-800/80 hover:bg-slate-800 p-2 rounded-lg border border-slate-700/50 mt-1.5 text-[11px] cursor-pointer transition';
                ventaCard.title = 'Abrir ficha de esta orden';
                ventaCard.innerHTML = `
                    <div class="flex justify-between font-semibold text-emerald-400">
                        <span>${grupoSeguro} (Orden #${ordenSegura})</span>
                        <span>Cuotas pendientes: ${cuotasPendientes}</span>
                    </div>
                    <p class="text-slate-300">Producto: ${prodModelo}</p>
                    <div class="flex items-center justify-between mt-1">
                        <a href="./cliente.html?tel=${telCodificado}" target="_blank" rel="noopener noreferrer" class="text-sky-400 hover:underline text-[10px]">
                            🔗 Ver portal del cliente
                        </a>
                        <span class="text-[10px] text-sky-300 font-semibold">Ver ficha →</span>
                    </div>
                `;
                ventaCard.addEventListener('click', () => abrirFichaClienteBuscador(idxCliente, idxVenta));
                ventaCard.querySelector('a')?.addEventListener('click', (ev) => ev.stopPropagation());

                if (esUrlSegura(v.contrato_pdf)) {
                    const linkContrato = document.createElement('a');
                    linkContrato.href = v.contrato_pdf;
                    linkContrato.target = '_blank';
                    linkContrato.rel = 'noopener noreferrer';
                    linkContrato.className = 'text-emerald-400 hover:underline text-[10px] block mt-0.5';
                    linkContrato.textContent = '📄 Ver Contrato PDF guardado';
                    linkContrato.addEventListener('click', (ev) => ev.stopPropagation());
                    ventaCard.appendChild(linkContrato);
                }

                bodyDiv.appendChild(ventaCard);
            });
        } else {
            const sinVentas = document.createElement('div');
            sinVentas.className = 'flex justify-between items-center mt-1';
            sinVentas.innerHTML = '<p class="text-[11px] text-slate-400 italic">Sin ventas registradas.</p>';
            const verFichaBtn = document.createElement('button');
            verFichaBtn.type = 'button';
            verFichaBtn.className = 'text-[10px] text-sky-400 hover:underline font-semibold';
            verFichaBtn.textContent = 'Ver ficha →';
            verFichaBtn.addEventListener('click', () => abrirFichaClienteBuscador(idxCliente, 0));
            sinVentas.appendChild(verFichaBtn);
            bodyDiv.appendChild(sinVentas);
        }

        card.append(headerRow, bodyDiv);
        contenedor.appendChild(card);
    });
}

export async function eliminarClienteCompleto(clienteId, fotoUrl, contratosUrls = '', cedula = '') {
    if (!confirm('¿Estás seguro de eliminar este cliente y todos sus datos asociados (ventas, cuotas, fotos y contratos)?')) return;

    try {
        const archivosCedulas = new Set();

        if (fotoUrl && esUrlSegura(fotoUrl)) {
            const nombreArchivo = fotoUrl.split('/').pop()?.split('?')[0];
            if (nombreArchivo) {
                archivosCedulas.add(nombreArchivo);
            }
        }

        const cedulaLimpia = String(cedula || '').replace(/\D/g, '');
        if (cedulaLimpia) {
            const { data: archivos, error: errorLista } = await supabaseClient
                .storage
                .from('cedulas')
                .list('', { search: `${cedulaLimpia}_` });

            if (!errorLista && Array.isArray(archivos)) {
                archivos
                    .filter((item) => item && item.name && item.name.startsWith(`${cedulaLimpia}_`))
                    .forEach((item) => archivosCedulas.add(item.name));
            }
        }

        if (archivosCedulas.size > 0) {
            const { error: errRemCed } = await supabaseClient
                .storage
                .from('cedulas')
                .remove(Array.from(archivosCedulas));
            if (errRemCed) console.warn('Aviso eliminando cédulas en Storage:', errRemCed.message);
        }

        if (contratosUrls) {
            const archivosContratos = contratosUrls
                .split(',')
                .filter(Boolean)
                .filter(esUrlSegura)
                .map((url) => url.split('/').pop()?.split('?')[0])
                .filter(Boolean);

            if (archivosContratos.length > 0) {
                const { error: errRemCont } = await supabaseClient
                    .storage
                    .from('contratos')
                    .remove(archivosContratos);
                if (errRemCont) console.warn('Aviso eliminando contratos en Storage:', errRemCont.message);
            }
        }

        const { error } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId)
            .eq('tienda_id', getTiendaId());

        if (error) throw error;

        alert('Cliente y datos asociados eliminados correctamente.');
        const inputBusqueda = document.getElementById('input-buscar-cliente');
        if (inputBusqueda && inputBusqueda.value.trim().length >= 2) {
            await buscarClienteFiltro();
        }
        await actualizarContadorAprobaciones();
    } catch (err) {
        alert('Error al eliminar el cliente: ' + err.message);
    }
}
