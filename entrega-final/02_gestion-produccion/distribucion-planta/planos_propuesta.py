# Plano de distribución y diagrama de espagueti de la línea de yogurts con la propuesta, en el mismo formato de los
# planos de hoy (planos_hoy.py). Cambia lo que trae la propuesta (documento 12): llenadora rotativa R-LINE en U311 y
# celda robotizada IRB 660 en U341 con tres estaciones de estibado, cerramiento y escáner; nadie estiba cajas a mano.
#   · leche a yogurts y cajas por día, de la propuesta; lotes por día, de la simulación de 12 semanas con la propuesta;
#   · estibas por día = cajas / 42 cajas por estiba (relación de la simulación con la propuesta).
# Uso: python planos_propuesta.py → svg + html; luego node ../vsm/exportar.mjs <archivo>.html 2000 1414
import json, os, sys

D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '..', '..', '..', 'primera-entrega', '02_gestion-produccion', 'distribucion-planta'))
import plano as P

SIM = os.path.join(D, '..', 'simulacion-tecnomatix')
RH = json.load(open(os.path.join(SIM, 'linea-yogurts-hoy', 'resultados_hoy.json'), encoding='utf-8'))
RP = json.load(open(os.path.join(SIM, 'linea-yogurts-propuesta', 'resultados_propuesta.json'), encoding='utf-8'))
miles = lambda x: f'{x:,.0f}'.replace(',', '.')
LECHE, CAJAS = 89_187, 13_313                                         # documento 12
CAJAS_ESTIBA = 42                                                     # documento 12: 6 cajas × 7 capas
ESTIBAS = round(CAJAS / CAJAS_ESTIBA)
LOTES = 52 / 6                                                       # documento 12: 52 lotes en 6 días
AZ, RED = '#1f4e9a', '#c00000'

P.D = D
A = 'Arial, Helvetica, sans-serif'
P.FD = P.FB = P.FM = A
P.INK, P.MUTED, P.RULE, P.BG, P.ACC = '#000000', '#444444', '#000000', '#ffffff', '#000000'
P.LINEA = {'tronco': '#000000', 'yogurt': '#000000', 'queso': '#9a9a9a', 'uht': '#9a9a9a', 'serv': '#9a9a9a', 'frio': '#000000'}
P.GRIS = '#9a9a9a'
P.tinte = lambda c, a=0.13: '#ffffff'
P.ALMACENES = [a for a in P.ALMACENES if a[0] != 'U411']
P.EQ = [e for e in P.EQ if e[0] not in ('U341', 'U342', 'estibas')]   # con la propuesta, U341 es la celda robotizada


def viajes(leche, lotes, estibas):
    return {'envases': round(50 * leche / 57_600), 'insumos': round(2 * lotes), 'fruta': 4,
            'calidad': round(6 * lotes + 24), 'montacargas': estibas, 'despacho': estibas, 'supervisor': 9}


HOY = viajes(59_961, 35 / 6, round(9_132 / CAJAS_ESTIBA))          # hoy, con las cifras del documento 11
PRO = viajes(LECHE, LOTES, ESTIBAS)
TOT_HOY = sum(P.largo(pts) * 2 * HOY[k] for k, (_, _, pts) in P.RUTAS.items())
P.NOTAS = dict(P.NOTAS)
P.NOTAS.update({'envases': ('', 'vasos, botellas y potes preformados'),
                'insumos': ('', f'≈ 2 estibas por lote · {LOTES:.1f} lotes/día'.replace('.', ',')),
                'fruta': ('', 'canecas de 1.000 kg'),
                'calidad': ('', '≈ 6 muestras por lote + revisión horaria'),
                'montacargas': ('', f'{ESTIBAS} estibas por día, las arma el robot'),
                'despacho': ('', f'{ESTIBAS} estibas por día'),
                'supervisor': ('', '3 rondas por turno; el registro va al MES')})


def limpiar(h):
    h.S = [s.replace('rx="10"', 'rx="0"').replace('font-size="30" font-weight="800"', 'font-size="26" font-weight="700"')
           for s in h.S if 'Mekvra · APM 2026-2S · UNAL' not in s]


def celda(h, rotulos=True):
    'Celda robotizada IRB 660 en U341 (cerramiento, alcance de 3,15 m) y R-LINE en U311, en azul.'
    X, Y = P.X, P.Y
    h.S.append(f'<rect x="{X(96):.1f}" y="{Y(5.8):.1f}" width="{X(108.6) - X(96):.1f}" height="{Y(18.3) - Y(5.8):.1f}" '
               f'fill="none" stroke="{AZ}" stroke-width="2" stroke-dasharray="7 4"/>')
    r = X(3.15) - X(0)
    h.S.append(f'<circle cx="{X(102.2):.1f}" cy="{Y(11.8):.1f}" r="{r:.1f}" fill="none" stroke="{AZ}" stroke-width="1" stroke-dasharray="3 3"/>')
    h.S.append(f'<circle cx="{X(102.2):.1f}" cy="{Y(11.8):.1f}" r="9" fill="{AZ}"/>')
    h.S.append(f'<rect x="{X(80):.1f}" y="{Y(6.5):.1f}" width="{X(87) - X(80):.1f}" height="{Y(9.1) - Y(6.5):.1f}" fill="none" stroke="{AZ}" stroke-width="2.6"/>')
    # documento 12: tres estaciones de estiba de 1,2 × 1,0 m y tres almacenes de toma, uno por llenadora
    cx, cy = 102.2, 11.8
    for x0, y0, w, d in ((cx - 0.6, cy - 2.0, 1.2, 1.0), (cx + 1.0, cy - 0.6, 1.0, 1.2), (cx - 0.6, cy + 1.0, 1.2, 1.0)):
        h.S.append(f'<rect x="{X(x0):.1f}" y="{Y(y0):.1f}" width="{X(x0 + w) - X(x0):.1f}" height="{Y(y0 + d) - Y(y0):.1f}" fill="none" stroke="{AZ}" stroke-width="1.4"/>')
    for k in (-1, 0, 1):  # del lado de las llenadoras
        y0 = cy + k * 0.6 - 0.23
        h.S.append(f'<rect x="{X(cx - 1.6):.1f}" y="{Y(y0):.1f}" width="{X(cx - 1.0) - X(cx - 1.6):.1f}" height="{Y(y0 + 0.46) - Y(y0):.1f}" fill="{AZ}" fill-opacity="0.35" stroke="{AZ}" stroke-width="1"/>')
    if rotulos:
        h.t(X(96), Y(5.8) - 8, 'U341 · Celda robotizada IRB 660', 11, AZ, 700, A)
        h.t(X(80), Y(6.5) - 8, 'R-LINE', 11, AZ, 700, A)


def leyenda_cambios(h, x, y):
    h.S.append(f'<rect x="{x}" y="{y - 12}" width="28" height="14" fill="none" stroke="{AZ}" stroke-width="2" stroke-dasharray="7 4"/>')
    h.t(x + 42, y, 'Cerramiento de la celda robotizada', 11.5, '#000', 400, A)
    h.S.append(f'<circle cx="{x + 14}" cy="{y + 18}" r="6" fill="{AZ}"/>')
    h.t(x + 42, y + 22, 'Robot IRB 660 y su alcance (3,15 m)', 11.5, '#000', 400, A)
    h.S.append(f'<rect x="{x}" y="{y + 34}" width="28" height="14" fill="none" stroke="{AZ}" stroke-width="2.6"/>')
    h.t(x + 42, y + 46, 'Llenadora rotativa R-LINE en U311', 11.5, '#000', 400, A)
    h.S.append(f'<rect x="{x + 6}" y="{y + 58}" width="16" height="14" fill="none" stroke="{AZ}" stroke-width="1.4"/>')
    h.t(x + 42, y + 70, '3 estaciones de estiba de 1,2 × 1,0 m', 11.5, '#000', 400, A)
    h.S.append(f'<rect x="{x + 9}" y="{y + 84}" width="10" height="12" fill="{AZ}" fill-opacity="0.35" stroke="{AZ}" stroke-width="1"/>')
    h.t(x + 42, y + 94, '3 almacenes de toma, uno por llenadora', 11.5, '#000', 400, A)
    return y + 120


# espagueti
h = P.Hoja()
P.plano(h, 'yogurt', '', 'Diagrama de espagueti – con la propuesta',
        f'Línea de yogurts · recorridos que se repiten cada día con {miles(LECHE)} L/día de leche a yogurts · en azul, lo que cambia', etiquetas_equipo=False)
limpiar(h)
xp = f'x="{P.X(86):.1f}"'
h.S = [s.replace(xp, f'x="{P.X(91.5):.1f}"') if 'PASILLO' in s else s for s in h.S]
filas, tot = P.espagueti(h, PRO, True)
celda(h, False)
y = P.tabla_rutas(h, filas, tot, 1585, 200, True, TOT_HOY)
h.S = [s for s in h.S if 'menos que hoy' not in s]
y -= 42
h.t(1585, y, f'0 cajas estibadas a mano (hoy 9.132)', 13, AZ, 700, A)
h.t(1585, y + 17, 'El robot arma las estibas dentro de la celda cerrada.', 10, '#444', 400, A)
m_hoy, m_pro = TOT_HOY / 59_961 * 1000, tot / LECHE * 1000
h.t(1585, y + 46, 'Metros por cada 1.000 L de leche', 13, '#000', 700, A)
for i, (lab, v, c) in enumerate((('Hoy', m_hoy, '#9a9a9a'), ('Propuesta', m_pro, AZ))):
    yy = y + 60 + i * 28
    h.t(1585, yy + 13, lab, 11, '#000', 600, A)
    h.rect(1670, yy, 200 * v / max(m_hoy, m_pro), 16, c, 'none', 0, 0)
    h.t(1678 + 200 * v / max(m_hoy, m_pro), yy + 13, f'{v:.0f} m', 11.5, '#000', 700, A)
h.t(1585, y + 132, f'Hoy, además, 9.132 cajas a mano en U341 (≈ 6 m por caja).', 10, '#444', 400, A)
h.svg('espagueti_linea_yogurts_propuesta', 'Espagueti · línea de yogurts con la propuesta')

# layouts
P.LINEA = {'tronco': '#000000', 'yogurt': '#c33c64', 'queso': '#a37c12', 'uht': '#3d8a52', 'serv': '#6b7682', 'frio': '#2b7bb0'}
for nombre, enf, tit, sub in (('layout_planta_propuesta', None, 'Distribución en planta – tres líneas, con la propuesta',
                               f'Edificio de 110 × 60 m · 190.000 L/día, {miles(LECHE)} a yogurts · R-LINE en U311 y celda robotizada en U341, en azul'),
                              ('layout_linea_yogurts_propuesta', 'yogurt', 'Distribución en planta – línea de yogurts, con la propuesta',
                               f'La línea de yogurts en color y las demás áreas en gris · {miles(CAJAS)} cajas y ≈ {ESTIBAS} estibas al día, todas por el robot')):
    h = P.Hoja()
    P.plano(h, enf, '', tit, sub)
    limpiar(h)
    celda(h)
    y = P.leyenda(h, 1585, 200, enf)
    y = leyenda_cambios(h, 1585, y)
    P.tabla_areas(h, 1585, y + 10)
    h.svg(nombre, tit)
print('ok', PRO, round(tot), round(TOT_HOY), ESTIBAS)
