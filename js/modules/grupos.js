import { supabaseClient } from '../config/supabase.js';
import { getTiendaId } from '../config/tienda.js';
import { escaparHtml } from '../utils/seguridad.js';

const CUPO_MAXIMO_GRUPO = 10;
let ventasGrupoActual = [];
let ventaFichaActual = null;
let clienteFichaActual = null;

function refrescarIconos() {
    window.lucide?.createIcons?.();
}

function esUrlSegura(url) {
    if (!url || typeof url !== 'string') return false;
    try {
        const parsed = new URL(url, window.location.origin);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

export function abrirModalGrupos() {
    document.getElementById('modal-grupos')?.classList.remove('hidden');
    cargarCatalogoGruposModal();
}

export function cerrarModalGrupos() {
    document.getElementById('modal-grupos')?.classList.add('hidden');
    document.getElementById('form-nuevo-grupo')?.reset();
}

export async function obtenerConteoVentasActivasPorGrupo() {
    const { data, error } = await supabaseClient
        .from('ventas')
        .select('grupo')
        .eq('tienda_id', getTiendaId())
        .eq('estado', 'activa');

    if (error) throw error;

    const conteoPorGrupo = {};
    (data || []).forEach(v => {
        if (!v.grupo) return;
        conteoPorGrupo[v.grupo] = (conteoPorGrupo[v.grupo] || 0) + 1;
    });
    return conteoPorGrupo;
}

export async function cargarGruposEnSelect() {
    const select = document.getElementById('grupo_select');
    if (!select) return;
    select.innerHTML = '<option value="">Seleccione grupo activo...</option>';

    const [{ data: grupos, error: errGrupos }, conteoActivas] = await Promise.all([
        supabaseClient
            .from('grupos')
            .select('grupo, activo')
            .eq('tienda_id', getTiendaId())
            .eq('activo', true)
            .order('grupo'),
        obtenerConteoVentasActivasPorGrupo()
    ]);

    if (errGrupos) {
        console.error('Error cargando grupos:', errGrupos.message);
        return;
    }

    const gruposDisponibles = (grupos || []).filter(
        g => (conteoActivas[g.grupo] || 0) < CUPO_MAXIMO_GRUPO
    );

    if (gruposDisponibles.length > 0) {
        gruposDisponibles.forEach(g => {
            const inscritosActivos = conteoActivas[g.grupo] || 0;
            const opt = document.createElement('option');
            opt.value = g.grupo;
            opt.textContent = `${g.grupo} (${inscritosActivos}/${CUPO_MAXIMO_GRUPO})`;
            select.appendChild(opt);
        });
    } else {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = 'No hay grupos activos con cupo disponible (Cree uno nuevo en Grupos)';
        select.appendChild(opt);
    }
}

export async function guardarGrupo(e) {
    e.preventDefault();
    const nombre = document.getElementById('nombre_nuevo_grupo')?.value.trim() || '';
    if (!nombre) {
        alert('Ingresa un nombre para el grupo.');
        return;
    }

    const { error } = await supabaseClient
        .from('grupos')
        .insert([{ tienda_id: getTiendaId(), grupo: nombre, activo: true }]);

    if (error) {
        alert('Error: ' + error.message);
    } else {
        alert('¡Grupo creado con éxito!');
        document.getElementById('form-nuevo-grupo')?.reset();
        await cargarCatalogoGruposModal();
    }
}

export async function iniciarGrupoCuotas(nombreGrupo, inputId, totalCuotas = 10) {
    const inputFecha = document.getElementById(inputId);
    const fechaInicio = inputFecha ? inputFecha.value : '';

    if (!fechaInicio) {
        alert('Selecciona la fecha de inicio (cuota 1) antes de iniciar el grupo.');
        return;
    }

    const ok = confirm(
        `¿Confirmas iniciar el grupo "${nombreGrupo}" con fecha de cuota 1 el ${fechaInicio}?\n` +
        `Se generarán sus cuotas 1..${totalCuotas} (días 15 y último día del mes) para las ventas activas.`
    );
    if (!ok) return;

    try {
        const { error } = await supabaseClient.rpc('generar_cuotas_grupo', {
            p_tienda_id: getTiendaId(),
            p_grupo_nombre: nombreGrupo,
            p_fecha_inicio: fechaInicio,
            p_total_cuotas: totalCuotas
        });

        if (error) throw error;

        alert(`✅ Cuotas generadas para el grupo "${nombreGrupo}".`);
        await Promise.all([
            cargarCatalogoGruposModal(),
            window.cargarCuotasPendientes?.()
        ]);
    } catch (err) {
        alert('No se pudieron generar las cuotas: ' + err.message);
    }
}

export async function cargarCatalogoGruposModal() {
    const contenedor = document.getElementById('lista-grupos-modal');
    if (!contenedor) return;
    contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">Cargando...</p>';

    const [{ data: grupos, error: errGrupos }, conteoActivas, { data: cuotasGeneradas, error: errCuotas }] = await Promise.all([
        supabaseClient.from('grupos').select('*').eq('tienda_id', getTiendaId()).order('grupo'),
        obtenerConteoVentasActivasPorGrupo(),
        supabaseClient
            .from('cuotas')
            .select('numero_cuota, ventas!inner(grupo)')
            .eq('ventas.tienda_id', getTiendaId())
            .gt('numero_cuota', 0)
    ]);

    if (errGrupos || errCuotas) {
        contenedor.innerHTML = `<p class="text-xs text-rose-400 text-center py-2">Error: ${escaparHtml((errGrupos || errCuotas).message)}</p>`;
        return;
    }

    if (!grupos || grupos.length === 0) {
        contenedor.innerHTML = '<p class="text-xs text-slate-500 text-center py-2">No hay grupos creados.</p>';
        return;
    }

    const gruposIniciados = new Set(
        (cuotasGeneradas || [])
            .map(row => row.ventas?.grupo)
            .filter(Boolean)
    );

    contenedor.innerHTML = '';
    grupos.forEach(g => {
        const inscritosActivos = conteoActivas[g.grupo] || 0;
        const cupoLleno = inscritosActivos >= CUPO_MAXIMO_GRUPO || !g.activo;
        const yaIniciado = gruposIniciados.has(g.grupo);
        const inputFechaId = `fecha-inicio-grupo-${g.id}`;

        const item = document.createElement('div');
        item.className = 'bg-slate-900 border border-slate-700 hover:border-emerald-500/60 p-2.5 rounded-xl text-xs transition space-y-2';

        const cabecera = document.createElement('div');
        cabecera.className = 'flex justify-between items-center cursor-pointer';
        cabecera.innerHTML = `
            <div>
                <span class="font-bold text-white flex items-center gap-1.5">
                    ${escaparHtml(g.grupo)} <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-slate-400"></i>
                </span>
                <p class="text-slate-400 text-[10px]">Activos: ${inscritosActivos}/${CUPO_MAXIMO_GRUPO} (Toca para ver)</p>
            </div>
            <span class="px-2 py-1 rounded font-semibold ${!cupoLleno ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-rose-950 text-rose-400 border border-rose-800'}">
                ${!cupoLleno ? 'Activo' : 'Cupo Lleno'}
            </span>
        `;
        cabecera.addEventListener('click', () => verUsuariosDeGrupo(g.grupo));

        const acciones = document.createElement('div');
        acciones.className = 'pt-2 border-t border-slate-800 flex items-center gap-2';

        const inputFecha = document.createElement('input');
        inputFecha.type = 'date';
        inputFecha.id = inputFechaId;
        inputFecha.disabled = yaIniciado;
        inputFecha.title = 'Fecha de pago de la cuota 1';
        inputFecha.className = 'flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-emerald-500 disabled:opacity-50';

        const btnIniciar = document.createElement('button');
        btnIniciar.type = 'button';
        btnIniciar.disabled = yaIniciado;
        btnIniciar.textContent = yaIniciado ? 'Iniciado' : 'Iniciar';
        btnIniciar.className = yaIniciado
            ? 'bg-slate-700 text-slate-400 cursor-not-allowed px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0'
            : 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer px-3 py-1.5 rounded-lg text-xs font-bold transition shrink-0';
        if (!yaIniciado) {
            btnIniciar.addEventListener('click', () => iniciarGrupoCuotas(g.grupo, inputFechaId, 10));
        }

        acciones.append(inputFecha, btnIniciar);
        item.append(cabecera, acciones);
        contenedor.appendChild(item);
    });

    refrescarIconos();
}

// --- NIVEL 1: VER USUARIOS INSCRITOS EN EL GRUPO ---
export async function verUsuariosDeGrupo(nombreGrupo) {
    const titulo = document.getElementById('titulo-grupo-usuarios');
    const subtitulo = document.getElementById('subtitulo-grupo-usuarios');
    const contenedor = document.getElementById('lista-usuarios-grupo');
    if (!contenedor) return;

    if (titulo) titulo.textContent = nombreGrupo;
    if (subtitulo) subtitulo.textContent = 'Consultando inscritos...';
    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Cargando participantes...</p>';
    document.getElementById('modal-grupo-usuarios')?.classList.remove('hidden');

    const { data, error } = await supabaseClient
        .from('ventas')
        .select(`
            id, grupo, numero_orden_entrega, precio_acordado, cantidad_cuotas, valor_cuota, frecuencia, fecha_inicio, estado, contrato_pdf,
            clientes ( id, nombre_completo, cedula, telefono_whatsapp, direccion, email, foto_cedula, fecha_registro ),
            productos ( modelo ),
            cuotas ( id, numero_cuota, monto_esperado, fecha_vencimiento, pagada, fecha_pago, metodo_pago, referencia_pago )
        `)
        .eq('tienda_id', getTiendaId())
        .eq('grupo', nombreGrupo)
        .order('numero_orden_entrega', { ascending: true });

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-rose-400 py-4">Error: ${escaparHtml(error.message)}</p>`;
        return;
    }

    ventasGrupoActual = data || [];
    const totalActivos = ventasGrupoActual.filter(v => v.estado === 'activa').length;
    if (subtitulo) subtitulo.textContent = `${totalActivos} de ${CUPO_MAXIMO_GRUPO} cupos activos`;

    if (ventasGrupoActual.length === 0) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-6">Aún no hay participantes inscritos en este grupo.</p>';
        return;
    }

    contenedor.innerHTML = '';
    ventasGrupoActual.forEach((venta, index) => {
        const cliente = venta.clientes || {};
        const prod = venta.productos ? venta.productos.modelo : 'N/D';
        const totalCuotas = venta.cuotas ? venta.cuotas.length : venta.cantidad_cuotas;
        const pagadas = venta.cuotas ? venta.cuotas.filter(c => c.pagada).length : 0;

        const card = document.createElement('div');
        card.className = 'bg-slate-900 hover:bg-slate-950 border border-slate-700 hover:border-sky-500/60 p-3 rounded-xl flex justify-between items-center cursor-pointer transition';
        card.innerHTML = `
            <div class="space-y-0.5">
                <div class="flex items-center gap-2">
                    <span class="bg-emerald-950 text-emerald-400 border border-emerald-800 px-1.5 py-0.5 rounded text-[10px] font-bold">Orden #${escaparHtml(venta.numero_orden_entrega)}</span>
                    <h4 class="font-bold text-white text-xs">${escaparHtml(cliente.nombre_completo || 'Sin nombre')}</h4>
                </div>
                <p class="text-[11px] text-slate-400">C.I: ${escaparHtml(cliente.cedula || 'N/D')} • ${escaparHtml(prod)}</p>
            </div>
            <div class="text-right">
                <span class="text-[11px] font-semibold text-sky-400 block">${pagadas}/${escaparHtml(totalCuotas)} cuotas</span>
                <span class="text-[10px] text-slate-500">Ver ficha →</span>
            </div>
        `;
        card.addEventListener('click', () => abrirFichaParticipante(index));
        contenedor.appendChild(card);
    });
}

export function cerrarModalGrupoUsuarios() {
    document.getElementById('modal-grupo-usuarios')?.classList.add('hidden');
}

function renderizarFichaEnModal(cliente, venta, onRevisarCuotas = null) {
    const c = cliente || {};
    const v = venta || null;
    const prod = v?.productos ? v.productos.modelo : 'N/D';

    const contenedor = document.getElementById('contenido-ficha-cliente');
    if (!contenedor) return;

    const fotoValida = esUrlSegura(c.foto_cedula);
    const bloqueFoto = fotoValida
        ? `<div class="bg-slate-900 border border-slate-700 p-2 rounded-xl space-y-1.5">
               <span class="text-[11px] font-semibold text-slate-300 block">Documento de Identidad (Cédula):</span>
               <a href="${escaparHtml(c.foto_cedula)}" target="_blank" rel="noopener noreferrer" title="Toca para ampliar imagen">
                   <img src="${escaparHtml(c.foto_cedula)}" alt="Cédula de ${escaparHtml(c.nombre_completo || 'Participante')}" class="w-full max-h-48 object-contain rounded-lg border border-slate-800 bg-black">
               </a>
               <a href="${escaparHtml(c.foto_cedula)}" target="_blank" rel="noopener noreferrer" class="text-[10px] text-sky-400 hover:underline block text-center">🔍 Abrir foto en tamaño completo</a>
           </div>`
        : `<div class="bg-slate-900/60 border border-dashed border-slate-700 p-3 rounded-xl text-center text-[11px] text-slate-500">
               Sin foto de cédula adjunta en el expediente.
           </div>`;

    const contratoValido = esUrlSegura(v?.contrato_pdf);
    const bloqueContrato = contratoValido
        ? `<a href="${escaparHtml(v.contrato_pdf)}" target="_blank" rel="noopener noreferrer" class="w-full bg-emerald-950/70 hover:bg-emerald-900/90 border border-emerald-700 text-emerald-300 font-bold py-2.5 rounded-xl transition flex items-center justify-center gap-2 text-xs">
               <i data-lucide="file-text" class="w-4 h-4"></i> Ver / Descargar Contrato PDF
           </a>`
        : `<div class="bg-slate-900/60 border border-dashed border-slate-700 p-2.5 rounded-xl text-center text-[10px] text-slate-500">
               Contrato PDF no archivado en la nube para esta venta.
           </div>`;

    const encabezadoPlan = v
        ? `<span class="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">${escaparHtml(v.grupo || 'Sin grupo')} • Orden #${escaparHtml(v.numero_orden_entrega ?? 'N/D')}</span>`
        : `<span class="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Expediente del Cliente</span>`;

    const resumenPlan = v
        ? `<div class="bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-1.5 text-[11px]">
               <span class="font-bold text-slate-300 block border-b border-slate-800 pb-1">Resumen del Plan Adquirido</span>
               <div class="flex justify-between"><span class="text-slate-400">Producto:</span><strong class="text-white">${escaparHtml(prod)}</strong></div>
               <div class="flex justify-between"><span class="text-slate-400">Precio Total:</span><strong class="text-emerald-400">$${escaparHtml(v.precio_acordado ?? 'N/D')}</strong></div>
               <div class="flex justify-between"><span class="text-slate-400">Plan de Pago:</span><strong class="text-white">${escaparHtml(v.cantidad_cuotas ?? 'N/D')} cuotas de $${escaparHtml(v.valor_cuota ?? 'N/D')} (${escaparHtml(v.frecuencia || 'N/D')})</strong></div>
               <div class="flex justify-between"><span class="text-slate-400">Fecha de Inicio:</span><strong class="text-white">${escaparHtml(v.fecha_inicio || 'N/D')}</strong></div>
           </div>`
        : `<div class="bg-slate-900/60 border border-slate-700 p-3 rounded-xl text-[11px] text-slate-400">
               Sin ventas registradas asociadas a este cliente.
           </div>`;

    const telDigitos = String(c.telefono_whatsapp || '').replace(/\D/g, '');
    const hrefWa = telDigitos ? `https://api.whatsapp.com/send?phone=${telDigitos}` : '#';

    contenedor.innerHTML = `
        <div class="bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2">
            <div class="flex justify-between items-start border-b border-slate-800 pb-2">
                <div>
                    ${encabezadoPlan}
                    <h4 class="text-sm font-bold text-white mt-0.5">${escaparHtml(c.nombre_completo || 'N/D')}</h4>
                </div>
                <a href="${hrefWa}" target="_blank" rel="noopener noreferrer" class="bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold">
                    WhatsApp
                </a>
            </div>

            <div class="grid grid-cols-2 gap-2 text-[11px] pt-1">
                <div><span class="text-slate-400 block">Cédula:</span><strong class="text-slate-200">${escaparHtml(c.cedula || 'N/D')}</strong></div>
                <div><span class="text-slate-400 block">Teléfono:</span><strong class="text-slate-200">${escaparHtml(c.telefono_whatsapp || 'N/D')}</strong></div>
                <div class="col-span-2"><span class="text-slate-400 block">Correo Electrónico:</span><strong class="text-slate-200">${escaparHtml(c.email || 'N/D')}</strong></div>
                <div class="col-span-2"><span class="text-slate-400 block">Dirección Física:</span><strong class="text-slate-200">${escaparHtml(c.direccion || 'N/D')}</strong></div>
            </div>
        </div>

        ${bloqueFoto}
        ${bloqueContrato}
        ${resumenPlan}
    `;

    if (typeof onRevisarCuotas === 'function') {
        const cuotas = v?.cuotas || [];
        const pagadas = cuotas.filter(q => q.pagada).length;
        const pendientes = cuotas.length - pagadas;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-3 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-xs';
        btn.innerHTML = `<i data-lucide="receipt" class="w-4 h-4"></i> Revisar Cuotas (${pagadas} Pagadas / ${pendientes} Pendientes)`;
        btn.addEventListener('click', onRevisarCuotas);
        contenedor.appendChild(btn);
    }

    document.getElementById('modal-ficha-cliente')?.classList.remove('hidden');
    refrescarIconos();
}

// --- NIVEL 2: FICHA COMPLETA DEL PARTICIPANTE, FOTO CÉDULA Y CONTRATO PDF ---
export function abrirFichaParticipante(indexVenta) {
    const venta = ventasGrupoActual[indexVenta];
    if (!venta) return;

    renderizarFichaEnModal(venta.clientes || {}, venta, () => {
        abrirHistorialCuotasParticipante(indexVenta);
    });
}

export function abrirFichaClienteDesdeData(cliente, venta = null) {
    if (!cliente) return;

    clienteFichaActual = cliente;
    ventaFichaActual = venta || (cliente.ventas && cliente.ventas[0]) || null;

    const onRevisar = ventaFichaActual ? () => abrirHistorialCuotasDesdeData() : null;
    renderizarFichaEnModal(clienteFichaActual, ventaFichaActual, onRevisar);
}

export function cerrarModalFichaCliente() {
    document.getElementById('modal-ficha-cliente')?.classList.add('hidden');
}

function pintarHistorialEnModal(cliente, venta) {
    if (!venta) return;

    const c = cliente || venta.clientes || {};
    const cuotasOrdenadas = [...(venta.cuotas || [])].sort((a, b) => a.numero_cuota - b.numero_cuota);
    const pagadas = cuotasOrdenadas.filter(q => q.pagada);
    const pendientes = cuotasOrdenadas.filter(q => !q.pagada);

    const subtitulo = document.getElementById('subtitulo-historial-cuotas');
    if (subtitulo) {
        subtitulo.textContent = `${c.nombre_completo || 'Cliente'} • ${venta.grupo || 'Sin grupo'} (Orden #${venta.numero_orden_entrega ?? 'N/D'})`;
    }

    const contenedor = document.getElementById('contenido-historial-cuotas');
    if (!contenedor) return;
    contenedor.innerHTML = '';

    const secPagadas = document.createElement('div');
    secPagadas.className = 'space-y-2';
    secPagadas.innerHTML = `<h4 class="text-[11px] font-bold uppercase tracking-wider text-emerald-400 border-b border-slate-700 pb-1">Cuotas Pagadas (${pagadas.length})</h4>`;

    if (pagadas.length === 0) {
        secPagadas.insertAdjacentHTML('beforeend', '<p class="text-slate-500 italic text-[11px] py-2">Aún no tiene cuotas pagadas.</p>');
    } else {
        pagadas.forEach(item => {
            const fechaPagoFormateada = item.fecha_pago
                ? new Date(item.fecha_pago).toLocaleString('es-VE', { dateStyle: 'medium', timeStyle: 'short' })
                : 'Fecha no registrada';

            const card = document.createElement('div');
            card.className = 'bg-emerald-950/30 border border-emerald-800/60 p-2.5 rounded-xl space-y-1.5';
            card.innerHTML = `
                <div class="flex justify-between items-center">
                    <span class="font-bold text-emerald-400">✅ Cuota N° ${escaparHtml(item.numero_cuota)}</span>
                    <span class="font-bold text-white">$${escaparHtml(item.monto_esperado)}</span>
                </div>
                <div class="flex justify-between items-center text-[10px] text-slate-400">
                    <span>Vencía: ${escaparHtml(item.fecha_vencimiento)}</span>
                    <button type="button" class="text-sky-400 hover:underline font-semibold">Ver detalle del pago ▾</button>
                </div>
                <div class="hidden bg-slate-950/90 border border-slate-800 p-2 rounded-lg text-[10px] text-slate-300 space-y-1 mt-1">
                    <div><span class="text-slate-400">Registrado el:</span> <strong class="text-emerald-300">${escaparHtml(fechaPagoFormateada)}</strong></div>
                    <div><span class="text-slate-400">Monto cancelado:</span> <strong>$${escaparHtml(item.monto_esperado)} USD</strong></div>
                    <div><span class="text-slate-400">Método:</span> <strong>${escaparHtml(item.metodo_pago || 'Manual')}</strong></div>
                    ${item.referencia_pago ? `<div><span class="text-slate-400">Referencia:</span> <span class="font-mono text-amber-300">${escaparHtml(item.referencia_pago)}</span></div>` : ''}
                </div>
            `;
            const btnDetalle = card.querySelector('button');
            const panelDetalle = card.querySelector('div:last-child');
            btnDetalle?.addEventListener('click', () => panelDetalle?.classList.toggle('hidden'));
            secPagadas.appendChild(card);
        });
    }

    const secPendientes = document.createElement('div');
    secPendientes.className = 'space-y-2 pt-2';
    secPendientes.innerHTML = `<h4 class="text-[11px] font-bold uppercase tracking-wider text-amber-400 border-b border-slate-700 pb-1">Cuotas Pendientes (${pendientes.length})</h4>`;

    if (pendientes.length === 0) {
        secPendientes.insertAdjacentHTML('beforeend', '<p class="text-emerald-400 font-semibold text-[11px] py-2">🎉 ¡Todas las cuotas están pagadas!</p>');
    } else {
        pendientes.forEach(item => {
            const card = document.createElement('div');
            card.className = 'bg-slate-900 border border-slate-700 p-2.5 rounded-xl flex justify-between items-center';
            card.innerHTML = `
                <div>
                    <span class="font-semibold text-amber-400 block">⏳ Cuota N° ${escaparHtml(item.numero_cuota)}</span>
                    <span class="text-[10px] text-slate-400">Vence: ${escaparHtml(item.fecha_vencimiento)}</span>
                </div>
                <span class="font-bold text-white">$${escaparHtml(item.monto_esperado)}</span>
            `;
            secPendientes.appendChild(card);
        });
    }

    contenedor.append(secPagadas, secPendientes);
    document.getElementById('modal-historial-cuotas')?.classList.remove('hidden');
}

// --- NIVEL 3: HISTORIAL DE CUOTAS PAGADAS (CON DETALLES) Y PENDIENTES ---
export function abrirHistorialCuotasParticipante(indexVenta) {
    const venta = ventasGrupoActual[indexVenta];
    if (!venta) return;
    pintarHistorialEnModal(venta.clientes || {}, venta);
}

export function abrirHistorialCuotasDesdeData() {
    if (!ventaFichaActual) return;
    pintarHistorialEnModal(clienteFichaActual, ventaFichaActual);
}

export function toggleDetallePago(idElemento) {
    const el = document.getElementById(idElemento);
    if (el) el.classList.toggle('hidden');
}

export function cerrarModalHistorialCuotas() {
    document.getElementById('modal-historial-cuotas')?.classList.add('hidden');
}
