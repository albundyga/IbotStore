import { supabaseClient } from './supabase.js';

let tiendas = [];
let ventas = [];
let usuarioActual = null;
let slugTouched = false;
let domainTouched = false;

const $ = (id) => document.getElementById(id);

function escaparHtml(valor) {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatearMonto(monto, moneda = 'USD') {
  const n = Number(monto || 0);
  return `${moneda === 'USD' ? '$' : moneda + ' '}${n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function formatearFecha(valor) {
  if (!valor) return '—';
  const s = String(valor);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('es-VE');
}

function normalizarSlug(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
}

function primera(valor) {
  return Array.isArray(valor) ? valor[0] || null : valor || null;
}

function estadoBadge(estado) {
  if (estado === 'pagado') {
    return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-800">Pagado</span>';
  }
  if (estado === 'cancelado') {
    return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-950 text-rose-300 border border-rose-800">Cancelado</span>';
  }
  return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-800">Pendiente</span>';
}

function mostrarErrorLogin(mensaje) {
  const el = $('login-error');
  if (!el) return;
  el.textContent = mensaje || '';
  el.classList.toggle('hidden', !mensaje);
}

function mostrarErrorFormulario(mensaje) {
  const el = $('error-form-tienda');
  if (!el) return;
  el.textContent = mensaje || '';
  el.classList.toggle('hidden', !mensaje);
}

function mostrarLogin() {
  $('app-view')?.classList.add('hidden');
  $('login-view')?.classList.remove('hidden');
}

function mostrarApp() {
  $('login-view')?.classList.add('hidden');
  $('app-view')?.classList.remove('hidden');
  $('usuario-actual').textContent = usuarioActual?.email || '';
}

async function esSuperadmin() {
  const { data, error } = await supabaseClient.rpc('es_superadmin');
  return !error && data === true;
}

async function entrarConSesion(session) {
  const autorizado = await esSuperadmin();
  if (!autorizado) {
    await supabaseClient.auth.signOut();
    mostrarLogin();
    mostrarErrorLogin('Esta cuenta no tiene acceso al panel de plataforma.');
    return;
  }
  usuarioActual = session.user;
  mostrarApp();
  await cargarDatos();
}

async function cargarDatos() {
  const [tiendasRes, ventasRes] = await Promise.all([
    supabaseClient
      .from('tiendas')
      .select('id, slug, nombre, dominio, activa, admin_email, creado_en, tienda_config ( nombre, logo_url, categoria, whatsapp )')
      .order('creado_en', { ascending: false }),
    supabaseClient
      .from('ventas_tienda')
      .select('*, tiendas ( nombre, slug, dominio )')
      .order('fecha_venta', { ascending: false })
  ]);

  if (tiendasRes.error) throw tiendasRes.error;
  if (ventasRes.error) throw ventasRes.error;

  tiendas = tiendasRes.data || [];
  ventas = ventasRes.data || [];
  renderizar();
}

function renderizar() {
  const activas = tiendas.filter(t => t.activa).length;
  $('stat-tiendas').textContent = String(tiendas.length);
  $('stat-activas').textContent = String(activas);
  $('stat-inactivas').textContent = String(tiendas.length - activas);
  $('stat-pendientes').textContent = String(ventas.filter(v => v.estado_pago === 'pendiente').length);

  renderizarTiendas();
  renderizarVentas();
  if (window.lucide) window.lucide.createIcons();
}

function renderizarTiendas() {
  const contenedor = $('lista-tiendas');
  if (!tiendas.length) {
    contenedor.innerHTML = '<p class="md:col-span-2 text-center text-xs text-slate-500 py-10 bg-slate-900 border border-dashed border-slate-700 rounded-2xl">Aún no hay tiendas creadas.</p>';
    return;
  }

  contenedor.innerHTML = tiendas.map((tienda) => {
    const config = primera(tienda.tienda_config) || {};
    const ventasTienda = ventas.filter(v => v.tienda_id === tienda.id);
    const pagadas = ventasTienda.filter(v => v.estado_pago === 'pagado')
      .sort((a, b) => String(b.fecha_vencimiento || '').localeCompare(String(a.fecha_vencimiento || '')));
    const proxima = pagadas[0] || null;
    const pendientes = ventasTienda.filter(v => v.estado_pago === 'pendiente');
    const nombre = config.nombre || tienda.nombre;
    const logo = config.logo_url
      ? `<img src="${escaparHtml(config.logo_url)}" alt="" class="w-10 h-10 rounded-xl object-contain bg-slate-950 border border-slate-700 p-1">`
      : '<div class="w-10 h-10 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center text-emerald-400"><i data-lucide="store" class="w-5 h-5"></i></div>';

    return `
      <article class="bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3">
        <div class="flex justify-between items-start gap-3">
          <div class="flex gap-3 min-w-0">
            ${logo}
            <div class="min-w-0">
              <h3 class="font-bold text-sm text-white truncate">${escaparHtml(nombre)}</h3>
              <p class="text-[11px] text-slate-400 truncate">${escaparHtml(tienda.dominio || tienda.slug + '.san.co.ve')}</p>
              <p class="text-[10px] text-slate-500 truncate">Admin: ${escaparHtml(tienda.admin_email || '—')}</p>
            </div>
          </div>
          <span class="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${tienda.activa ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-slate-800 text-slate-300 border border-slate-700'}">${tienda.activa ? 'Activa' : 'Inactiva'}</span>
        </div>
        <div class="text-[11px] text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
          <span>Categoría: <strong class="text-slate-200">${escaparHtml(config.categoria || '—')}</strong></span>
          <span>WhatsApp: <strong class="text-slate-200">${escaparHtml(config.whatsapp || '—')}</strong></span>
        </div>
        <div class="text-[11px] text-slate-400">
          ${proxima ? `Último pago: <strong class="text-slate-200">${formatearFecha(proxima.fecha_pago)}</strong> · Vence: <strong class="text-slate-200">${formatearFecha(proxima.fecha_vencimiento)}</strong>` : 'Sin venta pagada registrada.'}
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" data-action="nueva-venta" data-tienda-id="${escaparHtml(tienda.id)}" class="bg-sky-950 hover:bg-sky-900 border border-sky-800 text-sky-300 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition">Nueva venta / renovación</button>
          ${pendientes.length ? `<span class="text-[10px] text-amber-300 self-center">${pendientes.length} venta(s) pendiente(s)</span>` : ''}
          ${tienda.activa ? `<button type="button" data-action="suspender" data-tienda-id="${escaparHtml(tienda.id)}" class="bg-rose-950 hover:bg-rose-900 border border-rose-800 text-rose-300 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition">Suspender</button>` : ''}
        </div>
      </article>
    `;
  }).join('');

  contenedor.querySelectorAll('[data-action="nueva-venta"]').forEach((btn) => {
    btn.addEventListener('click', () => crearVenta(btn.dataset.tiendaId));
  });
  contenedor.querySelectorAll('[data-action="suspender"]').forEach((btn) => {
    btn.addEventListener('click', () => suspenderTienda(btn.dataset.tiendaId));
  });
}

function renderizarVentas() {
  const contenedor = $('lista-ventas');
  if (!ventas.length) {
    contenedor.innerHTML = '<p class="text-center text-xs text-slate-500 py-8 bg-slate-900 border border-dashed border-slate-700 rounded-2xl">Aún no hay ventas registradas.</p>';
    return;
  }

  contenedor.innerHTML = ventas.map((venta) => {
    const tienda = primera(venta.tiendas) || {};
    return `
      <article class="bg-slate-900 border border-slate-700 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="space-y-1 min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h3 class="font-bold text-sm text-white">${escaparHtml(tienda.nombre || tienda.slug || 'Tienda')}</h3>
            ${estadoBadge(venta.estado_pago)}
          </div>
          <p class="text-xs text-slate-400">${escaparHtml(venta.concepto || 'Venta de tienda')} · ${escaparHtml(venta.duracion_dias)} días</p>
          <p class="text-[11px] text-slate-500">Venta: ${formatearFecha(venta.fecha_venta)}${venta.fecha_pago ? ` · Pago: ${formatearFecha(venta.fecha_pago)}` : ''}${venta.fecha_vencimiento ? ` · Vence: ${formatearFecha(venta.fecha_vencimiento)}` : ''}</p>
          ${venta.metodo_pago || venta.referencia_pago ? `<p class="text-[11px] text-slate-500">${escaparHtml(venta.metodo_pago || '')}${venta.referencia_pago ? ' · Ref: ' + escaparHtml(venta.referencia_pago) : ''}</p>` : ''}
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <div class="text-right">
            <div class="font-bold text-emerald-400">${formatearMonto(venta.monto, venta.moneda)}</div>
            ${venta.estado_pago === 'pendiente' ? `<button type="button" data-action="activar-venta" data-venta-id="${escaparHtml(venta.id)}" class="mt-1 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-lg text-[11px] font-bold transition">Registrar pago y activar</button>` : ''}
          </div>
        </div>
      </article>
    `;
  }).join('');

  contenedor.querySelectorAll('[data-action="activar-venta"]').forEach((btn) => {
    btn.addEventListener('click', () => activarVenta(btn.dataset.ventaId));
  });
}

async function crearVenta(tiendaId) {
  const tienda = tiendas.find(t => t.id === tiendaId);
  if (!tienda) return;

  const concepto = prompt('Concepto de la venta:', 'Renovación de tienda');
  if (concepto === null) return;
  const montoTexto = prompt('Monto (USD):', '0');
  if (montoTexto === null) return;
  const monto = Number(String(montoTexto).replace(',', '.'));
  if (!Number.isFinite(monto) || monto < 0) {
    alert('Monto inválido.');
    return;
  }
  const duracionTexto = prompt('Duración en días:', '30');
  if (duracionTexto === null) return;
  const duracion = Math.trunc(Number(duracionTexto));
  if (!Number.isFinite(duracion) || duracion < 1) {
    alert('Duración inválida.');
    return;
  }

  const { data, error } = await supabaseClient.rpc('crear_venta_tienda', {
    p_tienda_id: tiendaId,
    p_concepto: concepto || 'Venta de tienda',
    p_monto: monto,
    p_moneda: 'USD',
    p_duracion_dias: duracion,
    p_notas: null
  });

  if (error) {
    alert('No se pudo registrar la venta: ' + error.message);
    return;
  }
  if (!data?.ok) {
    alert(data?.message || 'No se pudo registrar la venta.');
    return;
  }
  alert('Venta registrada como pendiente.');
  await cargarDatos();
}

async function activarVenta(ventaId) {
  const metodo = prompt('Método de pago:', 'Pago Móvil');
  if (metodo === null) return;
  const referencia = prompt('Referencia de pago (opcional):', '');
  if (referencia === null) return;

  const { data, error } = await supabaseClient.rpc('activar_venta_tienda', {
    p_venta_id: ventaId,
    p_metodo_pago: metodo || null,
    p_referencia_pago: referencia || null
  });

  if (error) {
    alert('No se pudo activar la venta: ' + error.message);
    return;
  }
  if (!data?.ok) {
    alert(data?.message || 'No se pudo activar la tienda.');
    return;
  }
  alert(data.code === 'ALREADY_PAID'
    ? 'La venta ya estaba pagada.'
    : `Pago registrado. Tienda activa hasta ${formatearFecha(data.fecha_vencimiento)}.`);
  await cargarDatos();
}

async function suspenderTienda(tiendaId) {
  const tienda = tiendas.find(t => t.id === tiendaId);
  if (!tienda) return;
  if (!confirm(`¿Suspender la tienda "${tienda.nombre}"? Su catálogo dejará de ser público.`)) return;

  const { data, error } = await supabaseClient.rpc('suspender_tienda', { p_tienda_id: tiendaId });
  if (error) {
    alert('No se pudo suspender: ' + error.message);
    return;
  }
  if (!data?.ok) {
    alert(data?.message || 'No se pudo suspender la tienda.');
    return;
  }
  alert('Tienda suspendida.');
  await cargarDatos();
}

function cerrarModal() {
  $('modal-tienda')?.classList.add('hidden');
  mostrarErrorFormulario('');
}

function abrirModal() {
  $('form-tienda')?.reset();
  $('tienda-color-primario').value = '#059669';
  $('tienda-color-secundario').value = '#0f172a';
  $('venta-concepto').value = 'Venta de tienda';
  $('venta-monto').value = '0';
  $('venta-duracion').value = '30';
  slugTouched = false;
  domainTouched = false;
  mostrarErrorFormulario('');
  $('modal-tienda')?.classList.remove('hidden');
  $('tienda-nombre')?.focus();
}

async function mensajeErrorFuncion(error) {
  if (error?.context && typeof error.context.json === 'function') {
    try {
      const payload = await error.context.json();
      if (payload?.message) return payload.message;
    } catch {
      // Sin cuerpo JSON.
    }
  }
  return error?.message || 'Error de comunicación con el servidor.';
}

async function crearTienda(event) {
  event.preventDefault();
  mostrarErrorFormulario('');

  const payload = {
    action: 'crear_tienda',
    nombre: $('tienda-nombre').value.trim(),
    slug: $('tienda-slug').value.trim().toLowerCase(),
    dominio: $('tienda-dominio').value.trim().toLowerCase(),
    categoria: $('tienda-categoria').value.trim(),
    descripcion: $('tienda-descripcion').value.trim(),
    whatsapp: $('tienda-whatsapp').value.trim(),
    logo_url: $('tienda-logo').value.trim(),
    color_primario: $('tienda-color-primario').value,
    color_secundario: $('tienda-color-secundario').value,
    admin_email: $('tienda-admin-email').value.trim(),
    admin_password: $('tienda-admin-password').value,
    concepto: $('venta-concepto').value.trim(),
    monto: Number($('venta-monto').value || 0),
    duracion_dias: Number($('venta-duracion').value || 30)
  };

  if (!payload.slug) {
    payload.slug = normalizarSlug(payload.nombre);
    $('tienda-slug').value = payload.slug;
  }
  if (!payload.dominio && payload.slug) {
    payload.dominio = `${payload.slug}.san.co.ve`;
    $('tienda-dominio').value = payload.dominio;
  }

  const btn = $('btn-guardar-tienda');
  const textoOriginal = btn?.textContent || 'Crear tienda';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Creando tienda...';
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    const { data, error } = await supabaseClient.functions.invoke('plataforma-tiendas', {
      body: payload,
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {}
    });
    if (error) throw new Error(await mensajeErrorFuncion(error));
    if (!data?.ok) throw new Error(data?.message || 'No se pudo crear la tienda.');

    alert(`Tienda creada: ${data.slug}.san.co.ve\nAdministrador: ${data.admin_email}\nLa venta inicial quedó pendiente de pago.`);
    cerrarModal();
    await cargarDatos();
  } catch (err) {
    mostrarErrorFormulario(err.message || 'No se pudo crear la tienda.');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = textoOriginal;
    }
  }
}

function enlazarEventos() {
  $('form-login').addEventListener('submit', async (event) => {
    event.preventDefault();
    mostrarErrorLogin('');
    const email = $('login-email').value.trim();
    const password = $('login-password').value;
    const btn = $('btn-login');
    const original = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Verificando...';
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        mostrarErrorLogin('Correo o contraseña incorrectos.');
        return;
      }
      await entrarConSesion(data.session);
    } catch (err) {
      mostrarErrorLogin(err.message || 'Error iniciando sesión.');
    } finally {
      btn.disabled = false;
      btn.textContent = original;
    }
  });

  $('btn-logout').addEventListener('click', async () => {
    await supabaseClient.auth.signOut();
    usuarioActual = null;
    mostrarLogin();
  });

  $('btn-refrescar').addEventListener('click', async () => {
    try {
      await cargarDatos();
    } catch (err) {
      alert('No se pudieron cargar los datos: ' + err.message);
    }
  });

  $('btn-nueva-tienda').addEventListener('click', abrirModal);
  $('btn-cerrar-modal').addEventListener('click', cerrarModal);
  $('btn-cancelar-tienda').addEventListener('click', cerrarModal);
  $('form-tienda').addEventListener('submit', crearTienda);

  $('tienda-nombre').addEventListener('input', () => {
    if (!slugTouched) {
      const slug = normalizarSlug($('tienda-nombre').value);
      $('tienda-slug').value = slug;
      if (!domainTouched) $('tienda-dominio').value = slug ? `${slug}.san.co.ve` : '';
    }
  });
  $('tienda-slug').addEventListener('input', () => {
    slugTouched = true;
    const slug = normalizarSlug($('tienda-slug').value);
    $('tienda-slug').value = slug;
    if (!domainTouched) $('tienda-dominio').value = slug ? `${slug}.san.co.ve` : '';
  });
  $('tienda-dominio').addEventListener('input', () => {
    domainTouched = true;
  });

  supabaseClient.auth.onAuthStateChange(async (_event, session) => {
    if (!session) {
      usuarioActual = null;
      mostrarLogin();
    }
  });
}

async function iniciar() {
  enlazarEventos();
  if (window.lucide) window.lucide.createIcons();

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) {
    try {
      await entrarConSesion(session);
    } catch (err) {
      mostrarLogin();
      mostrarErrorLogin(err.message || 'No se pudo inicializar el panel.');
    }
  } else {
    mostrarLogin();
  }
}

iniciar();
