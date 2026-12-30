export function escaparHtml(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

export function validarTelefonoVE(valor) {
    const digitos = String(valor || '').replace(/\D/g, '');

    if (/^04\d{9}$/.test(digitos)) {
        return `58${digitos.slice(1)}`;
    }

    if (/^58\d{10}$/.test(digitos)) {
        return digitos;
    }

    if (/^0058\d{10}$/.test(digitos)) {
        return digitos.slice(2);
    }

    return null;
}

export function validarMonto(valor) {
    const monto = Number(valor);
    return Number.isFinite(monto) && monto > 0 ? monto : null;
}

export function validarTexto(valor, opciones = {}) {
    const texto = String(valor ?? '').trim();
    const minimo = opciones.minimo ?? 1;
    const maximo = opciones.maximo ?? 500;

    if (texto.length < minimo || texto.length > maximo) return null;
    return texto;
}

export function validarEmail(valor) {
    const email = String(valor ?? '').trim();
    if (!email) return '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
    return email;
}

export function validarImagen(archivo, tamanoMaximoBytes = 5 * 1024 * 1024) {
    if (!archivo) return 'Debes adjuntar una imagen.';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) {
        return 'La imagen debe estar en formato JPEG, PNG o WebP.';
    }
    if (archivo.size > tamanoMaximoBytes) return 'La imagen supera el límite de 5 MB.';
    return null;
}
