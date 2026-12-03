// Utilidades: construcción de pantalla sin HTML crudo (evita inyección), fechas, edades y catálogos de HCE.

export function h(tag, atributos, ...hijos) {
	const e = document.createElement(tag);
	if (atributos) for (const [k, v] of Object.entries(atributos)) {
		if (v === undefined || v === null || v === false) continue;
		if (k === 'class') e.className = v;
		else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
		else if (k === 'style') Object.assign(e.style, v);
		else if (k in e && typeof v !== 'string') e[k] = v;
		else e.setAttribute(k, v === true ? '' : v);
	}
	agregar(e, hijos);
	return e;
}
function agregar(e, hijos) {
	for (const x of hijos) {
		if (x === null || x === undefined || x === false) continue;
		if (Array.isArray(x)) agregar(e, x);
		else e.append(x instanceof Node ? x : String(x));
	}
}
export function poner(e, ...hijos) { agregar(e, hijos); return e; }
export function vaciar(e) { while (e.firstChild) e.firstChild.remove(); return e; }

export function normalizar(s) {
	return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Fechas: HCE manda "aaaa-mm-dd"; se manejan como texto para no tener corrimientos de zona horaria
export function hoyTexto() { return fechaTexto(new Date()); }
export function fechaTexto(d) { return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; }
export function dos(n) { return String(n).padStart(2, '0'); }
export function fechaCorta(f) { if (!f) return ''; const [a, m, d] = f.slice(0, 10).split('-'); return `${d}/${m}/${a}`; }
export function fechaHora(iso) { if (!iso) return ''; return fechaCorta(iso.slice(0, 10)) + (iso.length > 10 ? ' ' + iso.slice(11, 16) : ''); }
export function ahoraIso() { const d = new Date(); return `${fechaTexto(d)}T${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`; }
export function sumarDias(f, n) { const [a, m, d] = f.split('-').map(Number); return fechaTexto(new Date(a, m - 1, d + n)); }
export function primerDiaMes(f) { return f.slice(0, 8) + '01'; }
export function ultimoDiaMes(f) { const [a, m] = f.split('-').map(Number); return fechaTexto(new Date(a, m, 0)); }

// Edad como Edad.Texto de HCE: años; menores de 5 con meses; bebés con meses y días
export function edadPartes(nac, f) {
	if (!nac) return null;
	const [na, nm, nd] = nac.split('-').map(Number);
	const [a0, m0, d0] = (f || hoyTexto()).split('-').map(Number);
	if (nac > (f || hoyTexto())) return null;
	let a = a0 - na, m = m0 - nm, d = d0 - nd;
	if (d < 0) { m--; d += new Date(a0, m0 - 1, 0).getDate(); }
	if (m < 0) { a--; m += 12; }
	return { a, m, d };
}
export function edadTexto(nac, f) {
	const e = edadPartes(nac, f);
	if (!e) return '';
	const P = (n, u, v) => `${n} ${n === 1 ? u : v}`;
	if (e.a >= 5) return P(e.a, 'año', 'años');
	if (e.a >= 1) return e.m > 0 ? `${P(e.a, 'año', 'años')} ${P(e.m, 'mes', 'meses')}` : P(e.a, 'año', 'años');
	if (e.m >= 1) return e.d > 0 ? `${P(e.m, 'mes', 'meses')} ${P(e.d, 'día', 'días')}` : P(e.m, 'mes', 'meses');
	return P(e.d, 'día', 'días');
}

// Turnos como en Estadísticas de HCE: mañana 07:00–12:59, tarde 13:00–18:59, noche 19:00–06:59
export function turnoDe(hora) {
	const m = /^(\d{1,2}):/.exec(hora || '');
	if (!m) return 0;
	const x = +m[1];
	return x >= 7 && x <= 12 ? 1 : x >= 13 && x <= 18 ? 2 : 3;
}
export const TURNOS = ['Todos los turnos', 'Mañana (07:00–12:59)', 'Tarde (13:00–18:59)', 'Noche (19:00–06:59)'];
export const TURNO_CORTO = ['Sin hora', 'Mañana', 'Tarde', 'Noche'];
export const TIPOS = { 1: 'Emergencia', 2: 'Consulta externa', 3: 'Salud familiar', 4: 'Guardia comunitaria', 5: 'Intervención sanitaria' };
export const FINANCIADOR = { 1: 'NO SIS', 2: 'SIS', 3: 'EXONERADO' };
export const DESTINO = { 1: 'Domicilio', 2: 'Referido', 3: 'Fuga', 4: 'Defunción' };
export const TIPO_DOC = { 1: 'DNI', 2: 'CE', 3: 'Pasaporte', 4: 'PTP/CPP', 5: 'Otro' };
export const TIPO_DX = { P: 'P', D: 'D', R: 'R' };
export function prioridadTexto(p) { return p ? 'Prioridad ' + ['', 'I', 'II', 'III', 'IV'][p] : ''; }
export function sexoTexto(s) { return s === 'M' ? 'Masculino' : s === 'F' ? 'Femenino' : ''; }

export function nombreUsuario(u) { return u ? `${u.apellidos} ${u.nombres}`.trim() : ''; }

// Semana epidemiológica (calendario MINSA = CDC/MMWR): semanas de domingo a sábado;
// la semana 1 es la que contiene al menos 4 días del año nuevo.
export function semanaEpi(f) {
	const [a, m, d] = f.split('-').map(Number);
	const t = Date.UTC(a, m - 1, d);
	const inicio = y => { const e = Date.UTC(y, 0, 4); const dw = new Date(e).getUTCDay(); return e - dw * 864e5; };
	let anio = a;
	if (t < inicio(a)) anio = a - 1;
	else if (t >= inicio(a + 1)) anio = a + 1;
	return { anio, semana: Math.floor((t - inicio(anio)) / (7 * 864e5)) + 1 };
}

export function mb(bytes) { return (bytes / 1048576).toLocaleString('es-PE', { maximumFractionDigits: 1 }) + ' MB'; }
export function numero(n) { return (n || 0).toLocaleString('es-PE'); }
