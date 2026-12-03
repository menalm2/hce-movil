// Documentos PDF: historia clínica, receta, registro diario (HIS) y estadística.
import { fechaCorta, fechaHora, edadTexto, turnoDe, TURNO_CORTO, TIPOS, FINANCIADOR, DESTINO, TIPO_DOC, prioridadTexto, sexoTexto, sumarDias, TURNOS, numero } from './util.js';

const AZUL = [29, 78, 137];

function nuevo(apaisado = false) {
	const { jsPDF } = window.jspdf;
	return new jsPDF({ orientation: apaisado ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
}

// Pie con el origen del documento en todas las páginas
function pie(doc, ctx) {
	const n = doc.getNumberOfPages();
	const w = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
	for (let i = 1; i <= n; i++) {
		doc.setPage(i);
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(7);
		doc.setTextColor(110);
		doc.text(`HCE Móvil · generado por ${ctx.usuario} el ${fechaHora(ctx.ahora)} · datos al ${fechaHora(ctx.datosAl)}`, 10, alto - 6);
		doc.text(`Página ${i} de ${n}`, w - 10, alto - 6, { align: 'right' });
		doc.setTextColor(0);
	}
}

function encabezado(doc, ctx, titulo, subtitulo) {
	const w = doc.internal.pageSize.getWidth();
	doc.setFillColor(...AZUL);
	doc.rect(0, 0, w, 3, 'F');
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(9);
	doc.text(ctx.establecimiento || '', 10, 10);
	doc.setFontSize(14);
	doc.text(titulo, w / 2, 18, { align: 'center' });
	let y = 18;
	if (subtitulo) {
		doc.setFont('helvetica', 'normal');
		doc.setFontSize(9.5);
		for (const linea of [].concat(subtitulo)) { y += 5.5; doc.text(linea, w / 2, y, { align: 'center' }); }
	}
	return y + 5;
}

function seccion(doc, y, texto) {
	y = salto(doc, y, 12);
	doc.setFont('helvetica', 'bold');
	doc.setFontSize(10);
	doc.setTextColor(...AZUL);
	doc.text(texto, 10, y);
	doc.setDrawColor(...AZUL);
	doc.line(10, y + 1.2, doc.internal.pageSize.getWidth() - 10, y + 1.2);
	doc.setTextColor(0);
	return y + 6;
}

function salto(doc, y, necesita) {
	if (y + necesita > doc.internal.pageSize.getHeight() - 14) { doc.addPage(); return 14; }
	return y;
}

// Rótulo en negrita y texto con ajuste de línea
function campo(doc, y, rotulo, texto, x = 10) {
	if (!texto) return y;
	const ancho = doc.internal.pageSize.getWidth() - x - 10;
	doc.setFontSize(9);
	doc.setFont('helvetica', 'bold');
	const r = rotulo ? rotulo + ': ' : '';
	const ar = doc.getTextWidth(r);
	doc.setFont('helvetica', 'normal');
	const lineas = doc.splitTextToSize(String(texto), ancho - ar);
	for (let i = 0; i < lineas.length; i++) {
		y = salto(doc, y, 5);
		if (i === 0 && r) { doc.setFont('helvetica', 'bold'); doc.text(r, x, y); doc.setFont('helvetica', 'normal'); }
		doc.text(lineas[i], x + ar, y);
		y += 4.3;
	}
	return y + 0.8;
}

function vitales(c) {
	const v = c.v || {};
	const p = [];
	if (v.pas || v.pad) p.push(`PA ${v.pas ?? '-'}/${v.pad ?? '-'} mmHg`);
	if (v.fc) p.push(`FC ${v.fc} x'`);
	if (v.fr) p.push(`FR ${v.fr} x'`);
	if (v.t) p.push(`T° ${v.t} °C`);
	if (v.sat) p.push(`SatO2 ${v.sat} %`);
	if (v.peso) p.push(`Peso ${v.peso} kg`);
	if (v.talla) p.push(`Talla ${v.talla} cm`);
	return p.join(' · ');
}

export function textoDiagnosticos(c) {
	if (c.dx && c.dx.length) return c.dx.map(([cie, desc, tipo]) => `${cie ? cie + ' ' : ''}${desc}${tipo ? ' (' + tipo + ')' : ''}`).join('\n');
	return [c.ciea, c.dxa].filter(Boolean).join(' ');
}

export function historiaPdf(p, consultas, ctx) {
	const doc = nuevo();
	let y = encabezado(doc, ctx, `HISTORIA CLÍNICA N° ${p.hc}`, `${p.ap} ${p.no}`);
	y = seccion(doc, y, 'Datos del paciente');
	y = campo(doc, y, TIPO_DOC[p.td] || 'Documento', p.doc || 'sin documento');
	y = campo(doc, y, 'Fecha de nacimiento', p.nac ? `${fechaCorta(p.nac)} (${edadTexto(p.nac)})` : '');
	y = campo(doc, y, 'Sexo', sexoTexto(p.sx));
	y = campo(doc, y, 'Domicilio', [p.dom, p.loc, p.dis].filter(Boolean).join(', '));
	y = campo(doc, y, 'Teléfono', [p.cel, p.tel].filter(Boolean).join(' / '));
	const a = p.ant || {};
	if (a.ale || a.fam || a.cir || a.hab || a.tra || a.macs || a.obs) {
		y = seccion(doc, y + 2, 'Antecedentes');
		y = campo(doc, y, 'Alergias', a.ale);
		y = campo(doc, y, 'Familiares', a.fam);
		y = campo(doc, y, 'Cirugías', a.cir);
		y = campo(doc, y, 'Hábitos nocivos', a.hab);
		y = campo(doc, y, 'Tratamientos', a.tra);
		y = campo(doc, y, 'MAC', a.macs);
		y = campo(doc, y, 'Observaciones', a.obs);
	}
	for (const c of consultas) {
		y = seccion(doc, y + 3, `Atención N° ${c.n ?? ''} · ${fechaCorta(c.f)} ${c.h || ''} · ${TIPOS[c.tipo] || ''}`.replace(/\s+·\s+$/, ''));
		y = campo(doc, y, 'Profesional', ctx.medico(c));
		y = campo(doc, y, 'Prioridad', prioridadTexto(c.pri));
		y = campo(doc, y, 'Financiador', FINANCIADOR[c.fin]);
		y = campo(doc, y, 'Acompañante', [c.acomp, c.par].filter(Boolean).join(' – '));
		y = campo(doc, y, 'Tiempo de enfermedad', c.te ? `${c.te} ${c.teu}` : '');
		y = campo(doc, y, 'Funciones vitales', vitales(c));
		y = campo(doc, y, 'Anamnesis', c.mot);
		y = campo(doc, y, 'Examen físico', c.ex);
		y = campo(doc, y, 'Diagnósticos', textoDiagnosticos(c));
		y = campo(doc, y, 'Tratamiento', [c.tx, c.tx2].filter(Boolean).join('\n'));
		if (c.rec && c.rec.items.length) y = campo(doc, y, 'Receta', c.rec.items.map(i => `${i[0]}${i[1] ? ' x ' + i[1] : ''}${i[3] ? ' – ' + i[3] : ''}${i[2] ? ' (' + i[2] + ')' : ''}`).join('\n'));
		y = campo(doc, y, 'Exámenes auxiliares', c.aux);
		y = campo(doc, y, 'Resultados', c.res);
		y = campo(doc, y, 'Observaciones', c.obs);
		y = campo(doc, y, 'Destino', DESTINO[c.dest]);
	}
	if (!consultas.length) y = campo(doc, y + 4, '', 'No hay atenciones para imprimir.');
	pie(doc, ctx);
	return doc;
}

// Receta: A4 apaisado con dos copias iguales, como la Receta Única Estandarizada de HCE
export function recetaPdf(p, c, ctx) {
	const doc = nuevo(true);
	const cfg = ctx.config || {};
	const items = (c.rec.items.some(i => i[6]) ? c.rec.items.filter(i => i[6]) : c.rec.items);
	const anio = (c.f || '').slice(2, 4);
	const nro = `${cfg['receta.prefijo'] || 'EMG00006000'}-${anio}-${String(c.rec.cod ?? 0).padStart(6, '0')}`;
	const dias = parseInt(cfg['receta.dias_validez'] || '30', 10) || 30;
	for (const dx of [0, 148.5]) {
		const x = 8 + dx, ancho = 132.5;
		doc.setDrawColor(...AZUL);
		doc.rect(x - 2, 6, ancho + 4, 196);
		doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
		doc.text(ctx.establecimiento || '', x + ancho / 2, 12, { align: 'center', maxWidth: ancho });
		doc.setFontSize(11);
		doc.text('RECETA ÚNICA ESTANDARIZADA', x + ancho / 2, 18, { align: 'center' });
		doc.setFontSize(9);
		doc.text(`N° ${nro}`, x + ancho, 24, { align: 'right' });
		doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
		let y = 30;
		const fila = (r, t, xx = x) => { doc.setFont('helvetica', 'bold'); doc.text(r, xx, y); doc.setFont('helvetica', 'normal'); doc.text(String(t || ''), xx + doc.getTextWidth(r) + 1.5, y, { maxWidth: ancho - (xx - x) - doc.getTextWidth(r) }); };
		fila('Paciente:', `${p.ap} ${p.no}`); y += 5;
		fila('Edad:', edadTexto(p.nac, c.f)); fila('Sexo:', p.sx, x + 50); fila('HC:', p.hc, x + 85); y += 5;
		fila(`${TIPO_DOC[p.td] || 'Doc.'}:`, p.doc); fila('Atención:', FINANCIADOR[c.fin] || '', x + 50); y += 5;
		fila('Servicio:', TIPOS[c.tipo] || ''); fila('Especialidad:', cfg['receta.especialidad'] || 'MEDICINA', x + 70); y += 6;
		doc.setFont('helvetica', 'bold'); doc.text('Diagnóstico', x, y); y += 4.2; doc.setFont('helvetica', 'normal');
		for (const d of (c.dx || []).slice(0, 4)) { doc.text(`${d[0]}  ${d[1]}`, x + 2, y, { maxWidth: ancho - 2 }); y += 4.2; }
		if (!(c.dx || []).length && (c.ciea || c.dxa)) { doc.text(`${c.ciea} ${c.dxa}`.trim(), x + 2, y, { maxWidth: ancho - 2 }); y += 4.2; }
		doc.autoTable({
			startY: y + 1, margin: { left: x, right: doc.internal.pageSize.getWidth() - x - ancho }, tableWidth: ancho, theme: 'grid',
			styles: { fontSize: 7.8, cellPadding: 1, overflow: 'linebreak' }, headStyles: { fillColor: AZUL, fontSize: 7.8 },
			head: [['N°', 'Medicamento / insumo', 'Cant.', 'Vía', 'Indicaciones']],
			body: items.map((i, k) => [k + 1, i[0] + ({ P: ' [psicotrópico]', E: ' [estupefaciente]' }[(i[5] || '').trim().toUpperCase()] || ''), i[1] ?? '', i[2], [i[3], i[4]].filter(Boolean).join(' · ')]),
			columnStyles: { 0: { cellWidth: 7 }, 2: { cellWidth: 10, halign: 'center' }, 3: { cellWidth: 12 } },
		});
		y = doc.lastAutoTable.finalY + 4;
		if (c.rec.notas) { doc.setFontSize(8); doc.text(doc.splitTextToSize('Notas: ' + c.rec.notas, ancho).slice(0, 6), x, y); }
		doc.setFontSize(8);
		doc.line(x + 75, 182, x + ancho - 4, 182);
		doc.text(`Prof: ${ctx.medico(c)}`, x + 75 + (ancho - 79) / 2, 186, { align: 'center', maxWidth: ancho - 79 });
		doc.text(`CMP ${c.uc || ''}`, x + 75 + (ancho - 79) / 2, 190, { align: 'center' });
		doc.text(`Fecha de atención: ${fechaCorta(c.f)}`, x, 186);
		doc.text(`Válida hasta: ${fechaCorta(sumarDias(c.f || '', dias))}`, x, 190);
		doc.setFontSize(7); doc.setTextColor(150);
		doc.text('REIMPRESIÓN DESDE HCE MÓVIL', x, 198);
		doc.setTextColor(0);
	}
	pie(doc, ctx);
	return doc;
}

// Registro diario de atenciones del profesional (formato de consulta, no reemplaza al HIS oficial)
export function hisPdf(filas, filtro, ctx) {
	const doc = nuevo(true);
	let y = encabezado(doc, ctx, 'REGISTRO DIARIO DE ATENCIONES (HIS)',
		[`${filtro.medico} · ${fechaCorta(filtro.fecha)} · ${TURNOS[filtro.turno]}`, `${filas.length} atenciones`]);
	doc.autoTable({
		startY: y, theme: 'grid', margin: { left: 8, right: 8, bottom: 14 },
		styles: { fontSize: 7.5, cellPadding: 1.1, overflow: 'linebreak', valign: 'top' }, headStyles: { fillColor: AZUL, fontSize: 7.5 },
		head: [['N°', 'Hora', 'Turno', 'HC', 'Documento', 'Apellidos y nombres', 'Sexo', 'Edad', 'Servicio', 'Fin.', 'Diagnósticos (CIE-10 · tipo)']],
		body: filas.map((r, i) => [i + 1, r.h, TURNO_CORTO[turnoDe(r.h)], r.p?.hc ?? '', r.p?.doc ?? '', r.p ? `${r.p.ap} ${r.p.no}` : '', r.p?.sx ?? '', r.p ? edadTexto(r.p.nac, r.f) : '', TIPOS[r.tipo] || '', FINANCIADOR[r.fin] || '', r.dxTexto]),
		columnStyles: { 0: { cellWidth: 7 }, 1: { cellWidth: 11 }, 2: { cellWidth: 13 }, 3: { cellWidth: 14 }, 4: { cellWidth: 18 }, 5: { cellWidth: 48 }, 6: { cellWidth: 9 }, 7: { cellWidth: 17 }, 8: { cellWidth: 22 }, 9: { cellWidth: 14 } },
	});
	pie(doc, ctx);
	return doc;
}

export function estadisticaPdf(r, filtro, ctx) {
	const doc = nuevo();
	let y = encabezado(doc, ctx, 'ESTADÍSTICA DE ATENCIONES',
		[`${fechaCorta(filtro.desde)} al ${fechaCorta(filtro.hasta)} · ${filtro.medico} · ${TURNOS[filtro.turno]}`, filtro.servicio]);
	const tabla = (titulo, cab, filas, opciones = {}) => {
		y = seccion(doc, y + 2, titulo);
		doc.autoTable({ startY: y, theme: 'striped', margin: { left: 10, right: 10, bottom: 14 }, styles: { fontSize: 8.5, cellPadding: 1.2 }, headStyles: { fillColor: AZUL }, head: [cab], body: filas, ...opciones });
		y = doc.lastAutoTable.finalY + 3;
	};
	tabla('Resumen', ['Indicador', 'Total'], [
		['Atenciones', numero(r.total)], ['Pacientes distintos', numero(r.pacientes)], ['Pacientes nuevos (primera atención en el período)', numero(r.nuevos)],
		['Pacientes que ya se habían atendido antes', numero(r.recurrentes)], ['Febriles (T° de 38 °C a más)', numero(r.febriles38)], ['   de ellos con T° de 39 °C a más', numero(r.febriles39)],
	], { columnStyles: { 1: { halign: 'right', cellWidth: 30 } } });
	if (r.diagnosticos.length) {
		tabla('Diagnósticos más frecuentes', ['N°', 'CIE-10', 'Diagnóstico', 'Frecuencia'], r.diagnosticos.map((d, i) => [i + 1, d.cie, d.desc, numero(d.n)]),
			{ columnStyles: { 0: { cellWidth: 9 }, 1: { cellWidth: 18 }, 3: { halign: 'right', cellWidth: 22 } } });
		y = barras(doc, y, r.diagnosticos.map(d => [d.cie, d.n]));
	}
	if (r.porMedico.length > 1) tabla('Atenciones por profesional', ['Profesional', 'Atenciones'], r.porMedico.map(m => [m.nombre, numero(m.n)]), { columnStyles: { 1: { halign: 'right', cellWidth: 26 } } });
	tabla('Por turno', ['Turno', 'Atenciones'], r.porTurno.map(t => [t.nombre, numero(t.n)]), { columnStyles: { 1: { halign: 'right', cellWidth: 26 } } });
	tabla('Por servicio', ['Servicio', 'Atenciones'], r.porTipo.map(t => [t.nombre, numero(t.n)]), { columnStyles: { 1: { halign: 'right', cellWidth: 26 } } });
	tabla('Por prioridad', ['Prioridad', 'Atenciones'], r.porPrioridad.map(t => [t.nombre, numero(t.n)]), { columnStyles: { 1: { halign: 'right', cellWidth: 26 } } });
	if (r.porSemana.length) tabla('Por semana epidemiológica', ['Semana', 'Del', 'Al', 'Atenciones'], r.porSemana.map(s => [s.nombre, fechaCorta(s.desde), fechaCorta(s.hasta), numero(s.n)]), { columnStyles: { 3: { halign: 'right', cellWidth: 26 } } });
	pie(doc, ctx);
	return doc;
}

function barras(doc, y, datos) {
	const alto = 6 * datos.length + 6;
	y = salto(doc, y, alto);
	const max = Math.max(1, ...datos.map(d => d[1]));
	const x0 = 32, ancho = doc.internal.pageSize.getWidth() - x0 - 26;
	doc.setFontSize(8);
	datos.forEach(([r, n], i) => {
		const yy = y + 2 + i * 6;
		doc.text(r, 10, yy + 3.6);
		doc.setFillColor(...AZUL);
		doc.rect(x0, yy, Math.max(0.5, ancho * n / max), 4.5, 'F');
		doc.text(numero(n), x0 + ancho * n / max + 2, yy + 3.6);
	});
	return y + alto;
}
