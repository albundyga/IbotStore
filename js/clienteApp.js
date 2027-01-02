import {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago,
    copiarDatoPagoMovil,
    copiarDatosPagoMovil,
    aplicarConfigPagoTienda
} from './modules/portalCliente.js';
import { initTienda, aplicarBrandingTienda } from './config/tienda.js';

Object.assign(window, {
    buscarClientePorTelefono,
    renderizarCuotasCliente,
    abrirModalReportarPago,
    actualizarMontoSegunCuota,
    cambiarMetodoPagoUI,
    cerrarModalReportarPago,
    enviarReportePago,
    copiarDatoPagoMovil,
    copiarDatosPagoMovil,
    aplicarConfigPagoTienda
});

await initTienda();
aplicarBrandingTienda();
aplicarConfigPagoTienda();

function iniciarPortal() {
    window.lucide.createIcons();
    const urlParams = new URLSearchParams(window.location.search);
    const telUrl = urlParams.get('tel');
    if (telUrl) {
        const telDecodificado = decodeURIComponent(telUrl);
        document.getElementById('input_telefono').value = telDecodificado;
        buscarClientePorTelefono(telDecodificado);
    }
}

iniciarPortal();
