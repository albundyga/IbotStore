import { supabaseClient } from '../config/supabase.js';
import { getTiendaSlug, getConfigPago, getTiendaWhatsapp } from '../config/tienda.js';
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

export function aplicarConfigPagoTienda() {
    const configPago = getConfigPago() || {};
    const pagoMovil = configPago.pago_movil || {};
    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('pm-banco', pagoMovil.banco || 'No configurado');
    setText('pm-cedula', pagoMovil.cedula || '—');
    setText('pm-telefono', pagoMovil.telefono || '—');

    const metodoSelect = document.getElementById('pago_metodo');
    if (metodoSelect) {
        const habilitados = {
            'Pago Móvil': Boolean(
                pagoMovil.banco && pagoMovil.cedula && pagoMovil.telefono
            ),
            'Transferencia': Boolean(configPago.transferencia?.habilitado),
            'Binance': Boolean(configPago.binance?.habilitado)
        };

        Array.from(metodoSelect.options).forEach((option) => {
            const habilitado = habilitados[option.value] !== false && Boolean(habilitados[option.value]);
            option.hidden = !habilitado;
            option.disabled = !habilitado;
        });

        const primera = Array.from(metodoSelect.options).find((option) => !option.disabled);
        if (primera) metodoSelect.value = primera.value;
    }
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

function parsearMontoBs(valor) {
    let texto = String(valor ?? '').replace(/[^\d.,]/g, '').trim();
    if (!texto) return null;

    const tienePunto = texto.includes('.');
    const tieneComa = texto.includes(',');

    if (tienePunto && tieneComa) {
        const separadorDecimal = texto.lastIndexOf('.') > texto.lastIndexOf(',') ? '.' : ',';
        const separadorMiles = separadorDecimal === '.' ? ',' : '.';
        texto = texto.split(separadorMiles).join('');
        texto = texto.replace(separadorDecimal, '.');
    } else if (tieneComa) {
        const partes = texto.split(',');
        if (partes.length === 2 && partes[1].length > 0 && partes[1].length <= 2) {
            texto = partes[0] + '.' + partes[1];
        } else {
            texto = texto.split(',').join('');
        }
    } else if (tienePunto) {
        const partes = texto.split('.');
        if (!(partes.length === 2 && partes[1].length > 0 && partes[1].length <= 2)) {
            texto = texto.split('.').join('');
        }
    }

    const numero = Number(texto);
    if (!Number.isFinite(numero) || numero <= 0) return null;

    const redondeado = Math.round(numero * 100) / 100;
    return redondeado > 0 ? redondeado : null;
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
            p_telefono: telefonoNormalizado,
            p_tienda_slug: getTiendaSlug()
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
        const montoPagadoBs =
            c.monto_pagado_bs === null || c.monto_pagado_bs === undefined || c.monto_pagado_bs === ''
                ? ''
                : Number(c.monto_pagado_bs).toLocaleString('es-VE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                  });

        let badgeClase = 'bg-amber-950 text-amber-400 border border-amber-800';
        let badgeTexto = 'Pendiente';

        if (c.pagada) {
            badgeClase = 'bg-emerald-950 text-emerald-400 border border-emerald-800';
            if (c.estado_verificacion === 'aprobado_mercantil') {
                badgeTexto = 'Pagada (Mercantil ✓)';
            } else if (c.metodo_pago === 'Binance') {
                badgeTexto = 'Pagada (Binance ✓)';
            } else {
                badgeTexto = 'Pagada';
            }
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
                ${montoPagadoBs ? `<p class="text-slate-400 text-[10px]">Monto reportado: Bs ${montoPagadoBs}</p>` : ''}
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

    const metodoSelect = document.getElementById('pago_metodo');
    const metodosDisponibles = Array.from(metodoSelect?.options || []).filter(option => !option.disabled);
    if (metodosDisponibles.length === 0) {
        const whatsapp = getTiendaWhatsapp();
        alert(
            'Esta tienda todavía no tiene métodos de pago configurados.' +
            (whatsapp ? ` Puedes solicitar los datos de pago por WhatsApp al ${whatsapp}.` : '')
        );
        return;
    }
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

    const montoBsInput = document.getElementById('pago_monto_bs');
    if (montoBsInput) montoBsInput.value = '';

    if (metodoSelect) {
        const binance = Array.from(metodoSelect.options).find(o => o.value === 'Binance' && !o.disabled);
        metodoSelect.value = binance ? 'Binance' : metodosDisponibles[0].value;
    }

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
    const campoMontoBs = document.getElementById('campo-monto-bs');
    const inputMontoBs = document.getElementById('pago_monto_bs');

    if (!banner || !lblRef || !inputRef || !btnSubmit) return;

    if (metodo === 'Binance') {
        campoBanco?.classList.add('hidden');
        datosPagoMovil?.classList.add('hidden');
        campoMontoBs?.classList.add('hidden');
        if (inputMontoBs) {
            inputMontoBs.disabled = true;
            inputMontoBs.required = false;
        }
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
        datosPagoMovil?.classList.toggle('hidden', metodo !== 'Pago Móvil' || !getConfigPago()?.pago_movil);
        campoMontoBs?.classList.remove('hidden');
        if (inputMontoBs) {
            inputMontoBs.disabled = false;
            inputMontoBs.required = true;
        }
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
    const montoBsTexto = document.getElementById('pago_monto_bs')?.value?.trim() || '';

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
            const montoBs = parsearMontoBs(montoBsTexto);
            if (!montoBs) {
                throw new Error('Ingresa el monto pagado en Bs, mayor que cero (ej. 1.000,00).');
            }

            if (btnSubmit) btnSubmit.textContent = 'Enviando reporte...';

            const telefonoActual =
                clienteActual?.telefono_whatsapp ||
                document.getElementById('input_telefono')?.value?.trim() ||
                '';

            const { data: rpcData, error } = await supabaseClient.rpc('reportar_pago_manual_cuota', {
                p_cuota_id: cuotaId,
                p_tienda_slug: getTiendaSlug(),
                p_telefono: telefonoActual,
                p_metodo: metodo,
                p_banco: banco,
                p_referencia: referencia,
                p_monto_pagado_bs: montoBs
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
                        monto_pagado_bs: montoBs,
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
