const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PRIVATE_DIR =
  process.env.IBOTSTORE_PRIVATE_DIR || 'G:\\Proyectos San\\.gitignore_Ibotstore';
const DEFAULT_ENV_FILE = path.join(DEFAULT_PRIVATE_DIR, 'cloudflare.env');
const DEFAULT_SITE_URL = 'https://ibotstore.san.co.ve';
const DEFAULT_ZONE_NAME = 'san.co.ve';
const DEFAULT_PATHS = ['/', '/index.html', '/catalogo.html', '/cliente.html'];

function parseEnvFile(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;

  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    const separator = trimmed.indexOf('=');
    if (separator < 0) continue;

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key) values[key] = value;
  }

  return values;
}

function parseArgs(argv) {
  const args = {
    envFile: null,
    zoneName: null,
    zoneId: null,
    paths: [],
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--env') {
      args.envFile = argv[++i];
    } else if (arg === '--zone-name') {
      args.zoneName = argv[++i];
    } else if (arg === '--zone-id') {
      args.zoneId = argv[++i];
    } else if (arg === '--path') {
      args.paths.push(argv[++i]);
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      args.help = true;
    } else {
      throw new Error(`Argumento no reconocido: ${arg}`);
    }
  }

  return args;
}

function printHelp() {
  console.log([
    'Uso: node tools/deploy/purge-cloudflare-cache.cjs [opciones]',
    '',
    'Lee CLOUDFLARE_API_TOKEN desde %USERPROFILE%\\.ibotstore\\cloudflare.env.',
    'Por defecto purga las cuatro URLs HTML de https://ibotstore.san.co.ve.',
    '',
    'Opciones:',
    '  --dry-run              Muestra la configuracion y las URLs sin llamar a la API.',
    '  --path /ruta           Ruta a purgar (se puede repetir; reemplaza las cuatro por defecto).',
    '  --zone-id ID           ID de zona; evita el permiso Zone:Read.',
    '  --zone-name NOMBRE     Nombre de zona (por defecto: san.co.ve).',
    '  --env ARCHIVO          Archivo de variables alternativo.',
    '  --help                 Muestra esta ayuda.',
    '',
    'El token debe tener Zone > Cache Purge > Purge y, si no se pasa --zone-id,',
    'Zone > Zone > Read, con Zone Resources limitado a la zona san.co.ve.',
  ].join('\n'));
}

async function api(base, token, method, endpoint, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(`${base}${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { ok: response.ok, status: response.status, data, text };
  } finally {
    clearTimeout(timer);
  }
}

function printApiError(context, result) {
  console.error(`${context}: HTTP ${result.status}`);
  if (Array.isArray(result.data?.errors) && result.data.errors.length > 0) {
    for (const error of result.data.errors) {
      console.error(`- ${error.code ?? ''} ${error.message ?? ''}`.trim());
    }
  } else if (result.text) {
    console.error(result.text.slice(0, 500));
  }
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const envFile = args.envFile || process.env.CLOUDFLARE_ENV_FILE || DEFAULT_ENV_FILE;
  const fileEnv = parseEnvFile(envFile);
  const env = { ...fileEnv, ...process.env };

  const token = (env.CLOUDFLARE_API_TOKEN || '').trim();
  const zoneName = (args.zoneName || env.CLOUDFLARE_ZONE_NAME || DEFAULT_ZONE_NAME).trim();
  const configuredZoneId = (args.zoneId || env.CLOUDFLARE_ZONE_ID || '').trim();
  const siteUrl = (env.IBOTSTORE_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const purgePaths = args.paths.length > 0 ? args.paths : DEFAULT_PATHS;

  const urls = [...new Set(purgePaths.map((purgePath) => {
    if (!purgePath.startsWith('/')) {
      throw new Error(`La ruta debe empezar por /: ${purgePath}`);
    }
    return new URL(purgePath, `${siteUrl}/`).toString();
  }))];

  if (args.dryRun) {
    console.log(`Env file: ${envFile}`);
    console.log(`Zone name: ${zoneName}`);
    console.log(`Zone ID: ${configuredZoneId || '(se resolvera por API; requiere Zone:Read)'}`);
    console.log(`Token: ${token ? 'configurado' : 'FALTA'}`);
    console.log('URLs a purgar:');
    for (const url of urls) console.log(`- ${url}`);
    console.log('Dry run: no se envio ninguna peticion.');
    return;
  }

  if (!token) {
    console.error(`Falta CLOUDFLARE_API_TOKEN en ${envFile}.`);
    console.error('Crea un API token en Cloudflare y guardalo en ese archivo local; no lo pegues en el chat.');
    process.exit(1);
  }

  const apiBase = (env.CLOUDFLARE_API_BASE || 'https://api.cloudflare.com/client/v4').replace(/\/+$/, '');
  let zoneId = configuredZoneId;

  if (!zoneId) {
    const zoneQuery = await api(
      apiBase,
      token,
      'GET',
      `/zones?name=${encodeURIComponent(zoneName)}`,
    );

    if (!zoneQuery.ok || !zoneQuery.data?.success) {
      printApiError('No se pudo consultar la zona', zoneQuery);
      console.error('El token necesita Zone > Zone > Read, o agrega CLOUDFLARE_ZONE_ID al archivo de configuracion.');
      process.exit(1);
    }

    const zones = Array.isArray(zoneQuery.data.result) ? zoneQuery.data.result : [];
    const zone = zones.find((item) => item.name === zoneName) || zones[0];
    if (!zone?.id) {
      console.error(`No se encontro la zona ${zoneName} en la cuenta de Cloudflare.`);
      process.exit(1);
    }

    zoneId = zone.id;
    console.log(`Zona: ${zone.name} (${zoneId})`);
  } else {
    console.log(`Zona ID: ${zoneId}`);
  }

  const purge = await api(
    apiBase,
    token,
    'POST',
    `/zones/${encodeURIComponent(zoneId)}/purge_cache`,
    { files: urls },
  );

  if (!purge.ok || !purge.data?.success) {
    printApiError('Error al purgar la cache', purge);
    process.exit(1);
  }

  console.log(`Cache purgada OK (HTTP ${purge.status}).`);
  for (const url of urls) console.log(`- ${url}`);
})().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exit(1);
});
