import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { extraerMovimientosDeContexto } from './extractor.js';

const DIR_PRIVADO =
    process.env.IBOTSTORE_PRIVATE_DIR || 'G:\\Proyectos San\\.gitignore_Ibotstore';

function hora() {
    return new Date().toLocaleTimeString('es-VE', { hour12: false });
}

function cargarEnv(archivo) {
    if (!existsSync(archivo)) {
        throw new Error(`No existe el archivo de configuración: ${archivo}`);
    }

    const contenido = readFileSync(archivo, 'utf8');
    for (const linea of contenido.split(/\r?\n/)) {
        const limpia = linea.trim();
        if (!limpia || limpia.startsWith('#')) continue;

        const separador = limpia.indexOf('=');
        if (separador < 0) continue;

        const clave = limpia.slice(0, separador).trim();
        let valor = limpia.slice(separador + 1).trim();
        if (
            (valor.startsWith('"') && valor.endsWith('"')) ||
            (valor.startsWith("'") && valor.endsWith("'"))
        ) {
            valor = valor.slice(1, -1);
        }

        if (clave && process.env[clave] === undefined) process.env[clave] = valor;
    }
}

function detectarChrome() {
    const candidatos = [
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

function esperarEnter(texto) {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        rl.question(texto, () => {
            rl.close();
            resolve();
        });
    });
}

async function enviarMovimientos(supabaseUrl, token, movimientos) {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 30_000);

    try {
        const respuesta = await fetch(`${supabaseUrl}/functions/v1/mercantil-movimientos`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-reader-token': token,
            },
            body: JSON.stringify({ movimientos }),
            signal: controlador.signal,
        });

        const texto = await respuesta.text();
        let datos = null;
        try {
            datos = JSON.parse(texto);
        } catch {
            datos = null;
        }

        if (!respuesta.ok || !datos?.ok) {
            const detalle = datos?.error || `HTTP ${respuesta.status}`;
            throw new Error(detalle);
        }

        return datos.resumen || {};
    } catch (error) {
        if (error?.name === 'AbortError') throw new Error('tiempo de espera agotado');
        throw error;
    } finally {
        clearTimeout(temporizador);
    }
}

function resumir(movimientos) {
    let creditos = 0;
    let debitos = 0;
    let desconocidos = 0;
    for (const movimiento of movimientos) {
        if (movimiento.signo === 'credito') creditos += 1;
        else if (movimiento.signo === 'debito') debitos += 1;
        else desconocidos += 1;
    }
    return { creditos, debitos, desconocidos };
}

async function main() {
    const archivoEnv =
        process.env.MERCANTIL_ENV_FILE || path.join(DIR_PRIVADO, 'mercantil-reader.env');
    cargarEnv(archivoEnv);

    const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
    const token = process.env.MERCANTIL_READER_TOKEN || '';
    const urlInicio = process.env.MERCANTIL_LOGIN_URL || 'https://www30.mercantilbanco.com/';
    const segundosPoll = Math.max(15, Number(process.env.MERCANTIL_POLL_SECONDS || 60) || 60);
    const chromePath = process.env.MERCANTIL_CHROME_PATH || detectarChrome();
    const dirPerfil =
        process.env.MERCANTIL_PROFILE_DIR || path.join(DIR_PRIVADO, 'mercantil-profile');

    if (!supabaseUrl) throw new Error('Falta SUPABASE_URL en el archivo de configuración.');
    if (!token) throw new Error('Falta MERCANTIL_READER_TOKEN en el archivo de configuración.');
    if (!chromePath) {
        throw new Error(
            'No encontré Google Chrome. Instálalo o define MERCANTIL_CHROME_PATH en el archivo de configuración.'
        );
    }

    mkdirSync(dirPerfil, { recursive: true });

    console.log(`[${hora()}] Abriendo Chrome con el perfil local de Mercantil...`);
    const context = await chromium.launchPersistentContext(dirPerfil, {
        executablePath: chromePath,
        headless: false,
        viewport: null,
        args: ['--start-maximized'],
    });

    context.on('close', () => {
        console.log(`[${hora()}] La ventana de Chrome se cerró. Deteniendo el lector.`);
        process.exit(0);
    });

    const page = context.pages()[0] || (await context.newPage());
    await page.goto(urlInicio, { waitUntil: 'domcontentloaded', timeout: 60_000 }).catch((error) => {
        console.log(`[${hora()}] No se pudo abrir la página inicial: ${error.message}`);
    });

    console.log('');
    console.log('============================================================');
    console.log(' LECTOR LOCAL MERCANTIL - IbotStore');
    console.log('============================================================');
    console.log('1. En la ventana de Chrome inicia sesión MANUALMENTE en Mercantil.');
    console.log('   El lector nunca escribe tu usuario, clave ni OTP.');
    console.log('2. Entra a Consultas y abre la cuenta corriente (Detalle de cuenta)');
    console.log('   hasta ver la tabla de movimientos.');
    console.log('3. Vuelve a esta consola y pulsa Enter.');
    console.log('   El lector NO entra a Transferencias ni a Pagos.');
    console.log('');

    if (process.stdin.isTTY) {
        await esperarEnter('Pulsa Enter cuando ya estés viendo la tabla de movimientos... ');
    } else {
        console.log('Consola no interactiva: el lector esperará a que aparezca la tabla.');
    }

    console.log(`[${hora()}] Lector activo. Revisando cada ${segundosPoll} segundos. Ctrl+C para detener.`);

    let ultimoEstado = '';
    let deteniendo = false;

    process.on('SIGINT', async () => {
        if (deteniendo) return;
        deteniendo = true;
        console.log(`\n[${hora()}] Cerrando lector...`);
        try {
            await context.close();
        } catch {
            // Ignorar errores al cerrar
        }
        process.exit(0);
    });

    while (!deteniendo) {
        const inicio = Date.now();
        let movimientos = [];

        try {
            movimientos = await extraerMovimientosDeContexto(context);
        } catch (error) {
            console.log(`[${hora()}] No se pudo leer la página: ${error.message}`);
        }

        if (movimientos.length === 0) {
            if (ultimoEstado !== 'sin-tabla') {
                console.log(
                    `[${hora()}] No detecté movimientos. Verifica que estés en Consultas → Detalle de cuenta. ` +
                        'Si la sesión expiró, inicia sesión manualmente en Chrome; el lector seguirá esperando.'
                );
                ultimoEstado = 'sin-tabla';
            }
        } else {
            ultimoEstado = 'con-tabla';
            const conteo = resumir(movimientos);

            if (conteo.desconocidos > 0) {
                console.log(
                    `[${hora()}] Aviso: ${conteo.desconocidos} movimiento(s) sin signo detectable ` +
                        'no se conciliarán automáticamente.'
                );
            }

            try {
                const resumen = await enviarMovimientos(supabaseUrl, token, movimientos);
                const whatsappEnviados = resumen.notificaciones_enviadas ?? 0;
                const whatsappFallidas = resumen.notificaciones_fallidas ?? 0;
                console.log(
                    `[${hora()}] ${movimientos.length} movimientos (${conteo.creditos} créditos, ` +
                        `${conteo.debitos} débitos, ${conteo.desconocidos} sin signo) enviados. ` +
                        `Conciliados: ${resumen.conciliados ?? 0} · Ambiguos: ${resumen.ambiguos ?? 0} · ` +
                        `Sin coincidencia: ${resumen.sin_coincidencia ?? 0} · ` +
                        `Cuotas en revisión: ${resumen.cuotas_pendientes ?? 0} · ` +
                        `WhatsApp: ${whatsappEnviados} enviado(s)` +
                        (whatsappFallidas > 0 ? ` (${whatsappFallidas} fallido(s))` : '')
                );
            } catch (error) {
                console.log(`[${hora()}] Error al enviar a Supabase: ${error.message}`);
            }
        }

        const espera = Math.max(1000, segundosPoll * 1000 - (Date.now() - inicio));
        await new Promise((resolve) => setTimeout(resolve, espera));
    }

    await context.close();
}

main().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exit(1);
});
