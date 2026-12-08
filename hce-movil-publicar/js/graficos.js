// Gráficos dibujados en un lienzo: se ven en pantalla, se comparten como imagen y van dentro del PDF.
// Tipos: barras (horizontales), columnas, linea, torta (dona), grupos y apiladas (varias series).

export const COLORES = ['#1d4e89', '#2f9e8f', '#e0a43a', '#c0504d', '#7b5ea7', '#4f8fd6', '#8a9a5b', '#d97a3c', '#5b6b7a', '#b5487a', '#3c7d3a', '#9c6b30'];
export const NOMBRE_TIPO = { barras: 'Barras', columnas: 'Columnas', linea: 'Línea', torta: 'Dona', grupos: 'Agrupado', apiladas: 'Apilado', mapa: 'Mapa', piramide: 'Pirámide',
	barras3d: 'Barras 3D', columnas3d: 'Columnas 3D', torta3d: 'Dona 3D', grupos3d: 'Agrupado 3D', apiladas3d: 'Apilado 3D' };

const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const TINTA = '#1b2430', GRIS = '#5f6b7a', REJILLA = '#e6eaf0', FONDO_BARRA = '#eef2f7';
const num = n => (Math.round((n || 0) * 10) / 10).toLocaleString('es-PE');

function texto(ctx, t, x, y, max) {
	let s = String(t);
	if (max && ctx.measureText(s).width > max) {
		while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
		s += '…';
	}
	ctx.fillText(s, x, y);
}

function rect(ctx, x, y, w, h, r) {
	r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
	ctx.beginPath();
	if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
	ctx.fill();
}

// Escala "bonita" para el eje: devuelve el máximo redondeado y el paso de la rejilla.
function escalaEje(max) {
	if (max <= 0) return { tope: 1, paso: 1 };
	const bruto = max / 4, mag = 10 ** Math.floor(Math.log10(bruto));
	const paso = [1, 2, 2.5, 5, 10].map(f => f * mag).find(p => p >= bruto) || 10 * mag;
	return { tope: Math.ceil(max / paso) * paso, paso: Math.max(paso, max < 4 ? 1 : paso) };
}

// Si hay muchas categorías en una dona, las menores se juntan en «Otros».
function agruparOtros(datos, max = 8) {
	if (datos.length <= max) return datos;
	const orden = datos.slice().sort((a, b) => b[1] - a[1]);
	return orden.slice(0, max - 1).concat([['Otros', orden.slice(max - 1).reduce((a, d) => a + d[1], 0)]]);
}

export function tiene(g) {
	if (g.mapa) return g.mapa.valores.some(f => f.some(v => v > 0));
	return g.series ? g.datos.some(d => d[1].some(v => v > 0)) : g.datos.some(d => d[1] > 0);
}

// Dibuja el gráfico en un lienzo nuevo. ancho en píxeles CSS; escala para nitidez.
export function dibujar(g, ancho = 600, escala = 2) {
	if (g.mapa) return mapaCalor(g, ancho, escala);
	if (g.tipo === 'piramide') return piramide(g, ancho, escala);
	// Las variantes 3D usan el mismo trazado con profundidad
	const en3d = /3d$/.test(g.tipo || '');
	const tipo = (g.tipo || 'barras').replace(/3d$/, '');
	const multi = !!g.series;
	const titulo = g.titulo ? 30 : 6, margen = 14;
	let datos = multi ? g.datos : g.datos.filter(d => tipo === 'linea' || tipo === 'columnas' ? true : d[1] > 0);
	if (tipo === 'torta') datos = agruparOtros(datos.filter(d => d[1] > 0));
	const vertical = ['columnas', 'linea', 'grupos', 'apiladas'].includes(tipo);
	const leyenda = multi ? 26 : 0;
	const alto = tipo === 'torta' ? titulo + Math.max(230, datos.length * 24 + 20)
		: vertical ? titulo + leyenda + 300
			: titulo + datos.length * 30 + margen + 4;
	const c = document.createElement('canvas');
	c.width = Math.round(ancho * escala);
	c.height = Math.round(alto * escala);
	c.style.width = '100%';
	c.style.aspectRatio = `${ancho} / ${alto}`;
	const ctx = c.getContext('2d');
	ctx.scale(escala, escala);
	ctx.__3d = en3d;
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, ancho, alto);
	ctx.textBaseline = 'middle';
	if (g.titulo) {
		ctx.fillStyle = TINTA;
		ctx.font = `600 15px ${FUENTE}`;
		texto(ctx, g.titulo, margen, 16, ancho - 2 * margen);
	}
	if (!tiene(g)) {
		ctx.fillStyle = GRIS;
		ctx.font = `13px ${FUENTE}`;
		ctx.fillText('Sin datos en el período.', margen, titulo + 10);
		return c;
	}
	ctx.font = `12px ${FUENTE}`;
	const zona = { x: margen, y: titulo, w: ancho - 2 * margen, h: alto - titulo - margen };
	if (multi) {
		dibujarLeyenda(ctx, g.series, zona.x, zona.y + 8, zona.w);
		zona.y += leyenda; zona.h -= leyenda;
	}
	if (tipo === 'torta') (en3d ? dona3d : dona)(ctx, datos, zona, g);
	else if (tipo === 'barras') barras(ctx, datos, zona, g);
	else if (tipo === 'linea' && !multi) linea(ctx, datos, zona, g);
	else columnas(ctx, datos, zona, g, tipo);
	return c;
}

function dibujarLeyenda(ctx, series, x, y, w) {
	let cx = x;
	ctx.font = `12px ${FUENTE}`;
	series.forEach((s, i) => {
		const t = s.nombre || s;
		const ancho = ctx.measureText(t).width + 30;
		if (cx + ancho > x + w) return;
		ctx.fillStyle = s.color || COLORES[i % COLORES.length];
		rect(ctx, cx, y - 6, 12, 12, 3);
		ctx.fillStyle = TINTA;
		ctx.fillText(t, cx + 17, y);
		cx += ancho;
	});
}

// Color más claro (f > 0) u oscuro (f < 0)
function matiz(color, f) {
	const m = /^#(..)(..)(..)$/.exec(color);
	if (!m) return color;
	return '#' + m.slice(1).map(x => { const v = parseInt(x, 16); return Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)).toString(16).padStart(2, '0'); }).join('');
}

// Prisma 3D: frente con el color actual, tapa más clara y costado más oscuro. sinTapa: tramo intermedio de una pila.
function prisma(ctx, x, y, w, h, d, sinTapa) {
	const color = ctx.fillStyle;
	ctx.fillRect(x, y, w, h);
	ctx.fillStyle = matiz(color, -0.3);
	ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w + d, y - d); ctx.lineTo(x + w + d, y + h - d); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
	if (!sinTapa) {
		ctx.fillStyle = matiz(color, 0.3);
		ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d, y - d); ctx.lineTo(x + w + d, y - d); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill();
	}
	ctx.fillStyle = color;
}

// Dona 3D: elipse con espesor; primero las paredes del frente, luego la cara superior y el hueco
function dona3d(ctx, datos, z, g) {
	const total = datos.reduce((a, d) => a + d[1], 0);
	const r = Math.min(110, z.w * 0.24), ry = r * 0.55, t = r * 0.2, ri = 0.55;
	const cx = z.x + r + 6, cy = z.y + Math.max(ry + 14, Math.min(z.h / 2 - t / 2, datos.length * 12 + 10));
	const colorDe = (d, i) => (g.colorDe && g.colorDe(d[0])) || COLORES[i % COLORES.length];
	const tramos = [];
	let ang = -Math.PI / 2;
	datos.forEach((d, i) => { const a = 2 * Math.PI * d[1] / total; tramos.push([ang, ang + a, colorDe(d, i)]); ang += a; });
	const banda = (rx, rr, a1, a2, color) => {
		ctx.beginPath();
		ctx.ellipse(cx, cy + t, rx, rr, 0, a1, a2);
		ctx.ellipse(cx, cy, rx, rr, 0, a2, a1, true);
		ctx.closePath();
		ctx.fillStyle = color; ctx.fill();
	};
	// Pared exterior: solo la mitad del frente (ángulos de 0 a π)
	for (const [a1, a2, color] of tramos)
		for (let k = -1; k <= 1; k++) {
			const b1 = Math.max(a1, k * 2 * Math.PI), b2 = Math.min(a2, k * 2 * Math.PI + Math.PI);
			if (b2 > b1) banda(r, ry, b1, b2, matiz(color, -0.3));
		}
	// Cara superior
	for (const [a1, a2, color] of tramos) {
		ctx.beginPath(); ctx.moveTo(cx, cy); ctx.ellipse(cx, cy, r, ry, 0, a1, a2); ctx.closePath();
		ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1; ctx.stroke();
	}
	// Hueco y su pared del fondo (ángulos de π a 2π)
	ctx.save();
	ctx.beginPath(); ctx.ellipse(cx, cy, r * ri, ry * ri, 0, 0, 2 * Math.PI); ctx.clip();
	ctx.fillStyle = '#fff'; ctx.fillRect(cx - r, cy - ry, 2 * r, 2 * ry + t);
	for (const [a1, a2, color] of tramos)
		for (let k = -1; k <= 1; k++) {
			const b1 = Math.max(a1, k * 2 * Math.PI + Math.PI), b2 = Math.min(a2, (k + 1) * 2 * Math.PI);
			if (b2 > b1) banda(r * ri, ry * ri, b1, b2, matiz(color, -0.45));
		}
	ctx.restore();
	ctx.textAlign = 'center';
	ctx.fillStyle = TINTA;
	ctx.font = `700 16px ${FUENTE}`;
	ctx.fillText(num(total), cx, cy + 1);
	ctx.textAlign = 'left';
	leyendaDona(ctx, datos, z, g, cx + r + 24, cy + t / 2, total);
}

function leyendaDona(ctx, datos, z, g, lx, cy, total) {
	ctx.font = `12px ${FUENTE}`;
	const y0 = cy - (datos.length * 24) / 2 + 12, maxRot = z.x + z.w - lx - 96;
	datos.forEach((d, i) => {
		const y = y0 + i * 24;
		ctx.fillStyle = (g.colorDe && g.colorDe(d[0])) || COLORES[i % COLORES.length];
		rect(ctx, lx, y - 6, 12, 12, 3);
		ctx.fillStyle = TINTA;
		texto(ctx, d[0], lx + 18, y, maxRot);
		ctx.textAlign = 'right';
		ctx.font = `600 12px ${FUENTE}`;
		ctx.fillText(num(d[1]), z.x + z.w - 46, y);
		ctx.font = `12px ${FUENTE}`;
		ctx.fillStyle = GRIS;
		ctx.fillText(`${Math.round(100 * d[1] / total)} %`, z.x + z.w, y);
		ctx.textAlign = 'left';
	});
}

function dona(ctx, datos, z, g) {
	const total = datos.reduce((a, d) => a + d[1], 0);
	const r = Math.min(100, (z.h - 10) / 2, z.w * 0.2);
	const cx = z.x + r + 6, cy = z.y + Math.max(r + 8, Math.min(z.h / 2, datos.length * 12 + 10));
	let ang = -Math.PI / 2;
	datos.forEach((d, i) => {
		const a = 2 * Math.PI * d[1] / total;
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		ctx.arc(cx, cy, r, ang, ang + a);
		ctx.closePath();
		ctx.fillStyle = (g.colorDe && g.colorDe(d[0])) || COLORES[i % COLORES.length];
		ctx.fill();
		ctx.strokeStyle = '#fff';
		ctx.lineWidth = 2;
		ctx.stroke();
		ang += a;
	});
	ctx.beginPath();
	ctx.arc(cx, cy, r * 0.58, 0, 2 * Math.PI);
	ctx.fillStyle = '#fff';
	ctx.fill();
	ctx.textAlign = 'center';
	ctx.fillStyle = TINTA;
	ctx.font = `700 20px ${FUENTE}`;
	ctx.fillText(num(total), cx, cy - 6);
	ctx.font = `11px ${FUENTE}`;
	ctx.fillStyle = GRIS;
	ctx.fillText('total', cx, cy + 12);
	ctx.textAlign = 'left';
	ctx.font = `12px ${FUENTE}`;
	const lx = cx + r + 24, y0 = cy - (datos.length * 24) / 2 + 12, maxRot = z.x + z.w - lx - 96;
	datos.forEach((d, i) => {
		const y = y0 + i * 24;
		ctx.fillStyle = (g.colorDe && g.colorDe(d[0])) || COLORES[i % COLORES.length];
		rect(ctx, lx, y - 6, 12, 12, 3);
		ctx.fillStyle = TINTA;
		texto(ctx, d[0], lx + 18, y, maxRot);
		ctx.textAlign = 'right';
		ctx.font = `600 12px ${FUENTE}`;
		ctx.fillText(num(d[1]), z.x + z.w - 46, y);
		ctx.font = `12px ${FUENTE}`;
		ctx.fillStyle = GRIS;
		ctx.fillText(`${Math.round(100 * d[1] / total)} %`, z.x + z.w, y);
		ctx.textAlign = 'left';
	});
}

function barras(ctx, datos, z, g) {
	const total = datos.reduce((a, d) => a + d[1], 0);
	const max = Math.max(...datos.map(d => d[1]));
	const rot = Math.min(z.w * 0.42, Math.max(...datos.map(d => ctx.measureText(d[0]).width)) + 8);
	const x0 = z.x + rot, anchoBarra = z.x + z.w - x0 - (g.porcentaje ? 92 : 56);
	datos.forEach((d, i) => {
		const y = z.y + i * 30 + 15;
		ctx.fillStyle = TINTA;
		ctx.textAlign = 'right';
		texto(ctx, d[0], x0 - 8, y, rot - 8);
		ctx.textAlign = 'left';
		ctx.fillStyle = FONDO_BARRA;
		rect(ctx, x0, y - 9, anchoBarra, 18, 5);
		const w = Math.max(4, anchoBarra * d[1] / max);
		ctx.fillStyle = (g.colorDe && g.colorDe(d[0])) || (g.colores ? COLORES[i % COLORES.length] : COLORES[0]);
		if (ctx.__3d) prisma(ctx, x0, y - 6, w - 6, 14, 6); else rect(ctx, x0, y - 9, w, 18, 5);
		ctx.fillStyle = TINTA;
		ctx.font = `600 12px ${FUENTE}`;
		ctx.fillText(num(d[1]), x0 + anchoBarra + 6, y);
		if (g.porcentaje) {
			ctx.font = `12px ${FUENTE}`;
			ctx.fillStyle = GRIS;
			ctx.fillText(`${Math.round(100 * d[1] / total)} %`, x0 + anchoBarra + 50, y);
		}
		ctx.font = `12px ${FUENTE}`;
	});
}

// Ejes comunes de columnas y línea. Devuelve la función que convierte un valor en altura.
function ejes(ctx, z, max, etiquetas) {
	const { tope, paso } = escalaEje(max);
	ctx.font = `11px ${FUENTE}`;
	const anchoEje = Math.max(...[0, tope].map(v => ctx.measureText(num(v)).width)) + 8;
	const n = etiquetas.length;
	const x0 = z.x + anchoEje, w = z.w - anchoEje;
	const paso1 = w / n;
	const anchoEtq = Math.max(...etiquetas.map(t => ctx.measureText(t).width));
	const giradas = anchoEtq > paso1 - 4;
	const altoEtq = giradas ? Math.min(90, anchoEtq * 0.72 + 10) : 18;
	const y0 = z.y + 8, h = z.h - altoEtq - 8;
	for (let v = 0; v <= tope + 1e-9; v += paso) {
		const y = y0 + h - h * v / tope;
		ctx.strokeStyle = v === 0 ? '#c9d1db' : REJILLA;
		ctx.lineWidth = 1;
		ctx.beginPath(); ctx.moveTo(x0, Math.round(y) + 0.5); ctx.lineTo(x0 + w, Math.round(y) + 0.5); ctx.stroke();
		ctx.fillStyle = GRIS;
		ctx.textAlign = 'right';
		ctx.fillText(num(v), x0 - 6, y);
	}
	ctx.textAlign = 'left';
	// Si hay demasiadas etiquetas, se muestra una de cada k
	const k = Math.max(1, Math.ceil(n / (giradas ? Math.floor(w / 14) : Math.floor(w / (anchoEtq + 6)))));
	etiquetas.forEach((t, i) => {
		if (i % k) return;
		const x = x0 + paso1 * (i + 0.5);
		ctx.fillStyle = GRIS;
		if (giradas) {
			ctx.save();
			ctx.translate(x, y0 + h + 8);
			ctx.rotate(-Math.PI / 4);
			ctx.textAlign = 'right';
			texto(ctx, t, 0, 0, 120);
			ctx.restore();
		} else {
			ctx.textAlign = 'center';
			ctx.fillText(t, x, y0 + h + 12);
		}
	});
	ctx.textAlign = 'left';
	return { x0, y0, w, h, paso1, alto: v => h * v / tope };
}

function columnas(ctx, datos, z, g, tipo) {
	const multi = !!g.series;
	const valores = multi ? datos.map(d => d[1]) : datos.map(d => [d[1]]);
	const series = multi ? g.series.length : 1;
	const apiladas = tipo === 'apiladas' || (multi && tipo === 'columnas');
	const max = Math.max(...valores.map(v => apiladas ? v.reduce((a, b) => a + b, 0) : Math.max(...v)));
	const e = ejes(ctx, z, max, datos.map(d => String(d[0])));
	const hueco = Math.min(e.paso1 * 0.28, 14);
	const anchoGrupo = e.paso1 - hueco;
	const conValor = e.paso1 >= 26;
	datos.forEach((d, i) => {
		const gx = e.x0 + e.paso1 * i + hueco / 2;
		let acumulado = 0;
		valores[i].forEach((v, s) => {
			ctx.fillStyle = multi ? (g.series[s].color || COLORES[s % COLORES.length]) : ((g.colorDe && g.colorDe(d[0])) || (g.colores ? COLORES[i % COLORES.length] : COLORES[0]));
			const alto = e.alto(v);
			if (apiladas) {
				if (v > 0) {
					if (ctx.__3d) prisma(ctx, gx, e.y0 + e.h - acumulado - alto, anchoGrupo * 0.8, alto, Math.min(12, anchoGrupo * 0.2), s < series - 1);
					else rect(ctx, gx, e.y0 + e.h - acumulado - alto, anchoGrupo, alto, s === series - 1 ? 4 : 0);
				}
				acumulado += alto;
			} else {
				const w = anchoGrupo / series;
				if (v > 0) {
					if (ctx.__3d) prisma(ctx, gx + w * s, e.y0 + e.h - alto, Math.max(1, w * 0.78), alto, Math.min(10, w * 0.22));
					else rect(ctx, gx + w * s, e.y0 + e.h - alto, Math.max(1, w - 1), alto, Math.min(4, w / 3));
				}
				if (conValor && multi && series <= 3 && v > 0 && w >= 18) {
					ctx.fillStyle = TINTA; ctx.font = `600 10px ${FUENTE}`; ctx.textAlign = 'center';
					ctx.fillText(num(v), gx + w * s + w / 2 + (ctx.__3d ? 4 : 0), e.y0 + e.h - alto - 8 - (ctx.__3d ? 10 : 0));
					ctx.textAlign = 'left';
				}
			}
		});
		const total = valores[i].reduce((a, b) => a + b, 0);
		if (conValor && total > 0 && (apiladas || series === 1)) {
			ctx.fillStyle = TINTA; ctx.font = `600 10px ${FUENTE}`; ctx.textAlign = 'center';
			ctx.fillText(num(total), gx + anchoGrupo / 2, e.y0 + e.h - e.alto(total) - 8 - (ctx.__3d ? 12 : 0));
			ctx.textAlign = 'left';
		}
	});
}

function linea(ctx, datos, z, g) {
	const max = Math.max(...datos.map(d => d[1]));
	const e = ejes(ctx, z, max, datos.map(d => String(d[0])));
	const pts = datos.map((d, i) => [e.x0 + e.paso1 * (i + 0.5), e.y0 + e.h - e.alto(d[1])]);
	const color = COLORES[0];
	// Área
	const grad = ctx.createLinearGradient(0, e.y0, 0, e.y0 + e.h);
	grad.addColorStop(0, 'rgba(29,78,137,0.28)');
	grad.addColorStop(1, 'rgba(29,78,137,0.02)');
	ctx.beginPath();
	ctx.moveTo(pts[0][0], e.y0 + e.h);
	for (const p of pts) ctx.lineTo(p[0], p[1]);
	ctx.lineTo(pts[pts.length - 1][0], e.y0 + e.h);
	ctx.closePath();
	ctx.fillStyle = grad;
	ctx.fill();
	// Promedio
	const prom = datos.reduce((a, d) => a + d[1], 0) / datos.length;
	const yp = e.y0 + e.h - e.alto(prom);
	ctx.setLineDash([5, 4]);
	ctx.strokeStyle = '#e0a43a';
	ctx.lineWidth = 1.5;
	ctx.beginPath(); ctx.moveTo(e.x0, yp); ctx.lineTo(e.x0 + e.w, yp); ctx.stroke();
	ctx.setLineDash([]);
	ctx.fillStyle = '#b07b1c';
	ctx.font = `600 11px ${FUENTE}`;
	ctx.textAlign = 'right';
	ctx.fillText(`promedio ${num(prom)}`, e.x0 + e.w, yp - 9);
	ctx.textAlign = 'left';
	// Línea
	ctx.strokeStyle = color;
	ctx.lineWidth = 2.5;
	ctx.lineJoin = 'round';
	ctx.beginPath();
	pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
	ctx.stroke();
	if (pts.length <= 40) for (const p of pts) {
		ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, 2 * Math.PI);
		ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
	}
	// Máximo
	const iMax = datos.findIndex(d => d[1] === max);
	ctx.fillStyle = TINTA;
	ctx.font = `700 11px ${FUENTE}`;
	ctx.textAlign = 'center';
	ctx.fillText(`máx. ${num(max)}`, Math.min(Math.max(pts[iMax][0], e.x0 + 30), e.x0 + e.w - 30), Math.max(pts[iMax][1] - 12, e.y0 + 4));
	ctx.textAlign = 'left';
}

// Mapa de calor (filas × columnas): el color más intenso es la mayor cantidad.
function mapaCalor(g, ancho, escala) {
	const { filas, columnas, valores } = g.mapa;
	const titulo = g.titulo ? 30 : 6, margen = 14;
	const tmp = document.createElement('canvas').getContext('2d');
	tmp.font = `11px ${FUENTE}`;
	const rot = Math.min(ancho * 0.3, Math.max(...filas.map(f => tmp.measureText(f).width)) + 10);
	const celdaW = (ancho - 2 * margen - rot) / columnas.length;
	const celdaH = Math.max(18, Math.min(30, celdaW * 1.1));
	const cabecera = celdaW < 22 ? 30 : 18;
	const alto = titulo + cabecera + filas.length * celdaH + margen;
	const c = document.createElement('canvas');
	c.width = Math.round(ancho * escala); c.height = Math.round(alto * escala);
	c.style.width = '100%'; c.style.aspectRatio = `${ancho} / ${alto}`;
	const ctx = c.getContext('2d');
	ctx.scale(escala, escala);
	ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto);
	ctx.textBaseline = 'middle';
	if (g.titulo) { ctx.fillStyle = TINTA; ctx.font = `600 15px ${FUENTE}`; texto(ctx, g.titulo, margen, 16, ancho - 2 * margen); }
	const max = Math.max(1, ...valores.flat());
	const x0 = margen + rot, y0 = titulo + cabecera;
	ctx.font = `10px ${FUENTE}`;
	columnas.forEach((t, j) => {
		const x = x0 + celdaW * (j + 0.5);
		ctx.fillStyle = GRIS;
		if (cabecera > 18) { ctx.save(); ctx.translate(x, y0 - 4); ctx.rotate(-Math.PI / 3); ctx.textAlign = 'left'; ctx.fillText(t, 0, 0); ctx.restore(); }
		else { ctx.textAlign = 'center'; texto(ctx, t, x, y0 - 9, celdaW); }
	});
	ctx.textAlign = 'left';
	filas.forEach((t, i) => {
		const y = y0 + celdaH * i;
		ctx.fillStyle = TINTA; ctx.font = `11px ${FUENTE}`; ctx.textAlign = 'right';
		texto(ctx, t, x0 - 6, y + celdaH / 2, rot - 8);
		ctx.textAlign = 'left';
		valores[i].forEach((v, j) => {
			const k = v / max;
			ctx.fillStyle = v ? `rgba(29,78,137,${0.12 + 0.88 * k})` : '#f4f6f9';
			ctx.fillRect(x0 + celdaW * j + 1, y + 1, celdaW - 2, celdaH - 2);
			if (v && celdaW >= 16) {
				ctx.fillStyle = k > 0.55 ? '#fff' : TINTA; ctx.font = `600 ${celdaW < 22 ? 9 : 11}px ${FUENTE}`; ctx.textAlign = 'center';
				ctx.fillText(num(v), x0 + celdaW * (j + 0.5), y + celdaH / 2);
				ctx.textAlign = 'left';
			}
		});
	});
	return c;
}

export function aBlob(canvas) {
	return new Promise(ok => canvas.toBlob(ok, 'image/png'));
}

// Pirámide por edad y sexo, como los tableros del MINSA: tarjetas de totales F y M arriba; por cada grupo, masculino
// hacia la izquierda (azul) y femenino hacia la derecha (magenta) desde un eje central, con la cifra en la barra y una
// figura de hombre y otra de mujer a los lados. g.datos = [[grupo, [masculino, femenino]], …].
const PIR_M = '#2460aa', PIR_F = '#ce3aba';
function piramide(g, ancho, escala) {
	const titulo = g.titulo ? 30 : 6, margen = 12, tarjeta = 56, filaAlto = 40;
	const datos = g.datos;
	const alto = titulo + tarjeta + 22 + datos.length * filaAlto + margen;
	const c = document.createElement('canvas');
	c.width = Math.round(ancho * escala); c.height = Math.round(alto * escala);
	c.style.width = '100%'; c.style.aspectRatio = `${ancho} / ${alto}`;
	const ctx = c.getContext('2d');
	ctx.scale(escala, escala);
	ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, ancho, alto);
	ctx.textBaseline = 'middle';
	if (g.titulo) { ctx.fillStyle = TINTA; ctx.font = `600 15px ${FUENTE}`; texto(ctx, g.titulo, margen, 16, ancho - 2 * margen); }
	if (!tiene(g)) { ctx.fillStyle = GRIS; ctx.font = `13px ${FUENTE}`; ctx.fillText('Sin datos en el período.', margen, titulo + 10); return c; }
	const totM = datos.reduce((a, d) => a + (d[1][0] || 0), 0), totF = datos.reduce((a, d) => a + (d[1][1] || 0), 0);
	// Tarjetas F y M (ancho proporcional)
	const anchoT = Math.min(ancho * 0.62, 420), minimo = 92;
	let wF = Math.max(minimo, anchoT * totF / Math.max(1, totF + totM)), wM = Math.max(minimo, anchoT - wF);
	let x = margen; const y0 = titulo + 4;
	for (const [letra, total, color, w] of [['F', totF, PIR_F, wF], ['M', totM, PIR_M, wM]]) {
		ctx.fillStyle = color; ctx.fillRect(x, y0, w, tarjeta);
		ctx.fillStyle = '#fff'; ctx.font = `700 15px ${FUENTE}`; ctx.fillText(letra, x + 9, y0 + 15);
		ctx.font = `14px ${FUENTE}`; texto(ctx, total.toLocaleString('es-PE'), x + 9, y0 + 39, w - 14);
		x += w + 3;
	}
	// Leyenda
	ctx.font = `12px ${FUENTE}`;
	let xl = x + 14;
	for (const [t, color] of [['F', PIR_F], ['M', PIR_M]]) {
		if (xl + 40 > ancho) break;
		ctx.fillStyle = color; ctx.beginPath(); ctx.arc(xl + 6, y0 + tarjeta / 2, 6, 0, 2 * Math.PI); ctx.fill();
		ctx.fillStyle = TINTA; ctx.fillText(t, xl + 16, y0 + tarjeta / 2); xl += 42;
	}
	// Cuerpo
	const arriba = y0 + tarjeta + 18;
	const etq = Math.min(92, ancho * 0.2), fig = ancho < 500 ? 0 : 46;
	const izq = margen + etq + fig, der = ancho - margen - fig;
	const centro = (izq + der) / 2, mitad = (der - izq) / 2 - 4;
	const max = Math.max(1, ...datos.map(d => Math.max(d[1][0] || 0, d[1][1] || 0)));
	datos.forEach((d, i) => {
		const y = arriba + i * filaAlto, h = filaAlto * 0.72, yb = y + (filaAlto - h) / 2;
		ctx.fillStyle = TINTA; ctx.font = `13px ${FUENTE}`; ctx.textAlign = 'left'; texto(ctx, d[0], margen, y + filaAlto / 2, etq - 4);
		const [m, f] = [d[1][0] || 0, d[1][1] || 0];
		const wm = mitad * m / max, wf = mitad * f / max;
		ctx.fillStyle = PIR_M; ctx.fillRect(centro - wm, yb, Math.max(wm, 1), h);
		ctx.fillStyle = PIR_F; ctx.fillRect(centro, yb, Math.max(wf, 1), h);
		ctx.font = `700 12px ${FUENTE}`;
		for (const [v, w, izquierda] of [[m, wm, true], [f, wf, false]]) {
			const t = v.toLocaleString('es-PE'), tw = ctx.measureText(t).width + 10;
			if (w >= tw) { ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t, izquierda ? centro - w / 2 : centro + w / 2, y + filaAlto / 2); }
			else { ctx.fillStyle = GRIS; ctx.textAlign = izquierda ? 'right' : 'left'; ctx.fillText(t, izquierda ? centro - w - 4 : centro + w + 4, y + filaAlto / 2); }
		}
		ctx.textAlign = 'left';
	});
	ctx.strokeStyle = TINTA; ctx.lineWidth = 1.2;
	ctx.beginPath(); ctx.moveTo(centro, arriba - 4); ctx.lineTo(centro, arriba + datos.length * filaAlto + 4); ctx.stroke();
	if (fig) {
		const yf = arriba + datos.length * filaAlto / 2, tam = Math.min(filaAlto * 1.7, 74);
		persona(ctx, margen + etq + fig / 2, yf, tam, PIR_M, false);
		persona(ctx, ancho - margen - fig / 2, yf, tam, PIR_F, true);
	}
	return c;
}

function persona(ctx, x, y, alto, color, mujer) {
	const u = alto / 10;
	ctx.fillStyle = color; ctx.strokeStyle = color; ctx.globalAlpha = 0.85;
	ctx.beginPath(); ctx.arc(x, y - 3.9 * u, 1.1 * u, 0, 2 * Math.PI); ctx.fill();
	ctx.beginPath();
	if (mujer) { ctx.moveTo(x - 1.1 * u, y - 2.5 * u); ctx.lineTo(x + 1.1 * u, y - 2.5 * u); ctx.lineTo(x + 2.1 * u, y + 1.4 * u); ctx.lineTo(x - 2.1 * u, y + 1.4 * u); ctx.closePath(); }
	else ctx.rect(x - 1.2 * u, y - 2.6 * u, 2.4 * u, 4.2 * u);
	ctx.fill();
	ctx.lineWidth = 0.8 * u; ctx.lineCap = 'round';
	for (const [x1, y1, x2, y2] of [[-1.4, -2.1, -1.9, 0.6], [1.4, -2.1, 1.9, 0.6], [-0.6, 1.6, -0.6, 4.8], [0.6, 1.6, 0.6, 4.8]]) {
		ctx.beginPath(); ctx.moveTo(x + x1 * u, y + y1 * u); ctx.lineTo(x + x2 * u, y + y2 * u); ctx.stroke();
	}
	ctx.globalAlpha = 1;
}
