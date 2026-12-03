# HCE Móvil

App web instalable (Android y iPhone) para consultar sin Internet los pacientes, atenciones, recetas, HIS y estadísticas exportados desde HCE.

## Cómo funciona

1. En HCE: **Exportar al celular**, en la barra inferior de la ventana principal o en Sistema → Importar / Exportar. Genera un archivo `.hcem` cifrado (AES-256-GCM, clave del archivo con PBKDF2-SHA256). Se puede exportar «Todo» o «Solo cambios desde» una fecha, con o sin fotos, audios y videos.
2. El archivo se pasa al celular por cable, WhatsApp o correo.
3. En HCE Móvil: **Importar**, se elige el archivo y se escribe su clave.
4. Ingreso con el mismo usuario y clave de HCE. Los usuarios deshabilitados no aparecen.

Los datos quedan solo en el celular (IndexedDB), cifrados con una llave propia del dispositivo que no se puede exportar. La sesión se cierra tras unos minutos sin uso (configurable).

## Roles (Más → Configuración, solo el administrador)

| Rol | Por defecto |
|---|---|
| Administrador | Todo. Lo toman los administradores de HCE. |
| Jefatura | Imprime historias, recetas y HIS de cualquier médico, y ve todas las estadísticas. |
| Médico | Ve todo, pero imprime solo sus propias atenciones y su propio HIS. Ve las estadísticas del servicio. |

Cada PDF generado queda anotado en el **Registro de impresiones** del celular.

## Publicar (GitHub Pages, gratis)

La app debe abrirse una vez desde una dirección **https** para poder instalarse. En esa dirección solo vive el programa, nunca los datos.

1. Crear en GitHub un repositorio **público** nuevo, por ejemplo `hce-movil`. No usar el repositorio de HCE.
2. Subir el contenido de esta carpeta (`index.html`, `app.css`, `manifest.webmanifest`, `sw.js`, `js/`, `vendor/`, `iconos/`). La carpeta `herramientas/` no hace falta.
3. En el repositorio: Settings → Pages → Source: *Deploy from a branch* → rama `main`, carpeta `/ (root)`.
4. La dirección queda como `https://USUARIO.github.io/hce-movil/`. Esa es la que se abre en cada celular para instalar.

Para publicar una mejora, subir los archivos cambiados y **cambiar `VERSION` en `sw.js`**. Los celulares muestran «Hay una versión nueva» la próxima vez que abren la app con Internet.

## Instalar en el celular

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
