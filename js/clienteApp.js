import {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago,
    copiarDatoPagoMovil,
    copiarDatosPagoMovil
} from './modules/portalCliente.js';

Object.assign(window, {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago,
    copiarDatoPagoMovil,
    copiarDatosPagoMovil
});

window.addEventListener('DOMContentLoaded', () => {
    window.lucide.createIcons();
    const urlParams = new URLSearchParams(window.location.search);
    const telUrl = urlParams.get('tel');
    if (telUrl) {
        const telDecodificado = decodeURIComponent(telUrl);
        document.getElementById('input_telefono').value = telDecodificado;
        buscarClientePorTelefono(telDecodificado);
    }
});
