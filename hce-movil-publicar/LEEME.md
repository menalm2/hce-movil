# HCE Móvil

App web instalable (Android y iPhone) para consultar sin Internet los pacientes, atenciones, recetas, HIS y estadísticas exportados desde HCE.

## Cómo funciona

1. En HCE: **Exportar al celular**, en la barra inferior de la ventana principal o en Sistema → Importar / Exportar. Genera un archivo `.hcem` cifrado (AES-256-GCM, clave del archivo con PBKDF2-SHA256). Se puede exportar «Todo» o «Solo cambios desde» una fecha, con o sin fotos, audios y videos.
2. El archivo se pasa al celular por cable, WhatsApp o correo.
3. En HCE Móvil: **Importar**, se elige el archivo y se escribe su clave.
4. Ingreso con el mismo usuario y clave de HCE. Los usuarios deshabilitados no aparecen.

**De quién se exporta:** un usuario que no es administrador exporta solo sus atenciones y los pacientes que atendió; en ese celular solo puede ingresar él. El administrador (por ejemplo, la secretaria de jefatura con cuenta de administrador) puede marcar «Atenciones de todos los médicos».

Los datos quedan solo en el celular (IndexedDB), cifrados con una llave propia del dispositivo que no se puede exportar. La sesión se cierra tras unos minutos sin uso (configurable).

## Roles (Más → Configuración, solo el administrador)

| Rol | Por defecto |
|---|---|
| Administrador | Todo. Lo toman los administradores de HCE. |
| Médico | Ve solo sus atenciones y sus pacientes, aunque el archivo traiga las de todos (se puede cambiar en Configuración). Imprime solo lo suyo. |

## Reportes

Producción, HIS diario, diagnósticos más frecuentes, diagnósticos por grupo CIE-10, atenciones, edad y sexo, financiador y procedencia, comparativo mensual, pacientes nuevos y recurrentes, febriles, medicamentos, horas pico, retornos antes de 72 h y notificables. Cada gráfico se puede ver en barras, columnas, línea o dona (también en 3D), compartir como imagen o convertir en un **video de 10 segundos** que da una vuelta lenta en 3D sobre fondo oscuro, para presentaciones. Todo archivo se puede **enviar por WhatsApp** (se elige el chat). El HIS diario sale además en el **formato oficial**, igual al que imprime HCE en la PC (necesita un archivo exportado con HCE actualizado, que trae los LAB y el sello). Cada reporte sale en PDF, impreso, para Excel (CSV) o como texto para WhatsApp.

Cada PDF generado queda anotado en el **Registro de impresiones** del celular.

## Publicar (GitHub Pages, gratis)

La app debe abrirse una vez desde una dirección **https** para poder instalarse. En esa dirección solo vive el programa, nunca los datos.

Repositorio público `menalm2/hce-movil` (aparte del de HCE). El programa vive en su carpeta `hce-movil-publicar/`; dirección: `https://menalm2.github.io/hce-movil/hce-movil-publicar/`.

Para publicar una mejora: **cambiar `VERSION` en `sw.js`** y ejecutar `PUBLICAR_HCE_MOVIL.cmd` (raíz de HCE). Copia esta carpeta sin `herramientas/` a `D:\Programas\CSharp\hce-movil-repo\hce-movil-publicar` y la sube; si pide iniciar sesión en GitHub, muestra un código para escribir en github.com/login/device. Los celulares muestran «Hay una versión nueva» la próxima vez que abren la app con Internet.

## Instalar en el celular

**Compartir la dirección:** en HCE, «Exportar al celular» → sección «La app en el celular» (Copiar enlace / Enviar por WhatsApp). En la app, Más → «Compartir la app» muestra un código QR que otro médico escanea con la cámara, además de «Enviar enlace por WhatsApp» y «Copiar enlace».

**Videos:** el video 360° se graba como MP4 normal (no fragmentado) para que WhatsApp lo muestre completo (10 s). Si el navegador no tiene codificador de video, se usa el método anterior.

- **Android (Chrome):** abrir la dirección → menú ⋮ → «Instalar app».
- **iPhone (Safari):** abrir la dirección → Compartir → «Agregar a pantalla de inicio». Usar siempre la app instalada: si solo se usa dentro de Safari, el iPhone puede borrar los datos tras varios días sin uso.

## Probar sin datos reales

```
node herramientas/generar_prueba.mjs prueba.hcem archivo123 300
node herramientas/generar_prueba.mjs cambios.hcem archivo123 50 --cambios
```

Clave del archivo: `archivo123`. Usuarios: `ADMIN PRUEBA`, `MEDICO UNO`, `MEDICO DOS`, `JEFA PRUEBA`, todos con la clave `prueba123`.

Para probar en la PC: `python -m http.server 8080` dentro de esta carpeta y abrir `http://localhost:8080`.

## Formato del archivo (HCEMOV01)

Cabecera de 40 bytes: `HCEMOV01`, iteraciones (uint32 LE), sal (16), prefijo de nonce (8), tamaño de bloque (uint32 LE). Después vienen bloques AES-GCM con etiqueta de 16 bytes. El nonce es el prefijo más el número de bloque (uint32 BE), y el dato adicional es 1 en el último bloque y 0 en los demás.

Contenido descifrado: entradas `tipo | largo del nombre (uint16 LE) | nombre | largo (uint32 LE) | datos`. Tipos: 1 JSON (`manifiesto.json`, `usuarios.json`, `pacientes-NNNN.json`, `fin.json`), 2 foto JPEG, 3 audio, 4 video, 0 fin.

El código está en `src/HCE.App/ExportacionCelular.cs` (escritura) y `movil/js/formato.js` (lectura).
