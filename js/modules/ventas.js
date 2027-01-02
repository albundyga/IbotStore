import { supabaseClient } from '../config/supabase.js';
import {
    getTiendaId,
    getTiendaNombre,
    getTiendaNombreArchivo,
    construirUrlPortal
} from '../config/tienda.js';
import { obtenerCatalogoProductos } from './productos.js';
import { generarContratoPDF } from '../services/pdfContrato.js';
import { enviarMensajeWhatsAppAPI, enviarDocumentoWhatsAppAPI } from '../services/whatsapp.js';
import { cambiarVista } from '../utils/ui.js';
import {
    validarImagen,
    validarEmail,
    validarMonto,
    validarTexto,
    validarTelefonoVE
} from '../utils/seguridad.js';

export function calcularCuota() {
    const total = parseFloat(document.getElementById('precio_total').value) || 0;
    const cuotas = parseInt(document.getElementById('cant_cuotas').value) || 1;
    const valor = total / cuotas;
    document.getElementById('valor_cuota').value = valor.toFixed(2);
}

export function seleccionarProducto() {
    const idSel = document.getElementById('producto_select').value;
    const prod = obtenerCatalogoProductos().find(p => p.id == idSel);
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
    const n_orden = validarTexto(document.getElementById('n_orden').value, { maximo: 30 });
    const nombre = validarTexto(document.getElementById('cliente_nombre').value, { maximo: 120 });
    const cedula = validarTexto(document.getElementById('cliente_cedula').value, { maximo: 20 });
    const telefono = validarTelefonoVE(document.getElementById('cliente_tel').value);
    const direccion = validarTexto(document.getElementById('cliente_direccion').value, { maximo: 300 });
    const email = validarEmail(document.getElementById('cliente_email').value);
    const inputFile = document.getElementById('cliente_foto_file');
    const productoId = document.getElementById('producto_select').value;
    const precioTotal = validarMonto(document.getElementById('precio_total').value);
    const cantCuotas = Number.parseInt(document.getElementById('cant_cuotas').value, 10);
    const valorCuota = validarMonto(document.getElementById('valor_cuota').value);
    const frecuencia = validarTexto(document.getElementById('frecuencia').value, { maximo: 30 });
    const fechaInicio = validarTexto(document.getElementById('fecha_inicio').value, { maximo: 10 });

    if (!grupoSeleccionado) {
        alert('Debe seleccionar un grupo activo.');
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }

    if (!n_orden || !nombre || !cedula || !telefono || !direccion) {
        alert('Completa correctamente los datos obligatorios del cliente.');
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }
    if (email === null) {
        alert('El correo electrónico no tiene un formato válido.');
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }

    if (!productoId || !precioTotal || !Number.isInteger(cantCuotas) || cantCuotas < 1 || cantCuotas > 120 || !valorCuota || !frecuencia || !fechaInicio) {
        alert('Revisa el producto, los montos y el plan de cuotas.');
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }

    const errorImagen = validarImagen(inputFile.files?.[0]);
    if (inputFile.files?.length && errorImagen) {
        alert(errorImagen);
        btnSubmit.disabled = false;
        btnSubmit.innerHTML = textoOriginalBtn;
        return;
    }

    try {
        const prodObj = obtenerCatalogoProductos().find(p => p.id == productoId);
        const nombreModelo = prodObj ? prodObj.modelo : 'Producto';

        let fotoUrl = '';
        if (inputFile.files && inputFile.files[0]) {
            const archivo = inputFile.files[0];

            const cedulaLimpia = String(cedula).replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
            const extension = archivo.name.split('.').pop() || 'jpg';
            const nombreArchivo = `${cedulaLimpia}_${Date.now()}.${extension}`;

            const { error: uploadError } = await supabaseClient.storage
                .from('cedulas')
                .upload(nombreArchivo, archivo, { upsert: true });

            if (uploadError) {
                throw new Error('Error al subir la foto de la cédula: ' + uploadError.message);
            }
            const { data: publicURL } = supabaseClient.storage.from('cedulas').getPublicUrl(nombreArchivo);
            fotoUrl = publicURL.publicUrl;
        }

        // 1. Insertar Cliente admitido directamente
        const { data: clienteData, error: errCliente } = await supabaseClient
            .from('clientes')
            .insert([{
                tienda_id: getTiendaId(),
                nombre_completo: nombre,
                cedula: cedula,
                telefono_whatsapp: telefono,
                direccion: direccion,
                email: email,
                foto_cedula: fotoUrl,
                admitido: true
            }])
            .select()
            .single();
        if (errCliente) throw errCliente;

        // 2. Insertar Venta activa (el trigger en Supabase valida el cupo de 10 y cierra el grupo al llegar a 10)
        const { data: ventaData, error: errVenta } = await supabaseClient
            .from('ventas')
            .insert([{
                tienda_id: getTiendaId(),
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

        // 3. Generar el PDF nativo con jsPDF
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

        // 4. Subir el PDF al bucket 'contratos' en Supabase Storage y guardar URL en 'ventas'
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
                        .eq('id', ventaData.id)
                        .eq('tienda_id', getTiendaId());
                }
            } else {
                console.warn('No se pudo archivar el PDF en Supabase Storage:', errUploadPdf.message);
            }
        } catch (storageErr) {
            console.warn('Aviso al guardar copia en Storage:', storageErr);
        }

        // 5. Mensaje de Bienvenida exacto
        const mensajeBienvenida = `¡Bienvenido(a) a ${getTiendaNombre()}, *${nombre}*!\n\nNos complace confirmar tu registro en el *${grupoSeleccionado}* (Orden #${n_orden}) para la adquisición de tu *${nombreModelo}*.\n\nTu plan consta de *${cantCuotas} cuotas* de *$${valorCuota}* (${frecuencia}). Tu portal personal de cliente es:\n${construirUrlPortal(telefono)}\n\n¡Gracias por confiar en nosotros!`;

        // 6. Enviar Mensaje de Bienvenida por WhatsApp (en modo silencioso)
        await enviarMensajeWhatsAppAPI(telefono, mensajeBienvenida, 'bienvenida_venta', true);

        // 7. Enviar PDF por WhatsApp vía Evolution API
        const pdfEnviado = await enviarDocumentoWhatsAppAPI(
            telefono,
            pdfBase64Limpio,
            `Contrato_${getTiendaNombreArchivo()}_${nombre.replace(/\s+/g, '_')}.pdf`,
            `📄 Contrato Oficial de Compra Programada - ${nombre}`
        );

        if (pdfEnviado) {
            alert('✅ Venta guardada, contrato archivado y enviado por WhatsApp.');
        } else {
            alert('⚠️ Venta guardada, pero hubo un problema enviando el PDF por WhatsApp.');
        }

        // Limpiar formulario y volver a la lista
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
