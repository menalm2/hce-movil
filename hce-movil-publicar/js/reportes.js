// Pestaña «Reportes»: cada reporte calcula tablas y gráficos a partir de las atenciones importadas,
// y se puede ver, compartir (PDF o imagen del gráfico) e imprimir.
import { h, poner, vaciar, hoyTexto, fechaCorta, fechaHora, primerDiaMes, sumarDias, edadPartes, turnoDe, semanaEpi,
	TURNOS, TURNO_CORTO, TIPOS, FINANCIADOR, prioridadTexto, numero, dos } from './util.js';
import { NOTIFICABLES } from './notificables.js';
import { dibujar, aBlob, tiene, NOMBRE_TIPO } from './graficos.js';
import { hisOficialPdf, turnoHis } from './his.js';
import { febrilesPdf, edadBreve, tratamientoBreve, direccion, COLUMNAS } from './febriles.js';
import { grabarVideo, puedeVideo } from './video.js';
import { PANELES, grafico as graficoPanel, indicadores, tablaDe, grabada, interrumpida, cuentaEnFiebre, PRIORIDAD } from './paneles.js';

// Fila de atención (ver filaEstadistica en app.js):
// 0 consulta, 1 paciente, 2 fecha, 3 hora, 4 usuario, 5 cmp, 6 servicio, 7 prioridad, 8 [[cie, tipo]], 9 financiador, 10 T°, 11 [medicamentos]
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export const REPORTES = [
	...PANELES.map(p => ({ id: 'panel-' + p.id, panel: p, grupo: 'Paneles (como en HCE)', titulo: p.nombre, desc: 'Panel de HCE: cifras del período y ' + p.graficos.length + ' gráficos.', filtros: 'periodo', permiso: 'estOtros' })),
	{ id: 'produccion', titulo: 'Producción', desc: 'Atenciones por día o mes, pacientes, promedio diario, turnos y servicios.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'his', titulo: 'HIS diario', desc: 'Registro diario de atenciones por profesional y turno, con la hoja en el orden del HIS.', filtros: 'dia', permiso: 'hisOtros', apaisado: true },
	{ id: 'dx', titulo: 'Diagnósticos más frecuentes', desc: 'Los 10 diagnósticos más registrados, con su CIE-10.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'atenciones', titulo: 'Atenciones', desc: 'Totales por profesional, turno, servicio, prioridad y semana epidemiológica.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'nuevos', titulo: 'Pacientes nuevos y recurrentes', desc: 'Quiénes se atendieron por primera vez en el período y quiénes ya venían.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'febriles', titulo: 'Febriles', desc: 'Atenciones con T° de 38 °C a más, separadas de 38 a menos de 39 y de 39 a más.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'medicamentos', titulo: 'Medicamentos más recetados', desc: 'Medicamentos e insumos que más salen en las recetas.', filtros: 'periodo', permiso: 'estOtros', requiere: 2 },
	{ id: 'horas', titulo: 'Horas pico de demanda', desc: 'Atenciones por hora del día y por día de la semana.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'retornos', titulo: 'Retornos antes de 72 horas', desc: 'Pacientes que volvieron a atenderse dentro de las 72 horas.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'demografia', titulo: 'Edad y sexo', desc: 'Atenciones por etapa de vida (MINSA) y sexo.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'capitulos', titulo: 'Diagnósticos por grupo CIE-10', desc: 'Atenciones según el capítulo CIE-10 del diagnóstico: respiratorias, digestivas, traumatismos…', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'financiador', titulo: 'Financiador y procedencia', desc: 'SIS, no SIS, exonerados y distritos de donde vienen los pacientes.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'comparativo', titulo: 'Comparativo mensual', desc: 'Atenciones de cada mes del período frente a los mismos meses del año anterior.', filtros: 'periodo', permiso: 'estOtros' },
	{ id: 'notificables', titulo: 'Notificables', desc: 'Diagnósticos de notificación obligatoria (Directiva 046-MINSA) del período.', filtros: 'periodo', permiso: 'estOtros' },
];

let api = null;       // funciones y estado de app.js
let _actual = null;   // reporte abierto
const _filtro = { desde: null, hasta: null, dia: null, medico: null, medicoDia: null, medicoFebriles: null, turno: 0, tipo: 0, prioridad: 0 };
const _tipoGrafico = {};

export function configurar(funciones) { api = funciones; }

// ---------- Lista y pantalla de un reporte ----------

export function vistaReportes(c) {
	if (_actual) return vistaReporte(c, _actual);
	const S = api.S;
	poner(c,
		h('h2', null, 'Reportes'),
		(S.estVersion || 1) < 2 ? h('div', { class: 'aviso' }, 'Algunos reportes (medicamentos, distrito en el HIS) necesitan un archivo exportado con la versión nueva de HCE. Vuelva a importar uno reciente.') : null,
		S.soloMias ? h('p', { class: 'nota' }, 'Los reportes usan solo sus atenciones.') : null,
		[...new Set(REPORTES.map(r => r.grupo || 'Reportes'))].map(g => [
			h('h3', { class: 'grupo-reportes' }, g),
			REPORTES.filter(r => (r.grupo || 'Reportes') === g).map(r => h('button', { class: 'fila', onclick: () => { _actual = r.id; api.refrescar(); } },
				h('b', null, r.titulo), h('small', null, r.desc)))]));
}

function vistaReporte(c, id) {
	const def = REPORTES.find(r => r.id === id);
	const S = api.S;
	const f = _filtro;
	if (!f.desde) { f.hasta = hoyTexto(); f.desde = primerDiaMes(f.hasta); }
	if (!f.dia) {
		const mias = S.est.filter(r => claveMedico(r) === claveUsuario()).map(r => r[2]).sort();
		f.dia = mias.length ? mias[mias.length - 1] : hoyTexto();
	}
	const otros = api.puede(def.permiso) && !S.soloMias;
	// El HIS guarda su propio profesional para no cambiar el de los demás reportes
	// Febriles también: en la PC es un reporte del profesional, así que abre con el usuario y no con «Todos»
	const campo = def.filtros === 'dia' ? 'medicoDia' : def.id === 'febriles' ? 'medicoFebriles' : 'medico';
	if (f[campo] == null || (!otros && f[campo] !== claveUsuario())) f[campo] = otros && campo === 'medico' ? '' : claveUsuario();
	if (def.filtros === 'dia' && f.medicoDia === '') f.medicoDia = claveUsuario();

	const desde = h('input', { type: 'date', value: f.desde });
	const hasta = h('input', { type: 'date', value: f.hasta });
	const dia = h('select');
	const medico = selectorMedico(otros, f[campo], def.filtros === 'periodo');
	const turno = h('select', null, (def.id === 'febriles' ? TURNOS_HOJA : TURNOS).map((t, i) => h('option', { value: i }, t)));
	turno.value = f.turno;
	const turnoHisSel = h('select', null, ['Todos los turnos', 'Mañana (hasta 12:59)', 'Tarde (13:00–18:59)', 'Noche (19:00–23:59)'].map((t, i) => h('option', { value: i }, t)));
	turnoHisSel.value = f.turno;
	const tipo = h('select', null, h('option', { value: 0 }, 'Todos los servicios'), Object.entries(TIPOS).map(([k, t]) => h('option', { value: k }, t)));
	tipo.value = f.tipo;
	const prioridad = h('select', null, h('option', { value: 0 }, 'Todas las prioridades'), [1, 2, 3, 4].map(p => h('option', { value: p }, PRIORIDAD[p])));
	prioridad.value = f.prioridad;
	// HIS: lista de los días que atendió el profesional elegido (los más recientes primero)
	const diasDe = clave => {
		const n = new Map();
		for (const r of validas()) if (claveMedico(r) === clave && r[2]) n.set(r[2], (n.get(r[2]) || 0) + 1);
		return [...n].sort((a, b) => b[0].localeCompare(a[0]));
	};
	const llenarDias = () => {
		const lista = diasDe(medico.value);
		poner(vaciar(dia), lista.length ? lista.map(([d, k]) => h('option', { value: d }, `${DIAS[new Date(d + 'T12:00').getDay()].slice(0, 3)} ${fechaCorta(d)} · ${k} ${k === 1 ? 'atención' : 'atenciones'}`))
			: h('option', { value: '' }, 'Sin atenciones'));
		dia.value = lista.some(x => x[0] === f.dia) ? f.dia : lista[0]?.[0] || '';
	};
	const salida = h('div', { class: 'reporte' });
	const acciones = h('div', { class: 'barra-acciones' });

	if (def.filtros === 'dia') { llenarDias(); medico.addEventListener('change', () => { f.dia = null; llenarDias(); }); }
	const calcular = () => {
		f.prioridad = +prioridad.value;
		Object.assign(f, { desde: desde.value, hasta: hasta.value, dia: dia.value, [campo]: medico.value, turno: def.filtros === 'dia' ? +turnoHisSel.value : +turno.value, tipo: +tipo.value });
		vaciar(salida); vaciar(acciones);
		const filtro = describirFiltro(def, f, medico, tipo);
		if (def.filtros === 'periodo' && (!f.desde || !f.hasta || f.desde > f.hasta)) return poner(salida, h('p', { class: 'nota' }, 'Revise las fechas.'));
		if (def.requiere && (S.estVersion || 1) < def.requiere) return poner(salida, h('div', { class: 'aviso' }, 'Este reporte necesita un archivo exportado con la versión nueva de HCE. Exporte de nuevo en HCE e importe el archivo aquí.'));
		const todasLasFilas = def.panel ? [] : filas(def, f);
		const rep = def.panel ? calcularPanel(def, f) : CALCULOS[def.id](todasLasFilas.filter(def.id === 'febriles' ? validaFebril : valida), f, def);
		rep.fuera = notaFuera(def, todasLasFilas);
		rep.nota = [notaCorte(def, f), rep.fuera, rep.nota].filter(Boolean).join(' ');
		rep.titulo = def.titulo;
		rep.filtro = filtro;
		rep.apaisado = def.apaisado;
		rep.id = def.id;
		mostrar(salida, rep);
		// Datos que están en la ficha de cada paciente (dirección, tratamiento): se leen después y se vuelve a pintar
		if (rep.completar) rep.completar().then(() => { if (salida.isConnected && salida.reporte === rep) { vaciar(salida); mostrar(salida, rep); } }).catch(e => console.error(e));
		poner(acciones,
			def.id === 'his' ? [
				h('button', { class: 'primario', onclick: () => hisOficial(rep, f, false) }, 'HIS oficial (PDF)'),
				h('button', { class: 'secundario', onclick: () => hisOficial(rep, f, true) }, 'Imprimir HIS'),
				h('button', { class: 'secundario', onclick: () => compartirPdf(rep) }, 'Resumen PDF'),
			] : [
				h('button', { class: 'primario', onclick: () => compartirPdf(rep) }, 'Compartir PDF'),
				h('button', { class: 'secundario', onclick: () => imprimir(rep) }, 'Imprimir'),
			],
			h('button', { class: 'secundario', onclick: () => compartirExcel(rep) }, 'Excel'),
			h('button', { class: 'secundario', onclick: () => compartirTexto(rep) }, 'Texto (WhatsApp)'));
	};
	for (const x of [desde, hasta, dia, medico, turno, turnoHisSel, tipo, prioridad]) x.addEventListener('change', calcular);
	const atajos = h('div', { class: 'atajos' },
		[['Este mes', () => [primerDiaMes(hoyTexto()), hoyTexto()]], ['Mes anterior', () => { const u = sumarDias(primerDiaMes(hoyTexto()), -1); return [primerDiaMes(u), u]; }],
		['Últimos 7 días', () => [sumarDias(hoyTexto(), -6), hoyTexto()]], ['Este año', () => [hoyTexto().slice(0, 4) + '-01-01', hoyTexto()]]]
			.map(([t, fn]) => h('button', { class: 'chip', onclick: () => { [desde.value, hasta.value] = fn(); calcular(); } }, t)));
	poner(c,
		h('button', { class: 'enlace izquierda', onclick: () => { _actual = null; api.refrescar(); } }, '‹ Todos los reportes'),
		h('h2', null, def.titulo),
		def.filtros === 'dia'
			? h('div', { class: 'filtros' }, h('label', { class: 'ancho' }, 'Día atendido', dia), h('label', null, 'Turno', turnoHisSel), h('label', { class: 'ancho' }, 'Profesional', medico), h('label', { class: 'ancho' }, 'Servicio', tipo))
			: [h('div', { class: 'filtros' }, h('label', null, 'Desde', desde), h('label', null, 'Hasta', hasta), h('label', { class: 'ancho' }, 'Profesional', medico),
				h('label', null, 'Turno', turno), h('label', null, 'Servicio', tipo), def.panel ? h('label', { class: 'ancho' }, 'Prioridad', prioridad) : null), atajos],
		acciones, salida);
	calcular();
}

// Turnos de la hoja «Monitoreo de febriles» de la PC: se cierra por día, la madrugada va en la mañana
const TURNOS_HOJA = ['Todos los turnos', 'Mañana (00:00–12:59)', 'Tarde (13:00–18:59)', 'Noche (19:00–23:59)'];
// Como HCE en la PC: los reportes cuentan solo atenciones grabadas y sin interrumpir; se avisa cuántas quedan fuera
const valida = r => grabada(r) && !interrumpida(r);
// En los febriles también cuenta la interrumpida si se llegó a medir la temperatura
const validaFebril = r => grabada(r) && cuentaEnFiebre(r);
const textoInterrumpidas = n => n === 1 ? '1 atención interrumpida' : `${n} atenciones interrumpidas`;
let _validas = null, _validasDe = null;
function validas() {
	if (_validasDe !== api.S.est) { _validasDe = api.S.est; _validas = api.S.est.filter(valida); }
	return _validas;
}
function notaFuera(def, lista) {
	if (def.id === 'febriles') {
		const dentro = lista.filter(r => validaFebril(r) && interrumpida(r)), feb = dentro.filter(r => r[10] >= 38).length;
		const sinT = lista.filter(r => grabada(r) && !cuentaEnFiebre(r)).length;
		return [dentro.length ? `Incluye ${textoInterrumpidas(dentro.length)} con temperatura${feb ? ` (${feb} ${feb === 1 ? 'febril' : 'febriles'})` : ''}.` : '',
			sinT ? `No incluye ${textoInterrumpidas(sinT)} sin temperatura.` : ''].filter(Boolean).join(' ');
	}
	const n = lista.filter(r => !valida(r)).length;
	return n ? `No incluye ${n} ${n === 1 ? 'atención interrumpida o sin grabar' : 'atenciones interrumpidas o sin grabar'}.` : '';
}
// El celular solo tiene lo que había en la PC al exportar: si el período llega a ese momento, se dice la hora
function notaCorte(def, f) {
	const g = api.S.estado?.generado || '';
	return g && (def.filtros === 'dia' ? f.dia : f.hasta) >= g.slice(0, 10) ? `Datos exportados de HCE el ${fechaHora(g)}: lo registrado después en la PC no figura aquí.` : '';
}

// Panel: mismos filtros que Estadísticas de HCE (solo atenciones grabadas; las interrumpidas aparte) y prioridad opcional
function calcularPanel(def, f) {
	const base = filas(def, f).filter(r => grabada(r) && (!f.prioridad || r[7] === f.prioridad));
	const cs = base.filter(r => !interrumpida(r));
	const cf = base.filter(cuentaEnFiebre), mas = cf.length - cs.length;
	const ctx = { cs, cf, conInterrumpidas: base, todas: api.S.est.filter(grabada), f, paciente, cie: api.S.cie, hoy: hoyTexto() };
	const graficos = def.panel.graficos.map(([t, e]) => graficoPanel(t, e, ctx)).filter(Boolean);
	const sinPanel = !api.S.est.some(r => r[14]);
	return {
		resumen: indicadores(cs, ctx.todas, cf),
		graficos,
		tablas: graficos.filter(tiene).map(tablaDe),
		ocultarTablas: true,
		nota: (f.prioridad ? PRIORIDAD[f.prioridad] + '. ' : '') + 'Mismas reglas que los paneles de Estadísticas de HCE.'
			+ (mas ? ` Los febriles incluyen ${textoInterrumpidas(mas)} con temperatura.` : '')
			+ (sinPanel ? ' Para tiempos, interrumpidas, sintomáticos y violencia, importe un archivo exportado con HCE actualizado.' : ''),
	};
}

function describirFiltro(def, f, medico, tipo) {
	const m = medico.selectedOptions[0]?.textContent || '';
	if (def.filtros === 'dia') return [`${m} · ${fechaCorta(f.dia)} · ${['Todos los turnos', 'Turno mañana', 'Turno tarde', 'Turno noche'][f.turno]}${f.tipo ? ' · ' + tipo.selectedOptions[0]?.textContent : ''}`];
	return [`${fechaCorta(f.desde)} al ${fechaCorta(f.hasta)} · ${m}`, [(def.id === 'febriles' ? TURNOS_HOJA : TURNOS)[f.turno], f.tipo ? tipo.selectedOptions[0]?.textContent : 'Todos los servicios'].join(' · ')];
}

function filas(def, f) {
	const S = api.S;
	// El HIS usa los turnos de la impresión de HCE: mañana hasta las 12:59, tarde 13–18, noche 19–23
	if (def.filtros === 'dia') return S.est.filter(r => r[2] === f.dia && claveMedico(r) === f.medicoDia && (!f.turno || turnoHis(r[3]) === f.turno) && (!f.tipo || r[6] === f.tipo));
	const clave = def.id === 'febriles' ? f.medicoFebriles : f.medico;
	return S.est.filter(r => r[2] && r[2] >= f.desde && r[2] <= f.hasta && (!clave || claveMedico(r) === clave)
		&& (!f.turno || (def.id === 'febriles' ? turnoHis : turnoDe)(r[3]) === f.turno) && (!f.tipo || r[6] === f.tipo));
}

// ---------- Cálculos ----------

// Códigos de prioridad de emergencia (no son diagnósticos)
const esPrioridadHis = c => /^9928[1-5](\.01)?$/.test((c || '').trim());
// Solo CIE-10 (letra y dos cifras): fuera los procedimientos (99199.11, 90471) y las actividades del HIS (C0011)
const esCie10 = c => /^[A-Z]\d{2}/i.test(c) && !/^C\d{4}$/i.test(c);
const contar = (filas, fn) => { const m = new Map(); for (const r of filas) for (const k of [].concat(fn(r))) if (k != null && k !== '') m.set(k, (m.get(k) || 0) + 1); return m; };
const ordenar = m => [...m].sort((a, b) => b[1] - a[1]);
const pct = (n, t) => t ? `${Math.round(1000 * n / t) / 10} %` : '';
const nombreMed = k => k[0] === 'i' ? api.nombreMedico({ u: +k.slice(1) }) : api.nombreMedico({ uc: k.slice(1) });
const paciente = r => api.S.porId.get(r[1]);
const nombrePac = p => p ? `${p.ap} ${p.no}` : '';
const descCie = cie => api.S.cie[cie] || '';
const minutos = r => { const [a, m, d] = r[2].split('-').map(Number); const [hh, mm] = /^\d{1,2}:\d{2}/.test(r[3]) ? r[3].split(':').map(Number) : [12, 0]; return Date.UTC(a, m - 1, d, hh, mm) / 60000; };

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
const nombreMes = m => `${MESES[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;
function mesesEntre(desde, hasta) {
	const r = [];
	let [a, m] = desde.split('-').map(Number);
	const fin = hasta.slice(0, 7);
	for (let k = 0; k < 120; k++) { const x = `${a}-${dos(m)}`; if (x > fin) break; r.push(x); if (++m > 12) { m = 1; a++; } }
	return r;
}
const colorTurno = k => ({ Mañana: '#e0a43a', Tarde: '#2f9e8f', Noche: '#1d4e89', 'Sin hora': '#9aa5b1' })[k];

const CAPITULOS = [['A00', 'B99', 'Infecciosas y parasitarias'], ['C00', 'D48', 'Tumores'], ['D50', 'D89', 'Sangre e inmunidad'], ['E00', 'E90', 'Endocrinas y nutricionales'],
	['F00', 'F99', 'Mentales y del comportamiento'], ['G00', 'G99', 'Sistema nervioso'], ['H00', 'H59', 'Ojo'], ['H60', 'H95', 'Oído'], ['I00', 'I99', 'Circulatorias'],
	['J00', 'J99', 'Respiratorias'], ['K00', 'K93', 'Digestivas'], ['L00', 'L99', 'Piel'], ['M00', 'M99', 'Osteomusculares'], ['N00', 'N99', 'Genitourinarias'],
	['O00', 'O99', 'Embarazo, parto y puerperio'], ['P00', 'P96', 'Perinatales'], ['Q00', 'Q99', 'Malformaciones congénitas'], ['R00', 'R99', 'Síntomas y signos'],
	['S00', 'T98', 'Traumatismos y envenenamientos'], ['U00', 'U99', 'Códigos especiales'], ['V01', 'Y98', 'Causas externas'], ['Z00', 'Z99', 'Factores y contacto con servicios']];
function capituloCie(cie) {
	const c = (cie || '').toUpperCase().replace('.', '').slice(0, 3);
	if (!/^[A-Z]\d\d$/.test(c)) return null;
	return CAPITULOS.find(([a, b]) => c >= a && c <= b)?.[2] || null;
}

function filasSinFecha(f) {
	return validas().filter(r => r[2] && (!f.medico || claveMedico(r) === f.medico) && (!f.turno || turnoDe(r[3]) === f.turno) && (!f.tipo || r[6] === f.tipo));
}

function primeraAtencion() {
	const p = new Map();
	for (const r of validas()) { const x = p.get(r[1]); if (!x || r[2] < x) p.set(r[1], r[2]); }
	return p;
}

const CALCULOS = {
	his(lista, f) {
		const primera = primeraAtencion();
		const delAnio = new Map();
		for (const r of validas()) {
			const k = `${r[1]}|${r[2].slice(0, 4)}|${r[6]}`;
			const x = delAnio.get(k);
			if (!x || r[2] < x) delAnio.set(k, r[2]);
		}
		const ordenadas = lista.slice().sort((a, b) => (a[3] || '').localeCompare(b[3] || ''));
		const filasHis = ordenadas.map((r, i) => {
			const p = paciente(r);
			const e = p ? edadPartes(p.nac, r[2]) : null;
			const edad = !e ? '' : e.a >= 1 ? `${e.a} A` : e.m >= 1 ? `${e.m} M` : `${e.d} D`;
			const dx = r[8].length ? r[8] : [['', '']];
			return [i + 1, r[2].slice(8, 10), r[3] || '', p?.hc ?? '', p?.doc ?? '', FINANCIADOR[r[9]] || '', p?.dis || '', edad, p?.sx || '',
				primera.get(r[1]) === r[2] ? 'N' : 'C', delAnio.get(`${r[1]}|${r[2].slice(0, 4)}|${r[6]}`) === r[2] ? 'N' : 'C',
				dx.map(d => descCie(d[0]) || d[0]).join('\n'), dx.map(d => d[1] || '').join('\n'), dx.map(d => d[0]).join('\n')];
		});
		return {
			resumen: [['Atenciones', lista.length], ['Pacientes nuevos en el establecimiento', filasHis.filter(x => x[9] === 'N').length]],
			tablas: [{
				titulo: 'Registro diario', ancha: true,
				cab: ['N°', 'Día', 'Hora', 'HC', 'DNI / Doc.', 'Financ.', 'Distrito', 'Edad', 'Sexo', 'Estab.', 'Serv.', 'Diagnóstico', 'Tipo', 'CIE-10'],
				filas: filasHis,
				anchos: { 0: 7, 1: 8, 2: 11, 3: 14, 4: 18, 5: 15, 6: 24, 7: 12, 8: 9, 9: 10, 10: 9, 12: 9, 13: 15 },
			}],
			graficos: [{ titulo: 'Diagnósticos del día', tipo: 'barras', datos: ordenar(contar(lista, r => r[8].map(d => d[0]).filter(c => !esPrioridadHis(c)))).slice(0, 10).map(([k, n]) => [`${k} ${descCie(k)}`, n]) }],
			nota: 'Estab./Serv.: N nuevo, C continuador (servicio: primera atención del año en ese servicio). Tipo de diagnóstico: P presuntivo, D definitivo, R repetido. Formato de consulta; no reemplaza el registro HIS oficial.',
			lista: ordenadas.map(r => ({ r, p: paciente(r) })),
		};
	},

	dx(lista) {
		const m = ordenar(contar(lista, r => [...new Set(r[8].map(d => d[0]).filter(c => !esPrioridadHis(c)))]));
		const total = m.reduce((a, x) => a + x[1], 0);
		const top = m.slice(0, 10);
		return {
			resumen: [['Atenciones', lista.length], ['Diagnósticos registrados', total], ['Diagnósticos distintos', m.length]],
			graficos: [{ titulo: '10 diagnósticos más frecuentes', tipo: 'barras', datos: top.map(([k, n]) => [`${k} ${descCie(k)}`, n]) }],
			tablas: [{ titulo: 'Diagnósticos más frecuentes', cab: ['N°', 'CIE-10', 'Diagnóstico', 'Frecuencia', '%'], filas: top.map(([k, n], i) => [i + 1, k, descCie(k), numero(n), pct(n, total)]), derecha: [3, 4] }],
		};
	},

	atenciones(lista, f) {
		const total = lista.length;
		const porMed = ordenar(contar(lista, claveMedico)).map(([k, n]) => [nombreMed(k), n]);
		const porTurno = [1, 2, 3, 0].map(t => [TURNO_CORTO[t], lista.filter(r => turnoDe(r[3]) === t).length]).filter(x => x[1]);
		const porTipo = ordenar(contar(lista, r => r[6] ?? 0)).map(([k, n]) => [TIPOS[k] || 'Sin indicar', n]);
		const porPri = [1, 2, 3, 4, null].map(k => [k ? prioridadTexto(k) : 'Sin prioridad', lista.filter(r => (r[7] || null) === k).length]).filter(x => x[1]);
		const sem = new Map();
		for (const r of lista) {
			const s = semanaEpi(r[2]);
			const k = `${s.anio}-${dos(s.semana)}`;
			const x = sem.get(k) || { nombre: `SE ${s.semana}-${s.anio}`, desde: r[2], hasta: r[2], n: 0 };
			x.n++; if (r[2] < x.desde) x.desde = r[2]; if (r[2] > x.hasta) x.hasta = r[2];
			sem.set(k, x);
		}
		const semanas = [...sem.entries()].sort().map(x => x[1]);
		const tabla = (titulo, datos) => ({ titulo, cab: [titulo.replace('Por ', ''), 'Atenciones', '%'], filas: datos.map(([k, n]) => [k, numero(n), pct(n, total)]), derecha: [1, 2] });
		return {
			resumen: [['Atenciones', total], ['Pacientes distintos', new Set(lista.map(r => r[1])).size], ['Días con atención', new Set(lista.map(r => r[2])).size]],
			graficos: [
				porMed.length > 1 ? { titulo: 'Atenciones por profesional', tipo: 'barras', datos: porMed } : null,
				{ titulo: 'Atenciones por turno', tipo: 'torta', datos: porTurno, colorDe: colorTurno },
				{ titulo: 'Atenciones por servicio', tipo: 'torta', datos: porTipo },
				{ titulo: 'Atenciones por prioridad', tipo: 'barras', datos: porPri, colores: true },
				{ titulo: 'Atenciones por semana epidemiológica', tipo: 'columnas', temporal: true, datos: semanas.map(s => [s.nombre.replace(/-\d{4}$/, ''), s.n]) },
			].filter(Boolean),
			tablas: [porMed.length > 1 ? tabla('Por profesional', porMed) : null, tabla('Por turno', porTurno), tabla('Por servicio', porTipo), tabla('Por prioridad', porPri),
				{ titulo: 'Por semana epidemiológica', cab: ['Semana', 'Del', 'Al', 'Atenciones'], filas: semanas.map(s => [s.nombre, fechaCorta(s.desde), fechaCorta(s.hasta), numero(s.n)]), derecha: [3] }].filter(Boolean),
		};
	},

	nuevos(lista, f) {
		const primera = primeraAtencion();
		const pacientes = [...new Set(lista.map(r => r[1]))];
		const nuevos = pacientes.filter(p => primera.get(p) >= f.desde);
		const porMes = new Map();
		for (const p of nuevos) { const m = primera.get(p).slice(0, 7); porMes.set(m, (porMes.get(m) || 0) + 1); }
		return {
			resumen: [['Pacientes atendidos', pacientes.length], ['Nuevos (primera atención en el período)', nuevos.length], ['Recurrentes (ya se habían atendido antes)', pacientes.length - nuevos.length]],
			graficos: [
				{ titulo: 'Nuevos y recurrentes', tipo: 'torta', datos: [['Nuevos', nuevos.length], ['Recurrentes', pacientes.length - nuevos.length]] },
				porMes.size > 1 ? { titulo: 'Pacientes nuevos por mes', tipo: 'columnas', temporal: true, datos: [...porMes].sort().map(([m, n]) => [`${m.slice(5)}/${m.slice(0, 4)}`, n]) } : null,
			].filter(Boolean),
			nota: api.S.soloMias ? 'Nuevo: primera atención con usted.' : null,
			tablas: [{ titulo: 'Resumen', cab: ['Pacientes', 'Cantidad', '%'], filas: [['Nuevos', numero(nuevos.length), pct(nuevos.length, pacientes.length)], ['Recurrentes', numero(pacientes.length - nuevos.length), pct(pacientes.length - nuevos.length, pacientes.length)], ['Total', numero(pacientes.length), '']], derecha: [1, 2] }],
		};
	},

	febriles(lista) {
		const feb = lista.filter(r => r[10] >= 38).sort((a, b) => `${a[2]} ${a[3]}`.localeCompare(`${b[2]} ${b[3]}`));
		const a39 = feb.filter(r => r[10] >= 39).length;
		const sem = new Map();
		for (const r of feb) { const s = semanaEpi(r[2]); const k = `${s.anio}-${dos(s.semana)}`; sem.set(k, [`SE ${s.semana}-${s.anio}`, ((sem.get(k) || [])[1] || 0) + 1]); }
		const cies = r => [...new Set(r[8].map(d => String(d[0]).trim()).filter(esCie10))];
		const semanas = [...sem].sort((a, b) => a[0].localeCompare(b[0]));
		const dx = ordenar(contar(feb, cies)).map(([k, n]) => [`${k} ${descCie(k)}`, n]);
		const codigos = r => cies(r).join(', ');
		const fila = (r, p, c, i) => [i + 1, `${fechaCorta(r[2])} ${r[3]}`.trim(), p?.hc ?? '', p?.doc ?? '', nombrePac(p), edadBreve(p?.nac, r[2]), direccion(p), String(r[10]), c ? tratamientoBreve(c) : '', [interrumpida(r) ? 'Interrumpida' : '', codigos(r)].filter(Boolean).join(' · ')];
		const tabla = { titulo: 'Atenciones febriles', cab: COLUMNAS.map(x => x[0]), filas: feb.map((r, i) => fila(r, paciente(r), null, i)),
			// Para el texto de WhatsApp: sin documento, dirección ni tratamiento
			texto: feb.map((r, i) => { const p = paciente(r); return [`${i + 1}. ${fechaCorta(r[2])}`, r[3], p?.hc ?? '', nombrePac(p), `${r[10]} °C`, interrumpida(r) ? 'Interrumpida' : '', codigos(r)]; }) };
		// Con «Todos los profesionales»: cuánto es de cada uno, para comparar con la hoja de la PC, que es por profesional
		const porMedico = contar(lista, claveMedico), febMedico = contar(feb, claveMedico);
		const tablas = porMedico.size > 1 ? [{ titulo: 'Por profesional', cab: ['Profesional', 'Atenciones', 'Febriles'], filas: ordenar(porMedico).map(([k, n]) => [nombreMed(k), numero(n), numero(febMedico.get(k) || 0)]) }, tabla] : [tabla];
		let completo = null;
		return {
			resumen: [['Atenciones', lista.length], ['Febriles (38 °C a más)', feb.length], ['De 38 a menos de 39 °C', feb.length - a39], ['De 39 °C a más', a39], ['Proporción de febriles', pct(feb.length, lista.length)]],
			graficos: [
				{ titulo: 'Febriles por temperatura', tipo: 'torta', datos: [['38 a < 39 °C', feb.length - a39], ['39 °C a más', a39]] },
				sem.size > 1 ? { titulo: 'Febriles por semana epidemiológica', tipo: 'columnas', temporal: true, datos: semanas.map(x => x[1]) } : null,
				{ titulo: 'Diagnósticos en febriles', tipo: 'barras', datos: dx.slice(0, 8) },
			].filter(Boolean),
			tablas,
			completar: () => completo ??= (async () => {
				const fichas = new Map();
				for (const [i, r] of feb.entries()) {
					if (!fichas.has(r[1])) fichas.set(r[1], await api.leerPaciente(r[1]));
					const p = fichas.get(r[1]);
					if (p) tabla.filas[i] = fila(r, p, p.con.find(c => c.id === r[0]), i);
				}
			})(),
			// El mismo formato de «Resumen con gráficos» de HCE en la PC
			pdf: (rep, ctx) => febrilesPdf({ atenciones: lista.length, n38: feb.length - a39, n39: a39, dx: dx.slice(0, 6), semanas: semanas.map(x => x[1]), filas: tabla.filas, filtro: [...rep.filtro, rep.fuera].filter(Boolean) }, ctx),
		};
	},

	medicamentos(lista) {
		const m = ordenar(contar(lista, r => [...new Set(r[11] || [])]));
		const conReceta = lista.filter(r => (r[11] || []).length).length;
		const top = m.slice(0, 15);
		return {
			resumen: [['Atenciones', lista.length], ['Atenciones con receta', conReceta], ['Medicamentos e insumos distintos', m.length]],
			graficos: [{ titulo: '15 más recetados (atenciones que los incluyen)', tipo: 'barras', datos: top }],
			tablas: [{ titulo: 'Medicamentos e insumos más recetados', cab: ['N°', 'Medicamento / insumo', 'Atenciones', '% de recetas'], filas: top.map(([k, n], i) => [i + 1, k, numero(n), pct(n, conReceta)]), derecha: [2, 3] }],
		};
	},

	horas(lista) {
		const horas = Array.from({ length: 24 }, (_, i) => [`${dos(i)}:00`, 0]);
		let sinHora = 0;
		for (const r of lista) { const m = /^(\d{1,2}):/.exec(r[3] || ''); if (m) horas[+m[1]][1]++; else sinHora++; }
		const dias = DIAS.map(d => [d, 0]);
		for (const r of lista) { const [a, mm, d] = r[2].split('-').map(Number); dias[new Date(a, mm - 1, d).getDay()][1]++; }
		const pico = horas.slice().sort((a, b) => b[1] - a[1]).slice(0, 3).filter(x => x[1]);
		return {
			resumen: [['Atenciones', lista.length], ['Horas con más demanda', pico.map(x => `${x[0]} (${x[1]})`).join(', ') || '—'], ['Sin hora registrada', sinHora]],
			graficos: [{ titulo: 'Atenciones por hora de llegada', tipo: 'columnas', temporal: true, datos: horas.map(([k, n]) => [k.slice(0, 2), n]) }, { titulo: 'Atenciones por día de la semana', tipo: 'columnas', datos: [...dias.slice(1), dias[0]].map(([k, n]) => [k.slice(0, 3), n]) }],
			tablas: [{ titulo: 'Por hora', cab: ['Hora', 'Atenciones', '%'], filas: horas.filter(x => x[1]).map(([k, n]) => [k, numero(n), pct(n, lista.length)]), derecha: [1, 2] },
				{ titulo: 'Por día de la semana', cab: ['Día', 'Atenciones', '%'], filas: [...dias.slice(1), dias[0]].map(([k, n]) => [k, numero(n), pct(n, lista.length)]), derecha: [1, 2] }],
		};
	},

	retornos(lista, f) {
		// Para cada atención del período se busca la anterior del mismo paciente (aunque sea de antes del período)
		const porPac = new Map();
		for (const r of validas()) { if (!porPac.has(r[1])) porPac.set(r[1], []); porPac.get(r[1]).push(r); }
		for (const v of porPac.values()) v.sort((a, b) => minutos(a) - minutos(b));
		const ids = new Set(lista.map(r => r[0]));
		const ret = [];
		for (const v of porPac.values())
			for (let i = 1; i < v.length; i++) {
				const horas = (minutos(v[i]) - minutos(v[i - 1])) / 60;
				if (ids.has(v[i][0]) && horas <= 72) ret.push({ a: v[i - 1], b: v[i], horas });
			}
		ret.sort((x, y) => minutos(x.b) - minutos(y.b));
		const pacs = new Set(ret.map(x => x.b[1]));
		return {
			resumen: [['Atenciones del período', lista.length], ['Retornos antes de 72 h', ret.length], ['Pacientes que retornaron', pacs.size], ['Tasa de retorno', pct(ret.length, lista.length)]],
			graficos: [
				{ titulo: 'Retornos según horas transcurridas', tipo: 'barras', colores: true, datos: [['Menos de 24 h', ret.filter(x => x.horas < 24).length], ['24 a 48 h', ret.filter(x => x.horas >= 24 && x.horas < 48).length], ['48 a 72 h', ret.filter(x => x.horas >= 48).length]] },
				{ titulo: 'Diagnóstico de la primera atención', tipo: 'barras', datos: ordenar(contar(ret.map(x => x.a), r => r[8].map(d => d[0]))).slice(0, 8).map(([k, n]) => [`${k} ${descCie(k)}`, n]) },
			],
			tablas: [{ titulo: 'Retornos', cab: ['HC', 'Paciente', 'Primera atención', 'Diagnóstico', 'Retorno', 'Diagnóstico', 'Horas'],
				filas: ret.map(x => { const p = paciente(x.b); return [p?.hc ?? '', nombrePac(p), `${fechaCorta(x.a[2])} ${x.a[3]}`, x.a[8].map(d => d[0]).join(', '), `${fechaCorta(x.b[2])} ${x.b[3]}`, x.b[8].map(d => d[0]).join(', '), Math.round(x.horas)]; }), derecha: [6] }],
		};
	},

	produccion(lista, f) {
		const dias = new Set(lista.map(r => r[2]));
		const porDia = contar(lista, r => r[2]);
		const largo = Math.round((Date.parse(f.hasta) - Date.parse(f.desde)) / 864e5) + 1;
		let serie, tituloSerie;
		if (largo <= 62) {
			serie = [];
			for (let d = f.desde; d <= f.hasta; d = sumarDias(d, 1)) serie.push([d.slice(8, 10) + '/' + d.slice(5, 7), porDia.get(d) || 0]);
			tituloSerie = 'Atenciones por día';
		} else {
			const pm = contar(lista, r => r[2].slice(0, 7));
			serie = mesesEntre(f.desde, f.hasta).map(m => [nombreMes(m), pm.get(m) || 0]);
			tituloSerie = 'Atenciones por mes';
		}
		const mejor = ordenar(porDia)[0];
		const porTurno = [1, 2, 3, 0].map(t => [TURNO_CORTO[t], lista.filter(r => turnoDe(r[3]) === t).length]).filter(x => x[1]);
		const porTipo = ordenar(contar(lista, r => r[6] ?? 0)).map(([k, n]) => [TIPOS[k] || 'Sin indicar', n]);
		const porMed = ordenar(contar(lista, claveMedico)).map(([k, n]) => [nombreMed(k), n]);
		const tablaDias = [...porDia].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => {
			const filasDia = lista.filter(r => r[2] === d);
			return [fechaCorta(d), DIAS[new Date(d + 'T12:00').getDay()], numero(n), numero(new Set(filasDia.map(r => r[1])).size),
				[1, 2, 3].map(t => filasDia.filter(r => turnoDe(r[3]) === t).length).join(' / ')];
		});
		return {
			resumen: [['Atenciones', lista.length], ['Pacientes distintos', new Set(lista.map(r => r[1])).size], ['Días con atención', dias.size],
				['Promedio por día trabajado', dias.size ? Math.round(10 * lista.length / dias.size) / 10 : 0], ['Día con más atenciones', mejor ? `${fechaCorta(mejor[0])} (${mejor[1]})` : '—']],
			graficos: [
				{ titulo: tituloSerie, tipo: 'linea', temporal: true, datos: serie },
				{ titulo: 'Por turno', tipo: 'torta', datos: porTurno, colorDe: colorTurno },
				{ titulo: 'Por servicio', tipo: 'barras', datos: porTipo, colores: true, porcentaje: true },
				porMed.length > 1 ? { titulo: 'Por profesional', tipo: 'barras', datos: porMed, porcentaje: true } : null,
			].filter(Boolean),
			tablas: [{ titulo: 'Detalle por día', cab: ['Fecha', 'Día', 'Atenciones', 'Pacientes', 'Mañana / Tarde / Noche'], filas: tablaDias, derecha: [2, 3] }],
		};
	},

	demografia(lista) {
		const ETAPAS = [['< 1 año', 0, 0], ['1 a 4', 1, 4], ['5 a 11', 5, 11], ['12 a 17', 12, 17], ['18 a 29', 18, 29], ['30 a 59', 30, 59], ['60 a más', 60, 200]];
		const tabla = ETAPAS.map(e => [e[0], 0, 0, 0]);
		let sinDato = 0;
		for (const r of lista) {
			const p = paciente(r);
			const e = p?.nac ? edadPartes(p.nac, r[2]) : null;
			const i = e ? ETAPAS.findIndex(x => e.a >= x[1] && e.a <= x[2]) : -1;
			if (i < 0) { sinDato++; continue; }
			tabla[i][p.sx === 'M' ? 1 : p.sx === 'F' ? 2 : 3]++;
		}
		const tot = i => tabla.reduce((a, x) => a + x[i], 0);
		const etapaVida = [['Niño (0–11)', 0, 2], ['Adolescente (12–17)', 3, 3], ['Joven (18–29)', 4, 4], ['Adulto (30–59)', 5, 5], ['Adulto mayor (60+)', 6, 6]]
			.map(([t, a, b]) => [t, tabla.slice(a, b + 1).reduce((s, x) => s + x[1] + x[2] + x[3], 0)]);
		// Etapas de vida del MINSA, por sexo, para la pirámide
		const piramide = [['0-11 años', 0, 2], ['12-17 años', 3, 3], ['18-29 años', 4, 4], ['30-59 años', 5, 5], ['60 años a +', 6, 6]]
			.map(([t, a, b]) => [t, [tabla.slice(a, b + 1).reduce((s, x) => s + x[1], 0), tabla.slice(a, b + 1).reduce((s, x) => s + x[2], 0)]]);
		return {
			resumen: [['Atenciones', lista.length], ['Masculino', tot(1)], ['Femenino', tot(2)], ['Sin edad o sexo', sinDato + tot(3)]],
			graficos: [
				{ titulo: 'Pirámide por edad y sexo (etapas de vida MINSA)', tipo: 'piramide', tipos: ['piramide', 'grupos', 'grupos3d'],
					series: [{ nombre: 'Masculino', color: '#2460aa' }, { nombre: 'Femenino', color: '#ce3aba' }], datos: piramide },
				{ titulo: 'Atenciones por edad y sexo', tipo: 'grupos', series: [{ nombre: 'Masculino', color: '#1d4e89' }, { nombre: 'Femenino', color: '#c0504d' }], datos: tabla.map(x => [x[0], [x[1], x[2]]]) },
				{ titulo: 'Por etapa de vida', tipo: 'torta', datos: etapaVida },
				{ titulo: 'Por sexo', tipo: 'torta', datos: [['Masculino', tot(1)], ['Femenino', tot(2)]], colorDe: k => (k === 'Masculino' ? '#1d4e89' : '#c0504d') },
			],
			tablas: [{ titulo: 'Edad y sexo', cab: ['Edad (años)', 'Masculino', 'Femenino', 'Total', '%'],
				filas: tabla.map(x => [x[0], numero(x[1]), numero(x[2]), numero(x[1] + x[2] + x[3]), pct(x[1] + x[2] + x[3], lista.length)])
					.concat([['Total', numero(tot(1)), numero(tot(2)), numero(tot(1) + tot(2) + tot(3)), '']]), derecha: [1, 2, 3, 4] }],
			nota: 'Edad a la fecha de la atención. Etapas de vida según el MINSA.',
		};
	},

	capitulos(lista) {
		const m = ordenar(contar(lista, r => [...new Set(r[8].map(d => capituloCie(d[0])).filter(Boolean))]));
		const total = lista.length;
		return {
			resumen: [['Atenciones', total], ['Grupos distintos', m.length], ['Grupo principal', m[0] ? `${m[0][0]} (${pct(m[0][1], total)})` : '—']],
			graficos: [{ titulo: 'Atenciones por grupo de diagnóstico', tipo: 'barras', datos: m, porcentaje: true, colores: true, tipos: ['barras', 'torta', 'columnas', 'barras3d', 'columnas3d', 'torta3d'] }],
			tablas: [{ titulo: 'Grupos CIE-10', cab: ['Grupo', 'Atenciones', '% de atenciones'], filas: m.map(([k, n]) => [k, numero(n), pct(n, total)]), derecha: [1, 2] }],
			nota: 'Una atención cuenta una vez por grupo aunque tenga varios diagnósticos del mismo grupo.',
		};
	},

	financiador(lista) {
		const fin = ordenar(contar(lista, r => FINANCIADOR[r[9]] || 'Sin indicar'));
		const dist = ordenar(contar(lista, r => (paciente(r)?.dis || '').trim().toUpperCase() || 'Sin distrito'));
		const total = lista.length;
		return {
			resumen: [['Atenciones', total], ...fin.map(([k, n]) => [k, n]), ['Distritos distintos', dist.filter(x => x[0] !== 'Sin distrito').length]],
			graficos: [
				{ titulo: 'Atenciones por financiador', tipo: 'torta', datos: fin },
				{ titulo: 'Distritos de procedencia (10 primeros)', tipo: 'barras', datos: dist.slice(0, 10), porcentaje: true },
			],
			tablas: [{ titulo: 'Por financiador', cab: ['Financiador', 'Atenciones', '%'], filas: fin.map(([k, n]) => [k, numero(n), pct(n, total)]), derecha: [1, 2] },
				{ titulo: 'Por distrito', cab: ['Distrito', 'Atenciones', '%'], filas: dist.map(([k, n]) => [k, numero(n), pct(n, total)]), derecha: [1, 2] }],
		};
	},

	comparativo(lista, f) {
		const todas = filasSinFecha(f);
		const meses = mesesEntre(f.desde, f.hasta);
		const cuenta = contar(todas, r => r[2].slice(0, 7));
		const anterior = m => `${+m.slice(0, 4) - 1}${m.slice(4)}`;
		const datos = meses.map(m => [nombreMes(m), [cuenta.get(anterior(m)) || 0, cuenta.get(m) || 0]]);
		const actual = meses.reduce((a, m) => a + (cuenta.get(m) || 0), 0);
		const previo = meses.reduce((a, m) => a + (cuenta.get(anterior(m)) || 0), 0);
		const variacion = previo ? `${actual >= previo ? '+' : ''}${Math.round(1000 * (actual - previo) / previo) / 10} %` : '—';
		return {
			resumen: [['Atenciones del período', actual], ['Mismos meses del año anterior', previo], ['Variación', variacion]],
			graficos: [
				{ titulo: 'Atenciones por mes', tipo: 'linea', temporal: true, datos: meses.map(m => [nombreMes(m), cuenta.get(m) || 0]) },
				{ titulo: 'Frente al año anterior', tipo: 'grupos', series: [{ nombre: 'Año anterior', color: '#9fb3c8' }, { nombre: 'Período', color: '#1d4e89' }], datos },
			],
			tablas: [{ titulo: 'Por mes', cab: ['Mes', 'Año anterior', 'Período', 'Variación'], derecha: [1, 2, 3],
				filas: meses.map(m => { const a = cuenta.get(anterior(m)) || 0, b = cuenta.get(m) || 0; return [nombreMes(m), numero(a), numero(b), a ? `${b >= a ? '+' : ''}${Math.round(1000 * (b - a) / a) / 10} %` : '—']; }) }],
			nota: 'Con los datos que hay en este celular: si el archivo se exportó desde una fecha, el año anterior puede salir incompleto.',
		};
	},

	notificables(lista) {
		const casos = [];
		for (const r of lista)
			for (const d of r[8]) {
				const cie = (d[0] || '').replace('.', '').toUpperCase();
				let mejor = null, largo = 0;
				for (const ev of NOTIFICABLES) for (const c of ev.c) if (cie.startsWith(c) && c.length > largo) { mejor = ev; largo = c.length; }
				if (mejor) casos.push({ r, ev: mejor, cie: d[0] });
			}
		casos.sort((a, b) => `${a.r[2]} ${a.r[3]}`.localeCompare(`${b.r[2]} ${b.r[3]}`));
		const porEv = ordenar(contar(casos.map(x => x.ev.e), x => x));
		return {
			resumen: [['Atenciones', lista.length], ['Diagnósticos notificables', casos.length], ['Eventos distintos', porEv.length], ['De notificación inmediata', casos.filter(x => x.ev.p === 'inmediata').length]],
			graficos: [{ titulo: 'Casos por evento', tipo: 'barras', datos: porEv }],
			tablas: [{ titulo: 'Casos', cab: ['Fecha', 'Hora', 'HC', 'Paciente', 'Evento', 'CIE-10', 'Notificación', 'Profesional'],
				filas: casos.map(x => { const p = paciente(x.r); return [fechaCorta(x.r[2]), x.r[3], p?.hc ?? '', nombrePac(p), x.ev.e, x.cie, x.ev.p, api.nombreMedico({ u: x.r[4], uc: x.r[5] })]; }) }],
			nota: 'Según la Directiva Sanitaria 046-MINSA/DGE (catálogo de HCE). Verifique en HCE si cada caso ya fue notificado.',
		};
	},
};

// ---------- Pantalla ----------

function mostrar(salida, rep) {
	salida.reporte = rep;
	poner(salida,
		h('p', { class: 'nota' }, rep.filtro.join(' · ')),
		rep.resumen ? h('div', { class: 'cifras' }, rep.resumen.map(([t, n]) => h('div', null, h('b', null, typeof n === 'number' ? numero(n) : n), h('small', null, t)))) : null,
		rep.lista ? rep.lista.map(({ r, p }, i) => h('div', { class: 'tarjeta his', onclick: () => p && api.pantallaPaciente(p.id) },
			h('b', null, `${i + 1}. ${r[3] || '--:--'} · ${p ? nombrePac(p) : 'Paciente no encontrado'}`),
			h('small', null, [p ? `HC ${p.hc}` : '', p?.doc, p?.sx, TIPOS[r[6]], FINANCIADOR[r[9]]].filter(Boolean).join(' · ')),
			h('span', { class: 'dx' }, r[8].map(d => `${d[0]} ${descCie(d[0])}${d[1] ? ' (' + d[1] + ')' : ''}`).join(' · ') || 'Sin diagnóstico'))) : null,
		rep.graficos.map(g => tarjetaGrafico(g, rep)),
		rep.ocultarTablas ? null : rep.tablas.filter(t => !t.ancha || !rep.lista).map(t => tablaHtml(t)),
		rep.nota ? h('p', { class: 'nota' }, rep.nota) : null);
	if (!rep.graficos.some(g => tiene(g)) && !rep.tablas.some(t => t.filas.length))
		poner(salida, h('p', { class: 'nota' }, 'No hay datos para estos filtros.'));
}

function tiposDe(g) {
	if (g.mapa) return ['mapa'];
	if (g.tipos) return g.tipos;
	if (g.series) return ['grupos', 'apiladas', 'grupos3d', 'apiladas3d'];
	if (g.temporal) return ['linea', 'columnas', 'barras', 'columnas3d'];
	return ['barras', 'columnas', 'torta', 'barras3d', 'columnas3d', 'torta3d'];
}

function tarjetaGrafico(g, rep) {
	if (!tiene(g)) return null;
	const clave = `${rep.id}|${g.titulo}`;
	const tipos = tiposDe(g);
	if (_tipoGrafico[clave] && tipos.includes(_tipoGrafico[clave])) g.tipo = _tipoGrafico[clave];
	if (!tipos.includes(g.tipo)) g.tipo = tipos[0];
	const lienzo = h('div', { class: 'lienzo' });
	const pintar = () => { vaciar(lienzo).append(dibujar({ ...g, titulo: '' }, innerWidth < 700 ? 440 : 640, 2.5)); };
	const selector = h('div', { class: 'tipos-grafico' });
	const botones = () => poner(vaciar(selector), tipos.length > 1 ? tipos.map(t => h('button', {
		class: 'chip mini' + (t === g.tipo ? ' activo' : ''),
		onclick: () => { g.tipo = t; _tipoGrafico[clave] = t; botones(); pintar(); },
	}, NOMBRE_TIPO[t])) : null);
	botones();
	pintar();
	return h('div', { class: 'tarjeta grafico' },
		h('div', { class: 'grafico-cabecera' }, h('h3', null, g.titulo), selector),
		lienzo,
		h('div', { class: 'acciones-grafico' },
			h('button', { class: 'chip', onclick: () => compartirImagen(g, rep) }, 'Compartir imagen del gráfico'),
			puedeVideo(g) ? h('button', { class: 'chip video', onclick: () => crearVideo(g, rep) }, 'Crear video 360°') : null));
}

function tablaHtml(t) {
	if (!t.filas.length) return null;
	const der = new Set(t.derecha || []);
	return h('div', { class: 'tarjeta tabla' }, h('h3', null, t.titulo), h('div', { class: 'desplazable' },
		h('table', null, h('thead', null, h('tr', null, t.cab.map((c, i) => h('th', { class: der.has(i) ? 'der' : null }, c)))),
			h('tbody', null, t.filas.map(f => h('tr', null, f.map((v, i) => h('td', { class: der.has(i) ? 'der' : null }, String(v ?? '')))))))));
}

// ---------- Compartir, PDF e impresión ----------

// HIS en el formato oficial (el mismo de la impresión de HCE en la PC)
async function hisOficial(rep, f, paraImprimir) {
	if (!rep.lista.length) return alert('No hay atenciones para ese día y turno.');
	const atenciones = [];
	const cache = new Map();
	for (const { r } of rep.lista) {
		let p = cache.get(r[1]);
		if (!p) { p = await api.leerPaciente(r[1]); cache.set(r[1], p); }
		const c = p?.con.find(x => x.id === r[0]);
		if (p && c) atenciones.push({ p, c });
	}
	atenciones.sort((a, b) => `${a.c.f} ${a.c.h || ''}`.localeCompare(`${b.c.f} ${b.c.h || ''}`) || a.c.id - b.c.id);
	const medicoU = api.S.usuarios.find(u => 'i' + u.id === f.medicoDia);
	const doc = await hisOficialPdf(atenciones, medicoU?.sello || null);
	await api.registrar(paraImprimir ? 'HIS oficial (impreso)' : 'HIS oficial', rep.filtro.join(' · '), []);
	api.entregarArchivo(doc.output('blob'), nombreArchivo('HIS', f.dia, medicoU ? api.nombreUsuario(medicoU) : '', 'pdf'),
		paraImprimir ? 'HIS listo: ábralo y elija Imprimir' : 'HIS en formato oficial');
}

// Video del gráfico girando una vuelta lenta en 3D (10 s) (más de presentación que de estadística)
async function crearVideo(g, rep) {
	const vista = h('div', { class: 'video-vista' });
	const estado = h('p', { class: 'nota' }, 'Preparando…');
	const hoja = h('div', { class: 'hoja' }, h('div', { class: 'panel' }, h('h3', null, 'Video del gráfico'), vista, estado,
		h('p', { class: 'nota' }, 'Mantenga esta pantalla abierta mientras se graba (10 segundos).')));
	document.body.append(hoja);
	try {
		const { blob, extension } = await grabarVideo(g, rep.filtro[0], vista, p => { estado.textContent = `Grabando… ${Math.round(p * 100)} %`; });
		hoja.remove();
		await api.registrar('Video de gráfico', `${rep.titulo}: ${g.titulo} · ${rep.filtro.join(' · ')}`, []);
		api.entregarArchivo(blob, nombreArchivo(rep.titulo, g.titulo, extension), 'Video del gráfico');
	} catch (e) {
		estado.textContent = 'Este celular no pudo grabar el video: ' + (e.message || e);
		hoja.querySelector('.panel').append(h('button', { class: 'enlace', onclick: () => hoja.remove() }, 'Cerrar'));
	}
}

async function compartirImagen(g, rep) {
	const lienzo = dibujar({ ...g, titulo: `${g.titulo} · ${rep.filtro[0]}` }, 900, 2);
	const blob = await aBlob(lienzo);
	await api.registrar('Gráfico', `${rep.titulo}: ${g.titulo} · ${rep.filtro.join(' · ')}`, []);
	api.entregarArchivo(blob, nombreArchivo(rep.titulo, g.titulo, 'png'), 'Imagen del gráfico');
}

async function compartirPdf(rep) {
	await rep.completar?.();
	const doc = rep.pdf ? rep.pdf(rep, api.contexto()) : reportePdf(rep, api.contexto());
	await api.registrar(rep.titulo, rep.filtro.join(' · '), []);
	api.entregarArchivo(doc.output('blob'), nombreArchivo(rep.titulo, rep.filtro[0], 'pdf'), `${rep.titulo} en PDF`);
}

// Excel: CSV con separador «;» que Excel abre directo (con tildes gracias al BOM).
async function compartirExcel(rep) {
	await rep.completar?.();
	const celda = v => { let t = String(v ?? '').replace(/\n/g, ' / '); if (/^\d{1,3}(,\d{3})+$/.test(t)) t = t.replace(/,/g, ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
	const lineas = ['sep=;', celda(rep.titulo), ...rep.filtro.map(celda), ''];
	if (rep.resumen) { for (const [t, n] of rep.resumen) lineas.push([t, n].map(celda).join(';')); lineas.push(''); }
	for (const t of rep.tablas.filter(t => t.filas.length)) {
		lineas.push(celda(t.titulo), t.cab.map(celda).join(';'), ...t.filas.map(f => f.map(celda).join(';')), '');
	}
	for (const g of rep.graficos.filter(g => tiene(g) && !g.mapa && !rep.ocultarTablas)) {
		lineas.push(celda(`Gráfico: ${g.titulo}`));
		if (g.series) lineas.push(['', ...g.series.map(s => s.nombre)].map(celda).join(';'), ...g.datos.map(d => [d[0], ...d[1]].map(celda).join(';')));
		else lineas.push(...g.datos.map(d => [d[0], d[1]].map(celda).join(';')));
		lineas.push('');
	}
	const blob = new Blob(['﻿' + lineas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
	await api.registrar(`${rep.titulo} (Excel)`, rep.filtro.join(' · '), []);
	api.entregarArchivo(blob, nombreArchivo(rep.titulo, rep.filtro[0], 'csv'), `${rep.titulo} para Excel`);
}

// Resumen en texto para pegar en WhatsApp o un correo.
async function compartirTexto(rep) {
	const l = [`*${rep.titulo}*`, ...rep.filtro, ''];
	if (rep.resumen) for (const [t, n] of rep.resumen) l.push(`• ${t}: ${typeof n === 'number' ? numero(n) : n}`);
	const t = rep.tablas.find(x => x.filas.length && x.texto) || rep.tablas.find(x => x.filas.length && !x.ancha);
	if (t) {
		l.push('', `*${t.titulo}*`);
		for (const f of (t.texto || t.filas).slice(0, 12)) l.push(f.map(v => String(v ?? '').replace(/\n/g, ' ')).filter(Boolean).join(' · '));
		if (t.filas.length > 12) l.push(`… y ${t.filas.length - 12} más (ver PDF).`);
	}
	l.push('', `HCE Móvil · datos al ${fechaHora(api.contexto().datosAl)}`);
	const texto = l.join('\n');
	await api.registrar(`${rep.titulo} (texto)`, rep.filtro.join(' · '), []);
	try {
		if (navigator.share) return await navigator.share({ title: rep.titulo, text: texto });
	} catch (e) { if (e.name === 'AbortError') return; }
	try { await navigator.clipboard.writeText(texto); alert('Resumen copiado. Péguelo en WhatsApp o en un correo.'); }
	catch { api.entregarArchivo(new Blob([texto], { type: 'text/plain;charset=utf-8' }), nombreArchivo(rep.titulo, rep.filtro[0], 'txt'), rep.titulo); }
}

function nombreArchivo(...partes) {
	const ext = partes.pop();
	return partes.join('_').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ]+/g, '_').slice(0, 80) + '.' + ext;
}

async function imprimir(rep) {
	await rep.completar?.();
	await api.registrar(`${rep.titulo} (impreso)`, rep.filtro.join(' · '), []);
	const ctx = api.contexto();
	if (rep.pdf) return api.entregarArchivo(rep.pdf(rep, ctx).output('blob'), nombreArchivo(rep.titulo, rep.filtro[0], 'pdf'), `${rep.titulo} listo: ábralo y elija Imprimir`);
	const zona = document.getElementById('impresion') || document.body.appendChild(h('div', { id: 'impresion' }));
	vaciar(zona);
	poner(zona,
		h('div', { class: 'imp-cab' }, h('b', null, ctx.establecimiento || ''), h('h1', null, rep.titulo.toUpperCase()), rep.filtro.map(x => h('p', null, x))),
		rep.resumen ? h('table', { class: 'imp-resumen' }, h('tbody', null, rep.resumen.map(([t, n]) => h('tr', null, h('td', null, t), h('td', { class: 'der' }, typeof n === 'number' ? numero(n) : n))))) : null,
		rep.graficos.filter(g => tiene(g)).map(g => h('img', { class: 'imp-grafico', src: dibujar(g, 760, 2).toDataURL('image/png'), alt: g.titulo })),
		rep.tablas.filter(t => t.filas.length).map(t => tablaHtml(t)),
		rep.nota ? h('p', { class: 'imp-nota' }, rep.nota) : null,
		h('p', { class: 'imp-nota' }, `HCE Móvil · impreso por ${ctx.usuario} · datos al ${fechaHora(ctx.datosAl)}`));
	document.body.classList.toggle('apaisado', !!rep.apaisado);
	document.body.classList.add('imprimiendo');
	const fin = () => { document.body.classList.remove('imprimiendo', 'apaisado'); removeEventListener('afterprint', fin); };
	addEventListener('afterprint', fin);
	setTimeout(() => window.print(), 100);
}

export function reportePdf(rep, ctx) {
	const { jsPDF } = window.jspdf;
	const doc = new jsPDF({ orientation: rep.apaisado ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
	const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
	const AZUL = [29, 78, 137];
	doc.setFillColor(...AZUL); doc.rect(0, 0, W, 3, 'F');
	doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(ctx.establecimiento || '', 10, 10);
	doc.setFontSize(14); doc.text(rep.titulo.toUpperCase(), W / 2, 18, { align: 'center' });
	doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
	let y = 18;
	for (const l of rep.filtro) { y += 5.5; doc.text(l, W / 2, y, { align: 'center' }); }
	y += 6;
	const salto = n => { if (y + n > H - 14) { doc.addPage(); y = 14; } };
	if (rep.resumen) {
		doc.autoTable({ startY: y, theme: 'plain', margin: { left: 10, right: 10, bottom: 14 }, styles: { fontSize: 9, cellPadding: 1 },
			body: rep.resumen.map(([t, n]) => [t, typeof n === 'number' ? numero(n) : n]), columnStyles: { 0: { fontStyle: 'bold', cellWidth: 90 } } });
		y = doc.lastAutoTable.finalY + 4;
	}
	const anchoGraf = rep.apaisado ? 160 : W - 20;
	for (const g of rep.graficos.filter(g => tiene(g))) {
		const c = dibujar(g, 760, 2.5);
		const alto = anchoGraf * c.height / c.width;
		salto(alto + 2);
		doc.addImage(c.toDataURL('image/png'), 'PNG', 10, y, anchoGraf, alto);
		y += alto + 4;
	}
	for (const t of rep.tablas.filter(t => t.filas.length)) {
		salto(20);
		doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...AZUL); doc.text(t.titulo, 10, y); doc.setTextColor(0);
		const cs = {};
		for (const i of t.derecha || []) cs[i] = { halign: 'right' };
		for (const [i, w] of Object.entries(t.anchos || {})) cs[i] = { ...(cs[i] || {}), cellWidth: w };
		doc.autoTable({ startY: y + 2, theme: 'grid', margin: { left: 8, right: 8, bottom: 14 }, styles: { fontSize: rep.apaisado ? 7.5 : 8.5, cellPadding: 1.1, overflow: 'linebreak', valign: 'top' },
			headStyles: { fillColor: AZUL, fontSize: rep.apaisado ? 7.5 : 8.5 }, head: [t.cab], body: t.filas.map(f => f.map(v => String(v ?? ''))), columnStyles: cs });
		y = doc.lastAutoTable.finalY + 5;
	}
	if (rep.nota) { salto(10); doc.setFontSize(8); doc.setTextColor(90); doc.text(doc.splitTextToSize(rep.nota, W - 20), 10, y); doc.setTextColor(0); }
	const n = doc.getNumberOfPages();
	for (let i = 1; i <= n; i++) {
		doc.setPage(i); doc.setFontSize(7); doc.setTextColor(110);
		doc.text(`HCE Móvil · generado por ${ctx.usuario} el ${fechaCorta(ctx.ahora)} ${ctx.ahora.slice(11, 16)} · datos al ${fechaHora(ctx.datosAl)}`, 10, H - 6);
		doc.text(`Página ${i} de ${n}`, W - 10, H - 6, { align: 'right' });
		doc.setTextColor(0);
	}
	return doc;
}

// ---------- Profesionales ----------

// Un mismo profesional en una sola clave: por id o, en atenciones sin id, por su código (sin ceros a la izquierda)
export function claveMedico(r) {
	if (r[4] != null) return 'i' + r[4];
	const n = String(r[5] ?? '').trim().replace(/^0+/, '');
	const u = n && api.S.usuarios.find(x => String(x.codigo ?? '').trim().replace(/^0+/, '') === n);
	return u ? 'i' + u.id : 'c' + n;
}
function claveUsuario() { return 'i' + api.S.usuario.id; }

function medicosEnDatos() {
	const vistos = new Map();
	for (const r of api.S.est) {
		const k = claveMedico(r);
		if (!vistos.has(k)) vistos.set(k, { clave: k, nombre: api.nombreMedico({ u: r[4], uc: r[5] }) });
	}
	return [...vistos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function selectorMedico(permitirOtros, valor, conTodos) {
	const lista = medicosEnDatos();
	if (!lista.some(m => m.clave === claveUsuario())) lista.unshift({ clave: claveUsuario(), nombre: api.nombreUsuario(api.S.usuario) });
	const opciones = permitirOtros ? lista : lista.filter(m => m.clave === claveUsuario());
	const sel = h('select', null, permitirOtros && conTodos ? h('option', { value: '' }, 'Todos los profesionales') : null, opciones.map(m => h('option', { value: m.clave }, m.nombre)));
	sel.value = valor != null && [...sel.options].some(o => o.value === valor) ? valor : (permitirOtros && conTodos ? '' : claveUsuario());
	return sel;
}

export function reiniciar() { _actual = null; _filtro.medico = _filtro.medicoDia = _filtro.medicoFebriles = _filtro.dia = null; }
