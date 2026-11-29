/* ============================================================
   QuimicApp · visualizaciones
   SVG dibujado a mano, sin librerías. Todo lo que se pinta sale
   del objeto de resultados del motor: aquí no se inventa un dato.
   ============================================================ */
'use strict';

const SVGNS = 'http://www.w3.org/2000/svg';
const sv = (t, attrs) => {
  const n = document.createElementNS(SVGNS, t);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
};
const menosMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/* mismo formato de gramos que el resto de la página, con separador de miles */
const gTxt = v => (v * 1000).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' g';
const tinta = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

/* ------------------------------------------------ números que suben */
const FMT = {};
function animarValor(nodo, valor, formato) {
  if (!nodo) return;
  const fmt = FMT[formato] || (v => String(v));
  if (!isFinite(valor)) { nodo.textContent = '—'; nodo._v = null; return; }
  const desde = typeof nodo._v === 'number' ? nodo._v : valor;
  nodo._v = valor;
  if (nodo._raf) { cancelAnimationFrame(nodo._raf); nodo._raf = null; }
  clearTimeout(nodo._to);
  /* document.hidden: en una pestaña en segundo plano rAF no corre, así que
     se escribe el valor final de una vez en lugar de dejarlo congelado. */
  if (menosMovimiento() || document.hidden || Math.abs(valor - desde) < 1e-9) {
    nodo.textContent = fmt(valor);
    return;
  }
  const t0 = performance.now(), dur = 420;
  const paso = t => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    nodo.textContent = fmt(desde + (valor - desde) * e);
    if (k < 1) nodo._raf = requestAnimationFrame(paso); else nodo._raf = null;
  };
  nodo._raf = requestAnimationFrame(paso);
  /* red de seguridad: si la animación no llega a correr, el número acaba bien */
  nodo._to = setTimeout(() => {
    if (nodo._v === valor && nodo._raf !== null) {
      cancelAnimationFrame(nodo._raf); nodo._raf = null;
      nodo.textContent = fmt(valor);
    }
  }, dur + 120);
}

/* Detiene cualquier animación pendiente del nodo y escribe un texto fijo.
   Sin esto, un rAF en vuelo repinta el número viejo encima del aviso. */
function limpiarValor(nodo, texto) {
  if (!nodo) return;
  if (nodo._raf) { cancelAnimationFrame(nodo._raf); nodo._raf = null; }
  clearTimeout(nodo._to);
  nodo._v = null;
  nodo.textContent = texto;
}

/* ------------------------------------------------ utilidades de trazo */
function curvaS(x1, y1, x2, y2) {
  const dx = (x2 - x1) * 0.5;
  return `C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
function cinta(xa, ya1, ya2, xb, yb1, yb2) {
  return `M ${xa} ${ya1} ${curvaS(xa, ya1, xb, yb1)} L ${xb} ${yb2} ${curvaS(xb, yb2, xa, ya2)} Z`;
}

/* ============================================================
   Sankey del proceso: una sola corriente que se estrecha etapa
   tras etapa. Lo que entra y lo que se separa se ve por arriba.
   ============================================================ */
function sankey(svg, r) {
  svg.textContent = '';
  const W = 1120, H = 404, y0 = 330, HMAX = 164;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  const maxM = Math.max(r.cao_i, r.e_mol, r.e_mez, r.c_b, 1e-9);
  const s = HMAX / maxM;
  const ty = m => y0 - m * s;
  const grosor = m => Math.max(m * s, 2.5);

  const P = [
    [96, r.cao_i], [180, r.cao_i],
    [235, r.cao_p],
    [395, r.cao_p], [455, r.e_mol],
    [560, r.e_mol], [615, r.c_m],
    [700, r.c_m], [750, r.e_mez],
    [840, r.e_mez], [880, r.c_b],
    [920, r.c_b], [960, r.c_f], [1020, r.c_f]
  ];

  const defs = sv('defs');
  const grad = sv('linearGradient', { id: 'vetaCacao', x1: '0', y1: '0', x2: '1', y2: '0' });
  grad.append(sv('stop', { offset: '0', 'stop-color': tinta('--cobre') }),
              sv('stop', { offset: '1', 'stop-color': tinta('--cacao') }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  /* franjas de etapa */
  const ETAPAS = [[96, 395, 'Tostar y pelar'], [395, 700, 'Moler'],
                  [700, 920, 'Mezclar y batir'], [920, 1020, 'Moldear · congelar · desmoldar']];
  ETAPAS.forEach(([a, b, nombre], i) => {
    svg.appendChild(sv('rect', { x: a, y: y0 + 13, width: b - a - 8, height: 3, rx: 1.5,
      fill: tinta('--cobre'), opacity: i % 2 ? .35 : .7 }));
    const t = sv('text', { x: a + 2, y: y0 + 34, class: 'sankey__etapa' });
    t.textContent = nombre;
    svg.appendChild(t);
  });

  /* cuerpo de la corriente */
  let d = `M 96 ${y0} L 96 ${ty(P[0][1])} `;
  for (let i = 1; i < P.length; i++) {
    const [x1, m1] = P[i - 1], [x2, m2] = P[i];
    d += (Math.abs(m1 - m2) < 1e-12) ? `L ${x2} ${ty(m2)} ` : curvaS(x1, ty(m1), x2, ty(m2)) + ' ';
  }
  d += `L 1020 ${y0} Z`;
  const cuerpo = sv('path', { d, fill: 'url(#vetaCacao)', opacity: '.92' });
  svg.appendChild(cuerpo);

  /* lo que entra y lo que se separa */
  const RAMAS = [
    { tipo: 'sale',  i: 1, v: r.cas + r.r1, et: 'Cáscara + R₁',
      detalle: `Cáscara ${gTxt(r.cas)} · Residuo R₁ ${gTxt(r.r1)}`,
      bx: 300, by: 52, anchor: 'start' },
    { tipo: 'entra', i: 3, v: r.az + r.can, et: 'Azúcar + canela',
      detalle: `Azúcar ${gTxt(r.az)} · Canela ${gTxt(r.can)}`,
      bx: 332, by: 116, anchor: 'end' },
    { tipo: 'sale',  i: 5, v: r.r2, et: 'Residuo R₂', detalle: 'Se queda en el molino',
      bx: 700, by: 52, anchor: 'start' },
    { tipo: 'entra', i: 7, v: r.ac, et: 'Aceite de coco', detalle: 'Se incorpora al batir',
      bx: 626, by: 116, anchor: 'end' },
    { tipo: 'sale',  i: 9, v: r.r3, et: 'Residuo R₃', detalle: 'Se queda en el bowl y las aspas',
      bx: 946, by: 52, anchor: 'start' },
    { tipo: 'sale',  i: 11, v: r.r4, et: 'Residuo R₄', detalle: 'Moldes y desmoldado',
      bx: 1048, by: 116, anchor: 'end' }
  ];
  for (const ram of RAMAS) {
    const [xa, m1] = P[ram.i], [xb, m2] = P[ram.i + 1];
    const gr = grosor(Math.abs(m2 - m1));
    const sale = ram.tipo === 'sale';
    const color = sale ? tinta('--teja') : tinta('--oliva');
    const xBanda = sale ? xa : xb;
    const yTop = Math.min(ty(m1), ty(m2));
    const path = sv('path', {
      d: cinta(ram.bx, ram.by, ram.by + gr, xBanda, yTop, yTop + gr),
      fill: color, opacity: sale ? '.55' : '.45'
    });
    path.appendChild(sv('title')).textContent =
      `${ram.et}: ${gTxt(ram.v)} · ${ram.detalle}`;
    svg.appendChild(path);
    svg.appendChild(sv('rect', { x: ram.bx - 3.5, y: ram.by, width: 7, height: gr, rx: 2.5, fill: color }));
    const dx = ram.anchor === 'start' ? 11 : -11;
    const t = sv('text', { x: ram.bx + dx, y: ram.by + 1, class: 'sankey__rama',
                           'text-anchor': ram.anchor, fill: color });
    t.textContent = ram.et;
    const t2 = sv('text', { x: ram.bx + dx, y: ram.by + 17, class: 'sankey__ramaDato',
                            'text-anchor': ram.anchor, fill: color });
    t2.textContent = gTxt(ram.v);
    svg.append(t, t2);
  }

  /* extremos */
  const marca = (x, m, texto, sub, anchor, color) => {
    const grp = sv('g');
    grp.appendChild(sv('rect', { x: anchor === 'end' ? x : x - 6, y: ty(m), width: 6,
                                 height: Math.max(m * s, 2), rx: 2, fill: color }));
    const t1 = sv('text', { x: anchor === 'end' ? x - 12 : x + 12, y: ty(m) + Math.max(m * s, 14) / 2 - 2,
                            class: 'sankey__extremo', 'text-anchor': anchor === 'end' ? 'end' : 'start' });
    t1.textContent = texto;
    const t2 = sv('text', { x: anchor === 'end' ? x - 12 : x + 12, y: ty(m) + Math.max(m * s, 14) / 2 + 14,
                            class: 'sankey__extremoDato', 'text-anchor': anchor === 'end' ? 'end' : 'start' });
    t2.textContent = sub;
    grp.append(t1, t2);
    svg.appendChild(grp);
  };
  marca(96, r.cao_i, 'Cacao', gTxt(r.cao_i), 'end', tinta('--cobre'));
  marca(1020, r.c_f, 'Chocolate', gTxt(r.c_f), 'start', tinta('--cobre-claro'));

  if (!menosMovimiento()) {
    const largo = 1200;
    cuerpo.style.clipPath = 'none';
    cuerpo.animate([{ opacity: 0.2 }, { opacity: 0.92 }], { duration: 320, easing: 'ease-out' });
  }
}

/* ============================================================
   Dona: a dónde va la materia que entra
   ============================================================ */
function dona(svg, r) {
  svg.textContent = '';
  const S = 220, c = S / 2, R = 92, gr = 26;
  svg.setAttribute('viewBox', `0 0 ${S} ${S}`);
  const partes = [
    ['Chocolate', r.c_f, tinta('--cacao')],
    ['Cáscara', r.cas, tinta('--caramelo')],
    ['Residuos', r.r_t, tinta('--teja')]
  ];
  const total = partes.reduce((a, [, v]) => a + v, 0) || 1;
  let a0 = -Math.PI / 2;
  svg.appendChild(sv('circle', { cx: c, cy: c, r: R, fill: 'none',
    stroke: tinta('--crema-honda'), 'stroke-width': gr }));
  for (const [nombre, v, color] of partes) {
    const ang = (v / total) * Math.PI * 2;
    if (ang <= 0) { a0 += ang; continue; }
    const a1 = a0 + ang;
    const x0 = c + R * Math.cos(a0), y0 = c + R * Math.sin(a0);
    const x1 = c + R * Math.cos(a1), y1 = c + R * Math.sin(a1);
    const arco = sv('path', {
      d: `M ${x0} ${y0} A ${R} ${R} 0 ${ang > Math.PI ? 1 : 0} 1 ${x1} ${y1}`,
      fill: 'none', stroke: color, 'stroke-width': gr, 'stroke-linecap': 'butt'
    });
    arco.appendChild(sv('title')).textContent =
      `${nombre}: ${(v * 1000).toFixed(1)} g · ${(v / total * 100).toFixed(2)} %`;
    svg.appendChild(arco);
    a0 = a1;
  }
  const t = sv('text', { x: c, y: c - 2, 'text-anchor': 'middle', class: 'dona__cifra' });
  t.textContent = (r.rend * 100).toFixed(2) + ' %';
  const t2 = sv('text', { x: c, y: c + 20, 'text-anchor': 'middle', class: 'dona__pie' });
  t2.textContent = 'rendimiento';
  svg.append(t, t2);
}

/* ============================================================
   Barras: masa perdida por etapa, con su dinero
   ============================================================ */
function barrasPerdidas(cont, r) {
  cont.textContent = '';
  const max = Math.max(...r.etapas.map(e => e.pierde), 1e-9);
  for (const e of r.etapas) {
    const fila = document.createElement('div');
    fila.className = 'barra';
    fila.innerHTML =
      `<span class="barra__nombre">${e.n}</span>` +
      `<span class="barra__pista"><span class="barra__relleno"></span></span>` +
      `<span class="barra__masa">${(e.pierde * 1000).toFixed(1)} g</span>` +
      `<span class="barra__dinero">$${e.dinero.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>`;
    cont.appendChild(fila);
    const rel = fila.querySelector('.barra__relleno');
    const ancho = (e.pierde / max) * 100;
    if (menosMovimiento()) rel.style.width = ancho + '%';
    else requestAnimationFrame(() => { rel.style.width = ancho + '%'; });
  }
}

/* ============================================================
   Barra apilada: en qué se va el dinero del lote
   ============================================================ */
function barraCostos(cont, r, E, unit) {
  cont.textContent = '';
  const partes = [
    ['Cacao', r.cao_i * unit(E, 'cacao') * E.fact.cacao, '--cacao'],
    ['Azúcar', r.az * unit(E, 'az') * E.fact.az, '--caramelo'],
    ['Canela', r.can * unit(E, 'can') * E.fact.can, '--teja'],
    ['Aceite', r.ac * unit(E, 'ac') * E.fact.ac, '--oliva'],
    ['Empaque', r.costoEmp, '--cobre'],
    ['Gas y luz', r.costoOtros, '--crema-honda'],
    ['Fijos', r.costoFijo, '--tinta-suave']
  ].filter(p => p[1] > 0);
  const total = partes.reduce((a, p) => a + p[1], 0) || 1;

  const pista = document.createElement('div');
  pista.className = 'apilada';
  for (const [nombre, v, color] of partes) {
    const seg = document.createElement('span');
    seg.className = 'apilada__seg';
    seg.style.background = tinta(color);
    seg.style.width = (v / total * 100) + '%';
    seg.title = `${nombre}: $${v.toFixed(2)} · ${(v / total * 100).toFixed(1)} %`;
    pista.appendChild(seg);
  }
  cont.appendChild(pista);

  const leyenda = document.createElement('ul');
  leyenda.className = 'leyenda';
  for (const [nombre, v, color] of partes) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="leyenda__punto" style="background:${tinta(color)}"></span>` +
      `<span class="leyenda__nombre">${nombre}</span>` +
      `<span class="leyenda__valor">$${v.toFixed(2)}</span>` +
      `<span class="leyenda__pct">${(v / total * 100).toFixed(1)} %</span>`;
    leyenda.appendChild(li);
  }
  cont.appendChild(leyenda);
}

/* ============================================================
   Las piezas que salen del lote, dibujadas
   ============================================================ */
function piezas(cont, r, piezaG) {
  cont.textContent = '';
  const n = r.piezasEnteras;
  const MAX = 96;
  const porGlifo = n > MAX ? Math.ceil(n / MAX) : 1;
  const dibujar = Math.min(n, Math.ceil(n / porGlifo));
  const ancho = dibujar <= 16 ? 62 : dibujar <= 40 ? 46 : dibujar <= 70 ? 36 : 30;
  cont.style.setProperty('--pieza-w', ancho + 'px');
  for (let i = 0; i < dibujar; i++) {
    const s = sv('svg', { viewBox: '0 0 30 22', class: 'pieza', 'aria-hidden': 'true' });
    s.append(
      sv('rect', { x: '1.2', y: '1.2', width: '27.6', height: '19.6', rx: '3', fill: tinta('--cacao') }),
      sv('path', { d: 'M15 1.2 V20.8 M1.2 11 H28.8', stroke: tinta('--cobre'), 'stroke-width': '1.1', opacity: '.75' }),
      sv('rect', { x: '1.2', y: '1.2', width: '27.6', height: '5', rx: '3', fill: tinta('--cobre'), opacity: '.28' })
    );
    if (!menosMovimiento()) s.style.animationDelay = Math.min(i * 8, 500) + 'ms';
    cont.appendChild(s);
  }
  const pie = document.createElement('p');
  pie.className = 'piezas__pie';
  pie.textContent = porGlifo > 1
    ? `${n.toLocaleString('es-MX')} piezas de ${piezaG} g · cada tableta dibujada representa ${porGlifo}`
    : `${n.toLocaleString('es-MX')} piezas de ${piezaG} g`;
  cont.appendChild(pie);
}
