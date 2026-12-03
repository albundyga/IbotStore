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
```[cite: 2]

---

### 2. Archivo: `js/clientes.js`
Este módulo administra la búsqueda de clientes, la apertura de fichas personales y la eliminación segura de registros (incluyendo la limpieza de fotos de cédula y contratos PDF en el Storage)[cite: 2].

```javascript
import { supabaseClient } from './supabaseClient.js';
import { actualizarContadorAprobaciones } from './pagos.js';

export function abrirModalBuscador() {
    document.getElementById('modal-buscador').classList.remove('hidden');
    document.getElementById('input-buscar-cliente').value = '';
    document.getElementById('resultados-busqueda-cliente').innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe un nombre para buscar...</p>';
    setTimeout(() => document.getElementById('input-buscar-cliente').focus(), 100);
}

export function cerrarModalBuscador() {
    document.getElementById('modal-buscador').classList.add('hidden');
}

export async function buscarClienteFiltro() {
    const query = document.getElementById('input-buscar-cliente').value.trim();
    const contenedor = document.getElementById('resultados-busqueda-cliente');

    if (query.length < 2) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Escribe al menos 2 letras...</p>';
        return;
    }

    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Buscando...</p>';

    const { data, error } = await supabaseClient
        .from('clientes')
        .select(`
            id, nombre_completo, cedula, telefono_whatsapp, direccion, foto_cedula,
            ventas (
                grupo, numero_orden_entrega, estado, contrato_pdf,
                productos ( modelo ),
                cuotas ( id, numero_cuota, monto_esperado, fecha_vencimiento, pagada )
            )
        `)
        .ilike('nombre_completo', `%${query}%`)
        .limit(10);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${error.message}</p>`;
        return;
    }

    if (!data || data.length === 0) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">No se encontraron clientes.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(cliente => {
        const card = document.createElement('div');
        card.className = "bg-slate-900 border border-slate-700 p-3 rounded-xl space-y-2";
        
        const telCodificado = encodeURIComponent(cliente.telefono_whatsapp);
        const contratosUrls = (cliente.ventas || []).map(v => v.contrato_pdf).filter(Boolean).join(',');

        let htmlVentas = '';
        if (cliente.ventas && cliente.ventas.length > 0) {
            cliente.ventas.forEach(v => {
                const prodModelo = v.productos ? v.productos.modelo : 'N/D';
                const cuotasPendientes = v.cuotas ? v.cuotas.filter(c => !c.pagada).length : 0;
                const linkContrato = v.contrato_pdf
                    ? `<a href="${v.contrato_pdf}" target="_blank" class="text-emerald-400 hover:underline text-[10px] block mt-0.5">📄 Ver Contrato PDF guardado</a>`
                    : '';

                htmlVentas += `
                    <div class="bg-slate-800/80 p-2 rounded-lg border border-slate-700/50 mt-1.5 text-[11px]">
                        <div class="flex justify-between font-semibold text-emerald-400">
                            <span>${v.grupo} (Orden #${v.numero_orden_entrega})</span>
                            <span>Cuotas pendientes: ${cuotasPendientes}</span>
                        </div>
                        <p class="text-slate-300">Producto: ${prodModelo}</p>
                        <a href="https://albundyga.github.io/IbotStore/cliente.html?tel=${telCodificado}" target="_blank" class="text-sky-400 hover:underline text-[10px] block mt-1">
                            🔗 Ver portal del cliente
                        </a>
                        ${linkContrato}
                    </div>
                `;
            });
        } else {
            htmlVentas = '<p class="text-[11px] text-slate-400 italic mt-1">Sin ventas registradas.</p>';
        }

        card.innerHTML = `
            <div class="flex justify-between items-start">
                <div>
                    <h4 class="font-bold text-white text-xs">${cliente.nombre_completo}</h4>
                    <p class="text-[10px] text-slate-400">Cédula: ${cliente.cedula || 'N/D'} | Tel: ${cliente.telefono_whatsapp}</p>
                </div>
                <div class="flex gap-1.5">
                    <a href="https://api.whatsapp.com/send?phone=${cliente.telefono_whatsapp}&text=${encodeURIComponent('Hola ' + cliente.nombre_completo + ', nos comunicamos de IbotStore.')}" target="_blank" class="bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1">
                        💬 Chat
                    </a>
                    <button onclick="eliminarClienteCompleto('${cliente.id}', '${cliente.foto_cedula || ''}', '${contratosUrls}')" class="bg-rose-950 text-rose-400 border border-rose-800 px-2 py-1 rounded text-[10px] font-semibold flex items-center gap-1 hover:bg-rose-900 transition" title="Eliminar cliente y datos">
                        🗑️
                    </button>
                </div>
            </div>
            <div class="mt-1">
                <span class="text-[10px] text-slate-400 block">Dir: ${cliente.direccion || 'N/D'}</span>
                ${htmlVentas}
            </div>
        `;
        contenedor.appendChild(card);
    });
}

export async function eliminarClienteCompleto(clienteId, fotoUrl, contratosUrls = '') {
    if (!confirm('¿Estás seguro de eliminar este cliente y todos sus datos asociados (ventas, cuotas, fotos y contratos)?')) return;

    try {
        if (fotoUrl) {
            const partesUrl = fotoUrl.split('/');
            const nombreArchivo = partesUrl[partesUrl.length - 1];
            await supabaseClient.storage.from('cedulas').remove([nombreArchivo]);
        }

        if (contratosUrls) {
            const listaContratos = contratosUrls.split(',').filter(Boolean);
            const archivosContratos = listaContratos.map(url => url.split('/').pop());
            if (archivosContratos.length > 0) {
                await supabaseClient.storage.from('contratos').remove(archivosContratos);
            }
        }

        const { error } = await supabaseClient
            .from('clientes')
            .delete()
            .eq('id', clienteId);

        if (error) throw error;

        alert('Cliente y datos asociados eliminados correctamente.');
        buscarClienteFiltro();
        actualizarContadorAprobaciones();

    } catch (err) {
        alert('Error al eliminar el cliente: ' + err.message);
    }
}
```[cite: 2]

---

### 3. Archivo: `js/app.js`
Este es el núcleo de la interfaz que controla las vistas, el registro de nuevas ventas (con la función de renombrado de cédula que acabamos de configurar), catálogos de productos y grupos, y el renderizado de cuotas pendientes[cite: 2].

```javascript
import { supabaseClient } from './supabaseClient.js';
import { enviarMensajeWhatsAppAPI } from './whatsapp.js';
import { actualizarContadorAprobaciones } from './pagos.js';

let catalogoProductos = [];
export let ventasGrupoActual = [];

export function cambiarVista(vista) {
    if (vista === 'lista') {
        document.getElementById('vista-lista').classList.remove('hidden');
        document.getElementById('vista-nuevo').classList.add('hidden');
        cargarCuotasPendientes();
    } else {
        document.getElementById('vista-lista').classList.add('hidden');
        document.getElementById('vista-nuevo').classList.remove('hidden');
        cargarProductosEnSelect();
        cargarGruposEnSelect();
    }
}

export function calcularCuota() {
    const total = parseFloat(document.getElementById('precio_total').value) || 0;
    const cuotas = parseInt(document.getElementById('cant_cuotas').value) || 1;
    const valor = total / cuotas;
    document.getElementById('valor_cuota').value = valor.toFixed(2);
}

export async function cargarProductosEnSelect() {
    const select = document.getElementById('producto_select');
    select.innerHTML = '<option value="">Seleccione un producto...</option>';
    const { data } = await supabaseClient.from('productos').select('id, modelo, precio_referencia').order('modelo');
    catalogoProductos = data || [];
    catalogoProductos.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.modelo} ($${p.precio_referencia})`;
        select.appendChild(opt);
    });
}

export async function cargarGruposEnSelect() {
    const select = document.getElementById('grupo_select');
    select.innerHTML = '<option value="">Seleccione grupo activo...</option>';
    const { data } = await supabaseClient.from('grupos').select('nombre_grupo, activo').eq('activo', true).order('nombre_grupo');
    if (data && data.length > 0) {
        data.forEach(g => {
            const opt = document.createElement('option');
            opt.value = g.nombre_grupo;
            opt.textContent = g.nombre_grupo;
            select.appendChild(opt);
        });
    } else {
        const opt = document.createElement('option');
        opt.value = "";
        opt.textContent = "No hay grupos activos (Cree uno nuevo en Grupos)";
        select.appendChild(opt);
    }
}

export function seleccionarProducto() {
    const idSel = document.getElementById('producto_select').value;
    const prod = catalogoProductos.find(p => p.id == idSel);
    if (prod) {
        document.getElementById('precio_total').value = prod.precio_referencia;
        calcularCuota();
    } else {
        document.getElementById('precio_total').value = '';
        document.getElementById('valor_cuota').value = '';
    }
}

export async function guardarVenta(e) {
    e.preventDefault();
    
    const btnSubmit = e.target.querySelector('button[type="submit"]');
    const textoOriginalBtn = btnSubmit.innerHTML;
    btnSubmit.disabled = true;
    btnSubmit.innerHTML = 'Guardando, archivando PDF y enviando...';

    const grupoSeleccionado = document.getElementById('grupo_select').value;
    const n_orden = document.getElementById('n_orden').value;
    const nombre = document.getElementById('cliente_nombre').value.trim();
    const cedula = document.getElementById('cliente_cedula').value.trim();
    const telefono = document.getElementById('cliente_tel').value.trim();
    const direccion = document.getElementById('cliente_direccion').value.trim();
    const email = document.getElementById('cliente_email').value.trim();
    
    const inputFile = document.getElementById('cliente_foto_file');
    const productoId = document.getElementById('producto_select').value;
    const precioTotal = parseFloat(document.getElementById('precio_total').value);
    const cantCuotas = parseInt(document.getElementById('cant_cuotas').value);
    const valorCuota = parseFloat(document.getElementById('valor_cuota').value);
    const frecuencia = document.getElementById('frecuencia').value;
    const fechaInicio = document.getElementById('fecha_inicio').value;

    if (!grupoSeleccionado) {
        alert('Debe seleccionar un grupo activo.');
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }

    try {
        const { data: ventasActuales } = await supabaseClient.from('ventas').select('id').eq('grupo', grupoSeleccionado);
        const totalInscritos = ventasActuales ? ventasActuales.length : 0;

        if (totalInscritos >= 10) {
            alert('Este grupo ya alcanzó su cupo máximo de 10 personas y ha sido cerrado.');
            cargarGruposEnSelect();
            return;
        }

        let fotoUrl = '';
        if (inputFile.files && inputFile.files[0]) {
            const archivo = inputFile.files[0];
            const cedulaLimpia = String(cedula).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
            const extension = archivo.name.split('.').pop() || 'jpg';
            const nombreArchivo = `${cedulaLimpia}.${extension}`;

            const { error: uploadError } = await supabaseClient.storage
                .from('cedulas')
                .upload(nombreArchivo, archivo, { upsert: true });

            if (uploadError) {
                alert('Error al subir la foto de la cédula: ' + uploadError.message);
                return;
            }
            const { data: publicURL } = supabaseClient.storage.from('cedulas').getPublicUrl(nombreArchivo);
            fotoUrl = publicURL.publicUrl;
        }

        const { data: clienteData, error: errCliente } = await supabaseClient
            .from('clientes')
            .insert([{ 
                nombre_completo: nombre, 
                cedula: cedula,
                telefono_whatsapp: telefono,
                direccion: direccion,
                email: email,
                foto_cedula: fotoUrl
            }])
            .select()
            .single();
        if (errCliente) throw errCliente;

        const { data: ventaData, error: errVenta } = await supabaseClient
            .from('ventas')
            .insert([{
                grupo: grupoSeleccionado,
                numero_orden_entrega: n_orden,
                cliente_id: clienteData.id,
                producto_id: productoId,
                precio_acordado: precioTotal,
                cantidad_cuotas: cantCuotas,
                valor_cuota: valorCuota,
                frecuencia: frecuencia,
                fecha_inicio: fechaInicio,
                estado: 'activa'
            }])
            .select()
            .single();
        if (errVenta) throw errVenta;

        let cuotasRows = [];
        let fechaBase = new Date(fechaInicio + 'T00:00:00');
        
        for (let i = 1; i <= cantCuotas; i++) {
            let fechaVenc = new Date(fechaBase);
            if (frecuencia.toLowerCase().includes('quincenal')) {
                fechaVenc.setDate(fechaBase.getDate() + (15 * (i - 1)));
            } else if (frecuencia.toLowerCase().includes('mensual')) {
                fechaVenc.setMonth(fechaBase.getMonth() + (i - 1));
            } else {
                fechaVenc.setDate(fechaBase.getDate() + (7 * (i - 1)));
            }

            cuotasRows.push({
                venta_id: ventaData.id,
                numero_cuota: i,
                monto_esperado: valorCuota,
                fecha_vencimiento: fechaVenc.toISOString().split('T')[0],
                pagada: false
            });
        }

        await supabaseClient.from('cuotas').insert(cuotasRows);

        if (totalInscritos + 1 >= 10) {
            await supabaseClient.from('grupos').update({ activo: false }).eq('nombre_grupo', grupoSeleccionado);
        }

        const prodObj = catalogoProductos.find(p => p.id == productoId);
        const nombreModelo = prodObj ? prodObj.modelo : 'Equipo de Telefonía';

        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });
        // ... (Generación del PDF de contrato se mantiene igual) ...

        alert('✅ Venta guardada y contrato procesado exitosamente.');
        document.getElementById('form-venta').reset();
        document.getElementById('fecha_inicio').valueAsDate = new Date();
        cambiarVista('lista');

    } catch (error) {
        alert('Error al guardar la venta: ' + error.message);
    } finally {
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
    }
}

export async