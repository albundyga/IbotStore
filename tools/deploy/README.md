# Despliegue en Dashnex

El sitio de producción usa HTML estático + JavaScript con ES modules. Dashnex permite subir las carpetas de assets comprimidas en ZIP y actualizar las páginas HTML por separado. Para evitar subir archivo por archivo y evitar que el navegador use JavaScript viejo en caché, el despliegue usa una carpeta de JavaScript versionada por commit.

## Generar el paquete

Desde la raíz del repo:

```powershell
powershell -ExecutionPolicy Bypass -File tools\deploy\build-dashnex.ps1
```

El script exige un árbol de trabajo limpio y toma el hash corto del commit actual. Genera:

```text
deploy\dashnex\<version>\
  dashnex-assets-<version>.zip
  dashnex-full-<version>.zip
  README-DEPLOY.md
  manifest.txt
  upload\
    js-<version>\
    index.html
    catalogo.html
    cliente.html
```

`deploy/` está en `.gitignore`; el paquete no se sube al repositorio. Para incluir el `logo.png` del repo en el paquete, usar `-IncludeLogo`. Por defecto no se incluye, porque producción ya tiene un logo optimizado de menor tamaño.

## Subir a producción

1. En Dashnex, **Website Settings → Source Hosting**, subir `dashnex-assets-<version>.zip` y esperar a que extraiga la carpeta `js-<version>/`.
2. Verificar que `https://ibotstore.san.co.ve/js-<version>/clienteApp.js` responda 200.
3. Actualizar las páginas existentes `/index.html`, `/catalogo.html` y `/cliente.html` con los tres HTML de `upload/`. No crear páginas nuevas.
4. Mantener la página de inicio actual: la raíz `/` debe seguir sirviendo el catálogo (`catalogo.html`).
5. Si hay acceso a Cloudflare, purgar la caché de las cuatro rutas HTML; en los navegadores puede requerirse `Ctrl + F5`.

Subir primero el ZIP de JavaScript y después los HTML evita que una página nueva apunte a una carpeta que todavía no existe.

Si el sitio sirve los HTML como archivos planos de Source Hosting, se puede intentar primero `dashnex-full-<version>.zip`, que incluye los tres HTML y la carpeta versionada de JavaScript. Ese paquete es opcional: el flujo documentado por Dashnex para plantillas es ZIP de assets + páginas HTML por separado, así que si el ZIP completo no actualiza las páginas, se usa el flujo de assets + tres HTML.

## Purgar la caché de Cloudflare por API

La zona de Cloudflare del sitio es `san.co.ve`. El script
`tools/deploy/purge-cloudflare-cache.cjs` purga las cuatro URLs HTML:

- `https://ibotstore.san.co.ve/`
- `https://ibotstore.san.co.ve/index.html`
- `https://ibotstore.san.co.ve/catalogo.html`
- `https://ibotstore.san.co.ve/cliente.html`

No purga todo el dominio: solo esas URLs, para no afectar otros subdominios de `san.co.ve`. El JavaScript nuevo no necesita purga porque se sirve desde una carpeta versionada con URL nueva.

### Crear el token

1. En Cloudflare, ir a **My Profile → API Tokens → Create Token → Custom token**.
2. Nombre: por ejemplo `ibotstore-purge-cache`.
3. Permisos:
   - **Zone → Cache Purge → Purge** (obligatorio).
   - **Zone → Zone → Read** (para que el script busque el Zone ID automáticamente; opcional si se agrega `CLOUDFLARE_ZONE_ID`).
4. **Zone Resources:** Include → Specific zone → `san.co.ve`.
5. Crear el token y guardarlo en `G:\Proyectos San\.gitignore_Ibotstore\cloudflare.env`. No pegarlo en el chat ni en el repositorio.

El archivo local tiene esta forma:

```dotenv
CLOUDFLARE_API_TOKEN=...
CLOUDFLARE_ZONE_NAME=san.co.ve
# CLOUDFLARE_ZONE_ID=...   # solo si el token no tiene Zone:Read
IBOTSTORE_SITE_URL=https://ibotstore.san.co.ve
```

### Ejecutar la purga

```powershell
node tools\deploy\purge-cloudflare-cache.cjs --dry-run
node tools\deploy\purge-cloudflare-cache.cjs
```

`--dry-run` no hace peticiones: muestra las URLs y si el token está configurado. La segunda orden purga las cuatro URLs y muestra el resultado de Cloudflare sin imprimir el token.

Esto automatiza la purga de caché. La subida de archivos a Dashnex sigue siendo por su interfaz web (ZIP en Source Hosting) o por control del navegador; Dashnex no documenta una API/FTP para ese hosting.

## Panel de plataforma en `san.co.ve`

El panel de creacion/venta de tiendas vive en `platform/` y se publica como un sitio
independiente en el dominio raiz `san.co.ve`. No se mezcla con el paquete de las
tiendas (`deploy\dashnex`).

Para generar su paquete versionado:

```powershell
powershell -ExecutionPolicy Bypass -File tools\deploy\build-plataforma.ps1
```

El script exige un arbol limpio y genera en `deploy\plataforma\<version>\`:

- `san-co-ve-panel-<version>.zip`: `index.html` + carpeta versionada `plataforma-<version>/`.
- `upload\`: los archivos desempaquetados.
- `README-DEPLOY.md`: pasos de publicacion y alcance.
- `manifest.txt`: hashes SHA-256.

Ese ZIP se sube al sitio de Dashnex que servira `san.co.ve`, no al de
`ibotstore.san.co.ve`. El backend del panel es el parche SQL
`20270102_multitienda_12_plataforma_ventas.sql` y la Edge Function
`plataforma-tiendas`, ambos ya aplicados/desplegados en Supabase.
