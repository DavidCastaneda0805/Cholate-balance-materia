/* ============================================================
   Balance de materia · chocolate artesanal
   Motor + interfaz. Todo en kg (SI); se muestra en g donde ayuda.

   El modelo es AFÍN en los kg de cacao que entran:
   toda corriente vale  m·x + b.  Por eso basta evaluar el proceso
   con x=0 y x=1 para poder despejar hacia atrás (desde el chocolate,
   desde las piezas o desde el presupuesto) sin iterar.
   ============================================================ */
'use strict';

/* ---------------------------------------------- calibración del laboratorio */
const LAB = {
  cao_i: 0.151, cas: 0.016, r1: 0.003, cao_p: 0.132,
  az: 0.201, can: 0.005, ac: 0.049,
  c_m: 0.305, c_b: 0.344, c_f: 0.330,
  r2: 0.033, r3: 0.010, r4: 0.014
};
const PCT_LAB = {
  cas: LAB.cas / LAB.cao_i,
  r1:  LAB.r1  / LAB.cao_i,
  r2:  LAB.r2  / (LAB.cao_p + LAB.az + LAB.can),
  r3:  LAB.r3  / (LAB.c_m + LAB.ac),
  r4:  LAB.r4  / LAB.c_b
};
const KG_LAB = { cas: LAB.cas, r1: LAB.r1, r2: LAB.r2, r3: LAB.r3, r4: LAB.r4 };

const ETAPAS_PERDIDA = [
  ['cas', 'Cáscara retirada'],
  ['r1',  'Residuo de tostado y pelado'],
  ['r2',  'Residuo de molienda'],
  ['r3',  'Residuo de mezclado y batido'],
  ['r4',  'Residuo de moldeo, congelado y desmoldeo']
];

const INSUMOS = [
  ['cacao', 'Cacao en grano', 249, 1, 'kg'],
  ['az',    'Azúcar',          25, 0.9, 'kg'],
  ['can',   'Canela molida',  169, 0.25, 'kg'],
  /* 1.66 L de aceite de coco a 0.92 kg/L son 1.527 kg: el balance va en masa,
     así que el precio se captura por kilogramo, no por litro. */
  ['ac',    'Aceite de coco', 252, 1.527, 'kg'],
  ['emp',   'Empaque',         2.5, 1, 'pieza'],
  ['otros', 'Gas, luz y otros', 15, 1, 'kg choc.']
];

/* ---------------------------------------------- estado */
function estadoBase() {
  const perd = {};
  /* Por defecto las pérdidas van en %: con los porcentajes calibrados el lote
     del laboratorio da exactamente las mismas cifras (16.0 g de cáscara, 3.0,
     33.0, 10.0 y 14.0 g de residuo) y además escalan al cambiar el lote.
     El modo kg sigue disponible para dejarlas fijas a mano. */
  for (const [k] of ETAPAS_PERDIDA) perd[k] = { modo: '%', pct: PCT_LAB[k], kg: KG_LAB[k] };
  const precios = {};
  for (const [k, , p, q, u] of INSUMOS) precios[k] = { p, q, u };
  return {
    modo: 'cacao', dato: LAB.cao_i, piezaG: 5,
    rAz: LAB.az / LAB.cao_p, rCan: LAB.can / LAB.cao_p, rAc: LAB.ac / LAB.cao_p,
    ing: {
      az:  { modo: 'prop', kg: LAB.az },
      can: { modo: 'prop', kg: LAB.can },
      ac:  { modo: 'prop', kg: LAB.ac }
    },
    perd, precios,
    fact: { cacao: 1, az: 1, can: 1, ac: 1 },
    margen: 0.30
  };
}
let E = estadoBase();

/* ---------------------------------------------- motor */
const perdida = (s, k, base) => (s.perd[k].modo === '%' ? base * s.perd[k].pct : s.perd[k].kg);
const unit = (s, k) => (s.precios[k].q > 0 ? s.precios[k].p / s.precios[k].q : 0);

function corrida(x, s) {
  const cao_i = x;
  const cas = perdida(s, 'cas', cao_i);
  const r1  = perdida(s, 'r1',  cao_i);
  const cao_p = cao_i - cas - r1;
  const az  = s.ing.az.modo  === 'fija' ? s.ing.az.kg  : cao_p * s.rAz;
  const can = s.ing.can.modo === 'fija' ? s.ing.can.kg : cao_p * s.rCan;
  const ac  = s.ing.ac.modo  === 'fija' ? s.ing.ac.kg  : cao_p * s.rAc;
  const e_mol = cao_p + az + can;
  const r2 = perdida(s, 'r2', e_mol);
  const c_m = e_mol - r2;
  const e_mez = c_m + ac;
  const r3 = perdida(s, 'r3', e_mez);
  const c_b = e_mez - r3;
  const r4 = perdida(s, 'r4', c_b);
  const c_f = c_b - r4;

  const entradas = cao_i + az + can + ac;
  const r_t = r1 + r2 + r3 + r4;
  const noInc = cas + r_t;
  const piezas = s.piezaG > 0 ? (c_f * 1000) / s.piezaG : 0;
  const costoMP = cao_i * unit(s, 'cacao') * s.fact.cacao
                + az    * unit(s, 'az')    * s.fact.az
                + can   * unit(s, 'can')   * s.fact.can
                + ac    * unit(s, 'ac')    * s.fact.ac;
  const costoEmp = piezas * unit(s, 'emp');
  const costoOtros = c_f * unit(s, 'otros');
  const costoTotal = costoMP + costoEmp + costoOtros;

  /* --- reparto del costo entre las corrientes -------------------------------
     El costo viaja con la masa: en cada etapa se divide el costo que entra
     entre los kilogramos que entran, y lo que se va como residuo se lleva
     su parte. Así, dinero perdido + dinero en el producto = costo de la MP. */
  const div = (a, b) => (Math.abs(b) > 1e-12 ? a / b : 0);
  const c1 = unit(s, 'cacao') * s.fact.cacao;                 // $/kg del grano
  const costoPerd1 = (cas + r1) * c1;
  const c2 = div(cao_p * c1 + az * unit(s, 'az') * s.fact.az + can * unit(s, 'can') * s.fact.can, e_mol);
  const costoPerd2 = r2 * c2;
  const c3 = div(c_m * c2 + ac * unit(s, 'ac') * s.fact.ac, e_mez);
  const costoPerd3 = r3 * c3;
  const costoPerd4 = r4 * c3;
  const costoPerdido = costoPerd1 + costoPerd2 + costoPerd3 + costoPerd4;
  const costoEnProducto = c_f * c3;

  return {
    cao_i, cas, r1, cao_p, az, can, ac, e_mol, r2, c_m, e_mez, r3, c_b, r4, c_f,
    entradas, r_t, noInc, piezas,
    costoMP, costoEmp, costoOtros, costoTotal,
    c1, c2, c3, costoPerd1, costoPerd2, costoPerd3, costoPerd4, costoPerdido, costoEnProducto
  };
}

function resolver(s) {
  const f0 = corrida(0, s), f1 = corrida(1, s);
  let x = s.dato, err = null;

  const despeja = (objetivo, a0, a1, queEs) => {
    const d = a1 - a0;
    if (Math.abs(d) < 1e-12) { err = 'Con estas pérdidas el proceso no responde al tamaño del lote: revisa los valores.'; return 0; }
    return (objetivo - a0) / d;
  };

  if (s.modo === 'chocolate')        x = despeja(s.dato, f0.c_f, f1.c_f);
  else if (s.modo === 'piezas')      x = despeja(s.dato * s.piezaG / 1000, f0.c_f, f1.c_f);
  else if (s.modo === 'presupuesto') x = despeja(s.dato, f0.costoMP, f1.costoMP);
  else if (s.modo === 'azucar')      x = despeja(s.dato, f0.az, f1.az);
  else if (s.modo === 'canela')      x = despeja(s.dato, f0.can, f1.can);
  else if (s.modo === 'aceite')      x = despeja(s.dato, f0.ac, f1.ac);

  const r = corrida(x, s);
  r.rend = r.entradas > 0 ? r.c_f / r.entradas : 0;
  r.pctNoInc = r.entradas > 0 ? r.noInc / r.entradas : 0;
  r.cierre = r.entradas - r.c_f - r.cas - r.r_t;
  r.piezasEnteras = Math.max(0, Math.floor(r.piezas + 1e-9));
  r.costoKg = r.c_f > 0 ? r.costoTotal / r.c_f : 0;
  r.costoPieza = r.piezas > 0 ? r.costoTotal / r.piezas : 0;
  /* El precio de venta sale del costo más el margen objetivo; el ingreso se
     calcula con ese precio, no con uno capturado a mano. */
  r.precioSugerido = r.costoPieza * (1 + s.margen);
  r.ingreso = r.piezasEnteras * r.precioSugerido;
  r.ganancia = r.ingreso - r.costoTotal;

  r.etapas = [
    { n: 'Tostar y pelar', entrada: r.cao_i, sigue: r.cao_p, pierde: r.cas + r.r1, c: r.c1, dinero: r.costoPerd1 },
    { n: 'Moler', entrada: r.e_mol, sigue: r.c_m, pierde: r.r2, c: r.c2, dinero: r.costoPerd2 },
    { n: 'Mezclar y batir', entrada: r.e_mez, sigue: r.c_b, pierde: r.r3, c: r.c3, dinero: r.costoPerd3 },
    { n: 'Moldear, congelar y desmoldar', entrada: r.c_b, sigue: r.c_f, pierde: r.r4, c: r.c3, dinero: r.costoPerd4 }
  ];
  r.etapas.forEach(e => { e.pct = e.entrada > 0 ? e.pierde / e.entrada : 0; });
  r.pctDineroPerdido = r.costoMP > 0 ? r.costoPerdido / r.costoMP : 0;
  r.perdidaPorKg = r.c_f > 0 ? r.costoPerdido / r.c_f : 0;

  /* --- revisión de los datos --- */
  if (!err) {
    if (!isFinite(s.dato)) err = 'Escribe un número en el dato de entrada.';
    else if (s.dato < 0) err = 'El dato de entrada es negativo: no existe una producción negativa.';
    else if (!(s.piezaG > 0)) err = 'La masa de cada chocolate debe ser mayor que cero.';
    else if (x < 0) err = 'Para ese objetivo harían falta kilogramos de cacao negativos: revisa las pérdidas.';
    else if (r.rend > 1.0000001) err = 'El rendimiento sale mayor al 100 %: saldría más masa de la que entra. Imposible.';
    else if (Math.abs(r.cierre) > 1e-9) err = 'El balance no cierra: entrada y salidas no coinciden.';
  }
  r.error = err;
  return r;
}

/* ---------------------------------------------- formato */
const nf = (v, d) => (isFinite(v) ? v.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
const g   = v => nf(v * 1000, 1) + ' g';
const kg  = (v, d = 3) => nf(v, d) + ' kg';
const mxn = v => '$' + nf(v, 2);
const pct = v => nf(v * 100, 2) + ' %';

/* ---------------------------------------------- etapas del diagrama */
const DIAGRAMA = [
  { n: 1, t: 'Conseguir el cacao', img: 'img/1-granos.svg',
    f: r => [['entra', 'Cacao sin pelar', r.cao_i]] },
  { n: 2, t: 'Tostar', img: 'img/2-tostado.svg',
    f: r => [['entra', 'Cacao tostándose', r.cao_i]] },
  { n: 3, t: 'Pelar', img: 'img/3-pelado.svg',
    f: r => [['sale', 'Cacao pelado Cao_p', r.cao_p],
             ['residuo', 'Cáscara', r.cas],
             ['residuo', 'Residuo R₁', r.r1]] },
  { n: 4, t: 'Moler', img: 'img/4-molienda.svg',
    f: r => [['entra', '+ Azúcar', r.az], ['entra', '+ Canela', r.can],
             ['sale', 'Entra a moler', r.e_mol],
             ['sale', 'Molido C_m', r.c_m], ['residuo', 'Residuo R₂', r.r2]] },
  { n: 5, t: 'Mezclar y batir', img: 'img/5-mezclado.svg',
    f: r => [['entra', '+ Aceite de coco', r.ac],
             ['sale', 'Entra a mezclar', r.e_mez],
             ['sale', 'Batido C_b', r.c_b], ['residuo', 'Residuo R₃', r.r3]] },
  { n: 6, t: 'Moldear', img: 'img/6-moldeado.svg',
    f: r => [['sale', 'Mezcla en moldes', r.c_b]] },
  { n: 7, t: 'Congelar', img: 'img/7-congelacion.svg',
    f: r => [['sale', 'En el congelador', r.c_b]] },
  { n: 8, t: 'Desmoldar', img: 'img/8-desmoldado.svg',
    f: r => [['residuo', 'Residuo R₄', r.r4],
             ['producto', 'CHOCOLATE C_f', r.c_f]] }
];

/* ---------------------------------------------- banco de preguntas */
const todoPct = () => { const p = {}; for (const [k] of ETAPAS_PERDIDA) p[k] = { modo: '%', pct: PCT_LAB[k], kg: KG_LAB[k] }; return p; };
const todoKg  = () => { const p = {}; for (const [k] of ETAPAS_PERDIDA) p[k] = { modo: 'kg', pct: PCT_LAB[k], kg: KG_LAB[k] }; return p; };
const LOTE = { modo: 'cacao', dato: LAB.cao_i, perd: todoPct() };

const PREGUNTAS = [
  { q: '¿Cuántos gramos de materia prima se usan en un lote?', p: LOTE,
    a: r => [g(r.entradas), `Cacao ${g(r.cao_i)} + azúcar ${g(r.az)} + canela ${g(r.can)} + aceite ${g(r.ac)}.`] },
  { q: '¿Cuántos gramos de chocolate se obtienen?', p: LOTE,
    a: r => [g(r.c_f), 'Es la corriente C_f al final del desmoldado.'] },
  { q: '¿Cuál es el rendimiento total del proceso?', p: LOTE,
    a: r => [pct(r.rend), `${g(r.c_f)} de chocolate entre ${g(r.entradas)} que entran.`] },
  { q: '¿Cuántos gramos se desperdician, incluyendo cáscaras?', p: LOTE,
    a: r => [g(r.noInc), `Cáscara ${g(r.cas)} + residuos ${g(r.r_t)}.`] },
  { q: '¿Qué porcentaje de la materia prima no se incorpora?', p: LOTE,
    a: r => [pct(r.pctNoInc), `${g(r.noInc)} de los ${g(r.entradas)} que entran.`] },
  { q: '¿En qué etapa se pierden más gramos?', p: LOTE,
    a: r => { const e = [...r.etapas].sort((a, b) => b.pierde - a.pierde)[0];
              return [e.n, `Ahí se separan ${g(e.pierde)}.`]; } },
  { q: '¿Qué etapa tiene el mayor porcentaje de pérdida?', p: LOTE,
    a: r => { const e = [...r.etapas].sort((a, b) => b.pct - a.pct)[0];
              return [e.n, `${pct(e.pct)} sobre los ${g(e.entrada)} que entran a esa etapa.`]; } },
  { q: '¿Y la etapa con el menor porcentaje de pérdida?', p: LOTE,
    a: r => { const e = [...r.etapas].sort((a, b) => a.pct - b.pct)[0];
              return [e.n, `Sólo ${pct(e.pct)} de su entrada.`]; } },
  { q: '¿Cuánto vale el flujo Cao_p después de tostar y pelar?', p: LOTE,
    a: r => [g(r.cao_p), `De ${g(r.cao_i)} de grano se van ${g(r.cas)} de cáscara y ${g(r.r1)} de residuo.`] },
  { q: '¿Cuánto vale el flujo C_m después de la molienda?', p: LOTE,
    a: r => [g(r.c_m), `Entran ${g(r.e_mol)} y se pierden ${g(r.r2)}.`] },
  { q: '¿Cuántos gramos de residuo son R₂?', p: LOTE,
    a: r => [g(r.r2), `Es ${pct(r.etapas[1].pct)} de la entrada a la molienda.`] },
  { q: '¿Cuánto vale R₃ y qué porcentaje es de su etapa?', p: LOTE,
    a: r => [`${g(r.r3)} · ${pct(r.etapas[2].pct)}`, `Sobre los ${g(r.e_mez)} que entran a mezclar.`] },
  { q: '¿Cuánta materia entra a la molienda?', p: LOTE,
    a: r => [g(r.e_mol), `Cacao pelado ${g(r.cao_p)} + azúcar ${g(r.az)} + canela ${g(r.can)}.`] },
  { q: '¿Cuánto chocolate hay después de batir con el aceite?', p: LOTE,
    a: r => [g(r.c_b), `Entran ${g(r.e_mez)} y quedan ${g(r.r3)} en el bowl y las aspas.`] },
  { q: '¿Qué porcentaje se pierde al verter, congelar y desmoldar?', p: LOTE,
    a: r => [pct(r.etapas[3].pct), `${g(r.r4)} sobre ${g(r.c_b)}.`] },

  { q: '¿Cuánto cacao necesito para 10 kg de chocolate?',
    p: { modo: 'chocolate', dato: 10, perd: todoPct() },
    a: r => [kg(r.cao_i, 4), `Cada kg de cacao sin pelar rinde ${nf(r.c_f / r.cao_i, 4)} kg de chocolate.`] },
  { q: '¿Cuánta materia prima para 1000 chocolates de 25 g?',
    p: { modo: 'piezas', dato: 1000, piezaG: 25, perd: todoPct() },
    a: r => [`${kg(r.cao_i)} de cacao`,
             `Azúcar ${kg(r.az)} · canela ${kg(r.can)} · aceite ${kg(r.ac)}. En total entran ${kg(r.entradas)} para 25 kg de chocolate.`] },
  { q: 'Con 5 kg de cacao sin pelar, ¿cuánto chocolate sale?',
    p: { modo: 'cacao', dato: 5, perd: todoPct() },
    a: r => [kg(r.c_f, 4), `Manteniendo la receta original y las pérdidas en porcentaje.`] },
  { q: 'Para 500 chocolates de 30 g, ¿cuántos residuos y cáscaras salen?',
    p: { modo: 'piezas', dato: 500, piezaG: 30, perd: todoPct() },
    a: r => [kg(r.noInc, 3), `${kg(r.cas)} de cáscara y ${kg(r.r_t)} de residuos, para ${kg(r.c_f)} de chocolate.`] },
  { q: 'Si duplico todos los ingredientes, ¿cuánto sale y con qué rendimiento?',
    p: { modo: 'cacao', dato: 2 * LAB.cao_i, perd: todoPct() },
    a: r => [`${g(r.c_f)} · ${pct(r.rend)}`,
             'El rendimiento no cambia: con pérdidas proporcionales, duplicar la entrada duplica la salida.'] },
  { q: 'Si bajo 50 % la pérdida de molienda y dejo fijas las demás en gramos…',
    p: { modo: 'cacao', dato: LAB.cao_i,
         perd: (() => { const p = todoKg(); p.r2 = { modo: 'kg', pct: PCT_LAB.r2, kg: LAB.r2 / 2 }; return p; })() },
    a: r => [`${g(r.c_f)} · ${pct(r.rend)}`,
             `Los ${g(LAB.r2 / 2)} que ya no se quedan en el molino pasan íntegros al producto.`] },

  { q: '¿Cuánto cuesta producir 1000 chocolates de 25 g?',
    p: { modo: 'piezas', dato: 1000, piezaG: 25, perd: todoPct() },
    a: r => [mxn(r.costoTotal),
             `Materia prima ${mxn(r.costoMP)} + empaque ${mxn(r.costoEmp)} + gas y luz ${mxn(r.costoOtros)}.`] },
  { q: '¿Cuál es el costo de producción de un kilogramo de chocolate?',
    p: { modo: 'piezas', dato: 1000, piezaG: 25, perd: todoPct() },
    a: r => [mxn(r.costoKg) + ' / kg', `Con los precios actuales y piezas de ${E.piezaG} g.`] },
  { q: 'Si el cacao se duplica de precio, ¿a cuánto vendo una pieza de 30 g con 30 % de ganancia?',
    p: { modo: 'cacao', dato: LAB.cao_i, piezaG: 30, perd: todoPct(),
         fact: { cacao: 2, az: 1, can: 1, ac: 1 }, margen: 0.30 },
    a: r => [mxn(r.precioSugerido), `Cuesta ${mxn(r.costoPieza)} producir cada pieza de 30 g; al sumarle el 30 % queda ese precio.`] },
  { q: 'Si el azúcar sube 25 % y el aceite baja 10 %, ¿cuánto cuesta el lote?',
    p: { modo: 'cacao', dato: LAB.cao_i, perd: todoPct(), fact: { cacao: 1, az: 1.25, can: 1, ac: 0.90 } },
    a: r => [mxn(r.costoTotal), `Sólo la materia prima son ${mxn(r.costoMP)} para ${g(r.c_f)} de chocolate.`] },
  { q: 'Si vendo 500 chocolates de 25 g a $35, ¿cuánto ingreso y cuánto gano?',
    p: { modo: 'piezas', dato: 500, piezaG: 25, perd: todoPct() },
    a: r => {
      const ing = r.piezasEnteras * 35;              // los $35 los fija la pregunta
      return [`${mxn(ing)} · gano ${mxn(ing - r.costoTotal)}`,
              `Cada pieza cuesta ${mxn(r.costoPieza)} producirla y se vende en $35.00, así que deja ${mxn(35 - r.costoPieza)} de ganancia cada una.`];
    } },
  { q: 'Con $5,000 de presupuesto de materia prima, ¿cuántas piezas de 25 g salen?',
    p: { modo: 'presupuesto', dato: 5000, piezaG: 25, perd: todoPct() },
    a: r => [nf(r.piezasEnteras, 0) + ' piezas',
             `Ese presupuesto compra ${kg(r.cao_i)} de cacao y los demás ingredientes, y rinde ${kg(r.c_f)} de chocolate.`] },

  { q: '¿Qué porcentaje de humedad se pierde sólo en el tostado?', trampa: true, p: LOTE,
    a: r => ['No se puede saber con estos datos.',
             `El tostado y el pelado se pesaron juntos: sólo sabemos que entre los dos se separaron ${g(r.cas + r.r1)} (${g(r.cas)} de cáscara y ${g(r.r1)} de residuo, donde la humedad va revuelta con polvo y grano perdido). Para separarla habría que pesar el cacao justo al salir del tostado y antes de pelarlo; ese dato se captura en el Excel, en «1 Precios».`] },
  { q: '¿Cuánta materia prima necesito para producir −100 chocolates?', trampa: true,
    p: { modo: 'piezas', dato: -100, piezaG: 25, perd: todoPct() },
    a: () => ['Ninguna: no existe una producción negativa.',
              'El balance de materia es una suma de masas y la masa no puede ser negativa. Mira el aviso rojo arriba: la calculadora detecta el dato y se niega a dar un número.'] },
  { q: '¿Cuánta materia prima necesito para un rendimiento del 110 %?', trampa: true, p: LOTE,
    a: r => ['Imposible: violaría la conservación de la masa.',
             `El rendimiento es salida ÷ entrada, así que su techo absoluto es 100 %, y sólo se tocaría sin cáscara ni residuos. Con este proceso el máximo realista es ${pct((r.entradas - r.cas) / r.entradas)}, porque la cáscara (${g(r.cas)}) nunca puede formar parte del chocolate. Para subir el rendimiento hay que recuperar residuos, no inventar masa.`] },

  { q: '¿Cuánto material se pierde por lote y cuánto dinero representa?', p: LOTE,
    a: r => [`${g(r.noInc)} · ${mxn(r.costoPerdido)}`,
             `Por etapa: tostar y pelar ${mxn(r.costoPerd1)}, moler ${mxn(r.costoPerd2)}, mezclar ${mxn(r.costoPerd3)} y moldear ${mxn(r.costoPerd4)}. Es ${pct(r.pctDineroPerdido)} del dinero gastado en materia prima, y encarece cada kilogramo de chocolate en ${mxn(r.perdidaPorKg)}.`] },
  { q: 'En 1000 piezas de 25 g, ¿cuánto dinero se va a la basura?',
    p: { modo: 'piezas', dato: 1000, piezaG: 25, perd: todoPct() },
    a: r => [mxn(r.costoPerdido),
             `Se pierden ${kg(r.noInc)} de material: ${kg(r.cas)} de cáscara (inevitable) y ${kg(r.r_t)} de residuos recuperables. De los ${mxn(r.costoMP)} de materia prima, sólo ${mxn(r.costoEnProducto)} llegan al chocolate.`] },
  { q: 'Si pongo 2 kg de azúcar manteniendo la receta, ¿cómo queda el lote?',
    p: { modo: 'azucar', dato: 2, perd: todoPct() },
    a: r => [`${kg(r.c_f)} de chocolate`,
             `Todo se re-escala: ${kg(r.cao_i)} de cacao, ${kg(r.can)} de canela y ${kg(r.ac)} de aceite. Si en vez de eso pones el azúcar en «sólo este», los demás ingredientes no se mueven y lo que cambia es la receta.`] }
];

/* ============================================================
   INTERFAZ
   El motor de arriba no se toca: aquí sólo se pinta lo que
   devuelve resolver() y se recogen los datos del usuario.
   ============================================================ */
const $ = s => document.querySelector(s);
const el = (t, cls, txt) => { const n = document.createElement(t); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; };

FMT.g   = v => nf(v * 1000, 1) + ' g';
FMT.kg  = v => nf(v, 3) + ' kg';
FMT.kg4 = v => nf(v, 4) + ' kg';
FMT.mxn = v => mxn(v);
FMT.pct = v => pct(v);
FMT.int = v => nf(Math.round(v), 0);

const ETIQUETA_DATO = {
  cacao:       ['Cacao sin pelar (kg)', 'Lo demás se calcula solo.'],
  chocolate:   ['Chocolate que quiero (kg)', 'Calcula hacia atrás la materia prima.'],
  piezas:      ['Número de chocolates', 'Usa también la masa por pieza.'],
  presupuesto: ['Presupuesto de ingredientes ($)', 'Sin contar empaque ni luz.'],
  azucar:      ['Azúcar del lote (kg)', 'El lote se escala con la misma receta.'],
  canela:      ['Canela del lote (kg)', 'El lote se escala con la misma receta.'],
  aceite:      ['Aceite de coco del lote (kg)', 'El lote se escala con la misma receta.']
};
const CLAVE_MODO = { azucar: 'az', canela: 'can', aceite: 'ac' };
const INGREDIENTES = [['az', 'Azúcar', 'azucar'], ['can', 'Canela', 'canela'], ['ac', 'Aceite de coco', 'aceite']];
const ETAPAS_PASO = new Set([2, 6, 7]);

/* ------------------------------------------------ construcción */
function construirPanel() {
  const ci = $('#ingredientes');
  for (const [k, nombre, modoNombre] of INGREDIENTES) {
    const fila = el('div');
    const id = 'ing-' + k;
    const lab = el('label', null, nombre); lab.htmlFor = id;
    const inp = el('input'); inp.type = 'number'; inp.id = id; inp.step = '0.001'; inp.min = '0';
    const sel = el('select'); sel.id = 'ingm-' + k;
    sel.setAttribute('aria-label', 'Cómo se calcula el ' + nombre.toLowerCase());
    for (const [v, t] of [['prop', 'proporción'], ['fija', 'sólo este']]) {
      const o = el('option', null, t); o.value = v; sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      /* el lote no debe saltar al cambiar de modo: se congela la cantidad
         que el ingrediente tiene ahora mismo y el tamaño de lote actual */
      const previo = resolver(E);
      if (sel.value === 'fija' && isFinite(previo[k]) && previo[k] >= 0) E.ing[k].kg = previo[k];
      E.ing[k].modo = sel.value;
      if (sel.value === 'fija' && E.modo === modoNombre && isFinite(previo.cao_i)) {
        E.modo = 'cacao';
        E.dato = +previo.cao_i.toFixed(6);
      }
      sincronizarPanel(); actualizar();
    });
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (!isFinite(v)) return;
      if (E.ing[k].modo === 'fija') E.ing[k].kg = v;
      else { E.modo = modoNombre; E.dato = v; sincronizarPanel(); }
      actualizar();
    });
    fila.append(lab, inp, sel);
    ci.appendChild(fila);
  }

  const cp = $('#perdidas');
  for (const [k, nombre] of ETAPAS_PERDIDA) {
    const fila = el('div');
    const id = 'p-' + k;
    const lab = el('label', null, nombre); lab.htmlFor = id;
    const inp = el('input'); inp.type = 'number'; inp.id = id; inp.step = '0.001'; inp.min = '0';
    const sel = el('select'); sel.id = 'm-' + k;
    sel.setAttribute('aria-label', 'Unidad de ' + nombre.toLowerCase());
    for (const v of ['%', 'kg']) { const o = el('option', null, v); o.value = v; sel.appendChild(o); }
    sel.addEventListener('change', () => { E.perd[k].modo = sel.value; sincronizarPanel(); actualizar(); });
    inp.addEventListener('input', () => {
      const v = parseFloat(inp.value);
      if (!isFinite(v)) return;
      if (E.perd[k].modo === '%') E.perd[k].pct = v / 100; else E.perd[k].kg = v;
      actualizar();
    });
    fila.append(lab, inp, sel);
    cp.appendChild(fila);
  }

  const pr = $('#precios');
  for (const [k, nombre, , , u] of INSUMOS) {
    const fila = el('div', 'precio');
    const lab = el('label', null, nombre); lab.htmlFor = 'pr-' + k;
    const inp = el('input'); inp.type = 'number'; inp.id = 'pr-' + k; inp.step = '0.5'; inp.min = '0';
    inp.setAttribute('aria-label', 'Precio de ' + nombre.toLowerCase());
    const cant = el('input'); cant.type = 'number'; cant.id = 'q-' + k; cant.step = '0.1'; cant.min = '0.0001';
    cant.setAttribute('aria-label', 'Cantidad de ' + nombre.toLowerCase() + ' a la que corresponde el precio, en ' + u);
    inp.addEventListener('input', () => { const v = parseFloat(inp.value); if (isFinite(v)) { E.precios[k].p = v; actualizar(); } });
    cant.addEventListener('input', () => { const v = parseFloat(cant.value); if (isFinite(v) && v > 0) { E.precios[k].q = v; actualizar(); } });
    fila.append(lab, inp, cant, el('span', 'por', 'precio · cantidad en ' + u));
    pr.appendChild(fila);
  }

  const cinta = $('#cinta');
  for (const et of DIAGRAMA) {
    const li = el('li', 'etapa' + (ETAPAS_PASO.has(et.n) ? ' etapa--paso' : ''));
    const fig = el('div', 'etapa__fig');
    const img = el('img');
    img.src = et.img; img.alt = 'Ilustración de la etapa de ' + et.t.toLowerCase();
    img.width = 400; img.height = 280; img.loading = 'lazy'; img.decoding = 'async';
    fig.append(img, el('span', 'etapa__num', String(et.n)));
    const cuerpo = el('div', 'etapa__cuerpo');
    cuerpo.appendChild(el('h3', null, et.t));
    const caja = el('div', 'etapa__flujos');
    cuerpo.appendChild(caja);
    if (et.nota) cuerpo.appendChild(el('p', 'etapa__nota', et.nota));
    li.append(fig, cuerpo);
    cinta.appendChild(li);
    et._caja = caja;
    et._filas = null;
  }

  const cq = $('#preguntas');
  PREGUNTAS.forEach((p, i) => {
    const b = el('button', 'pregunta');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.append(el('span', 'pregunta__n', String(i + 1)), el('span', null, p.q));
    b.addEventListener('click', () => responder(i));
    cq.appendChild(b);
  });
}

function sincronizarPanel() {
  document.querySelector(`input[name=modo][value="${E.modo}"]`).checked = true;
  const [etq, ayuda] = ETIQUETA_DATO[E.modo];
  $('#dato-label').textContent = etq;
  $('#dato-ayuda').textContent = ayuda;
  if (document.activeElement !== $('#dato')) $('#dato').value = E.dato;
  $('#dato').step = (E.modo === 'piezas' || E.modo === 'presupuesto') ? '1' : '0.001';
  $('#pieza').value = E.piezaG;
  $('#rAz').value = +E.rAz.toFixed(4);
  $('#rCan').value = +E.rCan.toFixed(4);
  $('#rAc').value = +E.rAc.toFixed(4);
  $('#margen').value = +(E.margen * 100).toFixed(2);
  for (const [k] of ETAPAS_PERDIDA) {
    const m = E.perd[k].modo;
    $('#m-' + k).value = m;
    $('#p-' + k).value = m === '%' ? +(E.perd[k].pct * 100).toFixed(4) : +E.perd[k].kg.toFixed(4);
    $('#p-' + k).step = m === '%' ? '0.1' : '0.001';
  }
  for (const [k] of INSUMOS) { $('#pr-' + k).value = E.precios[k].p; $('#q-' + k).value = E.precios[k].q; }
  for (const [k] of INGREDIENTES) {
    $('#ingm-' + k).value = E.ing[k].modo;
    if (E.ing[k].modo === 'fija') $('#ing-' + k).value = +E.ing[k].kg.toFixed(4);
  }
}

/* ------------------------------------------------ pintado */
function filaTabla(cuerpo, encabezado, celdas, clase) {
  const tr = el('tr', clase || null);
  const th = el('th', null, encabezado); th.scope = 'row';
  tr.appendChild(th);
  for (const c of celdas) tr.appendChild(el('td', null, c));
  cuerpo.appendChild(tr);
  return tr;
}

function actualizar() {
  const r = resolver(E);
  const hay = !r.error;

  /* --- aviso --- */
  const aviso = $('#aviso');
  if (r.error) {
    aviso.textContent = '⚠ ' + r.error;
    aviso.dataset.estado = 'error';
  } else {
    let txt = `✔ El balance cierra: ${g(r.entradas)} = ${g(r.c_f)} de chocolate + ${g(r.cas)} de cáscara + ${g(r.r_t)} de residuos.`;
    if (ETAPAS_PERDIDA.some(([k]) => E.perd[k].modo === 'kg') && r.cao_i > 3 * LAB.cao_i) {
      txt += ' · Ojo: las pérdidas están fijas en kg. Para escalar el lote, ponlas en %.';
    }
    aviso.textContent = txt;
    aviso.dataset.estado = 'ok';
  }
  $('#dato').setAttribute('aria-invalid', r.error && E.dato < 0 ? 'true' : 'false');

  /* --- cabecera y portada --- */
  const nd = (sel, v, fmt) => {
    const n = $(sel);
    if (!hay) { limpiarValor(n, '—'); return; }
    animarValor(n, v, fmt);
  };
  nd('#chip-entrada', r.entradas, 'g');
  nd('#chip-cf', r.c_f, 'g');
  nd('#chip-rend', r.rend, 'pct');
  nd('#chip-pieza', r.costoPieza, 'mxn');
  const h1 = $('#h-portada');
  if (hay) {
    if (!h1.querySelector('#h-entrada')) {
      h1.textContent = 'Tu lote: ';
      const em = el('em'); em.id = 'h-entrada';
      h1.append(em, document.createTextNode(' de entrada'));
    }
    nd('#h-entrada', r.entradas, 'g');
  } else {
    h1.textContent = 'Corrige el dato para ver el lote';
  }
  nd('#k-cf', r.c_f, 'g');
  nd('#k-rend', r.rend, 'pct');
  nd('#k-perd', r.noInc, 'g');
  nd('#k-dinero', r.costoPerdido, 'mxn');
  nd('#k-costo-lote', r.costoTotal, 'mxn');
  nd('#k-costo-pieza', r.costoPieza, 'mxn');
  nd('#k-precio-venta', r.precioSugerido, 'mxn');
  $('#k-cf-kg').textContent = hay ? kg(r.c_f, 4) : 'corrige el dato marcado';
  $('#k-perd-pct').textContent = hay ? pct(r.pctNoInc) + ' de lo que entra' : '—';
  $('#k-dinero-pct').textContent = hay ? pct(r.pctDineroPerdido) + ' de la materia prima' : '—';

  /* --- etapas --- */
  const DINERO = { 'Cáscara': r.c1, 'Residuo R₁': r.c1, 'Residuo R₂': r.c2, 'Residuo R₃': r.c3, 'Residuo R₄': r.c3 };
  for (const et of DIAGRAMA) {
    const filas = hay ? et.f(r) : [];
    if (!hay) {
      et._caja.textContent = '';
      et._caja.appendChild(el('p', 'etapa__nota', 'Sin datos válidos.'));
      et._filas = null;
      continue;
    }
    if (!et._filas || et._filas.length !== filas.length) {
      et._caja.textContent = '';
      et._filas = filas.map(([tipo, nombre]) => {
        const d = el('div', 'flujo flujo--' + tipo);
        const v = el('span', 'flujo__v');
        const b = el('b'); const em = el('em');
        v.append(b, em);
        d.append(el('span', null, nombre), v);
        et._caja.appendChild(d);
        return { b, em };
      });
    }
    filas.forEach(([tipo, nombre, valor], i) => {
      animarValor(et._filas[i].b, valor, 'g');
      const c = DINERO[nombre];
      et._filas[i].em.textContent = (tipo === 'residuo' && c != null) ? mxn(valor * c) : '';
    });
  }

  /* --- ingredientes en proporción, al vuelo --- */
  for (const [k] of INGREDIENTES) {
    const inp = $('#ing-' + k);
    if (E.ing[k].modo === 'prop' && document.activeElement !== inp) {
      inp.value = hay ? +r[k].toFixed(4) : '';
    }
  }

  /* --- gráficas --- */
  if (hay) {
    sankey($('#sankey'), r);
    dona($('#dona'), r);
    const rep = $('#repartos');
    rep.textContent = '';
    const total = r.entradas || 1;
    for (const [nombre, v, color] of [['Chocolate', r.c_f, 'var(--cacao)'],
                                      ['Cáscara', r.cas, 'var(--caramelo)'],
                                      ['Residuos', r.r_t, 'var(--teja)']]) {
      const li = el('li', 'reparto');
      const i = el('i'); i.style.background = color;
      li.append(i, el('span', null, nombre), el('b', null, g(v)), el('span', null, pct(v / total)));
      rep.appendChild(li);
    }
    piezas($('#piezas'), r, E.piezaG);
    barrasPerdidas($('#barras-perdidas'), r);
    barraCostos($('#apilada-costos'), r, E, unit);
    $('#costo-resumen').textContent =
      `Lote completo ${mxn(r.costoTotal)} · ${mxn(r.costoKg)} por kilogramo · ${mxn(r.costoPieza)} por pieza de ${E.piezaG} g.`;
  } else {
    for (const sel of ['#sankey', '#dona']) $(sel).textContent = '';
    const vacio = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    vacio.setAttribute('x', '560'); vacio.setAttribute('y', '200');
    vacio.setAttribute('text-anchor', 'middle');
    vacio.setAttribute('class', 'sankey__extremo');
    vacio.textContent = 'Sin datos válidos para dibujar la corriente';
    $('#sankey').appendChild(vacio);
    for (const sel of ['#repartos', '#piezas', '#barras-perdidas', '#apilada-costos', '#costo-resumen']) $(sel).textContent = '';
  }

  /* --- tablas --- */
  const tp = $('#tabla-perdidas'); tp.textContent = '';
  const tb = $('#tabla-etapas'); tb.textContent = '';
  const tc = $('#tabla-costos'); tc.textContent = '';
  if (hay) {
    for (const e of r.etapas) {
      filaTabla(tp, e.n, [g(e.pierde), pct(e.pct), mxn(e.c) + ' / kg', mxn(e.dinero)]);
      filaTabla(tb, e.n, [g(e.entrada), g(e.sigue), g(e.pierde), pct(e.pct)]);
    }
    filaTabla(tp, 'Pérdida del lote', [g(r.noInc), pct(r.pctNoInc), '—', mxn(r.costoPerdido)], 'total');
    filaTabla(tp, 'Materia prima que sí llegó al chocolate', [g(r.c_f), '', mxn(r.c3) + ' / kg', mxn(r.costoEnProducto)]);
    filaTabla(tp, 'Dinero perdido sobre el costo de materia prima', ['', pct(r.pctDineroPerdido), '', mxn(r.costoPerdido)]);
    filaTabla(tp, 'Lo perdido encarece cada kg de chocolate en', ['', '', '', mxn(r.perdidaPorKg) + ' / kg']);
    filaTabla(tb, 'Lote completo', [g(r.entradas), g(r.c_f), g(r.noInc), pct(r.pctNoInc)], 'total');

    const filas = [
      ['Cacao en grano', kg(r.cao_i, 4), r.cao_i * unit(E, 'cacao') * E.fact.cacao],
      ['Azúcar', kg(r.az, 4), r.az * unit(E, 'az') * E.fact.az],
      ['Canela', kg(r.can, 4), r.can * unit(E, 'can') * E.fact.can],
      ['Aceite de coco', kg(r.ac, 4), r.ac * unit(E, 'ac') * E.fact.ac],
      ['Empaque', nf(r.piezas, 2) + ' piezas', r.costoEmp],
      ['Gas, luz y otros', kg(r.c_f, 4), r.costoOtros]
    ];
    for (const [n, c, v] of filas) filaTabla(tc, n, [c, mxn(v)]);
    filaTabla(tc, 'Costo total del lote', ['', mxn(r.costoTotal)], 'total');
    filaTabla(tc, 'Costo por kilogramo', [kg(r.c_f, 4), mxn(r.costoKg)]);
    filaTabla(tc, 'Costo por pieza', [nf(r.piezasEnteras, 0) + ' completas', mxn(r.costoPieza)]);
    filaTabla(tc, `Precio de venta con ${pct(E.margen)} de margen`, ['', mxn(r.precioSugerido)], 'total');
    filaTabla(tc, `Ingreso vendiendo a ${mxn(r.precioSugerido)}`, [nf(r.piezasEnteras, 0) + ' piezas', mxn(r.ingreso)]);
    filaTabla(tc, 'Ganancia', ['', mxn(r.ganancia)], 'total');
  }

  const comp = $('#comprobacion');
  comp.textContent = hay
    ? `${g(r.entradas)} = ${g(r.c_f)} + ${g(r.cas)} + ${g(r.r_t)} · diferencia ${nf(r.cierre * 1000, 6)} g`
    : 'No se puede comprobar el balance mientras haya un dato inválido.';
  comp.dataset.estado = hay ? 'ok' : 'error';

  if (preguntaActiva !== null) pintarRespuesta(preguntaActiva, r, hay);

  return r;
}

/* ------------------------------------------------ preguntas */
/* El escenario se clona antes de usarlo: si no, editar una pérdida mutaría
   el objeto del banco de preguntas y lo dejaría contaminado para las demás. */
const clonar = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

function aplicarPreset(p) {
  E = estadoBase();
  const copia = clonar(p);
  for (const k of Object.keys(copia)) {
    if (k === 'fact') E.fact = Object.assign({}, E.fact, copia.fact);
    else E[k] = copia[k];
  }
  sincronizarPanel();
}

/* La pregunta elegida se queda activa: carga su configuración por defecto y,
   si después cambias cualquier dato del panel, la respuesta se recalcula sola. */
let preguntaActiva = null;

function pintarRespuesta(i, r, hay) {
  const p = PREGUNTAS[i];
  const caja = $('#respuesta');
  caja.textContent = '';
  caja.hidden = false;
  caja.dataset.tipo = p.trampa ? 'trampa' : 'normal';
  caja.appendChild(el('h3', null, `Pregunta ${i + 1} · ${p.q}`));
  if (!hay && !p.trampa) {
    caja.append(el('p', 'valor', '—'),
                el('p', 'detalle', 'Corrige el dato marcado arriba para ver la respuesta.'));
    return;
  }
  const [val, det] = p.a(r);
  caja.append(el('p', 'valor', val),
              el('p', 'detalle', det),
              el('p', 'respuesta__nota', 'Se recalcula sola si cambias cualquier dato del panel.'));
}

function responder(i) {
  preguntaActiva = i;
  aplicarPreset(PREGUNTAS[i].p);
  actualizar();
  document.querySelectorAll('.pregunta').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  $('#respuesta').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
}

/* ------------------------------------------------ arranque */
construirPanel();

document.querySelectorAll('input[name=modo]').forEach(radio => radio.addEventListener('change', () => {
  if (!radio.checked) return;
  E.modo = radio.value;
  if (E.modo === 'cacao') E.dato = LAB.cao_i;
  else if (E.modo === 'chocolate') E.dato = 1;
  else if (E.modo === 'piezas') E.dato = 100;
  else if (E.modo === 'presupuesto') E.dato = 5000;
  else {
    const k = CLAVE_MODO[E.modo];
    E.ing[k].modo = 'prop';
    E.dato = +resolver(E)[k].toFixed(4);
  }
  sincronizarPanel(); actualizar();
}));
$('#dato').addEventListener('input', e => { const v = parseFloat(e.target.value); E.dato = isFinite(v) ? v : NaN; actualizar(); });
$('#pieza').addEventListener('input', e => { const v = parseFloat(e.target.value); E.piezaG = isFinite(v) ? v : 0; actualizar(); });
for (const [id, campo] of [['#rAz', 'rAz'], ['#rCan', 'rCan'], ['#rAc', 'rAc']]) {
  $(id).addEventListener('input', e => { const v = parseFloat(e.target.value); if (isFinite(v)) { E[campo] = v; actualizar(); } });
}
$('#margen').addEventListener('input', e => { const v = parseFloat(e.target.value); if (isFinite(v)) { E.margen = v / 100; actualizar(); } });
$('#reiniciar').addEventListener('click', () => {
  preguntaActiva = null;
  E = estadoBase(); sincronizarPanel(); actualizar();
  $('#respuesta').hidden = true;
  document.querySelectorAll('.pregunta').forEach(b => b.setAttribute('aria-pressed', 'false'));
});

sincronizarPanel();
actualizar();
