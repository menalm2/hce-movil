// HCE Móvil: consulta de pacientes, atenciones, recetas, HIS y estadística a partir del archivo exportado desde HCE.
import * as A from './almacen.js';
import { leerArchivo, verificarClave, ErrorArchivo } from './formato.js';
import {
	h, poner, vaciar, normalizar, hoyTexto, fechaCorta, fechaHora, ahoraIso, primerDiaMes, edadTexto, turnoDe, TURNOS, TURNO_CORTO, TIPOS,
	FINANCIADOR, DESTINO, TIPO_DOC, prioridadTexto, sexoTexto, nombreUsuario, semanaEpi, sumarDias, mb, numero,
} from './util.js';
import * as P from './pdf.js';

export const VERSION = '1.0.0';
const raiz = document.getElementById('app');

const CONFIG_INICIAL = {
	roles: {},
	permisos: {
		medico: { imprimirOtros: false, estOtros: true, hisOtros: false },
		jefatura: { imprimirOtros: true, estOtros: true, hisOtros: true },
	},
	bloqueoMin: 5,
};
const ROLES = { medico: 'Médico', jefatura: 'Jefatura', admin: 'Administrador' };

const S = {
	estado: null, usuarios: [], config: null, usuario: null, rol: null,
	indice: null, porId: null, est: null, cie: {}, ultima: Date.now(), urls: [], intentos: 0, bloqueadoHasta: 0,
};

// ---------- Inicio ----------

async function iniciar() {
	registrarServiceWorker();
	try {
		await A.abrir();
	} catch (e) {
		return mostrarError('Este navegador no permite guardar datos (modo privado o almacenamiento bloqueado). Abra HCE Móvil instalada desde la pantalla de inicio.', e);
	}
	await cargarConfig();
	S.estado = await A.leer('estado');
	for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) addEventListener(ev, () => { S.ultima = Date.now(); }, { passive: true, capture: true });
	setInterval(revisarInactividad, 15000);
	document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisarInactividad(); });
	if (!S.estado) return pantallaBienvenida();
	S.usuarios = (await A.leerCifrado('usuarios')) || [];
	pantallaIngreso();
}

async function cargarConfig() {
	const guardada = (await A.leer('config')) || {};
	const c = structuredClone(CONFIG_INICIAL);
	Object.assign(c.roles, guardada.roles || {});
	for (const r of ['medico', 'jefatura']) Object.assign(c.permisos[r], (guardada.permisos || {})[r] || {});
	if (guardada.bloqueoMin) c.bloqueoMin = guardada.bloqueoMin;
	S.config = c;
}

function rolDe(u) { return S.config.roles[u.id] || (u.admin ? 'admin' : 'medico'); }
function puede(permiso) { return S.rol === 'admin' || !!S.config.permisos[S.rol]?.[permiso]; }
function esMia(c) { return (c.u != null && c.u === S.usuario.id) || (c.u == null && c.uc && c.uc === S.usuario.codigo); }
function puedeImprimir(c) { return puede('imprimirOtros') || esMia(c); }

function usuarioDe(id, codigo) {
	return S.usuarios.find(u => u.id === id) || (codigo ? S.usuarios.find(u => u.codigo === codigo) : null);
}
function nombreMedico(c) {
	const u = usuarioDe(c.u, c.uc);
	return u ? nombreUsuario(u) : (c.uc ? 'CMP ' + c.uc : 'Sin profesional');
}

function revisarInactividad() {
	if (!S.usuario) return;
	if (Date.now() - S.ultima > S.config.bloqueoMin * 60000) cerrarSesion('Sesión cerrada por inactividad.');
}

function cerrarSesion(mensaje) {
	S.usuario = S.rol = null;
	S.indice = S.porId = S.est = null;
	soltarUrls();
	pantallaIngreso(mensaje);
}

function soltarUrls() { for (const u of S.urls) URL.revokeObjectURL(u); S.urls = []; }
function url(blob) { const u = URL.createObjectURL(blob); S.urls.push(u); return u; }

// ---------- Pantallas sin sesión ----------

function marco(...hijos) {
	soltarUrls();
	poner(vaciar(raiz), hijos);
	scrollTo(0, 0);
}

function logo() {
	return h('div', { class: 'logo' }, h('img', { src: 'iconos/icono-192.png', alt: '' }), h('div', null, h('b', null, 'HCE Móvil'), h('small', null, S.estado?.establecimiento || 'Historia Clínica Electrónica')));
}

function pantallaBienvenida() {
	marco(h('main', { class: 'centro' },
		logo(),
		h('p', null, 'Para empezar, importe el archivo que se genera en HCE con «Exportar al celular» (barra inferior de la ventana principal).'),
		h('button', { class: 'primario', onclick: () => pantallaImportar(pantallaBienvenida) }, 'Importar archivo de HCE'),
		h('p', { class: 'nota' }, 'Los datos quedan solo en este celular, cifrados. No se envían a Internet.'),
		avisoInstalacion(),
	));
}

function avisoInstalacion() {
	const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
	if (instalada) return null;
	const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
	return h('div', { class: 'aviso' }, ios
		? 'Instale la app: toque Compartir y luego «Agregar a pantalla de inicio». En iPhone, si no se instala, Safari puede borrar los datos tras varios días sin uso.'
		: 'Instale la app: menú del navegador (⋮) y «Instalar app» o «Agregar a pantalla principal».');
}

function pantallaImportar(volver) {
	const archivo = h('input', { type: 'file' });
	const clave = h('input', { type: 'password', placeholder: 'Clave del archivo', autocomplete: 'off' });
	const barra = h('progress', { max: 100, value: 0, hidden: true });
	const estado = h('p', { class: 'estado' });
	const boton = h('button', { class: 'primario' }, 'Importar');
	const cancelar = h('button', { class: 'secundario', onclick: () => volver() }, 'Volver');
	boton.addEventListener('click', async () => {
		const f = archivo.files[0];
		if (!f) return (estado.textContent = 'Elija el archivo .hcem.');
		if (!clave.value) return (estado.textContent = 'Escriba la clave del archivo.');
		boton.disabled = cancelar.disabled = archivo.disabled = true;
		barra.hidden = false;
		estado.textContent = 'Abriendo el archivo…';
		try {
			const r = await importar(f, clave.value, (n, total, texto) => { barra.value = Math.round(100 * n / total); estado.textContent = texto; });
			clave.value = '';
			S.estado = await A.leer('estado');
			S.usuarios = (await A.leerCifrado('usuarios')) || [];
			const msg = `Importación ${r.tipo === 'cambios' ? 'de cambios ' : ''}lista: ${numero(r.pacientes)} pacientes, ${numero(r.consultas)} atenciones, ${numero(r.medios)} archivos. Ya puede borrar el archivo de WhatsApp, correo o descargas.`;
			if (S.usuario) { await recargarDatos(); pantallaPrincipal('mas', msg); }
			else pantallaIngreso(msg);
		} catch (e) {
			console.error(e);
			estado.textContent = e instanceof ErrorArchivo ? e.message : 'No se pudo importar: ' + (e.message || e);
			S.estado = await A.leer('estado');
			if (!S.estado) { S.usuario = null; volver = pantallaBienvenida; }
			boton.disabled = cancelar.disabled = archivo.disabled = false;
			barra.hidden = true;
		}
	});
	marco(h('main', { class: 'centro' },
		logo(),
		h('h2', null, 'Importar datos de HCE'),
		h('label', null, 'Archivo (.hcem)', archivo),
		h('label', null, 'Clave del archivo', clave),
		boton, barra, estado,
		h('p', { class: 'nota' }, 'Un archivo «Todo» reemplaza los datos del celular. Uno de «cambios» agrega o actualiza los pacientes que trae. La configuración de roles se conserva.'),
		cancelar,
	));
}

async function importar(archivo, clave, avance) {
	let manif = null, indice = null, est = null, cie = null, medios = 0;
	await leerArchivo(archivo, clave, async e => {
		if (e.tipo === 1 && e.nombre === 'manifiesto.json') {
			manif = e.json;
			if (manif.formato !== 1) throw new ErrorArchivo('El archivo es de una versión más nueva de HCE. Actualice la app (ábrala con Internet).');
			if (manif.tipo === 'cambios') {
				if (!S.estado) throw new ErrorArchivo('Este archivo solo trae cambios. Primero importe un archivo completo («Todo»).');
				indice = new Map(((await A.leerCifrado('indice')) || []).map(x => [x.id, x]));
				const anterior = (await A.leerCifrado('est')) || { filas: [], cie: {} };
				est = anterior.filas;
				cie = anterior.cie;
			} else {
				await A.vaciarDatos();
				indice = new Map();
				est = [];
				cie = {};
			}
			return;
		}
		if (!manif) throw new ErrorArchivo('Archivo de HCE Móvil dañado (sin manifiesto).');
		if (e.tipo === 1 && e.nombre === 'usuarios.json') return A.guardarCifrado('usuarios', e.json);
		if (e.tipo === 1 && e.nombre.startsWith('pacientes-')) {
			const ids = new Set(e.json.map(p => p.id));
			if (manif.tipo === 'cambios') est = est.filter(r => !ids.has(r[1]));
			for (const p of e.json) {
				indice.set(p.id, resumenPaciente(p));
				for (const c of p.con) {
					est.push(filaEstadistica(p, c));
					for (const d of c.dx || []) if (d[0] && !cie[d[0]]) cie[d[0]] = d[1];
				}
			}
			return A.guardarPacientes(e.json);
		}
		if (e.tipo >= 2) { medios++; return A.guardarMedio(e.nombre, e.tipo, e.blob); }
	}, (n, total) => avance(n, total, `Importando… ${Math.round(100 * n / total)} %` + (indice ? ` · ${numero(indice.size)} pacientes` : '')));
	if (!manif) throw new ErrorArchivo('Archivo de HCE Móvil dañado.');
	avance(1, 1, 'Guardando el índice…');
	await A.guardarCifrado('indice', [...indice.values()]);
	await A.guardarCifrado('est', { filas: est, cie });
	await A.guardar('estado', {
		generado: manif.generado, tipo: manif.tipo, desde: manif.desde, establecimiento: manif.establecimiento,
		exportadoPor: manif.exportadoPor, pc: manif.pc, config: manif.config || {}, importado: ahoraIso(),
		pacientes: indice.size, consultas: est.length, medios: manif.medios,
	});
	try { await navigator.storage?.persist?.(); } catch { /* opcional */ }
	return { tipo: manif.tipo, pacientes: indice.size, consultas: est.length, medios };
}

function resumenPaciente(p) {
	const ult = p.con.length ? p.con[p.con.length - 1].f : null;
	return { id: p.id, hc: p.hc, td: p.td, doc: p.doc, ap: p.ap, no: p.no, nac: p.nac, sx: p.sx, foto: p.foto, n: p.con.length, ult, k: normalizar(`${p.ap} ${p.no}`) };
}

// Fila compacta para estadística y HIS: [consulta, paciente, fecha, hora, usuario, cmp, tipo, prioridad, [[cie, tipo]], financiador, temperatura]
function filaEstadistica(p, c) {
	let dx = (c.dx || []).filter(d => d[0]).map(d => [d[0], d[2] || '']);
	if (!dx.length && c.ciea) dx = (c.ciea.toUpperCase().match(/[A-Z]\d{2}(\.\d{1,2})?/g) || []).map(x => [x, '']);
	return [c.id, p.id, c.f, c.h || '', c.u ?? null, c.uc || '', c.tipo ?? null, c.pri ?? null, dx, c.fin ?? null, c.v?.t ?? null];
}

function pantallaIngreso(mensaje) {
	const lista = S.usuarios.filter(u => u.habilitado).sort((a, b) => nombreUsuario(a).localeCompare(nombreUsuario(b), 'es'));
	const sel = h('select', null, h('option', { value: '' }, 'Elija su usuario…'), lista.map(u => h('option', { value: u.id }, `${nombreUsuario(u)}${u.codigo ? ' (' + u.codigo + ')' : ''}`)));
	const recordado = localStorage.getItem('hce-ultimo-usuario');
	if (recordado && lista.some(u => String(u.id) === recordado)) sel.value = recordado;
	const clave = h('input', { type: 'password', placeholder: 'Clave de HCE', autocomplete: 'current-password' });
	const estado = h('p', { class: 'estado' }, mensaje || '');
	const boton = h('button', { class: 'primario', type: 'submit' }, 'Ingresar');
	const form = h('form', { class: 'pila' }, h('label', null, 'Usuario', sel), h('label', null, 'Clave', clave), boton, estado);
	form.addEventListener('submit', async ev => {
		ev.preventDefault();
		if (Date.now() < S.bloqueadoHasta) return (estado.textContent = `Demasiados intentos. Espere ${Math.ceil((S.bloqueadoHasta - Date.now()) / 1000)} segundos.`);
		const u = lista.find(x => String(x.id) === sel.value);
		if (!u) return (estado.textContent = 'Elija su usuario.');
		boton.disabled = true;
		estado.textContent = 'Comprobando…';
		const ok = (await verificarClave(clave.value, u.hash)) || (clave.value.trim() !== clave.value && await verificarClave(clave.value.trim(), u.hash));
		boton.disabled = false;
		if (!ok) {
			clave.value = '';
			if (++S.intentos >= 5) { S.bloqueadoHasta = Date.now() + 60000; S.intentos = 0; }
			return (estado.textContent = 'La clave no es correcta.');
		}
		S.intentos = 0;
		localStorage.setItem('hce-ultimo-usuario', String(u.id));
		S.usuario = u;
		S.rol = rolDe(u);
		S.ultima = Date.now();
		estado.textContent = 'Cargando…';
		await recargarDatos();
		pantallaPrincipal('buscar');
	});
	marco(h('main', { class: 'centro' },
		logo(), form,
		h('p', { class: 'nota' }, `Datos al ${fechaHora(S.estado.generado)}` + (S.estado.exportadoPor ? ` · exportados por ${S.estado.exportadoPor.nombre}` : '')),
		h('button', { class: 'enlace', onclick: () => pantallaImportar(() => pantallaIngreso()) }, 'Importar otro archivo'),
		avisoInstalacion(),
	));
	if (!sel.value) sel.focus(); else clave.focus();
}

async function recargarDatos() {
	S.indice = (await A.leerCifrado('indice')) || [];
	S.porId = new Map(S.indice.map(p => [p.id, p]));
	const e = (await A.leerCifrado('est')) || { filas: [], cie: {} };
	S.est = e.filas;
	S.cie = e.cie;
}

// ---------- Pantalla principal ----------

let _pestana = 'buscar';
function pantallaPrincipal(pestana, mensaje) {
	_pestana = pestana;
	const contenido = h('section', { class: 'contenido' });
	const nav = h('nav', { class: 'pestanas' },
		[['buscar', 'Buscar', '⌕'], ['est', 'Estadística', '▥'], ['his', 'HIS', '☰'], ['mas', 'Más', '⋯']].map(([id, t, ic]) =>
			h('button', { class: id === pestana ? 'activa' : '', onclick: () => pantallaPrincipal(id) }, h('span', { class: 'ic' }, ic), t)));
	marco(cabecera(), mensaje ? h('div', { class: 'mensaje' }, mensaje) : null, contenido, nav);
	({ buscar: vistaBuscar, est: vistaEstadistica, his: vistaHis, mas: vistaMas })[pestana](contenido);
}

function cabecera(volver) {
	return h('header', { class: 'cabecera' },
		volver ? h('button', { class: 'volver', onclick: volver, 'aria-label': 'Volver' }, '‹') : h('img', { src: 'iconos/icono-192.png', alt: '' }),
		h('div', { class: 'titulo' }, h('b', null, nombreUsuario(S.usuario)), h('small', null, `${ROLES[S.rol]} · datos al ${fechaCorta(S.estado.generado)}`)),
		h('button', { class: 'salir', onclick: () => cerrarSesion('Sesión cerrada.') }, 'Salir'));
}

// ---------- Buscar ----------

let _ultimaBusqueda = '';
function vistaBuscar(c) {
	const entrada = h('input', { type: 'search', placeholder: 'Nombre, DNI o N° de historia', value: _ultimaBusqueda, autocomplete: 'off', enterkeyhint: 'search' });
	const lista = h('div', { class: 'lista' });
	let t = 0;
	const buscar = () => {
		_ultimaBusqueda = entrada.value;
		vaciar(lista);
		const q = normalizar(entrada.value);
		if (q.length < 2) return poner(lista, h('p', { class: 'nota' }, `${numero(S.indice.length)} pacientes. Escriba al menos 2 letras o números.`));
		const r = buscarPacientes(q);
		if (!r.length) return poner(lista, h('p', { class: 'nota' }, 'Sin resultados.'));
		for (const p of r.slice(0, 60)) poner(lista, filaPaciente(p));
		if (r.length > 60) poner(lista, h('p', { class: 'nota' }, `Se muestran 60 de ${numero(r.length)}. Escriba más para afinar.`));
	};
	entrada.addEventListener('input', () => { clearTimeout(t); t = setTimeout(buscar, 150); });
	poner(c, h('div', { class: 'buscador' }, entrada), lista);
	buscar();
	if (!_ultimaBusqueda) entrada.focus();
}

function buscarPacientes(q) {
	if (/^\d+$/.test(q)) {
		const exactos = S.indice.filter(p => p.hc === q || p.doc === q);
		const otros = S.indice.filter(p => !exactos.includes(p) && (p.hc.startsWith(q) || (p.doc || '').startsWith(q)));
		return exactos.concat(otros.sort((a, b) => a.k.localeCompare(b.k)));
	}
	const partes = q.split(' ');
	return S.indice.filter(p => partes.every(x => p.k.includes(x))).sort((a, b) => a.k.localeCompare(b.k));
}

function filaPaciente(p) {
	return h('button', { class: 'fila', onclick: () => pantallaPaciente(p.id) },
		h('b', null, `${p.ap} ${p.no}`),
		h('small', null, [`HC ${p.hc}`, p.doc ? `${TIPO_DOC[p.td] || 'Doc.'} ${p.doc}` : 'sin documento', p.nac ? edadTexto(p.nac) : '', p.sx,
			p.n ? `${p.n} ${p.n === 1 ? 'atención' : 'atenciones'} · última ${fechaCorta(p.ult)}` : 'sin atenciones'].filter(Boolean).join(' · ')));
}

// ---------- Paciente ----------

async function pantallaPaciente(id) {
	const p = await A.leerPaciente(id);
	if (!p) return pantallaPrincipal('buscar', 'No se encontró el paciente.');
	p.con.sort((x, y) => `${x.f || ''} ${x.h || ''}`.localeCompare(`${y.f || ''} ${y.h || ''}`) || x.id - y.id);
	const consultas = [...p.con].reverse();
	const mias = consultas.filter(puedeImprimir);
	const foto = h('div', { class: 'foto' }, (p.ap[0] || '') + (p.no[0] || ''));
	const a = p.ant || {};
	const datos = [
		['Historia', p.hc], [TIPO_DOC[p.td] || 'Documento', p.doc || 'sin documento'],
		['Nacimiento', p.nac ? `${fechaCorta(p.nac)} · ${edadTexto(p.nac)}` : ''], ['Sexo', sexoTexto(p.sx)],
		['Domicilio', [p.dom, p.loc, p.dis].filter(Boolean).join(', ')], ['Teléfono', [p.cel, p.tel].filter(Boolean).join(' / ')],
		['Observaciones', p.obs],
	];
	const antecedentes = [['Familiares', a.fam], ['Cirugías', a.cir], ['Hábitos nocivos', a.hab], ['Tratamientos', a.tra], ['MAC', a.macs], ['Otros', a.obs]].filter(x => x[1]);
	const botonHistoria = h('button', { class: 'primario', disabled: !mias.length, onclick: () => imprimirHistoria(p, mias.slice().reverse(), consultas.length) },
		mias.length === consultas.length ? 'PDF de la historia completa' : `PDF de la historia (${mias.length} de ${consultas.length} atenciones, las suyas)`);
	marco(cabecera(() => pantallaPrincipal('buscar')), h('section', { class: 'contenido' },
		h('div', { class: 'tarjeta paciente' }, foto, h('div', null, h('h2', null, `${p.ap} ${p.no}`), h('dl', null, datos.filter(x => x[1]).map(([r, v]) => [h('dt', null, r), h('dd', null, v)])))),
		a.ale ? h('div', { class: 'alerta' }, h('b', null, 'Alergias: '), a.ale) : null,
		antecedentes.length ? h('details', { class: 'tarjeta' }, h('summary', null, 'Antecedentes'), h('dl', null, antecedentes.map(([r, v]) => [h('dt', null, r), h('dd', null, v)]))) : null,
		botonHistoria,
		!mias.length && consultas.length ? h('p', { class: 'nota' }, 'Su rol solo permite imprimir las atenciones que usted realizó.') : null,
		h('h3', null, consultas.length ? `Atenciones (${consultas.length})` : 'Sin atenciones registradas'),
		consultas.map(c => tarjetaConsulta(p, c)),
	), h('div', { class: 'espacio' }));
	if (p.foto) {
		const b = await A.leerMedio(p.foto);
		if (b) { vaciar(foto).append(h('img', { src: url(b), alt: 'Foto del paciente', onclick: () => verImagen(b) })); }
	}
}

function tarjetaConsulta(p, c) {
	const det = h('div', { class: 'detalle' });
	let cargado = false;
	const caja = h('details', { class: 'tarjeta consulta' },
		h('summary', null,
			h('b', null, `${fechaCorta(c.f)} ${c.h || ''} · ${TURNO_CORTO[turnoDe(c.h)]}`),
			h('small', null, [TIPOS[c.tipo], prioridadTexto(c.pri), nombreMedico(c)].filter(Boolean).join(' · ')),
			h('span', { class: 'dx' }, P.textoDiagnosticos(c).split('\n').join(' · ') || 'Sin diagnóstico')),
		det);
	caja.addEventListener('toggle', () => { if (caja.open && !cargado) { cargado = true; llenarConsulta(det, p, c); } });
	return caja;
}

function llenarConsulta(det, p, c) {
	const v = c.v || {};
	const vit = [['PA', v.pas || v.pad ? `${v.pas ?? '-'}/${v.pad ?? '-'}` : ''], ['FC', v.fc], ['FR', v.fr], ['T°', v.t], ['Sat', v.sat ? v.sat + ' %' : ''], ['Peso', v.peso ? v.peso + ' kg' : ''], ['Talla', v.talla ? v.talla + ' cm' : '']].filter(x => x[1]);
	const bloque = (t, x) => x ? h('div', { class: 'bloque' }, h('h4', null, t), h('p', null, x)) : null;
	poner(det, 
		vit.length ? h('div', { class: 'vitales' }, vit.map(([r, x]) => h('span', null, h('small', null, r), String(x)))) : null,
		bloque('Profesional', `${nombreMedico(c)}${c.uc ? ' · CMP ' + c.uc : ''}`),
		bloque('Financiador', FINANCIADOR[c.fin]),
		bloque('Acompañante', [c.acomp, c.par].filter(Boolean).join(' – ')),
		bloque('Tiempo de enfermedad', c.te ? `${c.te} ${c.teu}` : ''),
		bloque('Anamnesis', c.mot), bloque('Examen físico', c.ex), bloque('Diagnósticos', P.textoDiagnosticos(c)),
		bloque('Tratamiento', [c.tx, c.tx2].filter(Boolean).join('\n')),
		c.rec?.items.length ? h('div', { class: 'bloque' }, h('h4', null, 'Receta'), h('ul', null, c.rec.items.map(i => h('li', null, `${i[0]}${i[1] ? ' × ' + i[1] : ''}${i[2] ? ' · ' + i[2] : ''}${i[3] ? ' · ' + i[3] : ''}`)))) : null,
		bloque('Exámenes auxiliares', c.aux), bloque('Resultados', c.res), bloque('Observaciones', c.obs), bloque('Destino', DESTINO[c.dest]),
	);
	const galeria = h('div', { class: 'galeria' });
	poner(det, galeria);
	cargarMedios(galeria, c);
	const imprimible = puedeImprimir(c);
	poner(det, h('div', { class: 'acciones' },
		h('button', { class: 'secundario', disabled: !imprimible, onclick: () => imprimirHistoria(p, [c], 1) }, 'PDF de esta atención'),
		c.rec?.items.length ? h('button', { class: 'secundario', disabled: !imprimible, onclick: () => imprimirReceta(p, c) }, 'PDF de la receta') : null));
	if (!imprimible) poner(det, h('p', { class: 'nota' }, 'Atención de otro profesional: su rol no permite imprimirla.'));
}

async function cargarMedios(galeria, c) {
	for (const n of c.fotos || []) {
		const b = await A.leerMedio(n);
		if (b) poner(galeria, h('img', { src: url(b), alt: 'Foto', loading: 'lazy', onclick: () => verImagen(b) }));
	}
	for (const n of c.aud || []) {
		const b = await A.leerMedio(n);
		if (b) poner(galeria, h('audio', { controls: true, src: url(b), preload: 'none' }));
	}
	for (const n of c.vid || []) {
		const b = await A.leerMedio(n);
		if (b) poner(galeria, h('video', { controls: true, src: url(b), preload: 'metadata', playsInline: true }));
	}
	const faltan = (c.fotos || []).length + (c.aud || []).length + (c.vid || []).length - galeria.childElementCount;
	if (faltan > 0) poner(galeria, h('p', { class: 'nota' }, `${faltan} archivo(s) no se importaron al celular.`));
}

function verImagen(blob) {
	const capa = h('div', { class: 'visor', onclick: () => capa.remove() }, h('img', { src: url(blob), alt: '' }), h('span', null, 'Toque para cerrar'));
	document.body.append(capa);
}

// ---------- Impresión (PDF) ----------

function contexto() {
	return {
		establecimiento: S.estado.establecimiento, usuario: nombreUsuario(S.usuario), ahora: ahoraIso(), datosAl: S.estado.generado,
		config: S.estado.config || {}, medico: nombreMedico,
	};
}

async function registrar(tipo, detalle, medicos) {
	const lista = (await A.leerCifrado('registro')) || [];
	lista.push({ t: ahoraIso(), u: S.usuario.id, un: nombreUsuario(S.usuario), rol: S.rol, tipo, detalle, medicos });
	await A.guardarCifrado('registro', lista.slice(-2000));
}

async function entregar(doc, nombre, titulo) {
	const blob = doc.output('blob');
	const archivo = new File([blob], nombre, { type: 'application/pdf' });
	const enlace = url(blob);
	const compartir = navigator.canShare && navigator.canShare({ files: [archivo] });
	const hoja = h('div', { class: 'hoja' }, h('div', { class: 'panel' },
		h('h3', null, titulo), h('p', { class: 'nota' }, nombre),
		compartir ? h('button', { class: 'primario', onclick: async () => { try { await navigator.share({ files: [archivo], title: titulo }); } catch { /* cancelado */ } } }, 'Compartir (WhatsApp, correo, imprimir…)') : null,
		h('a', { class: 'boton secundario', href: enlace, download: nombre, target: '_blank', rel: 'noopener' }, 'Abrir / descargar PDF'),
		h('button', { class: 'enlace', onclick: () => hoja.remove() }, 'Cerrar')));
	document.body.append(hoja);
}

function nombreArchivo(...partes) { return partes.filter(Boolean).join('_').replace(/[^\w\-.áéíóúñÁÉÍÓÚÑ]+/g, '_') + '.pdf'; }

async function imprimirHistoria(p, consultas, total) {
	const doc = P.historiaPdf(p, consultas, contexto());
	const medicos = [...new Set(consultas.map(nombreMedico))];
	await registrar(consultas.length === 1 && total === 1 ? 'Atención' : 'Historia', `HC ${p.hc} · ${p.ap} ${p.no} · ${consultas.length} atención(es)`, medicos);
	entregar(doc, nombreArchivo('HC', p.hc, p.ap, consultas.length === 1 ? consultas[0].f : ''), consultas.length === 1 ? 'Atención en PDF' : 'Historia clínica en PDF');
}

async function imprimirReceta(p, c) {
	const doc = P.recetaPdf(p, c, contexto());
	await registrar('Receta', `HC ${p.hc} · ${p.ap} ${p.no} · atención ${fechaCorta(c.f)}`, [nombreMedico(c)]);
	entregar(doc, nombreArchivo('Receta', p.hc, c.f), 'Receta en PDF');
}

// ---------- Estadística ----------

const _filtroEst = { desde: null, hasta: null, medico: '', turno: 0, tipo: 0 };

function medicosEnDatos() {
	const vistos = new Map();
	for (const r of S.est) {
		const clave = r[4] != null ? 'i' + r[4] : 'c' + r[5];
		if (!vistos.has(clave)) vistos.set(clave, { clave, nombre: nombreMedico({ u: r[4], uc: r[5] }) });
	}
	return [...vistos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}
function claveMedico(r) { return r[4] != null ? 'i' + r[4] : 'c' + r[5]; }
function claveUsuario() { return 'i' + S.usuario.id; }

function selectorMedico(permitirOtros, valor, conTodos) {
	const lista = medicosEnDatos();
	if (!lista.some(m => m.clave === claveUsuario())) lista.unshift({ clave: claveUsuario(), nombre: nombreUsuario(S.usuario) });
	const opciones = permitirOtros ? lista : lista.filter(m => m.clave === claveUsuario());
	const sel = h('select', null, permitirOtros && conTodos ? h('option', { value: '' }, 'Todos los profesionales') : null, opciones.map(m => h('option', { value: m.clave }, m.nombre)));
	sel.value = valor && [...sel.options].some(o => o.value === valor) ? valor : (permitirOtros && conTodos ? '' : claveUsuario());
	return sel;
}

function vistaEstadistica(c) {
	const f = _filtroEst;
	if (!f.desde) { f.hasta = hoyTexto(); f.desde = primerDiaMes(f.hasta); f.medico = puede('estOtros') ? '' : claveUsuario(); }
	const desde = h('input', { type: 'date', value: f.desde });
	const hasta = h('input', { type: 'date', value: f.hasta });
	const medico = selectorMedico(puede('estOtros'), f.medico, true);
	const turno = h('select', null, TURNOS.map((t, i) => h('option', { value: i }, t)));
	turno.value = f.turno;
	const tipo = h('select', null, h('option', { value: 0 }, 'Todos los servicios'), Object.entries(TIPOS).map(([k, t]) => h('option', { value: k }, t)));
	tipo.value = f.tipo;
	const atajos = h('div', { class: 'atajos' },
		[['Este mes', () => [primerDiaMes(hoyTexto()), hoyTexto()]], ['Mes anterior', () => { const u = sumarDias(primerDiaMes(hoyTexto()), -1); return [primerDiaMes(u), u]; }],
		['Últimos 7 días', () => [sumarDias(hoyTexto(), -6), hoyTexto()]], ['Este año', () => [hoyTexto().slice(0, 4) + '-01-01', hoyTexto()]]]
			.map(([t, fn]) => h('button', { class: 'chip', onclick: () => { [desde.value, hasta.value] = fn(); calcular(); } }, t)));
	const salida = h('div');
	const calcular = () => {
		Object.assign(f, { desde: desde.value, hasta: hasta.value, medico: medico.value, turno: +turno.value, tipo: +tipo.value });
		vaciar(salida);
		if (!f.desde || !f.hasta || f.desde > f.hasta) return poner(salida, h('p', { class: 'nota' }, 'Revise las fechas.'));
		const r = estadistica(f);
		const filtro = { desde: f.desde, hasta: f.hasta, turno: f.turno, medico: medico.selectedOptions[0]?.textContent || '', servicio: tipo.selectedOptions[0]?.textContent || '' };
		poner(salida, 
			h('div', { class: 'cifras' }, [['Atenciones', r.total], ['Pacientes', r.pacientes], ['Nuevos', r.nuevos], ['Febriles ≥38', r.febriles38]].map(([t, n]) => h('div', null, h('b', null, numero(n)), h('small', null, t)))),
			r.total ? h('button', { class: 'primario', onclick: async () => { await registrar('Estadística', `${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)} · ${filtro.medico}`, []); entregar(P.estadisticaPdf(r, filtro, contexto()), nombreArchivo('Estadistica', f.desde, f.hasta), 'Estadística en PDF'); } }, 'PDF de la estadística') : null,
			grafico('Diagnósticos más frecuentes', r.diagnosticos.map(d => [`${d.cie} ${d.desc}`, d.n])),
			r.porMedico.length > 1 ? grafico('Por profesional', r.porMedico.map(m => [m.nombre, m.n])) : null,
			grafico('Por turno', r.porTurno.map(t => [t.nombre, t.n])),
			grafico('Por servicio', r.porTipo.map(t => [t.nombre, t.n])),
			grafico('Por prioridad', r.porPrioridad.map(t => [t.nombre, t.n])),
			grafico('Por semana epidemiológica', r.porSemana.map(s => [`${s.nombre} (${fechaCorta(s.desde).slice(0, 5)}–${fechaCorta(s.hasta).slice(0, 5)})`, s.n])),
		);
	};
	for (const x of [desde, hasta, medico, turno, tipo]) x.addEventListener('change', calcular);
	poner(c, h('div', { class: 'filtros' }, h('label', null, 'Desde', desde), h('label', null, 'Hasta', hasta), h('label', { class: 'ancho' }, 'Profesional', medico), h('label', null, 'Turno', turno), h('label', null, 'Servicio', tipo)), atajos, salida);
	calcular();
}

function grafico(titulo, datos) {
	if (!datos.length) return null;
	const max = Math.max(...datos.map(d => d[1]));
	return h('div', { class: 'tarjeta grafico' }, h('h3', null, titulo), datos.map(([t, n]) =>
		h('div', { class: 'barra' }, h('span', { class: 'rotulo' }, t), h('span', { class: 'pista' }, h('span', { class: 'relleno', style: { width: (100 * n / max).toFixed(1) + '%' } })), h('b', null, numero(n)))));
}

function estadistica(f) {
	const primera = new Map();
	for (const r of S.est) { const x = primera.get(r[1]); if (!x || r[2] < x) primera.set(r[1], r[2]); }
	const filas = S.est.filter(r => r[2] && r[2] >= f.desde && r[2] <= f.hasta && (!f.medico || claveMedico(r) === f.medico)
		&& (!f.turno || turnoDe(r[3]) === f.turno) && (!f.tipo || r[6] === f.tipo));
	const contar = (fn) => { const m = new Map(); for (const r of filas) for (const k of [].concat(fn(r))) if (k != null) m.set(k, (m.get(k) || 0) + 1); return m; };
	const pacientes = new Set(filas.map(r => r[1]));
	let nuevos = 0;
	for (const p of pacientes) if (primera.get(p) >= f.desde) nuevos++;
	const dx = contar(r => [...new Set(r[8].map(d => d[0]))]);
	const sem = new Map();
	for (const r of filas) {
		const s = semanaEpi(r[2]);
		const k = `${s.anio}-${String(s.semana).padStart(2, '0')}`;
		const x = sem.get(k) || { nombre: `SE ${s.semana}-${s.anio}`, desde: r[2], hasta: r[2], n: 0 };
		x.n++; if (r[2] < x.desde) x.desde = r[2]; if (r[2] > x.hasta) x.hasta = r[2];
		sem.set(k, x);
	}
	const med = contar(r => claveMedico(r));
	return {
		total: filas.length, pacientes: pacientes.size, nuevos, recurrentes: pacientes.size - nuevos,
		febriles38: filas.filter(r => r[10] >= 38).length, febriles39: filas.filter(r => r[10] >= 39).length,
		diagnosticos: [...dx].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([cie, n]) => ({ cie, desc: S.cie[cie] || '', n })),
		porMedico: [...med].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ nombre: k[0] === 'i' ? nombreMedico({ u: +k.slice(1) }) : nombreMedico({ uc: k.slice(1) }), n })),
		porTurno: [1, 2, 3, 0].map(t => ({ nombre: TURNO_CORTO[t], n: filas.filter(r => turnoDe(r[3]) === t).length })).filter(x => x.n),
		porTipo: [...contar(r => r[6] ?? 0)].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ nombre: TIPOS[k] || 'Sin indicar', n })),
		porPrioridad: [1, 2, 3, 4, null].map(k => ({ nombre: k ? prioridadTexto(k) : 'Sin prioridad', n: filas.filter(r => (r[7] || null) === k).length })).filter(x => x.n),
		porSemana: [...sem.entries()].sort().map(x => x[1]),
	};
}

// ---------- HIS ----------

const _filtroHis = { fecha: null, medico: null, turno: 0 };

function vistaHis(c) {
	const f = _filtroHis;
	const otros = puede('hisOtros');
	if (!f.fecha) {
		f.medico = claveUsuario();
		const mias = S.est.filter(r => claveMedico(r) === f.medico).map(r => r[2]).sort();
		f.fecha = mias.length ? mias[mias.length - 1] : hoyTexto();
	}
	const fecha = h('input', { type: 'date', value: f.fecha });
	const medico = selectorMedico(otros, f.medico, false);
	const turno = h('select', null, TURNOS.map((t, i) => h('option', { value: i }, t)));
	turno.value = f.turno;
	const salida = h('div');
	const mostrar = () => {
		Object.assign(f, { fecha: fecha.value, medico: medico.value, turno: +turno.value });
		vaciar(salida);
		const filas = S.est.filter(r => r[2] === f.fecha && claveMedico(r) === f.medico && (!f.turno || turnoDe(r[3]) === f.turno))
			.sort((a, b) => (a[3] || '').localeCompare(b[3] || ''))
			.map(r => ({ f: r[2], h: r[3], tipo: r[6], fin: r[9], p: S.porId.get(r[1]), dxTexto: r[8].map(d => `${d[0]}${S.cie[d[0]] ? ' ' + S.cie[d[0]] : ''}${d[1] ? ' (' + d[1] + ')' : ''}`).join('\n') }));
		const nombre = medico.selectedOptions[0]?.textContent || '';
		if (!filas.length) return poner(salida, h('p', { class: 'nota' }, 'No hay atenciones de este profesional en esa fecha y turno.'));
		poner(salida, 
			h('button', { class: 'primario', onclick: async () => { await registrar('HIS', `${nombre} · ${fechaCorta(f.fecha)} · ${TURNOS[f.turno]} · ${filas.length} atenciones`, [nombre]); entregar(P.hisPdf(filas, { fecha: f.fecha, turno: f.turno, medico: nombre }, contexto()), nombreArchivo('HIS', f.fecha, nombre), 'Registro diario en PDF'); } }, `PDF del registro diario (${filas.length})`),
			filas.map((r, i) => h('div', { class: 'tarjeta his', onclick: () => r.p && pantallaPaciente(r.p.id) },
				h('b', null, `${i + 1}. ${r.h || '--:--'} · ${r.p ? r.p.ap + ' ' + r.p.no : 'Paciente no encontrado'}`),
				h('small', null, [r.p ? `HC ${r.p.hc}` : '', r.p?.doc, r.p ? edadTexto(r.p.nac, r.f) : '', r.p?.sx, TIPOS[r.tipo], FINANCIADOR[r.fin]].filter(Boolean).join(' · ')),
				h('span', { class: 'dx' }, r.dxTexto.split('\n').join(' · ') || 'Sin diagnóstico'))),
			h('p', { class: 'nota' }, 'Formato de consulta para ubicar las atenciones. No reemplaza el registro HIS oficial.'));
	};
	for (const x of [fecha, medico, turno]) x.addEventListener('change', mostrar);
	poner(c, h('div', { class: 'filtros' }, h('label', null, 'Fecha', fecha), h('label', null, 'Turno', turno), h('label', { class: 'ancho' }, 'Profesional', medico)), salida);
	mostrar();
}

// ---------- Más ----------

async function vistaMas(c) {
	const e = S.estado;
	const espacio = h('dd', null, '…');
	poner(c, 
		h('div', { class: 'tarjeta' }, h('h3', null, 'Datos en este celular'), h('dl', null,
			h('dt', null, 'Datos al'), h('dd', null, fechaHora(e.generado)),
			h('dt', null, 'Exportados por'), h('dd', null, `${e.exportadoPor?.nombre || ''}${e.pc ? ' · PC ' + e.pc : ''}`),
			h('dt', null, 'Última importación'), h('dd', null, `${fechaHora(e.importado)} (${e.tipo === 'cambios' ? 'cambios desde ' + fechaCorta(e.desde) : 'completa'})`),
			h('dt', null, 'Pacientes'), h('dd', null, numero(S.indice.length)),
			h('dt', null, 'Atenciones'), h('dd', null, numero(S.est.length)),
			h('dt', null, 'Espacio usado'), espacio)),
		h('button', { class: 'primario', onclick: () => pantallaImportar(() => pantallaPrincipal('mas')) }, 'Importar archivo nuevo'),
		h('button', { class: 'secundario', onclick: pantallaRegistro }, S.rol === 'medico' ? 'Mis impresiones' : 'Registro de impresiones'),
		S.rol === 'admin' ? h('button', { class: 'secundario', onclick: pantallaConfiguracion }, 'Configuración: roles y permisos') : null,
		S.rol === 'admin' ? h('button', { class: 'peligro', onclick: borrarDatos }, 'Borrar todos los datos de este celular') : null,
		avisoInstalacion(),
		h('p', { class: 'nota' }, `HCE Móvil ${VERSION}. Los datos están cifrados en este celular y no se envían a Internet. La sesión se cierra tras ${S.config.bloqueoMin} minutos sin uso.`),
	);
	try {
		const est = await navigator.storage?.estimate?.();
		espacio.textContent = est ? `${mb(est.usage || 0)} de ${mb(est.quota || 0)} disponibles` : 'no disponible';
	} catch { espacio.textContent = 'no disponible'; }
}

async function pantallaRegistro() {
	let lista = ((await A.leerCifrado('registro')) || []).slice().reverse();
	if (S.rol === 'medico') lista = lista.filter(x => x.u === S.usuario.id);
	marco(cabecera(() => pantallaPrincipal('mas')), h('section', { class: 'contenido' },
		h('h2', null, S.rol === 'medico' ? 'Mis impresiones' : 'Registro de impresiones'),
		h('p', { class: 'nota' }, 'Cada PDF generado en este celular queda anotado aquí.'),
		lista.length ? lista.map(x => h('div', { class: 'tarjeta' }, h('b', null, `${fechaHora(x.t)} · ${x.tipo}`), h('small', null, `${x.un} (${ROLES[x.rol] || x.rol})`),
			h('span', null, x.detalle), x.medicos?.length ? h('small', null, 'Atenciones de: ' + x.medicos.join(', ')) : null))
			: h('p', { class: 'nota' }, 'Aún no hay impresiones.')));
}

function pantallaConfiguracion() {
	if (S.rol !== 'admin') return;
	const cfg = structuredClone(S.config);
	const usuarios = S.usuarios.filter(u => u.habilitado).sort((a, b) => nombreUsuario(a).localeCompare(nombreUsuario(b), 'es'));
	const filasRoles = usuarios.map(u => {
		const sel = h('select', null, Object.entries(ROLES).map(([k, t]) => h('option', { value: k }, t)));
		sel.value = cfg.roles[u.id] || (u.admin ? 'admin' : 'medico');
		sel.addEventListener('change', () => { cfg.roles[u.id] = sel.value; });
		return h('label', { class: 'rol' }, h('span', null, nombreUsuario(u), h('small', null, u.codigo ? ' · ' + u.codigo : '')), sel);
	});
	const permiso = (rol, clave, texto) => {
		const ch = h('input', { type: 'checkbox', checked: !!cfg.permisos[rol][clave] });
		ch.addEventListener('change', () => { cfg.permisos[rol][clave] = ch.checked; });
		return h('label', { class: 'check' }, ch, texto);
	};
	const bloqueo = h('select', null, [2, 5, 10, 15, 30].map(n => h('option', { value: n }, `${n} minutos`)));
	bloqueo.value = cfg.bloqueoMin;
	bloqueo.addEventListener('change', () => { cfg.bloqueoMin = +bloqueo.value; });
	const estado = h('p', { class: 'estado' });
	marco(cabecera(() => pantallaPrincipal('mas')), h('section', { class: 'contenido' },
		h('h2', null, 'Configuración'),
		h('p', { class: 'nota' }, 'Se guarda en este celular y se conserva al importar archivos nuevos. El administrador tiene todos los permisos.'),
		h('div', { class: 'tarjeta' }, h('h3', null, 'Rol de cada usuario'), filasRoles),
		h('div', { class: 'tarjeta' }, h('h3', null, 'Médico'),
			permiso('medico', 'imprimirOtros', 'Imprimir historias y recetas de otros médicos'),
			permiso('medico', 'estOtros', 'Ver estadísticas de otros médicos y del servicio'),
			permiso('medico', 'hisOtros', 'Ver e imprimir el registro diario (HIS) de otros médicos')),
		h('div', { class: 'tarjeta' }, h('h3', null, 'Jefatura'),
			permiso('jefatura', 'imprimirOtros', 'Imprimir historias y recetas de cualquier médico'),
			permiso('jefatura', 'estOtros', 'Ver estadísticas de todos los médicos'),
			permiso('jefatura', 'hisOtros', 'Ver e imprimir el registro diario (HIS) de cualquier médico')),
		h('div', { class: 'tarjeta' }, h('h3', null, 'Seguridad'), h('label', null, 'Cerrar sesión sin uso tras', bloqueo)),
		h('button', { class: 'primario', onclick: async () => { await A.guardar('config', cfg); S.config = cfg; S.rol = rolDe(S.usuario); estado.textContent = 'Configuración guardada.'; } }, 'Guardar'),
		estado));
}

async function borrarDatos() {
	if (!confirm('Se borrarán del celular todos los pacientes, atenciones, archivos, la configuración y el registro de impresiones. No se puede deshacer. ¿Continuar?')) return;
	await A.borrarTodo();
	localStorage.removeItem('hce-ultimo-usuario');
	location.reload();
}

// ---------- Errores y actualización ----------

function mostrarError(texto, e) {
	console.error(e);
	marco(h('main', { class: 'centro' }, logo(), h('p', { class: 'estado' }, texto)));
}

function registrarServiceWorker() {
	if (!('serviceWorker' in navigator)) return;
	navigator.serviceWorker.register('sw.js').then(reg => {
		const avisar = w => {
			const b = h('button', { class: 'actualizar', onclick: () => { w.postMessage('activar'); b.remove(); } }, 'Hay una versión nueva de HCE Móvil. Toque para actualizar.');
			document.body.append(b);
		};
		if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
		reg.addEventListener('updatefound', () => {
			const w = reg.installing;
			w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) avisar(w); });
		});
	}).catch(e => console.warn('Sin modo sin conexión:', e));
	let recargando = false;
	navigator.serviceWorker.addEventListener('controllerchange', () => { if (!recargando) { recargando = true; location.reload(); } });
}

addEventListener('unhandledrejection', ev => console.error(ev.reason));
iniciar();
