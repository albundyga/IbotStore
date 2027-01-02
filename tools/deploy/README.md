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
