import { enviarMensajeWhatsAppAPI } from './whatsapp.js';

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

    function agregarParrafo(texto, negritaInicio = "", espacioExtra = 4) {
        doc.setFont("times", "normal");
        doc.setFontSize(10);
        const textoCompleto = negritaInicio ? `${negritaInicio} ${texto}` : texto;
        const lineas = doc.splitTextToSize(textoCompleto, anchoTexto);

        if (y + (lineas.length * 4.5) > 260) {
            doc.addPage();
            y = 20;
        }
        doc.text(lineas, margenIzq, y, { align: "justify", maxWidth: anchoTexto });
        y += (lineas.length * 4.5) + espacioExtra;
    }

    // Título
    doc.setFont("times", "bold");
    doc.setFontSize(13);
    doc.text("CONTRATO DE COMPRA PROGRAMADA", 108, y, { align: "center" });
    y += 3;
    doc.setLineWidth(0.4);
    doc.line(margenIzq, y, margenIzq + anchoTexto, y);
    y += 7;

    // Cláusulas del contrato
    agregarParrafo(`Entre los ciudadanos: FREDDALY NOEMI BETSABE AGUILAR LOPEZ titular de la Cédula de Identidad V- 29.660.089, mayor de edad, de nacionalidad venezolana, domiciliado En Urb. Las Riberas, Carretera Nacional San Juan La Villa, Calle Paragüitas No.57, Municipio Zamora, Estado Aragua, Venezuela, civilmente hábil, quien en lo sucesivo y a los efectos de este contrato se denominará EL ACREEDOR, por una parte, y por la otra ${nombre}, titular de la Cédula de Identidad ${cedula}, mayor de edad, de nacionalidad venezolana, domiciliado(a) en: ${direccion}, civilmente hábil, quien a los mismos efectos del presente contrato se denominará EL(LA) DEUDOR(A), deciden celebrar el presente contrato de COMPRA PROGRAMADA, que se regirá bajo las siguientes cláusulas:`);
    agregarParrafo(`CLAUSULA PRIMERA: Objeto del Contrato: EL ACREEDOR ofrece en venta un Equipo de Telefonía Móvil Celular Marca Iphone Modelo: ${nombreModelo}; de segunda mano totalmente funcional y operativo, en excelentes condiciones de apariencia a EL(LA) DEUDOR(A) bajo la figura de COMPRA PROGRAMADA.`);
    agregarParrafo(`CLAUSULA SEGUNDA: Terminos de Pago:"EL(LA) DEUDOR(A) pagará de manera ${frecuencia} y consecutiva, durante un período de ${cantCuotas} cuotas cada una de US$${valorCuota}; hasta completar un total de US$${precioTotal}, sin menoscabo de lo establecido en el ORDINAL B de la CLAUSULA DECIMA del presente contrato.`);
    agregarParrafo(`CLAUSULA TERCERA: De la adjudicación:"EL ACREEDOR realizará las adjudicaciones de fecha de entrega a su total discreción dentro del período estipulado de pago de las cuotas consecutivas.`);
    agregarParrafo(`CLÁUSULA CUARTA: De la Entrega:"En la fecha designada en la cláusula anterior, se hará entrega del equipo descrito en la Cláusula Primera a EL(LA) DEUDOR(A), el cual recibirá bajo la figura de venta bajo reserva de dominio, imputándose las cuotas pagadas como saldo inicial, y fijándose las cuotas restantes como saldo pendiente bajo las condiciones arriba descritas. EL(LA) DEUDOR(A) podrá seleccionar el color de su preferencia de los que se encuentren disponibles al momento de la entrega.`);
    agregarParrafo(`CLÁUSULA QUINTA:"Ambas partes convienen que el incumplimiento de cualquiera de los pagos por parte de EL(LA) DEUDOR(A), faculta a EL ACREEDOR a considerar resuelto el contrato de pleno derecho e, igualmente, se autoriza a EL ACREEDOR a (en caso que se haya materializado la entrega) recuperar la posesión del objeto de este contrato, sin aviso, notificaciones o trámites de ninguna naturaleza. En este caso, las cuotas pagadas por parte de EL(LA) DEUDOR(A), dada la naturaleza propia del bien vendido, quedarán a favor de EL ACREEDOR, como indemnización y/o compensación por el uso y disfrute del mismo.`);
    agregarParrafo(`CLÁUSULA SEXTA: Forma de Pago:"Los pagos de las cuotas se realizarán en efectivo en divisas de los EEUU de Norteamérica en las fechas previstas en la CLAUSULA SEGUNDA del presente contrato. EL ACREEDOR emitirá un recibo a los efectos indicando: Nombre y Número de Cédula de EL(LA) DEUDOR(A), fecha, número de cuota y monto en números y en letras, y lo firmará como constancia de haberlo recibido a su entera satisfacción.`);
    agregarParrafo(`CLÁUSULA SÉPTIMA:"Al recibir el pago de la última cuota, EL ACREEDOR queda obligado a entregar factura o nota de entrega a beneficio de EL(LA) DEUDOR(A) sin que medie solicitud del interesado.`);
    agregarParrafo(`CLÁUSULA OCTAVA: Garantía:" El ACREEDOR hará entrega de un Equipo Usado. En caso de reclamos por garantía, el EL(LA) DEUDOR(A) consignará el equipo en cuestión a EL ACREEDOR, con una descripción por escrito (usando para ello los canales de comunicación establecidos en la Cláusula Decimoprimera), indicando las fallas que presenta el equipo. Dispondrá EL ACREEDOR de 15 días continuos para dar respuesta a dicha solicitud, la cual podrá ser cualquiera de las siguientes tres opciones: A.- Reparación B.- Cambio C.- Garantía no procede por daños imputables a EL(LA) DEUDOR(A). El equipo cuenta con una garantía de 85 (Ochenta y cinco) días continuos a partir de la fecha de su entrega.`);
    agregarParrafo(`CLÁUSULA NOVENA: En caso que EL(LA) DEUDOR(A) hubiese recibido el bien objeto de este contrato, y aún no hubiese culminado de pagar las cuotas correspondientes, y el mismo sufriese daños o pérdida por: Robo, hurto, secuestro, accidente, incendio, inundación, terremoto, deslave, caída de rayos, meteoritos, granizo, fuga de reos, desplome de edificaciones, estado de excepción, guerra, sublevación, toque de queda,  caída de árboles o ramas, inmersión, caída, retención por parte de las autoridades, o cualesquiera otra causa sobrevenida que impida a EL DEUDOR disfrutar del uso y goce del bien; el mismo se obliga a seguir pagando los montos adeudados hasta la culminación de los compromisos adquiridos en el presente contrato. Queda bajo la discreción y potestad de EL(LA) DEUDOR(A) la contratación de una póliza de seguro a todo riesgo para protegerse de cualquier evento de fuerza mayor. `);
    agregarParrafo(`En caso de variaciones en las listas de precios oficiales por parte de distribuidores, implicará un ajuste en el valor final que deberá pagar EL(LA) DEUDOR(A) prorrateado en las cuotas pendientes.`, "CLAUSULA DECIMA: Fuerza Mayor:");
    agregarParrafo(`Domicilio en Villa de Cura, Estado Aragua. Notificaciones electrónicas. EL(LA) DEUDOR(A): WhatsApp ${telefono} / Correo: ${email || 'N/D'}. EL ACREEDOR: WhatsApp 58-424-3752291 / Correo: lopeznoemi1219@gmail.com.`, "CLAUSULA DECIMOPRIMERA: Notificaciones:");
    agregarParrafo(`Se elige como fecha de inicio de pago de las cuotas el ${fechaInicio}.`, "CLAUSULA DECIMOSEGUNDA:", 5);
    agregarParrafo(`Se emiten dos ejemplares de un mismo tenor. Firman Conformes:`, "", 12);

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
    doc.text(`${nombre} (${cedula})`, 157, y, { align: "center" });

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