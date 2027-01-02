import { supabaseClient } from './supabase.js';

let tiendaActual = null;
let promesaInicializacion = null;

function leerQueryTienda() {
    try {
        const params = new URLSearchParams(window.location.search);
        return (params.get('tienda') || '').trim().toLowerCase();
    } catch {
        return '';
    }
}

function leerStorageTienda() {
    try {
        return (window.sessionStorage.getItem('tienda_slug') || '').trim().toLowerCase();
    } catch {
        return '';
    }
}

function guardarStorageTienda(slug) {
    try {
        if (slug) window.sessionStorage.setItem('tienda_slug', slug);
    } catch {
        // sessionStorage puede no estar disponible en modo privado.
    }
}

export function resolverIdentificadorTienda() {
    const override = leerQueryTienda();
    if (override) {
        guardarStorageTienda(override);
        return override;
    }

    const host = window.location.hostname.toLowerCase();
    const esLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');

    if (host.endsWith('.san.co.ve')) {
        const label = host.slice(0, -'.san.co.ve'.length).split('.')[0];
        return label && label !== 'www' ? label : 'ibotstore';
    }

    if (esLocal) {
        return leerStorageTienda() || 'ibotstore';
    }

    // Dominio personalizado: primero se intenta resolver por dominio en Supabase.
    if (host.includes('.')) return host;
    return leerStorageTienda() || 'ibotstore';
}

export async function initTienda() {
    if (tiendaActual) return tiendaActual;
    if (promesaInicializacion) return promesaInicializacion;

    promesaInicializacion = (async () => {
        const identificador = resolverIdentificadorTienda();
        let data = null;

        try {
            const { data: rpcData, error } = await supabaseClient.rpc('obtener_tienda_publica', {
                p_slug: identificador
            });
            if (!error && rpcData) {
                data = rpcData;
            } else if (error) {
                console.warn('No se pudo resolver la tienda:', error.message);
            }
        } catch (err) {
            console.warn('Error resolviendo la tienda:', err);
        }

        if (!data && identificador !== 'ibotstore') {
            try {
                const { data: fallbackData } = await supabaseClient.rpc('obtener_tienda_publica', {
                    p_slug: 'ibotstore'
                });
                if (fallbackData) data = fallbackData;
            } catch {
                // Se usará la configuración mínima de abajo.
            }
        }

        tiendaActual = data || {
            id: null,
            slug: identificador || 'ibotstore',
            nombre: 'Tienda',
            logo_url: '',
            descripcion: '',
            categoria: 'Productos',
            color_primario: '#059669',
            color_secundario: '#0f172a',
            whatsapp: null,
            config_pago: {},
            detalles: {}
        };

        return tiendaActual;
    })();

    try {
        return await promesaInicializacion;
    } finally {
        promesaInicializacion = null;
    }
}

export function getTiendaActual() {
    return tiendaActual;
}

export function getTiendaId() {
    return tiendaActual?.id || null;
}

export function getTiendaSlug() {
    return tiendaActual?.slug || resolverIdentificadorTienda();
}

export function getTiendaNombre() {
    return tiendaActual?.nombre || 'Tienda';
}

export function getTiendaNombreArchivo() {
    // Sin acentos ni caracteres que rompan nombres de archivo.
    const base = getTiendaNombre()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '');
    return base || 'Tienda';
}

export function getTiendaLogo() {
    return tiendaActual?.logo_url || '';
}

export function getTiendaDescripcion() {
    return tiendaActual?.descripcion || '';
}

export function getTiendaCategoria() {
    return tiendaActual?.categoria || 'Productos';
}

export function getTiendaWhatsapp() {
    return tiendaActual?.whatsapp || '';
}

export function getConfigPago() {
    return tiendaActual?.config_pago || {};
}

export function construirUrlPortal(telefono) {
    const params = new URLSearchParams();
    if (telefono) params.set('tel', String(telefono).trim());

    const host = window.location.hostname.toLowerCase();
    if (!host.endsWith('.san.co.ve')) {
        params.set('tienda', getTiendaSlug());
    }

    const query = params.toString();
    return `${window.location.origin}/cliente.html${query ? `?${query}` : ''}`;
}

function reemplazarMarcaEnTexto() {
    const nombre = getTiendaNombre();
    if (!nombre || !document.body) return;

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            const parent = node.parentElement;
            if (!parent) return NodeFilter.FILTER_REJECT;
            const tag = parent.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' ||
                tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || tag === 'OPTION') {
                return NodeFilter.FILTER_REJECT;
            }
            return node.nodeValue && node.nodeValue.includes('IbotStore')
                ? NodeFilter.FILTER_ACCEPT
                : NodeFilter.FILTER_REJECT;
        }
    });

    const nodos = [];
    while (walker.nextNode()) nodos.push(walker.currentNode);
    nodos.forEach((nodo) => {
        nodo.nodeValue = nodo.nodeValue.replace(/IbotStore/g, nombre);
    });
}

export function aplicarBrandingTienda() {
    if (!tiendaActual) return;

    const nombre = getTiendaNombre();
    const logo = getTiendaLogo();
    const pagina = document.body?.dataset?.pagina || '';

    const titulos = {
        catalogo: `${nombre} - Catálogo y Vitrina Digital`,
        portal: `Portal del Cliente - ${nombre}`,
        admin: `${nombre} - Control de Cuotas`
    };
    if (titulos[pagina]) document.title = titulos[pagina];

    if (logo) {
        document.querySelectorAll('link[rel~="icon"]').forEach((link) => {
            link.href = logo;
        });
        document.querySelectorAll('img[src*="logo.png"], img[alt*="IbotStore"]').forEach((img) => {
            img.src = logo;
            img.alt = `${nombre} Logo`;
            img.classList.remove('hidden');
        });
    }

    document.querySelectorAll('#tienda-nombre-header, [data-tienda-nombre]').forEach((el) => {
        el.textContent = nombre;
    });

    const tituloCatalogo = document.getElementById('titulo-catalogo');
    if (tituloCatalogo) {
        tituloCatalogo.textContent = `Catálogo de ${getTiendaCategoria()} y Financiamiento`;
    }
    const subtituloCatalogo = document.getElementById('subtitulo-catalogo');
    if (subtituloCatalogo) {
        subtituloCatalogo.textContent = getTiendaDescripcion() ||
            'Explora nuestros productos disponibles y adquiere tu producto financiado en cuotas programadas.';
    }

    reemplazarMarcaEnTexto();
    if (window.lucide) window.lucide.createIcons();
}
