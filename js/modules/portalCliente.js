import { supabaseClient } from '../config/supabase.js';
import { escaparHtml, validarTelefonoVE } from '../utils/seguridad.js';

let clienteActual = null;
let ventaActual = null;
let cuotasCliente = [];
let copiaTimer = null;

function refrescarIconos() {
    window.lucide?.createIcons?.();
}

function mostrarEstadoCopia(mensaje) {
    const estado = document.getElementById('pago-movil-copy-status');
    if (!estado) return;
    estado.textContent = mensaje;
    estado.classList.remove('hidden');
    if (copiaTimer) clearTimeout(copiaTimer);
    copiaTimer = setTimeout(() => {
        estado.classList.add('hidden');
        estado.textContent = '';
    }, 1800);
}

async function copiarAlPortapapeles(texto, mensajeExito) {
    if (!texto) return;

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(texto);
        } else {
            const area = document.createElement('textarea');
            area.value = texto;
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.focus();
            area.select();
            const copiado = document.execCommand('copy');
            area.remove();
            if (!copiado) throw new Error('No se pudo copiar');
        }
        mostrarEstadoCopia(mensajeExito);
    } catch {
        alert('No se pudo copiar al portapapeles.');
    }
}

export async function copiarDatoPagoMovil(campo) {
    const ids = {
        banco: 'pm-banco',
        cedula: 'pm-cedula',
        telefono: 'pm-telefono'
    };
    const elemento = document.getElementById(ids[campo] || '');
    if (!elemento) return;
    await copiarAlPortapapeles(elemento.textContent.trim(), 'Dato copiado.');
}

export async function copiarDatosPagoMovil() {
    const banco = document.getElementById('pm-banco')?.textContent?.trim() || '';
    const cedula = document.getElementById('pm-cedula')?.textContent?.trim() || '';
    const telefono = document.getElementById('pm-telefono')?.textContent?.trim() || '';
    const texto = `Banco: ${banco}\nCédula: ${cedula}\nTeléfono: ${telefono}`;
    await copiarAlPortapapeles(texto, 'Todos los datos copiados.');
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

async function extraerMensajeErrorFunction(error, data) {
    if (data && typeof data === 'object' && data.message) {
        return String(data.message);
    }

    if (error?.context && typeof error.context.json === 'function') {
        try {
            const payload = await error.context.json();
            if (payload?.message) return String(payload.message);
        } catch {
            // Ignorar si el cuerpo no es JSON válido
        }
    }

    return error?.message || 'Error de comunicación con el servidor.';
}

export async function buscarClientePorTelefono(telParam = null) {
    const inputTel = document.getElementById('input_telefono');
    const telefonoOriginal = telParam ?? inputTel?.value?.trim() ?? '';
    const telefonoNormalizado = validarTelefonoVE(telefonoOriginal);

    if (!telefonoNormalizado) {
        alert('Ingresa un número venezolano válido.');
        return;
    }

    const { data: payload, error: errPortal } = await supabaseClient
        .rpc('obtener_portal_cliente', {
            p_telefono: telefonoNormalizado
        });

    if (errPortal) {
        alert('Error al consultar el portal: ' + errPortal.message);
        return;
    }

    if (!payload?.ok || !payload.cliente || !payload.venta) {
        alert(payload?.message || 'No se encontró información para ese teléfono.');
        return;
    }

    const cliente = payload.cliente;
    const venta = payload.venta;

    clienteActual = cliente;
    ventaActual = venta;
    cuotasCliente = Array.isArray(payload.cuotas) ? payload.cuotas : [];

    document.getElementById('vista-login')?.classList.add('hidden');
    document.getElementById('vista-portal')?.classList.remove('hidden');

    const headerEl = document.getElementById('info-cliente-header');
    if (headerEl) {
        headerEl.textContent = (cliente.nombre_completo || '').split(' ')[0] || '';
    }

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setText('lbl-grupo', venta.grupo || 'General');
    setText('lbl-cliente-nombre', cliente.nombre_completo || 'Cliente');
    setText('lbl-orden', '#' + (venta.numero_orden_entrega ?? '0'));
    setText('lbl-producto', venta.productos ? venta.productos.modelo : 'N/D');
    setText('lbl-precio-total', '$' + (venta.precio_acordado ?? '0.00'));

    const contContrato = document.getElementById('contenedor-link-contrato');
    const linkContrato = document.getElementById('link-contrato-cliente');
    if (contContrato && linkContrato) {
        if (esUrlSegura(venta.contrato_pdf)) {
            contContrato.classList.remove('hidden');
            linkContrato.href = venta.contrato_pdf;
        } else {
            contContrato.classList.add('hidden');
            linkContrato.removeAttribute('href');
        }
    }

    renderizarCuotasCliente();
}

export function renderizarCuotasCliente() {
    const contenedor = document.getElementById('lista-cuotas-cliente');
    if (!contenedor) return;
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
        item.className = `p-3 rounded-xl border text-xs flex justify-between items-center ${
            c.pagada ? 'bg-slate-800/60 border-emerald-800/40' : 'bg-slate-800 border-slate-700'
        }`;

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

    refrescarIconos();
}

export function abrirModalReportarPago() {
    const select = document.getElementById('select_cuota_pagar');
    if (!select) return;
    select.innerHTML = '';

    const listaPendientes = cuotasCliente.filter(
        c => !c.pagada && c.estado_verificacion !== 'en_revision'
    );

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
    const montoInput = document.getElementById('pago_monto');
    if (montoInput) montoInput.value = listaPendientes[0].monto_esperado;

    const metodoSelect = document.getElementById('pago_metodo');
    if (metodoSelect) metodoSelect.value = 'Binance';

    cambiarMetodoPagoUI();
    document.getElementById('modal-reportar')?.classList.remove('hidden');
}

export function actualizarMontoSegunCuota() {
    const select = document.getElementById('select_cuota_pagar');
    const opcionSeleccionada = select?.options?.[select.selectedIndex];
    const montoInput = document.getElementById('pago_monto');
    if (opcionSeleccionada?.dataset?.monto && montoInput) {
        montoInput.value = opcionSeleccionada.dataset.monto;
    }
}

export function cambiarMetodoPagoUI() {
    const metodo = document.getElementById('pago_metodo')?.value;
    const banner = document.getElementById('banner-metodo-info');
    const campoBanco = document.getElementById('campo-banco-origen');
    const datosPagoMovil = document.getElementById('datos-pago-movil');
    const lblRef = document.getElementById('lbl-referencia');
    const inputRef = document.getElementById('pago_referencia');
    const btnSubmit = document.getElementById('btn-submit-pago');

    if (!banner || !lblRef || !inputRef || !btnSubmit) return;

    if (metodo === 'Binance') {
        campoBanco?.classList.add('hidden');
        datosPagoMovil?.classList.add('hidden');
        lblRef.textContent = 'Order ID / TxID de Binance';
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
        campoBanco?.classList.remove('hidden');
        datosPagoMovil?.classList.toggle('hidden', metodo !== 'Pago Móvil');
        lblRef.textContent = 'Número de Referencia Bancaria';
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

    refrescarIconos();
}

export function cerrarModalReportarPago() {
    document.getElementById('modal-reportar')?.classList.add('hidden');
    document.getElementById('form-reporte-pago')?.reset();
}

export async function enviarReportePago(e) {
    e.preventDefault();

    const cuotaId = document.getElementById('select_cuota_pagar')?.value?.trim() || '';
    const metodo = document.getElementById('pago_metodo')?.value || '';
    const referencia = document.getElementById('pago_referencia')?.value?.trim() || '';
    const banco = document.getElementById('pago_banco')?.value || '';

    const btnSubmit = document.getElementById('btn-submit-pago');
    const textoOriginal = btnSubmit ? btnSubmit.innerHTML : '';
    if (btnSubmit) btnSubmit.disabled = true;

    try {
        if (!cuotaId || !referencia) {
            throw new Error('Selecciona una cuota e ingresa el número de referencia.');
        }

        if (metodo === 'Binance') {
            if (btnSubmit) btnSubmit.textContent = 'Consultando API de Binance...';

            const { data, error } = await supabaseClient.functions.invoke('verificar-pago-binance', {
                body: {
                    cuota_id: cuotaId,
                    referencia
                }
            });

            if (error || !data?.ok) {
                const msg = await extraerMensajeErrorFunction(error, data);
                throw new Error(msg);
            }

            const estadoVerif = data.estado_verificacion || 'aprobado_binance';
            alert('✅ ' + (data.message || 'Pago verificado y acreditado.'));

            cuotasCliente = cuotasCliente.map(c =>
                String(c.id) === cuotaId
                    ? {
                        ...c,
                        pagada: true,
                        metodo_pago: 'Binance',
                        referencia_pago: referencia,
                        estado_verificacion: estadoVerif
                    }
                    : c
            );

            cerrarModalReportarPago();
            renderizarCuotasCliente();
        } else {
            if (btnSubmit) btnSubmit.textContent = 'Enviando reporte...';

            const telefonoActual =
                clienteActual?.telefono_whatsapp ||
                document.getElementById('input_telefono')?.value?.trim() ||
                '';

            const { data: rpcData, error } = await supabaseClient.rpc('reportar_pago_manual_cuota', {
                p_cuota_id: cuotaId,
                p_telefono: telefonoActual,
                p_metodo: metodo,
                p_banco: banco,
                p_referencia: referencia
            });

            if (error) {
                throw error;
            }

            if (!rpcData?.ok) {
                throw new Error(rpcData?.message || 'No se pudo registrar el reporte.');
            }

            const metodoCompleto = rpcData.metodo_completo || `${metodo} - ${banco}`;
            alert('✅ ' + (rpcData.message || 'Reporte enviado. Tu pago quedó "En Revisión".'));

            cuotasCliente = cuotasCliente.map(c =>
                String(c.id) === cuotaId
                    ? {
                        ...c,
                        metodo_pago: metodoCompleto,
                        referencia_pago: referencia,
                        estado_verificacion: 'en_revision'
                    }
                    : c
            );

            cerrarModalReportarPago();
            renderizarCuotasCliente();
        }
    } catch (err) {
        alert('Error: ' + (err?.message || 'No se pudo procesar el reporte.'));
    } finally {
        if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = textoOriginal;
        }
        refrescarIconos();
    }
}
