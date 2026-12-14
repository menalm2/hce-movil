// Monitoreo de febriles en PDF: el mismo formato compacto de HCE en la PC (DocumentoFebriles.cs).
// A4 horizontal: totales, dona por temperatura y diagnósticos arriba; debajo, la lista con las columnas de la tabla de monitoreo.
import { edadPartes, fechaCorta, fechaHora } from './util.js';

const AZUL = [27, 75, 135], VERDE = [42, 157, 143], PISTA = [234, 239, 244], LINEA = [160, 166, 173], GRIS = [90, 98, 107];
const X0 = 8, ANCHO = 281, FONDO = 200, MIN_FILA = 3.9;
export const COLUMNAS = [['N°', 6], ['Fecha y hora', 21], ['Nº Hist.', 12], ['Nro. DNI', 14], ['Apellidos y Nombre', 51], ['Edad', 12], ['Dirección', 57], ['T°', 7], ['Tratamiento', 69], ['Diagnóstico', 32]];

// Solo años; en menores de un año, meses (o días en el primer mes)
export function edadBreve(nac, f) {
	const e = edadPartes(nac, f);
	if (!e) return '';
	const P = (n, u, v) => `${n} ${n === 1 ? u : v}`;
	return e.a > 0 ? P(e.a, 'año', 'años') : e.m > 0 ? P(e.m, 'mes', 'meses') : P(e.d, 'día', 'días');
}

// Archivos exportados antes de que HCE mandara el tipo de cada producto: los insumos se reconocen por el nombre
const INSUMO = /^(JERINGA|AGUJA|EQUIPO|CAT[EÉ]TER|GUANTE|LLAVE|ESPARADRAPO|GASA|VENDA|ALGOD[OÓ]N|SONDA|MASCARILLA|C[AÁ]NULA|BOLSA|SUTURA|BAJALENGUA|LANCETA|TIRA REACTIVA)/i;
const unicos = l => [...new Map(l.filter(Boolean).map(x => [x.toUpperCase(), x])).values()];
const nombreMedicamento = n => n.split(/\s+-(?:\s|$)/)[0].replace(/\s*\([^)]*\)/g, '').trim();

// Solo los nombres de los medicamentos, sin insumos ni detalle; sin receta, lo escrito en el tratamiento
export function tratamientoBreve(c) {
	const items = c?.rec?.items || [];
	if (items.length) return unicos(items.filter(i => i[7] === 'M' || i[7] !== 'I' && !INSUMO.test((i[0] || '').trim())).map(i => nombreMedicamento((i[0] || '').trim()))).join(', ');
	const lineas = String(c?.tx || '').replace(/\[(INICIO|FIN) APOYO CLINICO\]/gi, '').split(/\r?\n/).map(l => l.trim());
	return unicos(lineas.map(l => {
		const m = /^(?:\d+\s+)?(\S.*?)\s+-(?:\s|$)/.exec(l);
		const nombre = m && l.split('-').length > 2 ? nombreMedicamento(m[1]) : l;
		return INSUMO.test(l.replace(/^\d+\s+/, '')) ? '' : nombre;
	})).join(', ');
}

export const direccion = p => [p?.dom, p?.dis, p?.loc].map(x => (x || '').trim()).filter(Boolean).join(' ');

function dona(n38, n39) {
	const c = document.createElement('canvas'); c.width = c.height = 500;
	const g = c.getContext('2d'), n = n38 + n39, color = x => `rgb(${x.join(',')})`;
	let a = -Math.PI / 2;
	for (const [k, col] of [[n38, AZUL], [n39, VERDE]]) {
		if (!k) continue;
		const b = a + 2 * Math.PI * k / n;
		g.beginPath(); g.moveTo(250, 250); g.arc(250, 250, 248, a, b); g.closePath(); g.fillStyle = color(col); g.fill();
		if (n38 && n39) { g.strokeStyle = '#fff'; g.lineWidth = 10; g.stroke(); }
		a = b;
	}
	g.beginPath(); g.arc(250, 250, 143, 0, 2 * Math.PI); g.fillStyle = '#fff'; g.fill();
	return c.toDataURL('image/png');
}

// d: { atenciones, n38, n39, dx: [[código y nombre, casos]], semanas: [[rótulo, casos]], filas: [[…10 columnas]], filtro: [líneas] }
export function febrilesPdf(d, ctx) {
	const { jsPDF } = window.jspdf;
	const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
	const letra = (t, negrita = false, color = [0, 0, 0]) => { doc.setFont('helvetica', negrita ? 'bold' : 'normal'); doc.setFontSize(t); doc.setTextColor(...color); };
	// Texto en una sola línea: lo que no cabe termina en «…»
	const corta = (t, ancho) => { t = String(t ?? ''); if (doc.getTextWidth(t) <= ancho) return t; while (t && doc.getTextWidth(t + '…') > ancho) t = t.slice(0, -1); return t.trimEnd() + '…'; };
	const n = d.n38 + d.n39;
	doc.setDrawColor(...LINEA); doc.setLineWidth(0.15);
	letra(7.5, true); doc.text((ctx.establecimiento || '').toUpperCase(), X0, 10.5, { maxWidth: 90 });
	letra(14, true); doc.text('MONITOREO DE FEBRILES', X0 + ANCHO / 2, 12, { align: 'center' });
	letra(9); doc.text(d.filtro.join(' · '), X0 + ANCHO / 2, 17.3, { align: 'center' });
	const arriba = 20.5, xDona = X0 + 76, xDx = X0 + 153;
	letra(9, true);
	doc.text('Resumen', X0, arriba + 3.5); doc.text('Febriles por temperatura', xDona, arriba + 3.5);
	if (d.dx.length) doc.text('Diagnósticos en febriles', xDx, arriba + 3.5);
	let y = arriba + 5.5;
	const pct = (a, b, dec) => b ? (100 * a / b).toFixed(dec) + ' %' : '0 %';
	for (const [t, v] of [['Atenciones', d.atenciones], ['Febriles (38 °C a más)', n], ['De 38 a menos de 39 °C', d.n38], ['De 39 °C a más', d.n39], ['Proporción de febriles', pct(n, d.atenciones, 1)]]) {
		doc.rect(X0, y, 50, 4.8); doc.rect(X0 + 50, y, 18, 4.8);
		letra(7.5); doc.text(t, X0 + 1, y + 3.3); doc.text(String(v), X0 + 67, y + 3.3, { align: 'right' });
		y += 4.8;
	}
	const dd = 24.5, yd = arriba + 5.5;
	if (n) doc.addImage(dona(d.n38, d.n39), 'PNG', xDona, yd, dd, dd);
	letra(12, true); doc.text(String(n), xDona + dd / 2, yd + dd / 2, { align: 'center' });
	letra(6.5, false, GRIS); doc.text('total', xDona + dd / 2, yd + dd / 2 + 3.2, { align: 'center' });
	let yl = yd + dd / 2 - 2;
	for (const [t, k, col] of [['38 a < 39 °C', d.n38, AZUL], ['39 °C a más', d.n39, VERDE]]) {
		doc.setFillColor(...col); doc.roundedRect(xDona + dd + 5, yl - 2.4, 3, 3, 0.6, 0.6, 'F');
		letra(7.5); doc.text(t, xDona + dd + 9.5, yl);
		letra(7.5, true); doc.text(String(k), xDona + dd + 33, yl, { align: 'right' });
		letra(7.5, false, GRIS); doc.text(pct(k, n, 0), xDona + dd + 43, yl, { align: 'right' });
		yl += 5.6;
	}
	y = arriba + 31;
	if (d.semanas.length > 1) {
		const alto = 14, paso = Math.min(24, 143 / d.semanas.length), barra = Math.min(12, paso * 0.65), mayor = Math.max(...d.semanas.map(s => s[1])), cada = Math.max(1, Math.ceil(14 / paso));
		letra(9, true); doc.text('Febriles por semana epidemiológica', X0, y + 3.5); y += 5;
		const base = y + 4 + alto;
		doc.line(X0, base, X0 + paso * d.semanas.length, base);
		d.semanas.forEach(([t, k], i) => {
			const x = X0 + paso * i, h = alto * k / mayor;
			doc.setFillColor(...AZUL); doc.rect(x + (paso - barra) / 2, base - h, barra, h, 'F');
			letra(6.5); doc.text(String(k), x + paso / 2, base - h - 1, { align: 'center' });
			if (i % cada === 0) doc.text(t, x + paso / 2, base + 3.2, { align: 'center' });
		});
		y += alto + 10;
	}
	if (d.dx.length) {
		let yy = arriba + 5.5; const xb = xDx + 69, anchoBarra = 52, mayor = d.dx[0][1];
		for (const [t, k] of d.dx) {
			letra(7.5); doc.text(corta(t, 67), xDx + 67.5, yy + 2.8, { align: 'right' });
			doc.setFillColor(...PISTA); doc.roundedRect(xb, yy + 0.3, anchoBarra, 3.2, 0.8, 0.8, 'F');
			doc.setFillColor(...AZUL); doc.roundedRect(xb, yy + 0.3, Math.max(2, anchoBarra * k / mayor), 3.2, 0.8, 0.8, 'F');
			letra(7.5, true); doc.text(String(k), xb + anchoBarra + 1, yy + 2.8);
			yy += 4.3;
		}
		y = Math.max(y, yy);
	}
	y += 1;

	const cabecera = () => {
		doc.setFillColor(...AZUL); doc.rect(X0, y, ANCHO, 4.6, 'F');
		letra(7.5, true, [255, 255, 255]);
		let x = X0; for (const [t, w] of COLUMNAS) { doc.text(t, x + 0.8, y + 3.2); x += w; }
		y += 4.6;
	};
	const otraHoja = () => { doc.addPage(); letra(7.5, true); doc.text((ctx.establecimiento || '').toUpperCase(), X0, 10.5); doc.setDrawColor(...LINEA); doc.setLineWidth(0.15); y = 14; cabecera(); };
	const RENGLON = 2.65;
	letra(6.5);
	const filas = d.filas.map(f => {
		const celdas = f.map((v, i) => doc.splitTextToSize(String(v ?? ''), COLUMNAS[i][1] - 1.2));
		return { celdas, alto: Math.max(MIN_FILA, Math.max(...celdas.map(c => c.length)) * RENGLON + 1.2) };
	});
	// Si el título y las primeras filas (hasta tres) no caben, la lista empieza en la hoja siguiente
	if (filas.length) {
		if (y + 10.1 + filas.slice(0, 3).reduce((a, f) => a + f.alto, 0) > FONDO) otraHoja();
		else { letra(10, true, AZUL); doc.text('Atenciones febriles', X0, y + 3.8); y += 5.5; cabecera(); }
	}
	for (const { celdas, alto } of filas) {
		if (y + alto > FONDO) otraHoja();
		letra(6.5);
		let x = X0;
		celdas.forEach((lineas, i) => {
			doc.rect(x, y, COLUMNAS[i][1], alto);
			lineas.forEach((l, k) => doc.text(l, x + 0.6, y + 2.75 + k * RENGLON));
			x += COLUMNAS[i][1];
		});
		y += alto;
	}
	const total = doc.getNumberOfPages();
	for (let i = 1; i <= total; i++) {
		doc.setPage(i); letra(6.5, false, GRIS);
		doc.text(`HCE Móvil · impreso por ${ctx.usuario} el ${fechaCorta(ctx.ahora)} ${ctx.ahora.slice(11, 16)} · datos al ${fechaHora(ctx.datosAl)}`, X0, FONDO + 5);
		doc.text(`Página ${i} de ${total}`, X0 + ANCHO, FONDO + 5, { align: 'right' });
	}
	return doc;
}
