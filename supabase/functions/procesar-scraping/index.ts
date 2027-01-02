import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as cheerio from 'https://esm.sh/cheerio@1.0.0-rc.12'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const { producto_id } = await req.json().catch(() => ({}));

    let query = supabaseClient
      .from('productos')
      .select('*')
      .not('url_fuente', 'is', null)
      .neq('url_fuente', '');

    if (producto_id) {
      query = query.eq('id', producto_id);
    }

    const { data: productos, error: fetchError } = await query;
    if (fetchError) throw fetchError;

    if (!productos || productos.length === 0) {
      return new Response(JSON.stringify({ message: 'No hay productos con URL para procesar.' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    const resultados = [];

    for (const p of productos) {
      try {
        // 1. Petición simulando un navegador real para evitar bloqueos de Apple
        const response = await fetch(p.url_fuente, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept-Language': 'es-ES,es;q=0.9'
          }
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status} al leer ${p.url_fuente}`);
        }

        const html = await response.text();
        const $ = cheerio.load(html);

        // 2. Extraer descripción larga desde el primer párrafo relevante del artículo
        const parrafos: string[] = [];
        $('p').each((_, el) => {
          const texto = $(el).text().trim();
          if (texto.length > 45 && !texto.includes('Apple') && !texto.includes('Copyright')) {
            parrafos.push(texto);
          }
        });
        const descripcionExtraida = parrafos.slice(0, 2).join('\n\n') || $('meta[name="description"]').attr('content') || p.descripcion_larga || '';

        // 3. Extraer especificaciones técnicas (encabezados h2/h3 seguidos de listas o párrafos)
        const specsExtraidas: Record<string, string> = {};
        $('h2, h3').each((_, el) => {
          const seccion = $(el).text().trim();
          if (seccion && seccion.length < 60 && !seccion.toLowerCase().includes('soporte') && !seccion.toLowerCase().includes('pie de página')) {
            const siguienteLista = $(el).next('ul');
            const siguienteParrafo = $(el).next('p');

            if (siguienteLista.length > 0) {
              const items: string[] = [];
              siguienteLista.find('li').each((_, li) => {
                const itemTexto = $(li).text().trim().replace(/\s+/g, ' ');
                if (itemTexto) items.push(itemTexto);
              });
              if (items.length > 0) {
                specsExtraidas[seccion] = items.slice(0, 4).join(' • ');
              }
            } else if (siguienteParrafo.length > 0) {
              const textoP = siguienteParrafo.text().trim().replace(/\s+/g, ' ');
              if (textoP && textoP.length < 300) {
                specsExtraidas[seccion] = textoP;
              }
            }
          }
        });

        // 4. Buscar imágenes del producto dentro del artículo de Apple
        const urlsImagenesEncontradas: string[] = [];
        $('img').each((_, img) => {
          let src = $(img).attr('src') || $(img).attr('data-src') || '';
          if (src.startsWith('//')) src = 'https:' + src;
          if (src.startsWith('/')) src = new URL(src, p.url_fuente).href;

          // Filtrar iconos pequeños, logos de Apple o tracking pixels
          if (
            src.startsWith('http') &&
            !src.includes('icon') &&
            !src.includes('logo') &&
            !src.includes('avatar') &&
            (src.includes('.png') || src.includes('.jpg') || src.includes('.jpeg') || src.includes('.webp'))
          ) {
            if (!urlsImagenesEncontradas.includes(src)) {
              urlsImagenesEncontradas.push(src);
            }
          }
        });

        // 5. Descargar imágenes y subirlas al Bucket 'products-img' en Supabase Storage
        const galeriaBucketUrls: string[] = [];
        const imagenesAProcesar = urlsImagenesEncontradas.slice(0, 4); // Máximo 4 imágenes por producto

        for (let i = 0; i < imagenesAProcesar.length; i++) {
          const imgUrlExterna = imagenesAProcesar[i];
          try {
            const imgRes = await fetch(imgUrlExterna);
            if (!imgRes.ok) continue;

            const contentType = imgRes.headers.get('content-type') || 'image/png';
            const extension = contentType.includes('jpeg') || contentType.includes('jpg') ? 'jpg' : contentType.includes('webp') ? 'webp' : 'png';
            const arrayBuffer = await imgRes.arrayBuffer();
            const nombreArchivo = `${p.id}/foto_${i + 1}_${Date.now()}.${extension}`;

            const { error: uploadError } = await supabaseClient.storage
              .from('products-img')
              .upload(nombreArchivo, arrayBuffer, {
                contentType,
                upsert: true
              });

            if (!uploadError) {
              const { data: publicUrlData } = supabaseClient.storage
                .from('products-img')
                .getPublicUrl(nombreArchivo);

              if (publicUrlData?.publicUrl) {
                galeriaBucketUrls.push(publicUrlData.publicUrl);
              }
            }
          } catch (imgErr) {
            console.error(`Error descargando imagen ${imgUrlExterna}:`, imgErr);
          }
        }

        // 6. Actualizar la fila en la tabla 'productos' (sin tocar precio_referencia)
        const datosActualizados: Record<string, unknown> = {
          descripcion_larga: descripcionExtraida,
          especificaciones: Object.keys(specsExtraidas).length > 0 ? specsExtraidas : { "Fuente": p.url_fuente }
        };

        if (galeriaBucketUrls.length > 0) {
          datosActualizados.imagen_url = galeriaBucketUrls[0];
          datosActualizados.galeria_imagenes = galeriaBucketUrls;
        }

        const { error: updateError } = await supabaseClient
          .from('productos')
          .update(datosActualizados)
          .eq('id', p.id);

        if (updateError) {
          resultados.push({ id: p.id, modelo: p.modelo, status: 'error', message: updateError.message });
        } else {
          resultados.push({
            id: p.id,
            modelo: p.modelo,
            status: 'success',
            imagenes_guardadas: galeriaBucketUrls.length,
            specs_extraidas: Object.keys(specsExtraidas).length
          });
        }

      } catch (err) {
        resultados.push({ id: p.id, modelo: p.modelo, status: 'error', message: (err as Error).message });
      }
    }

    return new Response(JSON.stringify({ success: true, resultados }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    })

  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500,
    })
  }
})