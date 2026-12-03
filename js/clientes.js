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

### 2. Archivo: `js/app.js`
Este módulo concentra la lógica principal: vistas de la app, cálculo de cuotas, catálogos de productos y grupos, registro de ventas con el renombrado de cédula y listado de cobros pendientes[cite: 2].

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

        alert('✅ Venta guardada exitosamente.');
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

export async function cargarCuotasPendientes() {
    const contenedor = document.getElementById('lista-cuotas');
    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-4">Buscando cobros...</p>';

    const { data, error } = await supabaseClient
        .from('cuotas')
        .select(`
            id, numero_cuota, monto_esperado, fecha_vencimiento, pagada, estado_verificacion,
            ventas (
                grupo, numero_orden_entrega,
                clientes ( nombre_completo, telefono_whatsapp, cedula ),
                productos ( modelo )
            )
        `)
        .eq('pagada', false)
        .order('fecha_vencimiento', { ascending: true })
        .limit(30);

    if (error) {
        contenedor.innerHTML = `<p class="text-center text-xs text-red-400 py-4">Error: ${error.message}</p>`;
        return;
    }

    document.getElementById('contador-pendientes').innerText = `${data.length} pendientes`;
    if (data.length === 0) {
        contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-8">¡Excelente! No hay cuotas pendientes.</p>';
        return;
    }

    contenedor.innerHTML = '';
    data.forEach(cuota => {
        const venta = cuota.ventas;
        const cliente = venta.clientes;
        const producto = venta.productos;
        const nombreGrupo = venta.grupo || 'General';
        const enRevision = cuota.estado_verificacion === 'en_revision';

        const tRec = `🔔 *IbotStore - Recordatorio de Cuota*\n\nHola *${cliente.nombre_completo}*, te recordamos tu cuota N° *${cuota.numero_cuota}* por *$${cuota.monto_esperado}* con vencimiento el *${cuota.fecha_vencimiento}*.\n¡Atentos a tu pago!`;
        const tCon = `✅ *IbotStore - Pago Recibido*\n\nHola *${cliente.nombre_completo}*, confirmamos recibido el pago de tu cuota N° *${cuota.numero_cuota}* por *$${cuota.monto_esperado}*.\n¡Gracias por tu puntualidad!`;

        const card = document.createElement('div');
        card.className = "bg-slate-800 border border-slate-700/60 p-4 rounded-xl shadow-md space-y-2";
        card.innerHTML = `
            <div class="flex justify-between items-center border-b border-slate-700/50 pb-2">
                <span class="text-xs bg-emerald-950/80 text-emerald-300 border border-emerald-800/60 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                    <i data-lucide="layers" class="w-3 h-3"></i> ${nombreGrupo}
                </span>
                <span class="text-xs text-slate-400">Orden #${venta.numero_orden_entrega}</span>
            </div>
            <div class="flex justify-between items-start pt-1">
                <div>
                    <div class="flex items-center gap-1.5">
                        <span class="text-xs text-emerald-400 font-semibold">Cuota ${cuota.numero_cuota}</span>
                        ${enRevision ? `<span class="text-[9px] bg-amber-950 text-amber-300 border border-amber-700 px-1.5 py-0.2 rounded font-bold">En Revisión</span>` : ''}
                    </div>
                    <h3 class="font-bold text-base text-white mt-0.5">${cliente.nombre_completo}</h3>
                    <p class="text-xs text-slate-400">Cédula: ${cliente.cedula || 'N/D'} | Prod: ${producto ? producto.modelo : 'N/D'}</p>
                </div>
                <div class="text-right">
                    <span class="text-base font-bold text-white">$${cuota.monto_esperado}</span>
                    <p class="text-xs text-slate-400 mt-0.5">Vence: ${cuota.fecha_vencimiento}</p>
                </div>
            </div>
            
            <button onclick="marcarPagada('${cuota.id}')" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-sm font-medium transition flex items-center justify-center gap-1 shadow">
                <i data-lucide="check-circle" class="w-4 h-4"></i> Registrar Pago
            </button>

            <div class="grid grid-cols-2 gap-2 mt-2">
                <button onclick="enviarMensajeWhatsAppAPI('${cliente.telefono_whatsapp}', ${JSON.stringify(tRec)}, 'recordatorio_cuota')" class="bg-slate-700 hover:bg-slate-600 text-slate-200 hover:text-white py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition cursor-pointer">
                    <i data-lucide="message-circle" class="w-4 h-4 text-amber-400"></i> Recordar
                </button>
                <button onclick="enviarMensajeWhatsAppAPI('${cliente.telefono_whatsapp}', ${JSON.stringify(tCon)}, 'confirmacion_pago')" class="bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-800/60 text-emerald-300 py-1.5 px-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1 transition cursor-pointer">
                    <i data-lucide="send" class="w-4 h-4 text-emerald-400"></i> Avisar Pago
                </button>
            </div>
        `;
        contenedor.appendChild(card);
    });
    lucide.createIcons();
    actualizarContadorAprobaciones();
}

export async function marcarPagada(cuotaId) {
    if(!confirm('¿Confirmas que recibiste el pago de esta cuota?')) return;
    const { error } = await supabaseClient
        .from('cuotas')
        .update({
            pagada: true,
            fecha_pago: new Date().toISOString(),
            estado_verificacion: 'aprobado_manual'
        })
        .eq('id', cuotaId);
    if(error) alert('Error: ' + error.message);
    else cargarCuotasPendientes();
}

export async function cargarVersionGit() {
    try {
        const respuesta = await fetch('https://api.github.com/repos/albundyga/IbotStore/commits?per_page=1');
        if (respuesta.ok) {
            const linkHeader = respuesta.headers.get('Link');
            let totalCommits = 1;
            if (linkHeader) {
                const match = linkHeader.match(/page=(\d+)>; rel="last"/);
                if (match) totalCommits = parseInt(match[1]);
            } else {
                const data = await respuesta.json();
                if (Array.isArray(data)) totalCommits = data.length;
            }
            document.getElementById('version-app').innerText = `v1.${totalCommits}`;
        } else {
            document.getElementById('version-app').innerText = 'v1.x';
        }
    } catch (e) {
        document.getElementById('version-app').innerText = 'v1.0';
    }
}