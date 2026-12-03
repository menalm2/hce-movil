// Lectura del archivo cifrado que genera HCE (Exportar al celular), formato HCEMOV01.
// Cabecera (40 bytes): "HCEMOV01" | iteraciones uint32 LE | sal 16 | prefijo de nonce 8 | tamaño de bloque uint32 LE.
// Bloques AES-GCM (cifrado + etiqueta 16); nonce = prefijo + número de bloque (uint32 BE); dato adicional = 1 en el último bloque, 0 en los demás.
// Contenido: entradas tipo (1) | largo del nombre uint16 LE | nombre UTF-8 | largo uint32 LE | datos. Tipos: 1 JSON, 2 foto, 3 audio, 4 video, 0 fin.

export const MAGIA = 'HCEMOV01';
const CABECERA = 40;

export class ErrorArchivo extends Error {}

export async function leerArchivo(archivo, clave, alEntrar, alAvanzar = () => {}) {
	if (archivo.size < CABECERA + 16) throw new ErrorArchivo('El archivo está vacío o no es de HCE Móvil.');
	const cab = new Uint8Array(await archivo.slice(0, CABECERA).arrayBuffer());
	if (new TextDecoder().decode(cab.subarray(0, 8)) !== MAGIA) throw new ErrorArchivo('Este archivo no fue generado por «Exportar al celular» de HCE.');
	const dv = new DataView(cab.buffer);
	const iteraciones = dv.getUint32(8, true);
	const sal = cab.slice(12, 28);
	const prefijo = cab.slice(28, 36);
	const tamano = dv.getUint32(36, true);
	if (iteraciones < 1000 || tamano < 1024 || tamano > 64 * 1048576) throw new ErrorArchivo('Archivo de HCE Móvil dañado (cabecera).');

	const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveKey']);
	const llave = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal, iterations: iteraciones, hash: 'SHA-256' },
		base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);

	const resto = archivo.size - CABECERA;
	const bloques = Math.ceil(resto / (tamano + 16));
	const lector = new LectorEntradas(alEntrar);
	for (let i = 0; i < bloques; i++) {
		const final = i === bloques - 1;
		const inicio = CABECERA + i * (tamano + 16);
		const largo = final ? resto - (bloques - 1) * (tamano + 16) : tamano + 16;
		const cifrado = await archivo.slice(inicio, inicio + largo).arrayBuffer();
		const iv = new Uint8Array(12);
		iv.set(prefijo);
		new DataView(iv.buffer).setUint32(8, i, false);
		let claro;
		try {
			claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new Uint8Array([final ? 1 : 0]), tagLength: 128 }, llave, cifrado);
		} catch {
			throw new ErrorArchivo(i === 0 ? 'La clave del archivo no es correcta (o el archivo está dañado).' : 'El archivo está dañado o incompleto (bloque ' + (i + 1) + ').');
		}
		await lector.agregar(new Uint8Array(claro));
		alAvanzar(i + 1, bloques);
		if (lector.terminado) break;
	}
	if (!lector.terminado) throw new ErrorArchivo('El archivo está incompleto. Vuelva a copiarlo desde la PC.');
}

const TIPOS_MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', '3gp': 'video/3gpp' };
export function mimeDe(tipo, nombre) {
	if (tipo === 2) return 'image/jpeg';
	const ext = (nombre.split('.').pop() || '').toLowerCase();
	return TIPOS_MIME[ext] || (tipo === 3 ? 'audio/mpeg' : 'video/mp4');
}

// Recorre las entradas a medida que llegan los bloques descifrados
class LectorEntradas {
	constructor(alEntrar) {
		this.alEntrar = alEntrar;
		this.cab = [];          // bytes de la cabecera de la entrada en curso
		this.falta = 0;         // bytes de datos que faltan
		this.partes = [];
		this.entrada = null;
		this.terminado = false;
	}

	async agregar(datos) {
		let p = 0;
		while (p < datos.length && !this.terminado) {
			if (this.entrada) {
				const n = Math.min(this.falta, datos.length - p);
				this.partes.push(datos.slice(p, p + n));
				p += n;
				this.falta -= n;
				if (this.falta === 0) await this.cerrar();
				continue;
			}
			this.cab.push(datos[p++]);
			if (this.cab.length === 1 && this.cab[0] === 0) { this.terminado = true; return; }
			if (this.cab.length < 3) continue;
			const nn = this.cab[1] | (this.cab[2] << 8);
			if (this.cab.length < 3 + nn + 4) continue;
			const c = Uint8Array.from(this.cab);
			const largo = new DataView(c.buffer).getUint32(3 + nn, true);
			this.entrada = { tipo: c[0], nombre: new TextDecoder().decode(c.subarray(3, 3 + nn)), largo };
			this.cab = [];
			this.partes = [];
			this.falta = largo;
			if (largo === 0) await this.cerrar();
		}
	}

	async cerrar() {
		const e = this.entrada;
		this.entrada = null;
		if (e.tipo === 1) {
			const todo = new Uint8Array(e.largo);
			let o = 0;
			for (const x of this.partes) { todo.set(x, o); o += x.length; }
			this.partes = [];
			await this.alEntrar({ tipo: 1, nombre: e.nombre, json: JSON.parse(new TextDecoder().decode(todo)) });
		} else {
			const blob = new Blob(this.partes, { type: mimeDe(e.tipo, e.nombre) });
			this.partes = [];
			await this.alEntrar({ tipo: e.tipo, nombre: e.nombre, blob });
		}
	}
}

// Comprobación de la clave de un usuario de HCE (PBKDF2-SHA256, mismo formato que ClaveSegura.cs)
export async function verificarClave(clave, guardado) {
	if (!guardado) return false;
	const partes = guardado.split('$');
	if (partes.length !== 4 || partes[0] !== 'pbkdf2-sha256') return false;
	const iter = parseInt(partes[1], 10);
	const sal = b64(partes[2]);
	const esperado = b64(partes[3]);
	const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']);
	const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: sal, iterations: iter, hash: 'SHA-256' }, base, esperado.length * 8));
	let dif = 0;
	for (let i = 0; i < esperado.length; i++) dif |= bits[i] ^ esperado[i];
	return dif === 0;
}

function b64(s) {
	const t = atob(s);
	const r = new Uint8Array(t.length);
	for (let i = 0; i < t.length; i++) r[i] = t.charCodeAt(i);
	return r;
}
