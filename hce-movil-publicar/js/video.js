// Video del gráfico: el gráfico en 3D da una vuelta completa y lenta (10 s) sobre fondo oscuro con luces tenues desde atrás
// y bordes oscurecidos. Las etiquetas y los nombres se dibujan siempre de frente y en una leyenda fija, para que se lean.
import { COLORES } from './graficos.js';

const ANCHO = 720, ALTO = 960, FPS = 30, DURACION = 10; // segundos: una vuelta lenta (03/12: dos vueltas resultaban muy rápidas)
const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const num = n => (Math.round((n || 0) * 10) / 10).toLocaleString('es-PE');

export const puedeVideo = g => !g.mapa && (typeof VideoEncoder !== 'undefined' || (typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream));

function tipoVideo() {
	for (const t of ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'])
		if (MediaRecorder.isTypeSupported(t)) return t;
	return '';
}

function matiz(color, f) {
	const m = /^#(..)(..)(..)$/.exec(color);
	if (!m) return color;
	return 'rgb(' + m.slice(1).map(x => { const v = parseInt(x, 16); return Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)))); }).join(',') + ')';
}
const recortar = (t, n) => (t.length > n ? t.slice(0, n - 1) + '…' : t);

// ---------- Escena ----------

// Prepara las piezas: barras (categorías o categorías × series) o una dona
function escena(g) {
	const dona = /^torta/.test(g.tipo || '');
	let items;
	if (g.series) {
		// Serie en el tiempo o más de 12 grupos: todos los períodos, con las series apiladas en una sola columna
		const largo = g.temporal || g.datos.length > 12;
		const cats = largo ? g.datos.slice(-60) : g.datos.slice(0, 12);
		items = [];
		cats.forEach((d, i) => g.series.forEach((s, k) => items.push({ grupo: i, nombre: d[0], serie: s.nombre, valor: d[1][k] || 0, color: s.color || COLORES[k % COLORES.length] })));
		return { dona: false, items, cats: cats.map(d => d[0]), series: g.series, apilado: largo || /apil/.test(g.tipo || ''), temporal: largo };
	}
	// Serie en el tiempo (semanas epidemiológicas, meses, días): se muestran todos los períodos, también los de cero
	const ordenado = g.datos.every((d, i) => !i || g.datos[i - 1][1] >= d[1]);
	if (!dona && g.datos.length > 8 && (g.temporal || !ordenado)) {
		const datos = g.datos.slice(-60);
		const max = Math.max(...datos.map(d => d[1] || 0));
		const base = (g.colorDe && g.colorDe(datos[0][0])) || COLORES[0];
		items = datos.map((d, i) => ({ grupo: i, nombre: d[0], valor: d[1] || 0, color: (d[1] || 0) === max && max > 0 ? COLORES[3 % COLORES.length] : base }));
		return { dona: false, temporal: true, items, cats: datos.map(d => d[0]) };
	}
	let datos = g.datos.filter(d => d[1] > 0);
	if (!dona) datos = datos.slice(0, 8);
	else if (datos.length > 8) { const o = datos.slice().sort((a, b) => b[1] - a[1]); datos = o.slice(0, 7).concat([['Otros', o.slice(7).reduce((a, d) => a + d[1], 0)]]); }
	items = datos.map((d, i) => ({ grupo: i, nombre: d[0], valor: d[1], color: (g.colorDe && g.colorDe(d[0])) || COLORES[i % COLORES.length] }));
	return { dona, items, cats: datos.map(d => d[0]) };
}

// Proyección: giro en el eje vertical (ang) y cámara inclinada (inc)
function camara(ang, inc, cx, cy, f, dist) {
	const ca = Math.cos(ang), sa = Math.sin(ang), ci = Math.cos(inc), si = Math.sin(inc);
	const rotar = ([x, y, z]) => { const x1 = x * ca + z * sa, z1 = -x * sa + z * ca; return [x1, y * ci - z1 * si, y * si + z1 * ci]; };
	const proy = v => { const [x1, y2, z2] = rotar(v); const p = dist - z2; return [cx + f * x1 / p, cy - f * y2 / p, p]; };
	// Cara de frente a la cámara (que está en el eje z, a la distancia dist)
	proy.deFrente = (normal, punto) => { const n = rotar(normal), q = rotar(punto); return n[0] * -q[0] + n[1] * -q[1] + n[2] * (dist - q[2]) > 0; };
	return proy;
}

function caras(esc, crecer) {
	const polis = [], etiquetas = [];
	if (esc.dona) {
		const total = esc.items.reduce((a, d) => a + d.valor, 0);
		const R = 4.2, r = 2.5, alto = 0.9 * crecer + 0.05;
		let a0 = -Math.PI / 2;
		for (const it of esc.items) {
			const a1 = a0 + 2 * Math.PI * it.valor / total;
			const pasos = Math.max(2, Math.ceil((a1 - a0) / (Math.PI / 30)));
			for (let k = 0; k < pasos; k++) {
				const b0 = a0 + (a1 - a0) * k / pasos, b1 = a0 + (a1 - a0) * (k + 1) / pasos;
				const P = (rad, a, y) => [rad * Math.cos(a), y, rad * Math.sin(a)];
				polis.push({ p: [P(r, b0, alto), P(R, b0, alto), P(R, b1, alto), P(r, b1, alto)], color: it.color, luz: -0.05, normal: [0, 1, 0] });
				polis.push({ p: [P(R, b0, 0), P(R, b1, 0), P(R, b1, alto), P(R, b0, alto)], color: it.color, luz: -0.15, normal: [Math.cos((b0 + b1) / 2), 0, Math.sin((b0 + b1) / 2)] });
				polis.push({ p: [P(r, b1, 0), P(r, b0, 0), P(r, b0, alto), P(r, b1, alto)], color: it.color, luz: -0.4, normal: [-Math.cos((b0 + b1) / 2), 0, -Math.sin((b0 + b1) / 2)] });
			}
			const m = (a0 + a1) / 2;
			etiquetas.push({ pos: [(R + 0.9) * Math.cos(m), alto + 0.3, (R + 0.9) * Math.sin(m)], arriba: `${Math.round(100 * it.valor / total)} %`, abajo: num(it.valor), color: it.color });
			a0 = a1;
		}
		return { polis, etiquetas, radioPiso: 5.6 };
	}
	const grupos = esc.cats.length, porGrupo = esc.series && !esc.apilado ? esc.series.length : 1;
	// Apilado: cada serie empieza donde termina la anterior en la misma columna
	const totales = esc.cats.map((_, i) => esc.items.filter(it => it.grupo === i).reduce((a, it) => a + it.valor, 0));
	const debajo = new Map(), acum = esc.cats.map(() => 0);
	if (esc.apilado) esc.items.forEach(it => { debajo.set(it, acum[it.grupo]); acum[it.grupo] += it.valor; });
	const max = Math.max(...(esc.apilado ? totales : esc.items.map(i => i.valor)), 1);
	const ancho = esc.temporal ? 11 : 9, paso = ancho / grupos, w = Math.min(1.5, paso * (esc.temporal ? 0.8 : 0.62) / porGrupo), H = 5.2;
	// En una serie larga solo se rotulan los valores más altos (si no, los números se tapan)
	const altos = esc.apilado ? new Set(totales.map((t, i) => [t, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).filter(x => x[0] > 0).map(x => x[1])) : null;
	const rotular = esc.temporal && !esc.apilado && grupos > 15 ? new Set(esc.items.slice().sort((a, b) => b.valor - a.valor).slice(0, 3).filter(i => i.valor > 0)) : null;
	esc.items.forEach(it => {
		if (esc.apilado && !it.valor) return;
		const k = esc.series && !esc.apilado ? esc.series.findIndex(s => s.nombre === it.serie) : 0;
		const x0 = -ancho / 2 + paso * (it.grupo + 0.5) - (w * porGrupo) / 2 + w * k, x1 = x0 + w * 0.9;
		const base = esc.apilado ? H * debajo.get(it) / max * crecer : 0;
		const z0 = -w * 0.45, z1 = w * 0.45, h = Math.max(0.04, H * it.valor / max * crecer), y0 = -H / 2 + base, y1 = y0 + h;
		const c = it.color;
		polis.push({ p: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], color: c, luz: 0.12, normal: [0, 1, 0] });
		polis.push({ p: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], color: c, luz: 0, normal: [0, 0, 1] });
		polis.push({ p: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], color: c, luz: -0.2, normal: [0, 0, -1] });
		polis.push({ p: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], color: c, luz: -0.3, normal: [1, 0, 0] });
		polis.push({ p: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], color: c, luz: -0.3, normal: [-1, 0, 0] });
		// Encima de cada barra solo el número (los nombres van en la leyenda, siempre legibles)
		if (esc.apilado) return;
		if ((!rotular || rotular.has(it)) && !(esc.temporal && !it.valor)) etiquetas.push({ pos: [(x0 + x1) / 2, y1 + 0.45, 0], arriba: num(it.valor), abajo: '', color: c });
	});
	// Apilado: el total encima de las columnas más altas (o de todas si son pocas)
	if (esc.apilado) totales.forEach((t, i) => { if (t > 0 && (grupos <= 12 || altos.has(i))) etiquetas.push({ pos: [-ancho / 2 + paso * (i + 0.5), -H / 2 + H * t / max * crecer + 0.45, 0], arriba: num(t), abajo: '', color: '#fff' }); });
	// Serie en el tiempo: el nombre de algunos períodos al pie, repartidos
	if (esc.temporal) {
		const cada = Math.ceil(grupos / 7);
		esc.cats.forEach((nombre, i) => { if (i % cada === 0 || i === grupos - 1) etiquetas.push({ pos: [-ancho / 2 + paso * (i + 0.5), -H / 2 - 0.6, w], arriba: '', abajo: recortar(String(nombre), 10), color: '#fff' }); });
	}
	// Con series: el nombre de cada grupo al pie de sus barras
	if (esc.series && !esc.temporal) esc.cats.forEach((nombre, i) => etiquetas.push({ pos: [-ancho / 2 + paso * (i + 0.5), -H / 2 - 0.6, w * 1.2], arriba: '', abajo: recortar(nombre, 14), color: '#fff' }));
	return { polis, etiquetas, radioPiso: 6.2, pisoY: -H / 2 };
}

// ---------- Dibujo de un cuadro ----------

function cuadro(ctx, g, esc, t, subtitulo) {
	const T = t / DURACION;
	// Una vuelta completa en 10 s a velocidad pareja (36° por segundo; antes eran dos vueltas, 72° por segundo)
	const ang = T * 2 * Math.PI;
	const crecer = Math.min(1, t / 1.4) ** 0.6;
	const opac = Math.min(1, t / 0.6, (DURACION - t) / 0.6);
	// Fondo oscuro
	ctx.globalAlpha = 1;
	ctx.fillStyle = '#05080f';
	ctx.fillRect(0, 0, ANCHO, ALTO);
	// Luces tenues proyectadas desde atrás, que se mueven despacio
	const luces = [['rgba(40,110,200,', 0.30, -0.22, 0.38], ['rgba(40,170,150,', 0.22, 0.26, 0.33], ['rgba(230,160,60,', 0.14, 0.02, 0.22]];
	luces.forEach(([c, a, dx, dy], i) => {
		const x = ANCHO * (0.5 + dx + 0.06 * Math.sin(ang * 0.5 + i * 2)), y = ALTO * (dy + 0.03 * Math.cos(ang * 0.5 + i));
		const gr = ctx.createRadialGradient(x, y, 0, x, y, ANCHO * 0.75);
		gr.addColorStop(0, c + a + ')'); gr.addColorStop(1, c + '0)');
		ctx.fillStyle = gr; ctx.fillRect(0, 0, ANCHO, ALTO);
	});
	const cx = ANCHO / 2, cy = ALTO * 0.43, f = ANCHO * 1.32, dist = 17;
	const proy = camara(ang, esc.dona ? 0.62 : 0.3, cx, cy, f, dist);
	const { polis, etiquetas, radioPiso, pisoY = 0 } = caras(esc, crecer);
	// Piso circular con brillo
	const piso = Array.from({ length: 64 }, (_, i) => proy([radioPiso * Math.cos(i / 64 * 2 * Math.PI), pisoY - 0.02, radioPiso * Math.sin(i / 64 * 2 * Math.PI)]));
	ctx.beginPath(); piso.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
	const gp = ctx.createRadialGradient(cx, cy + 60, 10, cx, cy + 60, ANCHO * 0.55);
	gp.addColorStop(0, 'rgba(90,140,220,0.28)'); gp.addColorStop(1, 'rgba(20,30,50,0.05)');
	ctx.fillStyle = gp; ctx.fill();
	ctx.strokeStyle = 'rgba(140,180,255,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
	// Caras de atrás hacia adelante
	const luz = [-0.4, 0.75, 0.55];
	const lista = polis.map(pl => {
		const pts = pl.p.map(proy);
		return { pl, pts, prof: pts.reduce((a, p) => a + p[2], 0) / pts.length };
	});
	lista.sort((a, b) => b.prof - a.prof);
	for (const { pl, pts } of lista) {
		// Cara de espaldas a la cámara: no se dibuja
		const n = pl.normal;
		const centro = [0, 1, 2].map(k => pl.p.reduce((a, q) => a + q[k], 0) / pl.p.length);
		if (!proy.deFrente(n, centro)) continue;
		const giro = [n[0] * Math.cos(ang) + n[2] * Math.sin(ang), n[1], -n[0] * Math.sin(ang) + n[2] * Math.cos(ang)];
		const brillo = pl.luz + 0.35 * (giro[0] * luz[0] + giro[1] * luz[1] + giro[2] * luz[2]);
		ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
		ctx.fillStyle = matiz(pl.color, Math.max(-0.6, Math.min(0.45, brillo)));
		ctx.fill();
		ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; ctx.stroke();
	}
	// Etiquetas siempre de frente, con sombra para que se lean sobre cualquier color
	if (crecer > 0.6) {
		const e = etiquetas.map(x => ({ ...x, p: proy(x.pos) })).sort((a, b) => b.p[2] - a.p[2]);
		ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
		for (const x of e) {
			const esc2 = Math.max(0.75, Math.min(1.25, dist / x.p[2]));
			ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 8;
			ctx.fillStyle = '#ffffff'; ctx.font = `800 ${Math.round(32 * esc2)}px ${FUENTE}`;
			if (x.arriba) ctx.fillText(x.arriba, x.p[0], x.p[1]);
			if (x.abajo) { ctx.fillStyle = 'rgba(230,238,250,0.92)'; ctx.font = `600 ${Math.round(19 * esc2)}px ${FUENTE}`; ctx.fillText(x.abajo, x.p[0], x.p[1] + 24 * esc2); }
			ctx.shadowBlur = 0;
		}
	}
	// Bordes oscurecidos (viñeta)
	const v = ctx.createRadialGradient(cx, ALTO * 0.45, ANCHO * 0.35, cx, ALTO * 0.45, ANCHO * 0.95);
	v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.85)');
	ctx.fillStyle = v; ctx.fillRect(0, 0, ANCHO, ALTO);
	// Título
	ctx.textAlign = 'center'; ctx.textBaseline = 'top';
	ctx.fillStyle = '#ffffff'; ctx.font = `800 36px ${FUENTE}`;
	ctx.fillText(recortar(g.titulo || '', 34), cx, 34);
	ctx.fillStyle = 'rgba(200,215,240,0.85)'; ctx.font = `500 22px ${FUENTE}`;
	ctx.fillText(recortar(subtitulo || '', 52), cx, 80);
	// Leyenda fija: color, nombre y cantidad
	leyenda(ctx, esc);
	ctx.fillStyle = 'rgba(200,215,240,0.55)'; ctx.font = `500 16px ${FUENTE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
	ctx.fillText('HCE Móvil', cx, ALTO - 14);
	// Entrada y salida en negro
	if (opac < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, opac)})`; ctx.fillRect(0, 0, ANCHO, ALTO); }
}

// En una serie larga la leyenda resume: total, período más alto, promedio y número de períodos
function resumenTemporal(esc) {
	const v = esc.items.map(i => i.valor), total = v.reduce((a, x) => a + x, 0);
	const alto = esc.items.reduce((a, i) => (i.valor > a.valor ? i : a), esc.items[0]);
	const gris = 'rgba(200,215,240,0.9)';
	return [
		{ color: esc.items[0].color, nombre: 'Total', valor: total },
		{ color: alto.color, nombre: 'Más alto: ' + alto.nombre, valor: alto.valor },
		{ color: gris, nombre: 'Promedio por período', valor: total / v.length },
		{ color: gris, nombre: 'Períodos', valor: v.length },
	];
}

function leyenda(ctx, esc) {
	const filas = esc.series
		? esc.series.map((s, k) => ({ color: s.color || COLORES[k % COLORES.length], nombre: s.nombre, valor: esc.items.filter(i => i.serie === s.nombre).reduce((a, i) => a + i.valor, 0) }))
		: esc.temporal ? resumenTemporal(esc)
		: esc.items.map(i => ({ color: i.color, nombre: i.nombre, valor: i.valor }));
	const total = filas.reduce((a, f) => a + f.valor, 0);
	const dos = filas.length > 4;
	const alto = 40, y0 = ALTO - 50 - Math.ceil(filas.length / (dos ? 2 : 1)) * alto;
	const anchoCol = dos ? (ANCHO - 80) / 2 : ANCHO - 120;
	ctx.fillStyle = 'rgba(8,14,26,0.72)';
	ctx.beginPath(); ctx.roundRect?.(30, y0 - 14, ANCHO - 60, ALTO - 50 - y0 + 10, 16); ctx.fill();
	ctx.textBaseline = 'middle';
	filas.forEach((f, i) => {
		const col = dos ? i % 2 : 0, fila = dos ? Math.floor(i / 2) : i;
		const x = (dos ? 50 : 60) + col * (anchoCol + 20), y = y0 + fila * alto + alto / 2 - 6;
		ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(x + 9, y, 9, 0, 2 * Math.PI); ctx.fill();
		ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = `600 ${dos ? 19 : 22}px ${FUENTE}`;
		ctx.fillText(recortar(f.nombre, dos ? 20 : 34), x + 26, y);
		ctx.textAlign = 'right'; ctx.font = `800 ${dos ? 19 : 22}px ${FUENTE}`;
		ctx.fillText(`${num(f.valor)}${esc.dona || !esc.series ? '' : ''}`, x + anchoCol - (esc.dona ? 70 : 0), y);
		if (esc.dona) { ctx.fillStyle = 'rgba(200,215,240,0.8)'; ctx.font = `600 ${dos ? 17 : 20}px ${FUENTE}`; ctx.fillText(`${Math.round(100 * f.valor / total)} %`, x + anchoCol, y); }
	});
	if (esc.series) {
		ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(200,215,240,0.8)'; ctx.font = `500 17px ${FUENTE}`;
		ctx.fillText('', ANCHO / 2, y0 - 34);
	}
}

// ---------- Grabación ----------

// MP4 completo (no fragmentado) con WebCodecs: WhatsApp lo reconoce con sus 10 segundos.
// Si el celular no tiene WebCodecs con H.264, se graba con MediaRecorder.
async function codecH264() {
	if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null;
	for (const codec of ['avc1.42001f', 'avc1.4d001f', 'avc1.640028']) {
		const cfg = { codec, width: ANCHO, height: ALTO, bitrate: 5_000_000, framerate: FPS, avc: { format: 'avc' } };
		try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* sigue con el próximo */ }
	}
	return null;
}

async function grabarWebCodecs(cfg, g, esc, subtitulo, ctx, avance) {
	const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.js');
	const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: ANCHO, height: ALTO, frameRate: FPS }, fastStart: 'in-memory' });
	let error = null;
	const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { error = e; } });
	enc.configure(cfg);
	const total = DURACION * FPS;
	const inicio = performance.now();
	for (let i = 0; i <= total; i++) {
		if (error) throw error;
		// Al ritmo real: la vista previa gira a la misma velocidad que el video (10 s), no en 1 o 2 s
		const espera = inicio + i * 1000 / FPS - performance.now();
		if (espera > 0) await new Promise(r => setTimeout(r, espera));
		cuadro(ctx, g, esc, i / FPS, subtitulo);
		const frame = new VideoFrame(ctx.canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
		enc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
		frame.close();
		avance?.(i / total);
		// Deja respirar la pantalla y al codificador
		while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5));
	}
	await enc.flush();
	if (error) throw error;
	muxer.finalize();
	return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), extension: 'mp4' };
}

function grabarMediaRecorder(g, esc, subtitulo, ctx, avance) {
	return new Promise((ok, mal) => {
		const tipo = tipoVideo();
		let grabador;
		try {
			grabador = new MediaRecorder(ctx.canvas.captureStream(FPS), { ...(tipo ? { mimeType: tipo } : {}), videoBitsPerSecond: 5_000_000 });
		} catch (e) { return mal(e); }
		const partes = [];
		grabador.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
		grabador.onstop = () => {
			const t = grabador.mimeType || tipo || 'video/webm';
			ok({ blob: new Blob(partes, { type: t.split(';')[0] }), extension: t.includes('mp4') ? 'mp4' : 'webm' });
		};
		cuadro(ctx, g, esc, 0, subtitulo);
		grabador.start();
		const inicio = performance.now();
		const paso = () => {
			const t = (performance.now() - inicio) / 1000;
			cuadro(ctx, g, esc, Math.min(t, DURACION), subtitulo);
			avance?.(Math.min(1, t / DURACION));
			if (t < DURACION) requestAnimationFrame(paso);
			else setTimeout(() => grabador.stop(), 150);
		};
		requestAnimationFrame(paso);
	});
}

// Graba el video mostrando el avance en «vista» (un contenedor). Devuelve { blob, extension }.
export async function grabarVideo(g, subtitulo, vista, avance) {
	const lienzo = document.createElement('canvas');
	lienzo.width = ANCHO; lienzo.height = ALTO;
	lienzo.style.width = '100%'; lienzo.style.borderRadius = '12px';
	vista.replaceChildren(lienzo);
	const ctx = lienzo.getContext('2d');
	const esc = escena(g);
	const cfg = await codecH264();
	if (cfg) {
		try { return await grabarWebCodecs(cfg, g, esc, subtitulo, ctx, avance); }
		catch (e) { console.warn('WebCodecs no pudo grabar; se usa MediaRecorder', e); }
	}
	return grabarMediaRecorder(g, esc, subtitulo, ctx, avance);
}
