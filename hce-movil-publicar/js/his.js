// HIS en el formato oficial, igual al que imprime HCE en la PC (DocumentoConsultas.cs con his.json, cab.png y det.png).
// Las posiciones están en las unidades del diseño original (1/10 000 de pulgada); 1 unidad = 0,00254 mm.

const U = 0.00254;
const FIN = { 1: 'Usuario', 2: 'SIS', 3: 'Exonerado' };
const DESTINO = { 1: 'Domicilio', 2: 'Referido', 3: 'Fuga', 4: 'Defunción' };
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
const ALTO_CABECERA = 10625, INICIO_DETALLE = 12708.333, ALTO_DETALLE = 6250, ALTO_PAGINA = 291 / U;

// Objetos del diseño his.json: [tipo, x, y, ancho, alto, campo, fuente, tamaño, negrita]. tipo 5 = rótulo fijo, 8 = campo.
const CABECERA = [
	['img', 0, 0, 80312.5, 10625, 'cab'],
	['firma', 53541.667, 0, 21666.667, 10729.167],
	[8, 14687.5, 3541.667, 11041.667, 1562.5, 'turno', 'narrow', 10, 1],
	[8, 14583.333, 1458.333, 13333.333, 1875, 'turno', 'courier', 10, 0],
	[8, 1770.833, 7083.333, 5104.167, 1562.5, 'anio', 'narrow', 10, 1],
	[8, 7291.667, 7083.333, 10729.167, 1562.5, 'mes', 'narrow', 10, 1],
];
const FILA = [
	['img', 1250, 12604.167, 80729.167, 4895.833, 'det'],
	[8, 4270.833, 15625, 9062.5, 1562.5, 'hc', 'black', 10, 1],
	[8, 4375, 13750, 9062.5, 1562.5, 'dni', 'narrow', 10, 1],
	[8, 37916.667, 13333.333, 3958.333, 1562.5, 'peso', 'narrow', 7, 0],
	[8, 37916.667, 14791.667, 3958.333, 1562.5, 'talla', 'narrow', 7, 0],
	[5, 44062.5, 14895.833, 833.333, 1666.667, 'X', 'courier', 10, 1],
	[5, 41979.167, 14895.833, 833.333, 1666.667, 'X', 'courier', 10, 1],
	[8, 14791.667, 12500, 19166.667, 1562.5, 'nombre', 'narrow', 6, 0],
	[8, 69062.5, 12395.833, 9479.167, 1562.5, 'nac', 'narrow', 6, 0],
	[8, 25104.167, 14687.5, 2395.833, 1562.5, 'edad', 'black', 8, 1],
	[8, 27812.5, 13333.333, 1666.667, 1562.5, 'edadA', 'black', 8, 1],
	[8, 27812.5, 14687.5, 1666.667, 1562.5, 'edadM', 'black', 8, 1],
	[8, 27812.5, 15937.5, 1666.667, 1562.5, 'edadD', 'black', 8, 1],
	[8, 29583.333, 13645.833, 1666.667, 1562.5, 'sexoM', 'black', 8, 1],
	[8, 29583.333, 15625, 1666.667, 1562.5, 'sexoF', 'black', 8, 1],
	[8, 1666.667, 14895.833, 2291.667, 1562.5, 'dia', 'courier', 10, 0],
	[8, 77400, 12500, 4300, 1354.167, 'destino', 'narrow', 7, 0],
	[8, 16875, 14062.5, 7708.333, 1354.167, 'financiador', 'narrow', 10, 0],
];
// Por cada una de las tres filas de diagnóstico: y del texto, de la CIE, de P/D/R y de LAB
const FILAS_DX = [
	{ dx: 13541.667, cie: 13750, p: 13541.667, d: 13437.5, r: 13437.5, lab: 13750 },
	{ dx: 14895.833, cie: 14895.833, p: 15000, d: 14895.833, r: 14895.833, lab: 14895.833 },
	{ dx: 16145.833, cie: 16250, p: 16458.333, d: 16354.167, r: 16354.167, lab: 16250 },
];
for (let i = 0; i < 3; i++) {
	const f = FILAS_DX[i], n = i + 1;
	FILA.push([8, 45520.833, f.dx, 19400, 1354.167, `dx${n}`, 'narrow', 8, 0, true],
		[8, 76500, f.cie, 5100, 1354.167, `cie${n}`, 'narrow', 7, 0, true],
		[8, 65230, f.p, 1666.667, 1354.167, `p${n}`, 'courier', 10, 0, true],
		[8, 66970, f.d, 1666.667, 1354.167, `d${n}`, 'courier', 10, 0, true],
		[8, 68610, f.r, 1666.667, 1354.167, `r${n}`, 'courier', 10, 0, true],
		[8, 70330, f.lab, 1850, 1354.167, `lab${n}_1`, 'narrow', 7, 0, true],
		[8, 72380, f.lab, 1850, 1354.167, `lab${n}_2`, 'narrow', 7, 0, true],
		[8, 74430, f.lab, 1850, 1354.167, `lab${n}_3`, 'narrow', 7, 0, true]);
}

const esPrioridad = c => ['99285.01', '99284.01', '99285', '99284', '99283', '99282', '99281'].includes((c || '').trim());
// Como EmergenciaHis.ParaImprimir: diagnósticos y procedimientos, y la prioridad al final (una sola)
const paraImprimir = dx => [...dx.filter(d => !esPrioridad(d[0])), ...dx.filter(d => esPrioridad(d[0])).slice(0, 1)];

export function turnoHis(hora) {
	const m = /^(\d{1,2}):(\d{2})/.exec(hora || '');
	if (!m) return 0;
	const h = +m[1];
	return h <= 12 ? 1 : h <= 18 ? 2 : 3;
}
const NOMBRE_TURNO = ['SIN HORA', 'TURNO MAÑANA', 'TURNO TARDE', 'TURNO NOCHE'];

function fecha(f) { if (!f) return ''; const [a, m, d] = f.slice(0, 10).split('-'); return `${d}/${m}/${a}`; }
function numero(v) { return v == null || v === '' ? '' : String(Math.round(Number(v) * 10) / 10); }

// EdaHis de HCE: años si tiene 12 meses o más, si no meses, si no días
function edadHis(nac, at) {
	if (!nac || !at || nac > at) return null;
	const [a1, m1, d1] = nac.split('-').map(Number), [a2, m2, d2] = at.split('-').map(Number);
	const meses = Math.max(0, (a2 - a1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0));
	if (meses >= 12) return [Math.floor(meses / 12), 'A'];
	if (meses > 0) return [meses, 'M'];
	return [Math.round((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 864e5), 'D'];
}

function datos(p, c, bloque) {
	const e = edadHis(p.nac, c.f);
	const d = {
		turno: NOMBRE_TURNO[turnoHis(c.h)], anio: c.f.slice(0, 4), mes: MESES[+c.f.slice(5, 7) - 1], dia: String(+c.f.slice(8, 10)),
		hc: p.hc || '', dni: p.doc || '', nombre: `${p.ap} ${p.no}`.trim(), nac: fecha(p.nac),
		peso: numero(c.v?.peso), talla: numero(c.v?.talla),
		edad: e ? String(e[0]) : '', edadA: e?.[1] === 'A' ? 'X' : '', edadM: e?.[1] === 'M' ? 'X' : '', edadD: e?.[1] === 'D' ? 'X' : '',
		sexoM: p.sx === 'M' ? 'X' : '', sexoF: p.sx === 'F' ? 'X' : '',
		financiador: FIN[c.fin] || '', destino: DESTINO[c.dest] || '', X: 'X',
	};
	const dx = paraImprimir(c.dx || []);
	for (let i = 1; i <= 3; i++) {
		const x = dx[bloque * 3 + i - 1];
		d[`dx${i}`] = x ? (x[1] || '').slice(0, 30) : '';
		d[`cie${i}`] = x ? x[0] || '' : '';
		const t = x?.[2] || '';
		d[`p${i}`] = t === 'P' ? 'X' : ''; d[`d${i}`] = t === 'D' ? 'X' : ''; d[`r${i}`] = t === 'R' ? 'X' : '';
		for (let k = 1; k <= 3; k++) d[`lab${i}_${k}`] = x?.[2 + k] || '';
	}
	return d;
}

const bloquesDe = c => Math.max(1, Math.ceil(paraImprimir(c.dx || []).length / 3));

// Imágenes del formato, una sola vez
let _imagenes = null;
async function imagenes() {
	if (_imagenes) return _imagenes;
	const leer = async n => {
		const b = await (await fetch(`formatos/his_${n}.png`)).blob();
		return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
	};
	_imagenes = { cab: await leer('cab'), det: await leer('det') };
	return _imagenes;
}

// atenciones: [{ p: paciente completo, c: consulta }], ya filtradas y en orden. sello: dataURL o null.
export async function hisOficialPdf(atenciones, sello) {
	const img = await imagenes();
	const { jsPDF } = window.jspdf;
	const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
	// Transformaciones de la PC: margen 3 mm; el HIS se corre 5 mm y se angosta al 94,5 %
	const X0 = 3, Y0 = 3, ESC = 0.945;
	const px = x => X0 + 5 + x * U * ESC, py = y => Y0 + y * U, pw = w => w * U * ESC;

	const texto = (o, valor, despl) => {
		const [, x, y, w, h, , fuente, tam, neg] = o;
		if (!valor) return;
		const familia = fuente === 'courier' ? 'courier' : 'helvetica';
		const negrita = neg || fuente === 'black';
		doc.setFont(familia, negrita ? 'bold' : 'normal');
		// Arial Narrow es un 18 % más angosta que Arial
		const angosta = fuente === 'narrow' ? 0.82 : 1;
		let t = tam;
		doc.setFontSize(t);
		const ancho = doc.getTextWidth(valor) * angosta * ESC;
		const disponible = pw(w);
		if (ancho > disponible) t = tam * Math.max(0.55, disponible / ancho);
		doc.setFontSize(t);
		doc.text(valor, px(x) + 0.15, py(y + despl) + 0.25, { baseline: 'top', horizontalScale: angosta * ESC });
	};
	const dibujar = (o, d, despl) => {
		if (o[0] === 'img') return doc.addImage(img[o[5]], 'PNG', px(o[1]), py(o[2] + despl), pw(o[3]), o[4] * U, o[5], 'FAST');
		if (o[0] === 'firma') {
			if (sello) try { doc.addImage(sello, px(o[1]), py(o[2]), pw(o[3]), o[4] * U, 'sello', 'FAST'); } catch { /* sello no válido */ }
			return;
		}
		texto(o, o[0] === 5 ? o[5] : d[o[5]], despl);
	};
	const numeroFila = (n, y, cabecera) => {
		doc.setFont('helvetica', 'bold');
		doc.setFontSize(cabecera ? 6 : String(n).length > 3 ? 5.5 : 6.5);
		doc.text(String(n), X0 + 6, Y0 + y + 2.1, { align: 'right', baseline: 'middle', horizontalScale: 1 });
	};

	// Numeración por día y turno, como en la PC
	const grupo = a => `${a.c.f}|${turnoHis(a.c.h)}`;
	const totales = new Map(), numeros = [];
	for (const a of atenciones) { const g = grupo(a); const n = (totales.get(g) || 0) + 1; totales.set(g, n); numeros.push(n); }

	let pos = 0, primera = true;
	while (pos < atenciones.length) {
		if (!primera) doc.addPage();
		primera = false;
		const g = grupo(atenciones[pos]);
		const cab = datos(atenciones[pos].p, atenciones[pos].c, 0);
		for (const o of CABECERA) dibujar(o, cab, 0);
		numeroFila('N°', ALTO_CABECERA * U - 5, true);
		let y = ALTO_CABECERA, impresos = 0;
		while (pos < atenciones.length) {
			const a = atenciones[pos], bloques = bloquesDe(a.c);
			if (impresos > 0 && y + ALTO_DETALLE * bloques > ALTO_PAGINA) break;
			if (impresos > 0 && grupo(a) !== g) break;
			const d = datos(a.p, a.c, 0);
			for (const o of FILA) dibujar(o, d, y - INICIO_DETALLE);
			numeroFila(numeros[pos], (y + ALTO_DETALLE / 2) * U - 2, false);
			for (let b = 1; b < bloques; b++) {
				// Franja de continuación: solo diagnósticos; los datos del paciente se anulan con una diagonal
				y += ALTO_DETALLE;
				const sig = datos(a.p, a.c, b), despl = y - INICIO_DETALLE;
				for (const o of FILA) if (o[0] === 'img' || o[9]) dibujar(o, sig, despl);
				doc.setLineWidth(0.25);
				doc.line(px(1400), py(17400 + despl), px(45300), py(13800 + despl));
			}
			y += ALTO_DETALLE; pos++; impresos++;
		}
		doc.setFont('helvetica', 'bold'); doc.setFontSize(7);
		doc.text(`Registros del turno: ${totales.get(g)}`, X0 + 6, Y0 + 285, { baseline: 'top', horizontalScale: 1 });
	}
	return doc;
}

