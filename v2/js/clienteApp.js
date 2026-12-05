import {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago
} from './modules/portalCliente.js';

Object.assign(window, {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago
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