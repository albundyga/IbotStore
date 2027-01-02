// Extracción de la tabla de movimientos de Mercantil en Línea Personas.
// Solo lee el DOM ya cargado; no hace clic ni envía formularios.

const RE_CREDITO =
    /(?:^|[^a-z])(plus|add|credit|credito|abono|ingreso|recibido|received|deposit|entrada|arrow-down|trending-up)(?:[^a-z]|$)/;
const RE_DEBITO =
    /(?:^|[^a-z])(minus|remove|debit|debito|cargo|egreso|enviado|sent|withdraw|retiro|salida|arrow-up|trending-down)(?:[^a-z]|$)/;

function sinAcentos(texto) {
    return String(texto ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

export function parseFecha(texto) {
    const limpio = String(texto ?? '').trim();
    if (!limpio) return null;

    let coincidencia = limpio.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (coincidencia) {
        const anio = Number(coincidencia[1]);
        const mes = Number(coincidencia[2]);
        const dia = Number(coincidencia[3]);
        return fechaValida(anio, mes, dia);
    }

    coincidencia = limpio.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
    if (!coincidencia) return null;

    const dia = Number(coincidencia[1]);
    const mes = Number(coincidencia[2]);
    let anio = Number(coincidencia[3]);
    if (anio < 100) anio += 2000;

    return fechaValida(anio, mes, dia);
}

function fechaValida(anio, mes, dia) {
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || anio < 2000 || anio > 2100) return null;
    const fecha = new Date(Date.UTC(anio, mes - 1, dia));
    if (
        fecha.getUTCFullYear() !== anio ||
        fecha.getUTCMonth() !== mes - 1 ||
        fecha.getUTCDate() !== dia
    ) {
        return null;
    }
    return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Acepta montos venezolanos como "1.000,00" y también "1,000.00" o "1000.50".
export function parseMonto(texto) {
    const original = String(texto ?? '')
        .replace(/\u00a0/g, ' ')
        .trim();
    if (!original) return null;

    const negativo = /-\s*[\d(]/.test(original) || /\(\s*[\d.,]+\s*\)/.test(original);
    let limpio = original.replace(/[^\d.,]/g, '');
    if (!limpio) return null;

    const tienePunto = limpio.includes('.');
    const tieneComa = limpio.includes(',');

    if (tienePunto && tieneComa) {
        const separadorDecimal = limpio.lastIndexOf('.') > limpio.lastIndexOf(',') ? '.' : ',';
        const separadorMiles = separadorDecimal === '.' ? ',' : '.';
        limpio = limpio.split(separadorMiles).join('');
        limpio = limpio.replace(separadorDecimal, '.');
    } else if (tieneComa) {
        const partes = limpio.split(',');
        if (partes.length === 2 && partes[1].length > 0 && partes[1].length <= 2) {
            limpio = `${partes[0]}.${partes[1]}`;
        } else {
            limpio = limpio.split(',').join('');
        }
    } else if (tienePunto) {
        const partes = limpio.split('.');
        if (!(partes.length === 2 && partes[1].length > 0 && partes[1].length <= 2)) {
            limpio = limpio.split('.').join('');
        }
    }

    const numero = Number(limpio);
    if (!Number.isFinite(numero)) return null;

    const valor = Math.round(numero * 100) / 100;
    if (valor <= 0) return null;

    let signoExplicito = null;
    if (/^\s*\+/.test(original) || /\+\s*[\d(]/.test(original)) signoExplicito = '+';
    else if (/^\s*[-−]/.test(original) || /[-−]\s*[\d(]/.test(original)) signoExplicito = '-';

    return { valor, negativo, signoExplicito };
}

export function normalizarReferencia(texto) {
    return String(texto ?? '').replace(/[^A-Za-z0-9]/g, '');
}

export function detectarSigno(fila) {
    const monto = fila.montoParsed;
    if (monto?.negativo || monto?.signoExplicito === '-') return 'debito';
    if (monto?.signoExplicito === '+') return 'credito';

    // Signo literal en alguna celda (por ejemplo "+" o "- 1.000,00").
    let mas = false;
    let menos = false;
    for (const celda of fila.celdas || []) {
        const texto = String(celda ?? '').trim();
        if (/^\+\s*$/.test(texto) || /^\+\s*[\d.,]/.test(texto) || /[\d.,]\s*\+\s*$/.test(texto)) mas = true;
        if (/^[-−]\s*$/.test(texto) || /^[-−]\s*[\d.,]/.test(texto) || /[\d.,]\s*[-−]\s*$/.test(texto)) {
            menos = true;
        }
    }
    if (mas && !menos) return 'credito';
    if (menos && !mas) return 'debito';

    // Clases, iconos, aria-label, title, href de SVG, etc.
    const senales = sinAcentos(fila.senales || '');
    const marcaCredito = RE_CREDITO.test(senales);
    const marcaDebito = RE_DEBITO.test(senales);
    if (marcaCredito && !marcaDebito) return 'credito';
    if (marcaDebito && !marcaCredito) return 'debito';

    // Último recurso: descripción textual inequívoca.
    const descripcion = sinAcentos(fila.descripcion || '');
    if (/(recibid|abono|deposito)/.test(descripcion)) return 'credito';
    if (/(enviad|realizad|compra|retiro|consumo|comision)/.test(descripcion)) return 'debito';

    // Si no se puede determinarlo, queda como desconocido y NO se concilia.
    return 'desconocido';
}

export function normalizarFila(fila) {
    if (!fila || typeof fila !== 'object') return null;

    const fecha = parseFecha(fila.fecha);
    const monto = parseMonto(fila.monto);
    if (!fecha || !monto) return null;

    const referencia = normalizarReferencia(fila.referencia);
    if (referencia.length < 4) return null;
    if (/^0+$/.test(referencia)) return null;

    const descripcion = String(fila.descripcion ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);

    const descripcionNorm = sinAcentos(descripcion);
    if (/^(saldo inicial|saldo final|saldo disponible|saldo anterior)\b/.test(descripcionNorm)) return null;

    const signo = detectarSigno({
        ...fila,
        montoParsed: monto,
        descripcion,
    });

    return {
        fecha_movimiento: fecha,
        referencia,
        descripcion: descripcion || null,
        monto_bs: monto.valor,
        signo,
        tipo: 'movimiento',
    };
}

// Devuelve las filas crudas de todas las tablas con encabezados
// Fecha / Referencia / Descripción / Monto dentro de un frame.
export async function extraerFilasCrudas(frame) {
    return await frame.evaluate(() => {
        const normalizar = (texto) =>
            String(texto || '')
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/\s+/g, ' ')
                .trim();

        const contenedores = [];
        for (const tabla of Array.from(document.querySelectorAll('table'))) {
            contenedores.push(tabla);
        }
        for (const rol of Array.from(document.querySelectorAll('[role="table"], [role="grid"]'))) {
            if (!rol.querySelector('table') && !contenedores.includes(rol)) contenedores.push(rol);
        }

        const salida = [];

        for (const contenedor of contenedores) {
            const filas = Array.from(contenedor.querySelectorAll('tr, [role="row"]'));
            let indiceEncabezado = -1;
            let columnas = null;

            for (let i = 0; i < filas.length; i++) {
                const celdas = Array.from(
                    filas[i].querySelectorAll('th, td, [role="columnheader"], [role="cell"], [role="gridcell"]')
                );
                if (celdas.length === 0) continue;

                const textos = celdas.map((el) => normalizar(el.innerText || el.textContent));
                const iFecha = textos.findIndex((t) => t.startsWith('fecha'));
                const iRef = textos.findIndex((t) => t.includes('referencia'));
                const iMonto = textos.findIndex((t) => t.includes('monto') || t.includes('importe'));
                if (iFecha < 0 || iRef < 0 || iMonto < 0) continue;

                const iDesc = textos.findIndex(
                    (t, j) =>
                        j !== iFecha &&
                        j !== iRef &&
                        j !== iMonto &&
                        (t.includes('descripcion') || t.includes('concepto') || t.includes('detalle'))
                );

                indiceEncabezado = i;
                columnas = { iFecha, iRef, iMonto, iDesc };
                break;
            }

            if (!columnas) continue;

            for (let j = indiceEncabezado + 1; j < filas.length; j++) {
                const tr = filas[j];
                const celdas = Array.from(
                    tr.querySelectorAll('td, [role="cell"], [role="gridcell"]')
                );
                if (celdas.length < 3) continue;

                const textos = celdas.map((el) =>
                    String(el.innerText || el.textContent || '')
                        .replace(/\s+/g, ' ')
                        .trim()
                );
                if (textos.every((t) => !t)) continue;

                const maximo = Math.max(columnas.iFecha, columnas.iRef, columnas.iMonto);
                if (textos.length <= maximo) continue;

                const nodos = [tr, ...Array.from(tr.querySelectorAll('*'))];
                const atributos = [];
                for (const nodo of nodos) {
                    const partes = [];
                    if (nodo.className && typeof nodo.className === 'string') partes.push(nodo.className);
                    for (const nombre of [
                        'aria-label',
                        'title',
                        'alt',
                        'data-icon',
                        'data-testid',
                        'data-type',
                        'data-status',
                        'href',
                        'src'
                    ]) {
                        const valor = nodo.getAttribute ? nodo.getAttribute(nombre) : null;
                        if (valor) partes.push(valor);
                    }
                    const xlink = nodo.getAttribute ? nodo.getAttribute('xlink:href') : null;
                    if (xlink) partes.push(xlink);
                    if (partes.length) atributos.push(partes.join(' '));
                }

                salida.push({
                    fecha: textos[columnas.iFecha] || '',
                    referencia: textos[columnas.iRef] || '',
                    descripcion: columnas.iDesc >= 0 ? textos[columnas.iDesc] || '' : '',
                    monto: textos[columnas.iMonto] || '',
                    celdas: textos,
                    senales: normalizar(atributos.join(' ')),
                });
            }
        }

        return salida;
    });
}

export async function extraerMovimientosDePagina(page) {
    const encontrados = new Map();

    for (const frame of page.frames()) {
        let filas = [];
        try {
            filas = await extraerFilasCrudas(frame);
        } catch {
            continue;
        }

        for (const fila of filas) {
            const movimiento = normalizarFila(fila);
            if (!movimiento) continue;
            const clave = `${movimiento.fecha_movimiento}|${movimiento.referencia}|${movimiento.monto_bs.toFixed(2)}`;
            encontrados.set(clave, movimiento);
        }
    }

    return [...encontrados.values()];
}

export async function extraerMovimientosDeContexto(context) {
    const encontrados = new Map();

    for (const page of context.pages()) {
        if (!/mercantilbanco\.com/i.test(page.url())) continue;
        for (const movimiento of await extraerMovimientosDePagina(page)) {
            const clave = `${movimiento.fecha_movimiento}|${movimiento.referencia}|${movimiento.monto_bs.toFixed(2)}`;
            encontrados.set(clave, movimiento);
        }
    }

    return [...encontrados.values()];
}
