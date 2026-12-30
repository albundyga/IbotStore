import { supabaseClient } from '../config/supabase.js';
import { enviarMensajeWhatsAppAPI } from '../services/whatsapp.js';
import {
    escaparHtml,
    validarImagen,
    validarEmail,
    validarMonto,
    validarTexto,
    validarTelefonoVE
} from '../utils/seguridad.js';

export async function cargarCatalogoPublico() {
    const contenedor = document.getElementById('grid-catalogo');
    if (!contenedor) return;

    try {
        const { data: productos, error } = await supabaseClient
            .from('productos')
            .select('*')
            .order('modelo', { ascending: true });

        if (error) {
            console.error('Error detallado de Supabase:', error);
            contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-rose-400 text-xs">Error al cargar: ${escaparHtml(error.message)}</div>`;
            return;
        }

        if (!productos || productos.length === 0) {
            contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-slate-500 text-xs">No hay productos registrados en la base de datos.</div>`;
            return;
        }

        const listaMostrar = productos
            .filter(p => p.activo !== false)
            .sort((a, b) =>
                String(a.modelo || '').localeCompare(String(b.modelo || ''), 'es', {
                    sensitivity: 'base',
                    numeric: true
                })
            );

        contenedor.innerHTML = '';
        listaMostrar.forEach(p => {
            const precio = parseFloat(p.precio_referencia) || 0;
            const cuotaSugerida = (precio / 10).toFixed(2);
            const modeloSeguro = escaparHtml(p.modelo || 'Equipo sin nombre');
            const descripcionSegura = escaparHtml(p.descripcion_larga || 'Equipo oficial verificado con garantía IbotStore.');
            const imagenSegura = escaparHtml(p.imagen_url || '');

            const card = document.createElement('div');
            card.className = "bg-slate-800 border border-slate-700/60 rounded-2xl overflow-hidden shadow-xl flex flex-col justify-between hover:border-emerald-500/50 transition group";
            card.innerHTML = `
                <div class="cursor-pointer">
                    <div class="h-52 bg-slate-900 flex items-center justify-center relative overflow-hidden p-4">
                        ${imagenSegura
                            ? `<img src="${imagenSegura}" alt="${modeloSeguro}" class="w-full h-full object-contain group-hover:scale-105 transition duration-300">`
                            : '<i data-lucide="smartphone" class="w-12 h-12 text-slate-600"></i>'}
                        <span class="absolute top-2.5 right-2.5 bg-emerald-950/90 text-emerald-400 border border-emerald-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full shadow">
                            Disponible
                        </span>
                    </div>
                    <div class="p-4 space-y-2">
                        <div class="flex justify-between items-start gap-2">
                            <h3 class="font-bold text-sm text-white group-hover:text-emerald-400 transition">${modeloSeguro}</h3>
                            <span class="text-[10px] text-sky-400 flex items-center gap-0.5 shrink-0 font-medium">
                                <i data-lucide="eye" class="w-3 h-3"></i> Ver ficha
                            </span>
                        </div>
                        <p class="text-[11px] text-slate-400 line-clamp-2">${descripcionSegura}</p>
                        
                        <div class="pt-3 border-t border-slate-700/60 flex justify-between items-center">
                            <div>
                                <span class="text-[9px] uppercase tracking-wider text-slate-400 block font-semibold">Precio Referencia</span>
                                <strong class="text-emerald-400 text-base font-bold">$${precio.toFixed(2)}</strong>
                            </div>
                            <div class="text-right">
                                <span class="text-[9px] uppercase tracking-wider text-slate-400 block font-semibold">Ref. Cuota (x10)</span>
                                <strong class="text-slate-200 text-xs font-bold">~$${cuotaSugerida}</strong>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="p-4 pt-0">
                    <button type="button" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow cursor-pointer">
                        <i data-lucide="shopping-bag" class="w-4 h-4"></i> Inscribirme en este Producto
                    </button>
                </div>
            `;
            card.querySelector('.cursor-pointer').addEventListener('click', () => abrirFichaProducto(p.id));
            card.querySelector('button').addEventListener('click', () => {
                seleccionarProductoCatalogo(p.id, p.modelo || 'Equipo', precio);
            });
            contenedor.appendChild(card);
        });
        if (window.lucide) window.lucide.createIcons();

    } catch (err) {
        console.error('Excepción capturada al cargar catálogo:', err);
        contenedor.innerHTML = `<div class="col-span-full text-center py-8 text-rose-400 text-xs">Error de conexión con el catálogo.</div>`;
    }
}

export async function abrirFichaProducto(productoId) {
    const { data: p, error } = await supabaseClient
        .from('productos')
        .select('*')
        .eq('id', productoId)
        .single();

    if (error || !p) {
        alert('No se pudo cargar la información detallada del producto.');
        return;
    }

    document.getElementById('modal-ficha-titulo').innerText = p.modelo;
    document.getElementById('modal-ficha-precio').innerText = `$${parseFloat(p.precio_referencia || 0).toFixed(2)}`;
    document.getElementById('modal-ficha-desc').innerText = p.descripcion_larga || 'Equipo verificado con garantía de funcionamiento.';

    const imgPrincipal = document.getElementById('modal-img-principal');
    imgPrincipal.src = p.imagen_url || '';
    imgPrincipal.alt = p.modelo;

    const galeriaCont = document.getElementById('modal-galeria-minis');
    galeriaCont.innerHTML = '';
    const galeria = Array.isArray(p.galeria_imagenes) ? p.galeria_imagenes : [];

    if (galeria.length > 0) {
        galeria.forEach((urlImg, idx) => {
            const thumb = document.createElement('img');
            thumb.src = urlImg;
            thumb.alt = `${p.modelo} vista ${idx + 1}`;
            thumb.className = "w-16 h-16 object-contain bg-slate-900 p-1 rounded-xl border border-slate-700 cursor-pointer hover:border-emerald-500 transition shrink-0";
            thumb.onclick = () => { imgPrincipal.src = urlImg; };
            galeriaCont.appendChild(thumb);
        });
    }

    const specsCont = document.getElementById('modal-especificaciones');
    specsCont.innerHTML = '';
    const specs = p.especificaciones || {};
    const clavesSpecs = Object.keys(specs);

    if (clavesSpecs.length > 0) {
        clavesSpecs.forEach(clave => {
            const claveLimpia = clave.replace(/\d+$/, '');
            const row = document.createElement('div');
            row.className = "py-2 border-b border-slate-700/60 text-xs space-y-0.5";
            row.innerHTML = `
                <span class="text-emerald-400 font-semibold block">${escaparHtml(claveLimpia)}</span>
                <span class="text-slate-200 text-[11px] leading-relaxed block">${escaparHtml(specs[clave])}</span>
            `;
            specsCont.appendChild(row);
        });
    } else {
        specsCont.innerHTML = `<p class="text-xs text-slate-500 italic">Especificaciones estándar garantizadas por IbotStore.</p>`;
    }

    const btnInscribir = document.getElementById('modal-btn-inscribir');
    btnInscribir.onclick = () => seleccionarProductoCatalogo(p.id, p.modelo, p.precio_referencia);

    document.getElementById('modal-ficha-producto').classList.remove('hidden');
    if (window.lucide) window.lucide.createIcons();
}

export function cerrarFichaProducto() {
    document.getElementById('modal-ficha-producto').classList.add('hidden');
}

export function seleccionarProductoCatalogo(id, modelo, precio) {
    document.getElementById('inscripcion-producto-id').value = id;
    document.getElementById('inscripcion-modelo-txt').innerText = decodeURIComponent(modelo);
    document.getElementById('inscripcion-precio-txt').innerText = `$${parseFloat(precio).toFixed(2)}`;
    document.getElementById('inscripcion-precio-val').value = precio;

    const modalFicha = document.getElementById('modal-ficha-producto');
    if (modalFicha) modalFicha.classList.add('hidden');

    const modalInscripcion = document.getElementById('modal-inscripcion-cliente');
    if (modalInscripcion) modalInscripcion.classList.remove('hidden');

    if (window.lucide) window.lucide.createIcons();
}

export function cerrarInscripcionCliente() {
    const modal = document.getElementById('modal-inscripcion-cliente');
    if (modal) modal.classList.add('hidden');
}

export async function enviarInscripcionCliente(event) {
    event.preventDefault();

    const btn = document.getElementById('btn-enviar-inscripcion');
    const textoOriginal = btn.innerHTML;
    btn.innerHTML = `<i data-lucide="loader" class="w-4 h-4 animate-spin"></i> Subiendo cédula y registrando...`;
    btn.disabled = true;

    try {
        const productoId = document.getElementById('inscripcion-producto-id').value;
        const modeloNombre = document.getElementById('inscripcion-modelo-txt').innerText;
        const precioTotal = validarMonto(document.getElementById('inscripcion-precio-val').value);
        const nombre = validarTexto(document.getElementById('cli-nombre').value, { maximo: 120 });
        const cedula = validarTexto(document.getElementById('cli-cedula').value, { maximo: 20 });
        const telefono = validarTelefonoVE(document.getElementById('cli-telefono').value);
        const direccion = validarTexto(document.getElementById('cli-direccion').value, { maximo: 300 });
        const email = validarEmail(document.getElementById('cli-email').value);
        const inputFile = document.getElementById('cli-foto-file');

        if (!precioTotal) throw new Error('El precio del producto no es válido.');
        if (!nombre) throw new Error('El nombre completo no es válido.');
        if (!cedula) throw new Error('La cédula no es válida.');
        if (!telefono) throw new Error('El teléfono debe tener formato venezolano válido.');
        if (!direccion) throw new Error('La dirección no es válida.');
        if (email === null) throw new Error('El correo electrónico no tiene un formato válido.');

        const errorImagen = validarImagen(inputFile.files?.[0]);
        if (errorImagen) throw new Error(errorImagen);

        // 1. Subir la foto de la cédula al bucket de Supabase Storage ('cedulas')
        const archivo = inputFile.files[0];
        const cedulaLimpia = String(cedula).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
        const extension = archivo.name.split('.').pop() || 'jpg';
        const nombreArchivo = `${cedulaLimpia}_${Date.now()}.${extension}`;

        const { error: uploadError } = await supabaseClient.storage
            .from('cedulas')
            .upload(nombreArchivo, archivo, { upsert: true });

        if (uploadError) {
            throw new Error('Error al subir la foto de la cédula: ' + uploadError.message);
        }

        const { data: publicURL } = supabaseClient.storage.from('cedulas').getPublicUrl(nombreArchivo);
        const fotoUrl = publicURL.publicUrl;

        // 2. Verificar o registrar al cliente con admitido = false y su foto de cédula
        let clienteId = null;
        const { data: clienteExistente } = await supabaseClient
            .from('clientes')
            .select('id')
            .eq('cedula', cedula)
            .maybeSingle();

        if (clienteExistente) {
            clienteId = clienteExistente.id;
            await supabaseClient.from('clientes').update({ 
                nombre_completo: nombre, 
                telefono_whatsapp: telefono, 
                direccion: direccion, 
                email: email,
                foto_cedula: fotoUrl,
                admitido: false 
            }).eq('id', clienteId);
        } else {
            const { error: errCliente } = await supabaseClient
                .from('clientes')
                .insert([{ 
                    nombre_completo: nombre, 
                    cedula: cedula, 
                    telefono_whatsapp: telefono, 
                    direccion: direccion, 
                    email: email,
                    foto_cedula: fotoUrl,
                    admitido: false 
                }]);

            if (errCliente) throw new Error('Error al registrar datos del cliente: ' + errCliente.message);
            
            // Recupera el ID del cliente recién insertado usando la cédula (sin .select() encadenado al insert)
            const { data: clienteCreado } = await supabaseClient
                .from('clientes')
                .select('id')
                .eq('cedula', cedula)
                .maybeSingle();

            if (clienteCreado) {
                clienteId = clienteCreado.id;
                }
            }
            

        // 3. Registrar la venta en estado pendiente ('por_aprobar')
        const valorCuota = (precioTotal / 10).toFixed(2);
        const fechaHoy = new Date().toISOString().split('T')[0];

        const { error: errVenta } = await supabaseClient
            .from('ventas')
            .insert([{
                grupo: 'Por Asignar',
                numero_orden_entrega: '0',
                cliente_id: clienteId,
                producto_id: productoId,
                precio_acordado: precioTotal,
                cantidad_cuotas: 10,
                valor_cuota: valorCuota,
                frecuencia: 'Mensual',
                fecha_inicio: fechaHoy,
                estado: 'por_aprobar'
            }]);

        if (errVenta) throw new Error('Error al registrar la venta: ' + errVenta.message);

        // 4. Generar notificación automática de WhatsApp para el administrador
        const telefonoAdmin = "584243752291"; // número real de administrador
        const mensajeWhatsApp = `*¡NUEVA INSCRIPCIÓN DESDE EL CATÁLOGO!*%0A%0A` +
            `📱 *Equipo:* ${modeloNombre}%0A` +
            `💰 *Precio Ref:* $${precioTotal.toFixed(2)} (Cuota est.: $${valorCuota})%0A%0A` +
            `👤 *Cliente:* ${nombre}%0A` +
            `🪪 *Cédula:* ${cedula}%0A` +
            `📞 *Teléfono:* ${telefono}%0A` +
            `📍 *Dirección:* ${direccion}%0A` +
            `📧 *Correo:* ${email || 'No proporcionado'}%0A` +
            `🖼️ *Cédula Adjunta:* ${fotoUrl}%0A%0A` +
            `_La solicitud ha sido registrada con estado pendiente de aprobación._`;

        if (telefonoAdmin) {
            window.ultimoTelefonoContrato = telefonoAdmin;
            await enviarMensajeWhatsAppAPI(telefonoAdmin, mensajeWhatsApp, 'nueva_inscripcion_catalogo');
        }  
        alert(`¡Solicitud enviada con éxito, ${nombre}!\nTu inscripción para el equipo ${modeloNombre} ha sido registrada correctamente.`);
        
        cerrarInscripcionCliente();
        document.getElementById('form-inscripcion-cliente').reset();

    } catch (err) {
        console.error('Error en inscripción:', err);
        alert(`No se pudo completar la solicitud: ${err.message}`);
    } finally {
        btn.innerHTML = textoOriginal;
        btn.disabled = false;
        if (window.lucide) window.lucide.createIcons();
    }
}