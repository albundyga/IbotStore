import { enviarMensajeWhatsAppAPI } from './whatsapp.js';
import { formatearMontosContrato } from "./Num2text.js";

function escaparRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizarNombreMayusculas(texto, nombreDeudor) {
    if (!nombreDeudor || typeof texto !== "string") return texto;
    const nombreLimpio = nombreDeudor.trim();
    if (!nombreLimpio) return texto;

    // Reemplaza coincidencias exactas o de palabras del nombre completo en cualquier mayúscula/minúscula
    const partes = nombreLimpio.split(/\s+/).filter(Boolean).map(escaparRegex);
    let resultado = texto;

    if (partes.length > 0) {
        const patronCompleto = new RegExp(partes.join("\\s+"), "gi");
        resultado = resultado.replace(patronCompleto, nombreLimpio.toUpperCase());
    }

    const patronNombre = new RegExp(`\\b${escaparRegex(nombreLimpio)}\\b`, "gi");
    resultado = resultado.replace(patronNombre, nombreLimpio.toUpperCase());

    return resultado;
}

export function generarContratoPDF({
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
}) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'letter', orientation: 'portrait' });

    const margenIzq = 18;
    const anchoTexto = 180;
    let y = 20;

    const nombreMayus = (nombre || "").trim().toUpperCase();
    const { cuotaFormateada, totalFormateado } = formatearMontosContrato(valorCuota, precioTotal);

    function agregarParrafo(texto, negritaInicio = "", espacioExtra = 4) {
        doc.setFontSize(10);
        const textoConNombre = normalizarNombreMayusculas(texto, nombreMayus);
        const interlineado = 4.5;

        if (negritaInicio) {
            const prefijo = negritaInicio.trim();
            const cuerpo = textoConNombre.trimStart();
            const textoCombinado = `${prefijo} ${cuerpo}`;
            const lineas = doc.splitTextToSize(textoCombinado, anchoTexto);

            if (y + (lineas.length * interlineado) > 260) {
                doc.addPage();
                y = 20;
            }

            // Primera línea: dibuja el encabezado "CLAUSULA ..." en negrita y el resto en normal
            const prefijoEnPrimeraLinea = lineas[0].startsWith(prefijo) ? prefijo : "";
            if (prefijoEnPrimeraLinea) {
                doc.setFont("times", "bold");
                doc.text(prefijoEnPrimeraLinea, margenIzq, y);

                const anchoPrefijo = doc.getTextWidth(prefijoEnPrimeraLinea + " ");
                const restoPrimeraLinea = lineas[0].slice(prefijoEnPrimeraLinea.length).trimStart();

                doc.setFont("times", "normal");
                if (restoPrimeraLinea) {
                    doc.text(restoPrimeraLinea, margenIzq + anchoPrefijo, y, {
                        maxWidth: Math.max(20, anchoTexto - anchoPrefijo)
                    });
                }
            } else {
                doc.setFont("times", "bold");
                doc.text(lineas[0], margenIzq, y, { align: "justify", maxWidth: anchoTexto });
            }

            if (lineas.length > 1) {
                doc.setFont("times", "normal");
                const lineasSiguientes = lineas.slice(1);
                doc.text(lineasSiguientes, margenIzq, y + interlineado, {
                    align: "justify",
                    maxWidth: anchoTexto
                });
            }

            y += (lineas.length * interlineado) + espacioExtra;
            return;
        }

        doc.setFont("times", "normal");
        const lineas = doc.splitTextToSize(textoConNombre, anchoTexto);

        if (y + (lineas.length * interlineado) > 260) {
            doc.addPage();
            y = 20;
        }
        doc.text(lineas, margenIzq, y, { align: "justify", maxWidth: anchoTexto });
        y += (lineas.length * interlineado) + espacioExtra;
    }

    // Título
    doc.setFont("times", "bold");
    doc.setFontSize(13);
    doc.text("CONTRATO DE COMPRA PROGRAMADA", 108, y, { align: "center" });
    y += 3;
    doc.setLineWidth(0.4);
    doc.line(margenIzq, y, margenIzq + anchoTexto, y);
    y += 7;

    // Cláusulas del contrato (con negrita al inicio de cada CLAUSULA y montos con texto entre paréntesis)
    agregarParrafo(
        `Entre los ciudadanos: FREDDALY NOEMI BETSABE AGUILAR LOPEZ titular de la Cédula de Identidad V- 29.660.089, mayor de edad, de nacionalidad venezolana, domiciliado En Urb. Las Riberas, Carretera Nacional San Juan La Villa, Calle Paragüitas No.57, Municipio Zamora, Estado Aragua, Venezuela, civilmente hábil, quien en lo sucesivo y a los efectos de este contrato se denominará EL ACREEDOR, por una parte, y por la otra ${nombreMayus}, titular de la Cédula de Identidad ${cedula}, mayor de edad, de nacionalidad venezolana, domiciliado(a) en: ${direccion}, civilmente hábil, quien a los mismos efectos del presente contrato se denominará EL(LA) DEUDOR(A), deciden celebrar el presente contrato de COMPRA PROGRAMADA, que se regirá bajo las siguientes cláusulas:`
    );

    agregarParrafo(
        `Objeto del Contrato: EL ACREEDOR ofrece en venta un Equipo de Telefonía Móvil Celular Marca Iphone Modelo: ${nombreModelo}; de segunda mano totalmente funcional y operativo, en excelentes condiciones de apariencia, a EL(LA) DEUDOR(A) bajo la figura de COMPRA PROGRAMADA, el cual será suministrado con dos forros protectores del color de la elección de EL(LA) DEUDOR(A), así como cargador nuevo y vidrio templado.`,
        "CLAUSULA PRIMERA:"
    );

    agregarParrafo(
        `Terminos de Pago: EL(LA) DEUDOR(A) pagará de manera ${frecuencia} y consecutiva, los días 15 y/o ultimo de cada mes, ${cantCuotas} cuotas cada una de ${cuotaFormateada}; hasta completar un total de ${totalFormateado}, sin menoscabo de lo establecido en el ORDINAL B de la CLAUSULA DECIMA del presente contrato.`,
        "CLAUSULA SEGUNDA:"
    );

    agregarParrafo(
        `De la adjudicación: EL ACREEDOR realizará las adjudicaciones de fecha de entrega a su total discreción dentro del período estipulado de pago de las ${cantCuotas} cuotas consecutivas.`,
        "CLAUSULA TERCERA:"
    );

    agregarParrafo(
        `De la Entrega: En la fecha designada en la cláusula anterior, se hará entrega del equipo descrito en la Cláusula Primera a EL(LA) DEUDOR(A), el cual recibirá bajo la figura de venta bajo reserva de dominio, imputándose las cuotas pagadas como saldo inicial, y fijándose las cuotas restantes como saldo pendiente bajo las condiciones arriba descritas de ${cantCuotas} cuotas totales de ${cuotaFormateada};. EL(LA) DEUDOR(A) podrá seleccionar el color del equipo y accesorios según su preferencia de los que se encuentren disponibles al momento de la entrega.`,
        "CLÁUSULA CUARTA:"
    );

    agregarParrafo(
        `Ambas partes convienen que el incumplimiento de cualquiera de los pagos por parte de EL(LA) DEUDOR(A), faculta a EL ACREEDOR a considerar resuelto el presente contrato de pleno derecho e, igualmente, se autoriza a EL ACREEDOR a (en caso que se haya materializado la entrega) recuperar la posesión del objeto de este contrato, sin aviso, notificaciones o trámites de ninguna naturaleza. En este caso, las cuotas pagadas por parte de EL(LA) DEUDOR(A), dada la naturaleza propia del bien vendido, quedarán a favor de EL ACREEDOR, como indemnización y/o compensación por el uso y disfrute del mismo. Ahora bien, quedan a salvo las acciones legales que EL ACREEDOR pudiera eventualmente ejercer en contra de EL(LA) DEUDOR(A), por aquellos daños que éste pudiera ocasionar como consecuencia distinta a la falta de pago de las cuotas correspondientes al saldo.`,
        "CLÁUSULA QUINTA:"
    );

    agregarParrafo(
        `Forma de Pago: Los pagos de las cuotas se realizarán en efectivo en divisas de los EEUU de Norteamérica en las fechas previstas en la CLAUSULA SEGUNDA del presente contrato. El pago podrá realizarse en Bolivares por medio de Pago Movil o transferencia a la cuenta suministrada por EL ACREEDOR a través de su plataforma digital, y de esa manera, emitirá un recibo digital a los efectos indicando: Nombre y Número de Cédula de EL(LA) DEUDOR(A), fecha, número de cuota y monto en números y en letras, dejará constancia de haberlo recibido a su entera satisfacción. Dicho pago quedará registrado en la plataforma digital, la cual le será indicada a EL(LA) DEUDOR(A) al momento de suscribir el presente contrato`,
        "CLÁUSULA SEXTA:"
    );

    agregarParrafo(
        `Al recibir el pago de la última cuota, EL ACREEDOR queda obligado a entregar factura o nota de entrega a beneficio de EL(LA) DEUDOR(A) sin que medie solicitud del interesado. Así mismo, el equipo será liberado de cualquier medio que haya establecido EL ACREEDOR para poder bloquear o inutilizar el dispositivo`,
        "CLÁUSULA SÉPTIMA:"
    );

    agregarParrafo(
        `Garantía: EL ACREEDOR hará entrega de un Equipo Usado. En caso de reclamos por garantía, EL(LA) DEUDOR(A) consignará el equipo en cuestión a EL ACREEDOR, con una descripción por escrito (usando para ello los canales de comunicación establecidos en la Cláusula Decimoprimera), indicando las fallas que presenta el equipo. Dispondrá EL ACREEDOR de 15 días continuos para dar respuesta a dicha solicitud, la cual podrá ser cualquiera de las siguientes tres opciones: A.- Reparación B.- Cambio C.- Garantía no procede por daños imputables a EL(LA) DEUDOR(A). El equipo cuenta con una garantía de 85 (Ochenta y cinco) días continuos a partir de la fecha de su entrega.`,
        "CLÁUSULA OCTAVA:"
    );

    agregarParrafo(
        `En caso que EL(LA) DEUDOR(A) hubiese recibido el bien objeto de este contrato, y aún no hubiese culminado de pagar las cuotas correspondientes, y el mismo sufriese daños o pérdida por: Robo, hurto, secuestro, accidente, incendio, inundación, terremoto, deslave, caída de rayos, meteoritos, granizo, fuga de reos, desplome de edificaciones, estado de excepción, guerra, sublevación, toque de queda, caída de árboles o ramas, inmersión, caída, retención por parte de las autoridades, o cualesquiera otra causa sobrevenida que impida a EL DEUDOR disfrutar del uso y goce del bien; el mismo se obliga a seguir pagando los montos adeudados hasta la culminación de los compromisos adquiridos en el presente contrato. Queda bajo la discreción y potestad de EL(LA) DEUDOR(A) la contratación de una póliza de seguro a todo riesgo para protegerse de cualquier evento de fuerza mayor.`,
        "CLÁUSULA NOVENA:"
    );

    agregarParrafo(
        `Fuerza Mayor: ORDINAL A: En caso que, al momento de la adjudicación, no existiese disponibilidad del objeto del presente contrato en el almacén del proveedor por razones de fuerza mayor o no imputables a EL ACREEDOR, las partes podrán elegir de mutuo acuerdo, en un plazo de 15 días hábiles, otra marca y modelo de características y precios similares, conviniendo en caso de ser necesario en el pago de cuotas adicionales. Por lo tanto, EL(LA) DEUDOR(A) renuncia a incoar acción alguna por la vía civil, penal o administrativa en contra de EL ACREEDOR por dicha falencia del mercado, y procurará siempre la solución amistosa de acuerdo a las condiciones del mercado. Ahora bien, en caso de que no existan razones que justifiquen la no entrega del bien en cuestión, queda facultado en pleno derecho EL(LA) DEUDOR(A) a promover cualquier tipo de acción legal a su alcance de acuerdo a lo establecido en el ordenamiento jurídico venezolano. ORDINAL B: Establecido el hecho de que EL ACREEDOR no es fabricante, concesionario, agente autorizado ni distribuidor de equipos de telefonía móvil celular, y que el servicio inherente al presente contrato se basa en los precios actuales del mercado al momento de la firma del mismo, queda entendido por las partes que: En caso de variaciones en las listas de precios oficiales por parte de los distribuidores y agentes autorizados, implicará un ajuste en el valor final que deberá pagar EL(LA) DEUDOR(A), para ajustarse de esa manera al precio del bien a adquirir. Dicho incremento se prorrateará en las cuotas que queden pendientes para la finalización de la cancelación de las obligaciones, y en última instancia, se podrá manejar una cuota única adicional para cubrir tal diferencia, tiempo durante el cual seguirán válidas todas las condiciones del presente contrato.`,
        "CLAUSULA DECIMA:"
    );

    agregarParrafo(
        `Notificaciones: Para todos los efectos jurídicos derivados del presente contrato, se elige como domicilio la ciudad de Villa de Cura, Municipio Zamora, Estado Aragua; y las partes acuerdan someterse a sus tribunales para la resolución de cualquier controversia referente a este contrato. Las Notificaciones entre las partes se harán por la vía electrónica. EL(LA) DEUDOR(A) podrá recibir sus notificaciones a través de la aplicación de mensajería de WhatsApp al número ${telefono} y/o al Correo: ${email || 'N/D'}. EL ACREEDOR podrá recibir sus notificaciones a través de la aplicación de Mensajería de WhatsApp al número 58-424-3752291 y correo electrónico lopeznoemi1219@gmail.com.`,
        "CLAUSULA DECIMOPRIMERA:"
    );

    agregarParrafo(
        `De la aceptación. Considerando que el presente contrato se emite de forma digital, conforme a lo establecido en el ordenamiento jurídico venezolano, el pago de la primera cuota de inscripción deja plena constancia y validez de la aceptación en todas sus partes del contenido del presente contrato y las condiciones aquí establecidas.`,
        "CLAUSULA DECIMOSEGUNDA:"
    );

    agregarParrafo(
        `Se elige como fecha de inicio de pago de las cuotas el ${fechaInicio}.`,
        "CLAUSULA DECIMOTERCERA:",
        5
    );

    agregarParrafo("Se emiten dos ejemplares de un mismo tenor. Firman Conformes:", "", 12);

    if (y + 22 > 265) {
        doc.addPage();
        y = 30;
    }
    doc.setFont("times", "bold");
    doc.setFontSize(9.5);
    doc.line(22, y, 92, y);
    doc.line(122, y, 192, y);
    y += 5;
    doc.text("EL ACREEDOR", 57, y, { align: "center" });
    doc.text("EL(LA) DEUDOR(A)", 157, y, { align: "center" });
    y += 4;
    doc.setFont("times", "normal");
    doc.setFontSize(9);
    doc.text("FREDDALY NOEMI BETSABE AGUILAR LOPEZ", 57, y, { align: "center" });
    doc.text(`${nombreMayus} (${cedula})`, 157, y, { align: "center" });

    const pdfBase64Limpio = doc.output('datauristring').split(',')[1];
    const pdfBlob = doc.output('blob');

    return { doc, pdfBase64Limpio, pdfBlob };
}

export function copiarContrato() {
    const txt = document.getElementById('texto_bienvenida').value + "\n\n" + document.getElementById('texto_contrato').value;
    navigator.clipboard.writeText(txt);
    alert('¡Mensaje y detalles copiados al portapapeles!');
}

export async function enviarWhatsAppContrato() {
    const mensaje = document.getElementById('texto_bienvenida').value;
    if (window.ultimoTelefonoContrato && mensaje) {
        await enviarMensajeWhatsAppAPI(window.ultimoTelefonoContrato, mensaje, 'bienvenida_contrato');
    } else if (window.linkWhatsAppGlobal) {
        window.open(window.linkWhatsAppGlobal, '_blank');
    }
}
