import { supabaseClient } from '../config/supabase.js';
import { escaparHtml, validarTelefonoVE } from '../utils/seguridad.js';

let clienteActual = null;
let ventaActual = null;
let cuotasCliente = [];

export async function buscarClientePorTelefono(telParam = null) {
    const telefonoOriginal = telParam || document.getElementById('input_telefono').value.trim();
    const telefonoNormalizado = validarTelefonoVE(telefonoOriginal);
    if (!telefonoNormalizado) {
        alert('Ingresa un número venezolano válido.');
        return;
    }

    const telDigitos = telefonoNormalizado;
    const busquedaParcial = telDigitos.slice(-10);

    const { data: clientes, error: errCli } = await supabaseClient
        .rpc('obtener_cliente_portal', {
            p_telefono: busquedaParcial
        });

    if (errCli || !clientes || clientes.length === 0) {
        alert('No se encontró ningún cliente registrado con ese número de teléfono.');
        return;
    }

    const clienteIds = clientes.map(c => c.id);

    const { data: ventas, error: errVen } = await supabaseClient
        .from('ventas')
        .select(`
            *,
            productos ( modelo, precio_referencia )
        `)
        .in('cliente_id', clienteIds);

    if (errVen || !ventas || ventas.length === 0) {
        alert('El cliente existe pero no tiene ninguna venta o crédito registrado.');
        return;
    }

    const ventaIds = ventas.map(v => v.id);
    const { data: todasLasCuotas, error: errCcuo } = await supabaseClient
        .from('cuotas')
        .select('*')
        .in('venta_id', ventaIds)
        .order('numero_cuota', { ascending: true });

    if (errCcuo) {
        alert('Error al cargar las cuotas: ' + errCcuo.message);
        return;
    }

    const ventaConCuotas = (todasLasCuotas && todasLasCuotas.length > 0)
        ? ventas.find(v => v.id === todasLasCuotas[0].venta_id)
        : null;

    const venta = ventaConCuotas || ventas.find(v => v.estado === 'activa') || ventas[ventas.length - 1];
    const cliente = clientes.find(c => c.id === venta.cliente_id) || clientes[0];

    clienteActual = cliente;
    ventaActual = venta;
    cuotasCliente = (todasLasCuotas || []).filter(c => c.venta_id === venta.id);

    document.getElementById('vista-login').classList.add('hidden');
    document.getElementById('vista-portal').classList.remove('hidden');
    document.getElementById('info-cliente-header').innerText = cliente.nombre_completo.split(' ')[0];

    document.getElementById('lbl-grupo').innerText = venta.grupo || 'General';
    document.getElementById('lbl-cliente-nombre').innerText = cliente.nombre_completo;
    document.getElementById('lbl-orden').innerText = '#' + venta.numero_orden_entrega;
    document.getElementById('lbl-producto').innerText = venta.productos ? venta.productos.modelo : 'N/D';
    document.getElementById('lbl-precio-total').innerText = '$' + venta.precio_acordado;

    if (venta.contrato_pdf) {
        document.getElementById('contenedor-link-contrato').classList.remove('hidden');
        document.getElementById('link-contrato-cliente').href = venta.contrato_pdf;
    } else {
        document.getElementById('contenedor-link-contrato').classList.add('hidden');
    }

    renderizarCuotasCliente();
}

export function renderizarCuotasCliente() {
    const contenedor = document.getElementById('lista-cuotas-cliente');
    contenedor.innerHTML = '';

    cuotasCliente.forEach(c => {
        const enRevision = !c.pagada && c.estado_verificacion === 'en_revision';
        const numeroCuota = escaparHtml(c.numero_cuota);
        const fechaVencimiento = escaparHtml(c.fecha_vencimiento);
        const referenciaPago = escaparHtml(c.referencia_pago || '');
        const montoEsperado = escaparHtml(c.monto_esperado);
        let badgeClase = 'bg-amber-950 text-amber-400 border border-amber-800';
        let badgeTexto = 'Pendiente';

        if (c.pagada) {
            badgeClase = 'bg-emerald-950 text-emerald-400 border border-emerald-800';
            badgeTexto = c.metodo_pago === 'Binance' ? 'Pagada (Binance ✓)' : 'Pagada';
        } else if (enRevision) {
            badgeClase = 'bg-sky-950 text-sky-400 border border-sky-800';
            badgeTexto = 'En Revisión';
        }

        const item = document.createElement('div');
        item.className = `p-3 rounded-xl border text-xs flex justify-between items-center ${c.pagada ? 'bg-slate-800/60 border-emerald-800/40' : 'bg-slate-800 border-slate-700'}`;

        item.innerHTML = `
            <div>
                <span class="font-bold text-white">Cuota N° ${numeroCuota}</span>
                <p class="text-slate-400 text-[10px]">Vencimiento: ${fechaVencimiento}</p>
                ${referenciaPago ? `<p class="text-slate-500 text-[10px] font-mono">Ref: ${referenciaPago}</p>` : ''}
            </div>
            <div class="text-right">
                <span class="font-bold text-white block">$${montoEsperado}</span>
                <span class="px-2 py-0.5 rounded text-[10px] font-semibold inline-block mt-0.5 ${badgeClase}">
                    ${badgeTexto}
                </span>
            </div>
        `;
        contenedor.appendChild(item);
    });
    window.lucide.createIcons();
}

export function abrirModalReportarPago() {
    const select = document.getElementById('select_cuota_pagar');
    select.innerHTML = '';

    const listaPendientes = cuotasCliente.filter(c => !c.pagada && c.estado_verificacion !== 'en_revision');
    if (listaPendientes.length === 0) {
        alert('No tienes cuotas pendientes disponibles para reportar (o ya están en revisión).');
        return;
    }

    listaPendientes.forEach(c => {
        const opt = document.createElement('option');
        opt.value = String(c.id).trim();
        opt.dataset.monto = c.monto_esperado;
        opt.textContent = `Cuota #${c.numero_cuota} - $${c.monto_esperado} (Vence: ${c.fecha_vencimiento})`;
        select.appendChild(opt);
    });

    select.selectedIndex = 0;
    document.getElementById('pago_monto').value = listaPendientes[0].monto_esperado;
    document.getElementById('pago_metodo').value = 'Binance';
    cambiarMetodoPagoUI();
    document.getElementById('modal-reportar').classList.remove('hidden');
}

export function actualizarMontoSegunCuota() {
    const select = document.getElementById('select_cuota_pagar');
    const opcionSeleccionada = select.options[select.selectedIndex];
    if (opcionSeleccionada && opcionSeleccionada.dataset.monto) {
        document.getElementById('pago_monto').value = opcionSeleccionada.dataset.monto;
    }
}

export function cambiarMetodoPagoUI() {
    const metodo = document.getElementById('pago_metodo').value;
    const banner = document.getElementById('banner-metodo-info');
    const campoBanco = document.getElementById('campo-banco-origen');
    const lblRef = document.getElementById('lbl-referencia');
    const inputRef = document.getElementById('pago_referencia');
    const btnSubmit = document.getElementById('btn-submit-pago');

    if (metodo === 'Binance') {
        campoBanco.classList.add('hidden');
        lblRef.innerText = 'Order ID / TxID de Binance';
        inputRef.placeholder = 'Ej. 469025416396423168';
        banner.className = 'bg-amber-950/40 border border-amber-700/50 p-2.5 rounded-xl text-[11px] text-amber-200 space-y-1';
        banner.innerHTML = `
            <p class="font-bold text-amber-400 flex items-center gap-1">
                <i data-lucide="zap" class="w-3.5 h-3.5"></i> Acreditación Instantánea con Binance
            </p>
            <p>Ingresa el <strong>Order ID</strong> de Binance Pay o el <strong>TxID / Hash</strong> de tu envío en USDT. El sistema lo verificará automáticamente en tiempo real.</p>
        `;
        btnSubmit.innerHTML = `<i data-lucide="zap" class="w-4 h-4"></i> Verificar Pago en Binance`;
    } else {
        campoBanco.classList.remove('hidden');
        lblRef.innerText = 'Número de Referencia Bancaria';
        inputRef.placeholder = 'Ej. 00123456';
        banner.className = 'bg-sky-950/40 border border-sky-700/50 p-2.5 rounded-xl text-[11px] text-sky-200 space-y-1';
        banner.innerHTML = `
            <p class="font-bold text-sky-400 flex items-center gap-1">
                <i data-lucide="clock" class="w-3.5 h-3.5"></i> Verificación por Administración
            </p>
            <p>Tu reporte quedará en estado <strong>En Revisión</strong> y será aprobado una vez confirmado en la cuenta bancaria.</p>
        `;
        btnSubmit.innerHTML = `<i data-lucide="send" class="w-4 h-4"></i> Enviar Comprobante a Revisión`;
    }
    window.lucide.createIcons();
}

export function cerrarModalReportarPago() {
    document.getElementById('modal-reportar').classList.add('hidden');
    document.getElementById('form-reporte-pago').reset();
}

export async function enviarReportePago(e) {
    e.preventDefault();
    const cuotaId = document.getElementById('select_cuota_pagar').value;
    const metodo = document.getElementById('pago_metodo').value;
    const referencia = document.getElementById('pago_referencia').value.trim();
    const banco = document.getElementById('pago_banco').value;

    const btnSubmit = document.getElementById('btn-submit-pago');
    const textoOriginal = btnSubmit.innerHTML;
    btnSubmit.disabled = true;

    try {
        if (metodo === 'Binance') {
            btnSubmit.innerHTML = 'Consultando API de Binance...';

            const { data, error } = await supabaseClient.functions.invoke('verificar-pago-binance', {
                body: {
                    cuota_id: cuotaId,
                    referencia: referencia
                }
            });

            if (error) {
                throw new Error(error.message || 'Error de comunicación con el servidor.');
            }

            if (data && data.ok) {
                alert('✅ ' + data.message);
                cuotasCliente = cuotasCliente.map(c =>
                    String(c.id) === String(cuotaId)
                        ? { ...c, pagada: true, metodo_pago: 'Binance', referencia_pago: referencia, estado_verificacion: 'aprobado_binance' }
                        : c
                );
                cerrarModalReportarPago();
                renderizarCuotasCliente();
            } else {
                alert('⚠️ ' + (data?.message || 'No se pudo verificar el pago en Binance.'));
            }
        } else {
            btnSubmit.innerHTML = 'Enviando reporte...';

            const metodoCompleto = `${metodo} - ${banco}`;
            const { error } = await supabaseClient
                .from('cuotas')
                .update({
                    metodo_pago: metodoCompleto,
                    referencia_pago: referencia,
                    estado_verificacion: 'en_revision'
                })
                .eq('id', cuotaId);

            if (error) {
                if (error.code === '23505') {
                    throw new Error('Ese número de referencia ya fue reportado anteriormente.');
                }
                throw error;
            }

            alert('✅ Reporte enviado. Tu pago quedó "En Revisión" y será acreditado al verificarse en el banco.');
            cuotasCliente = cuotasCliente.map(c =>
                String(c.id) === String(cuotaId)
                    ? { ...c, metodo_pago: metodoCompleto, referencia_pago: referencia, estado_verificacion: 'en_revision' }
                    : c
            );
            cerrarModalReportarPago();
            renderizarCuotasCliente();
        }
    } catch (err) {
        alert('Error: ' + err.message);
    } finally {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginal;
        window.lucide.createIcons();
    }
}