// Datos guardados en el celular (IndexedDB), cifrados con una llave AES propia de este celular
// que el navegador guarda sin permitir exportarla. Nada sale del celular.

const NOMBRE = 'hce-movil';
let _db = null;
let _llave = null;

function pedir(r) {
	return new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
}
function terminar(tx) {
	return new Promise((ok, mal) => { tx.oncomplete = () => ok(); tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error || new Error('Operación cancelada')); });
}

export async function abrir() {
	if (_db) return _db;
	const r = indexedDB.open(NOMBRE, 1);
	r.onupgradeneeded = () => {
		const db = r.result;
		db.createObjectStore('kv');
		db.createObjectStore('pacientes');
		db.createObjectStore('medios');
	};
	_db = await pedir(r);
	return _db;
}

async function llave() {
	if (_llave) return _llave;
	const db = await abrir();
	_llave = await pedir(db.transaction('kv').objectStore('kv').get('llave'));
	if (!_llave) {
		_llave = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
		const tx = db.transaction('kv', 'readwrite');
		tx.objectStore('kv').put(_llave, 'llave');
		await terminar(tx);
	}
	return _llave;
}

export async function cifrar(bytes) {
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llave(), bytes);
	return { iv, d };
}
export async function descifrar(v) {
	return crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await llave(), v.d);
}
export async function cifrarJson(obj) { return cifrar(new TextEncoder().encode(JSON.stringify(obj))); }
export async function descifrarJson(v) { return v ? JSON.parse(new TextDecoder().decode(await descifrar(v))) : null; }

// Valores sueltos: sin cifrar (estado, configuración) o cifrados (usuarios, índice, estadística, registro)
export async function leer(clave) {
	const db = await abrir();
	return pedir(db.transaction('kv').objectStore('kv').get(clave));
}
export async function guardar(clave, valor) {
	const db = await abrir();
	const tx = db.transaction('kv', 'readwrite');
	tx.objectStore('kv').put(valor, clave);
	await terminar(tx);
}
export async function quitar(clave) {
	const db = await abrir();
	const tx = db.transaction('kv', 'readwrite');
	tx.objectStore('kv').delete(clave);
	await terminar(tx);
}
export async function leerCifrado(clave) { return descifrarJson(await leer(clave)); }
export async function guardarCifrado(clave, obj) { await guardar(clave, await cifrarJson(obj)); }

export async function guardarPacientes(lista) {
	const filas = [];
	for (const p of lista) filas.push([p.id, await cifrarJson(p)]);
	const db = await abrir();
	const tx = db.transaction('pacientes', 'readwrite');
	const s = tx.objectStore('pacientes');
	for (const [id, v] of filas) s.put(v, id);
	await terminar(tx);
}
export async function leerPaciente(id) {
	const db = await abrir();
	return descifrarJson(await pedir(db.transaction('pacientes').objectStore('pacientes').get(id)));
}

export async function guardarMedio(nombre, tipo, blob) {
	const v = await cifrar(await blob.arrayBuffer());
	const db = await abrir();
	const tx = db.transaction('medios', 'readwrite');
	tx.objectStore('medios').put({ tipo, mime: blob.type, iv: v.iv, d: v.d }, nombre.toLowerCase());
	await terminar(tx);
}
export async function leerMedio(nombre) {
	if (!nombre) return null;
	const db = await abrir();
	const v = await pedir(db.transaction('medios').objectStore('medios').get(nombre.toLowerCase()));
	if (!v) return null;
	return new Blob([await descifrar(v)], { type: v.mime });
}
export async function hayMedio(nombre) {
	if (!nombre) return false;
	const db = await abrir();
	return (await pedir(db.transaction('medios').objectStore('medios').count(nombre.toLowerCase()))) > 0;
}

// Antes de una importación completa: se borran pacientes y archivos (no la configuración, la llave ni el registro de impresiones)
export async function vaciarDatos() {
	const db = await abrir();
	const tx = db.transaction(['kv', 'pacientes', 'medios'], 'readwrite');
	tx.objectStore('pacientes').clear();
	tx.objectStore('medios').clear();
	for (const k of ['estado', 'usuarios', 'indice', 'est']) tx.objectStore('kv').delete(k);
	await terminar(tx);
}

// Borra todo lo del celular (también configuración y registro), salvo la llave
export async function borrarTodo() {
	const db = await abrir();
	const tx = db.transaction(['kv', 'pacientes', 'medios'], 'readwrite');
	tx.objectStore('pacientes').clear();
	tx.objectStore('medios').clear();
	const kv = tx.objectStore('kv');
	for (const k of ['estado', 'usuarios', 'indice', 'est', 'config', 'registro', 'confianza']) kv.delete(k);
	await terminar(tx);
}

export async function contarMedios() {
	const db = await abrir();
	return pedir(db.transaction('medios').objectStore('medios').count());
}
