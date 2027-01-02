import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {
    extraerMovimientosDePagina,
    parseFecha,
    parseMonto,
} from '../extractor.js';

function detectarChrome() {
    const candidatos = [
        process.env.MERCANTIL_CHROME_PATH,
        process.env.PROGRAMFILES &&
            path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        process.env['PROGRAMFILES(X86)'] &&
            path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
        process.env.LOCALAPPDATA &&
            path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].filter(Boolean);
    return candidatos.find((candidato) => existsSync(candidato)) || null;
}

assert.equal(parseFecha('04/01/2027'), '2027-01-04');
assert.equal(parseFecha('31/12/2026 10:30'), '2026-12-31');
assert.equal(parseFecha('2027-01-04'), '2027-01-04');
assert.equal(parseFecha('31/02/2027'), null);

assert.equal(parseMonto('1.000,00').valor, 1000);
assert.equal(parseMonto('Bs. 14.800,00').valor, 14800);
assert.equal(parseMonto('1,234.56').valor, 1234.56);
assert.equal(parseMonto('1000,5').valor, 1000.5);
assert.equal(parseMonto('1.234.567').valor, 1234567);
assert.equal(parseMonto('- 500,00').negativo, true);

const filaBase = (descripcion, monto, extra = '') =>
    `<tr ${extra}><td>04/01/2027</td><td>000084739514568</td><td>${descripcion}</td><td>${monto}</td></tr>`;

const htmlPrincipal = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><title>Prueba sintética</title></head>
<body>
  <table>
    <thead>
      <tr><th>Fecha</th><th>Referencia</th><th>Descripción</th><th>Monto</th></tr>
    </thead>
    <tbody>
      ${filaBase('PAGO MOVIL INTERBANCARIO', '<span class="icon icon-plus"></span> 1.000,00')}
      <tr><td>04/01/2027</td><td>000084739514569</td><td>TRANSFERENCIA ENVIADA</td><td>- 500,00</td></tr>
      <tr><td>04/01/2027</td><td>000000000000000</td><td>SALDO INICIAL</td><td>10.000,00</td></tr>
      <tr><td>04/01/2027</td><td>000084739514570</td><td>TRANSFERENCIA RECIBIDA</td><td>2.500,50</td></tr>
      <tr><td>04/01/2027</td><td>000084739514571</td><td>MOVIMIENTO</td><td>300,00</td></tr>
      <tr><td>04/01/2027</td><td>000084739514572</td><td>NOTA</td><td><span class="icon icon-minus"></span> 750,00</td></tr>
    </tbody>
  </table>
  <iframe srcdoc="<table><thead><tr><th>Fecha</th><th>Referencia</th><th>Descripci&oacute;n</th><th>Monto</th></tr></thead><tbody><tr><td>05/01/2027</td><td>000084739514573</td><td>PAGO MOVIL INTERBANCARIO</td><td><span class='icon-plus'></span> 14.800,00</td></tr></tbody></table>"></iframe>
</body>
</html>`;

const chromePath = detectarChrome();
if (!chromePath) {
    console.error('No se encontró Google Chrome para la prueba. Define MERCANTIL_CHROME_PATH.');
    process.exit(1);
}

const browser = await chromium.launch({ executablePath: chromePath, headless: true });

try {
    const page = await browser.newPage();
    await page.setContent(htmlPrincipal, { waitUntil: 'load' });
    await page.waitForFunction(
        () => {
            const frame = document.querySelector('iframe');
            return Boolean(frame?.contentDocument?.querySelector('table'));
        },
        { timeout: 5000 }
    );

    const movimientos = await extraerMovimientosDePagina(page);

    assert.equal(movimientos.length, 6, 'deben detectarse 6 movimientos válidos (incluido el iframe)');
    assert.equal(movimientos.filter((m) => m.signo === 'credito').length, 3);
    assert.equal(movimientos.filter((m) => m.signo === 'debito').length, 2);
    assert.equal(movimientos.filter((m) => m.signo === 'desconocido').length, 1);
    assert.equal(movimientos.some((m) => /^0+$/.test(m.referencia)), false, 'SALDO INICIAL debe ignorarse');

    const primero = movimientos.find((m) => m.referencia.endsWith('4568'));
    assert.deepEqual(primero, {
        fecha_movimiento: '2027-01-04',
        referencia: '000084739514568',
        descripcion: 'PAGO MOVIL INTERBANCARIO',
        monto_bs: 1000,
        signo: 'credito',
        tipo: 'movimiento',
    });

    const porDescripcion = movimientos.find((m) => m.referencia.endsWith('4570'));
    assert.equal(porDescripcion.signo, 'credito');
    assert.equal(porDescripcion.monto_bs, 2500.5);

    const debito = movimientos.find((m) => m.referencia.endsWith('4569'));
    assert.equal(debito.signo, 'debito');
    assert.equal(debito.monto_bs, 500);

    const delIframe = movimientos.find((m) => m.referencia.endsWith('4573'));
    assert.equal(delIframe.fecha_movimiento, '2027-01-05');
    assert.equal(delIframe.monto_bs, 14800);
    assert.equal(delIframe.signo, 'credito');

    console.log('OK: extractor validado con 6 movimientos sintéticos (incluye iframe, saldo y signos).');
} finally {
    await browser.close();
}
