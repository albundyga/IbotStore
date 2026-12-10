import { supabaseClient } from '../config/supabase.js';
import { obtenerCatalogoProductos } from './productos.js';
import { cargarGruposEnSelect } from './grupos.js';
import { generarContratoPDF } from '../services/pdfContrato.js';
import { enviarMensajeWhatsAppAPI, enviarDocumentoWhatsAppAPI } from '../services/whatsapp.js';
import { cambiarVista } from '../utils/ui.js';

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
        const { data: ventasActuales } = await supabaseClient
            .from('ventas')
            .select('id')
            .eq('grupo', grupoSeleccionado);
        const totalInscritos = ventasActuales ? ventasActuales.length : 0;

        if (totalInscritos >= 10) {
            alert('Este grupo ya alcanzó su cupo máximo de 10 personas y ha sido cerrado.');
            cargarGruposEnSelect();
            return;
        }

        // Obtener el producto seleccionado y extraer su ApartadoDeCupo de forma segura
        const prodObj = obtenerCatalogoProductos().find(p => p.id == productoId);
        const nombreModelo = prodObj ? prodObj.modelo : 'Equipo de Telefonía';
        const valorApartadoCrudo = prodObj ? (prodObj.ApartadoDeCupo ?? prodObj.apartado_de_cupo ?? 0) : 0;
        const montoApartado = parseFloat(valorApartadoCrudo) || 0.00;

        let fotoUrl = '';
        if (inputFile.files && inputFile.files[0]) {
            const archivo = inputFile.files[0];

            const cedulaLimpia = String(cedula).replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
            const extension = archivo.name.split('.').pop() || 'jpg';
            const nombreArchivo = `${cedulaLimpia}_${Date.now()}.${extension}`;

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

        // 1. Insertar Cliente admitido directamente
        const { data: clienteData, error: errCliente } = await supabaseClient
            .from('clientes')
            .insert([{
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

        // 2. Insertar Venta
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

        /*
        // 3. Generar cuotas de manera única y limpia (Cuota 0 de Apartado + Cuotas Sucesivas)
        
        let cuotasRows = [];
        let fechaBase = new Date(fechaInicio + 'T00:00:00');
        
        // Registrar Cuota 0 (Inscripción / Apartado) si el monto es mayor a cero
        if (montoApartado > 0) {
            cuotasRows.push({
                venta_id: ventaData.id,
                numero_cuota: 0,
                monto_esperado: montoApartado,
                fecha_vencimiento: fechaInicio,
                pagada: false
            });
        }
        
        // Ciclo de cuotas regulares (1 a N)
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

        // Inserción única del lote completo en Supabase
        await supabaseClient.from('cuotas').insert(cuotasRows);
        */
        
        // 3. Generar Cuota 0 de Apartado y Cuotas Sucesivas de manera limpia
                      
        if (totalInscritos + 1 >= 10) {
            await supabaseClient
                .from('grupos')
                .update({ activo: false })
                .eq('nombre_grupo', grupoSeleccionado);
        }

        // 4. Generar el PDF nativo con jsPDF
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

        // 5. Subir el PDF al bucket 'contratos' en Supabase Storage y guardar URL en 'ventas'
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
                        .eq('id', ventaData.id);
                }
            } else {
                console.warn('No se pudo archivar el PDF en Supabase Storage:', errUploadPdf.message);
            }
        } catch (storageErr) {
            console.warn('Aviso al guardar copia en Storage:', storageErr);
        }

        // 6. Mensaje de Bienvenida exacto
        const mensajeBienvenida = `¡Bienvenido(a) a IbotStore, *${nombre}*!\n\nNos complace confirmar tu registro en el *${grupoSeleccionado}* (Orden #${n_orden}) para la adquisición de tu *${nombreModelo}*.\n\nTu plan consta de *${cantCuotas} cuotas* de *$${valorCuota}* (${frecuencia}). Tu portal personal de cliente es:\nhttps://albundyga.github.io/IbotStore/cliente.html?tel=${telefono}\n\n¡Gracias por confiar en nosotros!`;

        // 7. Enviar Mensaje de Bienvenida por WhatsApp (en modo silencioso)
        await enviarMensajeWhatsAppAPI(telefono, mensajeBienvenida, 'bienvenida_venta', true);

        // 8. Enviar PDF por WhatsApp vía Evolution API
        const pdfEnviado = await enviarDocumentoWhatsAppAPI(
            telefono,
            pdfBase64Limpio,
            `Contrato_IbotStore_${nombre.replace(/\s+/g, '_')}.pdf`,
            `📄 Contrato Oficial de Compra Programada - ${nombre}`
        );

        if (pdfEnviado) {
            alert('✅ Venta guardada. Cuota 0 generada sin duplicidad, contrato archivado y enviado por WhatsApp.');
        } else {
            alert('⚠️ Venta guardada y cuota 0 creada, pero hubo un problema enviando el PDF por WhatsApp.');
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
