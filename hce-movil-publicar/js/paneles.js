// Paneles de estadística como los de HCE (EstadisticaPanel.Predefinidos): cifras del panel y sus gráficos,
// con las mismas reglas de la PC (Estadistica.Datos, Operativa y Vigilancia).
import { edadPartes, turnoDe, semanaEpi, sumarDias, dos, TIPOS } from './util.js';
import { NOTIFICABLES } from './notificables.js';

// Fila: 0 consulta, 1 paciente, 2 fecha, 3 hora, 4 usuario, 5 cmp, 6 servicio, 7 prioridad, 8 [[cie, tipo]], 9 financiador,
// 10 T°, 11 [medicamentos], 12 destino, 13 condición de salida, 14 datos de panel (pe) exportados por HCE
export const PANELES = [
	{ id: 'p1', nombre: 'Producción del servicio', graficos: [[10, 2], [14], [5], [7, 2], [16], [8]] },
	{ id: 'p2', nombre: 'Perfil clínico', graficos: [[1, 1], [3, 4], [17], [18, 4], [19], [4, 1]] },
	{ id: 'p3', nombre: 'Vigilancia: febriles', graficos: [[12, 6], [11, 2], [13], [6, 6]] },
	{ id: 'p4', nombre: 'Temperatura y prioridades', graficos: [[25, 2], [12, 6], [11, 2]] },
	{ id: 'p5', nombre: 'Tiempos de atención', graficos: [[20, 2], [21, 6], [3, 4], [17]] },
	{ id: 'p6', nombre: 'Vigilancia: notificación y comunicaciones', graficos: [[22, 1], [23, 1], [24, 1], [19, 1]] },
];

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const ETAPAS = { 1: 'Niño (0 a 11 años)', 2: 'Adolescente (12 a 17 años)', 3: 'Joven (18 a 29 años)', 4: 'Adulto (30 a 59 años)', 5: 'Adulto mayor (60 años a más)', 9: 'Sin fecha de nacimiento' };
export const PRIORIDAD = { 1: 'Prioridad I - Emergencia', 2: 'Prioridad II - Urgencia mayor', 3: 'Prioridad III - Urgencia menor', 4: 'Prioridad IV - Patología aguda común', 0: 'Sin prioridad registrada' };
const PRI_CORTA = ['Prioridad I', 'Prioridad II', 'Prioridad III', 'Prioridad IV', 'Sin prioridad / otra'];
const DESTINOS = ['Domicilio', 'Referido', 'Fuga', 'Defunción', 'Sin destino / otro'];
// Tipo de gráfico de la PC → el del celular (0 automático, 1 barras, 2 columnas, 4 torta, 6 líneas)
const ESTILO = { 1: 'barras', 2: 'columnas', 3: 'columnas', 4: 'torta', 5: 'torta', 6: 'linea' };

const contar = (filas, fn) => { const m = new Map(); for (const r of filas) for (const k of [].concat(fn(r))) if (k != null && k !== '') m.set(k, (m.get(k) || 0) + 1); return m; };
const fecha = f => { const [a, m, d] = f.split('-').map(Number); return new Date(a, m - 1, d); };
const diaSemana = f => (fecha(f).getDay() + 6) % 7;
const minutos = r => { const [a, m, d] = r[2].split('-').map(Number); const x = /^(\d{1,2}):(\d{2})/.exec(r[3] || ''); return Date.UTC(a, m - 1, d, x ? +x[1] : 0, x ? +x[2] : 0) / 60000; };
const mediana = v => { const a = v.filter(x => x != null).sort((x, y) => x - y); if (!a.length) return null; const k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
const redondo = n => n == null ? 0 : Math.round(n);

function edadAnios(nac, f) {
	if (!nac || nac > f) return -1;
	const [a1, m1, d1] = nac.split('-').map(Number), [a2, m2, d2] = f.split('-').map(Number);
	return a2 - a1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}
function etapa(p, f) { const e = edadAnios(p?.nac, f); return e < 0 ? 9 : e <= 11 ? 1 : e <= 17 ? 2 : e <= 29 ? 3 : e <= 59 ? 4 : 5; }

// Como RepositorioEstadisticas: solo atenciones grabadas; las interrumpidas se cuentan aparte
export const grabada = r => !r[14] || r[14].g !== 0;
export const interrumpida = r => !!r[14]?.i;
// La fiebre medida en una atención interrumpida sí se cuenta, como «Monitoreo de febriles» de la PC
export const cuentaEnFiebre = r => !interrumpida(r) || r[10] > 0;

export function indicadores(cs, todas, cf = cs) {
	const dias = new Set(cs.map(r => r[2])).size;
	const reconsultas = reconsultas72(cs, todas).length;
	const baja = cf.filter(r => r[10] >= 38 && r[10] < 39).length, alta = cf.filter(r => r[10] >= 39).length;
	return [
		['Atenciones', cs.length], ['Atendidos', new Set(cs.map(r => r[1])).size], ['Promedio por día', dias ? Math.round(10 * cs.length / dias) / 10 : 0],
		['Referidos', cs.filter(r => r[12] === 2).length], ['Reconsultas < 72 h', reconsultas],
		['Febriles (≥38 °C)', baja + alta], ['38 a 38.9 °C', baja], ['39 °C a más', alta],
		['Sin temperatura', cs.filter(r => !(r[10] > 0)).length], ['Prioridad III y >39 °C', cf.filter(r => r[6] === 1 && r[7] === 3 && r[10] > 39).length],
	];
}

// Atención anterior del mismo paciente (cualquier fecha y médico, no interrumpida) hace menos de 72 horas
function reconsultas72(cs, todas) {
	const porPac = new Map();
	for (const r of todas) if (!interrumpida(r)) { if (!porPac.has(r[1])) porPac.set(r[1], []); porPac.get(r[1]).push(minutos(r)); }
	for (const v of porPac.values()) v.sort((a, b) => a - b);
	const res = [];
	for (const r of cs) {
		const t = minutos(r), v = porPac.get(r[1]) || [];
		let ant = null;
		for (const x of v) { if (x < t) ant = x; else break; }
		if (ant != null && t - ant < 72 * 60) res.push({ r, horas: (t - ant) / 60 });
	}
	return res;
}

function semanasDel(desde, hasta) {
	const r = [];
	const vistas = new Set();
	for (let d = desde; d <= hasta; d = sumarDias(d, 1)) {
		const s = semanaEpi(d), k = `${s.anio}-${dos(s.semana)}`;
		if (!vistas.has(k)) { vistas.add(k); r.push({ k, nombre: `S${dos(s.semana)}` }); }
	}
	return r;
}
const claveSemana = f => { const s = semanaEpi(f); return `${s.anio}-${dos(s.semana)}`; };

// Un gráfico del panel. ctx: { cs (filtradas), cf (las de fiebre: también las interrumpidas con temperatura), todas (para reconsultas), conInterrumpidas, f, paciente, cie, hoy }
export function grafico(tipo, estilo, ctx) {
	const { f } = ctx, cs = [11, 12, 13, 25].includes(tipo) ? ctx.cf : ctx.cs;
	const tp = ESTILO[estilo];
	switch (tipo) {
		case 10: case 6: {
			const largo = Math.round((Date.parse(f.hasta) - Date.parse(f.desde)) / 864e5) + 1;
			const hasta = f.hasta > ctx.hoy ? ctx.hoy : f.hasta;
			const n = contar(cs, r => r[2]);
			if (tipo === 6) return { titulo: 'Atenciones de cada día del período', tipo: tp || 'linea', temporal: true, datos: [...n].sort().map(([d, k]) => [`${d.slice(8)}/${d.slice(5, 7)}`, k]) };
			if (largo <= 62) {
				const datos = [];
				for (let d = f.desde; d <= hasta; d = sumarDias(d, 1)) datos.push([`${d.slice(8)}/${d.slice(5, 7)}`, n.get(d) || 0]);
				return { titulo: 'Atenciones por día', tipo: tp || 'columnas', temporal: true, datos };
			}
			const m = contar(cs, r => r[2].slice(0, 7)), datos = [];
			let [a, mm] = f.desde.split('-').map(Number);
			for (let k = 0; k < 240; k++) { const x = `${a}-${dos(mm)}`; if (x > hasta.slice(0, 7)) break; datos.push([`${MESES[mm - 1]}/${String(a).slice(2)}`, m.get(x) || 0]); if (++mm > 12) { mm = 1; a++; } }
			return { titulo: 'Atenciones por mes', tipo: tp || 'columnas', temporal: true, datos };
		}
		case 7: {
			const n = contar(cs, r => diaSemana(r[2]));
			return { titulo: 'Atenciones por día de la semana', tipo: tp || 'columnas', datos: DIAS.map((d, i) => [d.slice(0, 3), n.get(i) || 0]) };
		}
		case 14: case 5: {
			const grupos = [1, 2, 3, 4, 5, 9].map(g => ({ g, filas: cs.filter(r => etapa(ctx.paciente(r), r[2]) === g) })).filter(x => x.filas.length);
			if (tipo === 14) return { titulo: 'Atendidos y atenciones por grupo etario', tipo: 'grupos', series: [{ nombre: 'Atendidos', color: '#2f9e8f' }, { nombre: 'Atenciones', color: '#1d4e89' }],
				datos: grupos.map(x => [ETAPAS[x.g].split(' (')[0], [new Set(x.filas.map(r => r[1])).size, x.filas.length]]) };
			return { titulo: 'Atenciones por grupo etario y sexo', tipo: 'grupos', series: [{ nombre: 'Masculino', color: '#1d4e89' }, { nombre: 'Femenino', color: '#c0504d' }],
				datos: grupos.map(x => [ETAPAS[x.g].split(' (')[0], [x.filas.filter(r => ctx.paciente(r)?.sx === 'M').length, x.filas.filter(r => ctx.paciente(r)?.sx === 'F').length]]) };
		}
		case 16: {
			const valores = DIAS.map(() => Array(25).fill(0));
			for (const r of cs) { const m = /^(\d{1,2}):/.exec(r[3] || ''); valores[diaSemana(r[2])][m ? +m[1] : 24]++; }
			return { titulo: 'Demanda por día y hora (mapa)', mapa: { filas: DIAS, columnas: [...Array.from({ length: 24 }, (_, h) => dos(h)), 'S/h'], valores } };
		}
		case 8: {
			const rc = reconsultas72(cs, ctx.todas);
			return { titulo: 'Reconsultas antes de 72 horas', tipo: tp || 'barras', colores: true, porcentaje: true,
				datos: [['Antes de 24 horas', rc.filter(x => x.horas < 24).length], ['De 24 a 48 horas', rc.filter(x => x.horas >= 24 && x.horas < 48).length], ['De 48 a 72 horas', rc.filter(x => x.horas >= 48).length]] };
		}
		case 1: case 15: {
			const n = [...contar(cs, r => r[8].map(d => d[0]))].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
			const datos = (tipo === 1 ? n.slice(0, 10) : n.filter(x => x[1] <= 2).slice(-10)).map(([k, v]) => [`${k} ${ctx.cie[k] || ''}`.trim(), v]);
			return { titulo: tipo === 1 ? 'Patologías más frecuentes' : 'Patologías menos frecuentes', tipo: tp || 'barras', datos };
		}
		case 3: {
			const n = contar(cs, r => r[7] >= 1 && r[7] <= 4 ? r[7] : 0);
			return { titulo: 'Frecuencia de prioridades', tipo: tp || 'torta', datos: [1, 2, 3, 4, 0].map(p => [PRIORIDAD[p], n.get(p) || 0]).filter(x => x[1]),
				colorDe: k => ({ 'Prioridad I - Emergencia': '#c0504d', 'Prioridad II - Urgencia mayor': '#e07b39', 'Prioridad III - Urgencia menor': '#e0a43a', 'Prioridad IV - Patología aguda común': '#2f9e8f' })[k] || '#9aa5b1' };
		}
		case 17: {
			const valores = PRI_CORTA.map(() => [0, 0, 0, 0]);
			for (const r of cs) { const t = turnoDe(r[3]); valores[r[7] >= 1 && r[7] <= 4 ? r[7] - 1 : 4][t ? t - 1 : 3]++; }
			return { titulo: 'Prioridades por turno', mapa: { filas: PRI_CORTA, columnas: ['Mañana', 'Tarde', 'Noche', 'Sin hora'], valores } };
		}
		case 18: {
			const n = contar(cs, r => r[12] >= 1 && r[12] <= 4 ? r[12] - 1 : 4);
			return { titulo: 'Altas / referencias por destino', tipo: tp || 'torta', datos: DESTINOS.map((d, i) => [d, n.get(i) || 0]) };
		}
		case 19: {
			const intr = ctx.conInterrumpidas.filter(interrumpida);
			const causas = [...contar(intr, r => r[14].ca || 'Sin causa registrada')];
			return { titulo: 'Atenciones grabadas e interrumpidas', tipo: tp || 'barras', colores: true, datos: [['Grabadas', cs.length], ...causas.map(([k, v]) => [`Interrumpida: ${k}`, v])] };
		}
		case 4: {
			const n = [...contar(cs, r => r[11] || [])].sort((a, b) => b[1] - a[1]).slice(0, 10);
			return { titulo: '10 fármacos más usados', tipo: tp || 'barras', datos: n };
		}
		case 12: {
			const sem = semanasDel(f.desde, f.hasta > ctx.hoy ? ctx.hoy : f.hasta);
			const baja = contar(cs.filter(r => r[10] >= 38 && r[10] < 39), r => claveSemana(r[2])), alta = contar(cs.filter(r => r[10] >= 39), r => claveSemana(r[2]));
			return { titulo: 'Fiebre por semana epidemiológica', tipo: 'apiladas', series: [{ nombre: '38 a 38.9 °C', color: '#e0a43a' }, { nombre: '39 °C a más', color: '#c0504d' }],
				datos: sem.map(s => [s.nombre, [baja.get(s.k) || 0, alta.get(s.k) || 0]]) };
		}
		case 11: {
			const n = contar(cs.filter(r => r[10] >= 38), r => (Math.trunc(r[10] * 10) / 10).toFixed(1));
			return { titulo: 'Fiebre: frecuencia por temperatura', tipo: tp || 'columnas', colorDe: k => (parseFloat(k) >= 39 ? '#c0504d' : '#e0a43a'), datos: [...n].sort().map(([k, v]) => [k, v]) };
		}
		case 13: {
			const sem = semanasDel(f.desde, f.hasta > ctx.hoy ? ctx.hoy : f.hasta);
			const feb = cs.filter(r => r[10] >= 38);
			const temps = [...new Set(feb.map(r => (Math.trunc(r[10] * 10) / 10).toFixed(1)))].sort();
			const valores = temps.map(t => sem.map(s => feb.filter(r => claveSemana(r[2]) === s.k && (Math.trunc(r[10] * 10) / 10).toFixed(1) === t).length));
			return { titulo: 'Fiebre por temperatura y semana', mapa: { filas: temps.map(t => `${t} °C`), columnas: sem.map(s => s.nombre), valores } };
		}
		case 20: case 21: {
			const comp = cs.filter(r => r[14]?.ti && r[14].ti[5]);
			if (tipo === 20) {
				const grupos = [1, 2, 3, 4, 0].map(p => [p ? PRI_CORTA[p - 1] : 'Sin prioridad', comp.filter(r => (r[7] >= 1 && r[7] <= 4 ? r[7] : 0) === p)]).filter(x => x[1].length);
				return { titulo: 'Tiempos de atención por prioridad (medianas, min)', tipo: 'grupos', series: [{ nombre: 'Espera de ingreso', color: '#e0a43a' }, { nombre: 'Atención efectiva', color: '#1d4e89' }],
					datos: grupos.map(([k, l]) => [k, [redondo(mediana(l.map(r => r[14].ti[0]))), redondo(mediana(l.map(r => r[14].ti[1])))]]), nota: comp.length ? '' : 'Sin tiempos registrados.' };
			}
			const dias = [...new Set(comp.map(r => r[2]))].sort();
			return { titulo: 'Tiempos de atención por día (medianas, min)', tipo: 'grupos', series: [{ nombre: 'Espera de ingreso', color: '#e0a43a' }, { nombre: 'Atención efectiva', color: '#1d4e89' }],
				datos: dias.map(d => { const l = comp.filter(r => r[2] === d); return [`${d.slice(8)}/${d.slice(5, 7)}`, [redondo(mediana(l.map(r => r[14].ti[0]))), redondo(mediana(l.map(r => r[14].ti[1])))]]; }) };
		}
		case 22: {
			const casos = [];
			for (const r of cs) {
				if (r[14]?.nt) for (const e of r[14].nt) casos.push(e[1]);
				else for (const d of r[8]) { const c = (d[0] || '').replace('.', '').toUpperCase(); const ev = NOTIFICABLES.find(x => x.c.some(p => c.startsWith(p))); if (ev) casos.push(ev.e); }
			}
			return { titulo: 'Notificación epidemiológica obligatoria', tipo: tp || 'barras', datos: [...contar(casos, x => x)].sort((a, b) => b[1] - a[1]).slice(0, 30) };
		}
		case 23:
			return { titulo: 'Violencia y comunicaciones a la autoridad', tipo: tp || 'barras', datos: [...contar(cs.filter(r => r[14]?.vi), r => r[14].vi[0])].sort((a, b) => b[1] - a[1]) };
		case 24: {
			const n = contar(cs, r => r[14]?.sr || 0);
			return { titulo: 'Sintomáticos respiratorios', tipo: tp || 'barras', colores: true,
				datos: [['Identificado y registrado (U200)', n.get(3) || 0], ['Tos con flema 15 días o más, sin U200', n.get(2) || 0], ['Tos 15 días o más, probable', n.get(1) || 0]] };
		}
		case 25: {
			const em = cs.filter(r => r[6] === 1 && r[7] >= 1 && r[7] <= 4);
			return { titulo: 'Fiebre por prioridad de emergencia', tipo: 'grupos', series: [{ nombre: '38 a 38.9 °C', color: '#e0a43a' }, { nombre: '39 °C a más', color: '#c0504d' }],
				datos: [1, 2, 3, 4].map(p => { const g = em.filter(r => r[7] === p); return [PRI_CORTA[p - 1], [g.filter(r => r[10] >= 38 && r[10] < 39).length, g.filter(r => r[10] >= 39).length]]; }) };
		}
	}
	return null;
}

// Tabla con los mismos datos del gráfico (para el PDF, Excel y la pantalla)
export function tablaDe(g) {
	if (g.mapa) return { titulo: g.titulo, cab: ['', ...g.mapa.columnas, 'Total'], filas: g.mapa.filas.map((f, i) => [f, ...g.mapa.valores[i], g.mapa.valores[i].reduce((a, b) => a + b, 0)]), derecha: g.mapa.columnas.map((_, i) => i + 1).concat([g.mapa.columnas.length + 1]) };
	if (g.series) return { titulo: g.titulo, cab: ['', ...g.series.map(s => s.nombre)], filas: g.datos.map(d => [d[0], ...d[1]]), derecha: g.series.map((_, i) => i + 1) };
	const total = g.datos.reduce((a, d) => a + d[1], 0);
	return { titulo: g.titulo, cab: ['', 'Atenciones', '%'], filas: g.datos.filter(d => d[1]).map(d => [d[0], d[1], total ? `${Math.round(1000 * d[1] / total) / 10} %` : '']), derecha: [1, 2] };
}
export { TIPOS };
