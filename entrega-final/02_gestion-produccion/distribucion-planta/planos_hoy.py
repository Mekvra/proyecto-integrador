# Plano de distribución y diagrama de espagueti de la planta con los datos de hoy, en el formato clásico de la primera
# entrega (Arial, trazo negro, rutas en color). Reutiliza la geometría de
# primera-entrega/02_gestion-produccion/distribucion-planta/plano.py y cambia solo los datos:
#   · leche a yogurts y cajas del estado actual (documento 11); estibas a 42 cajas; 35 lotes en 6 días;
#   · volúmenes de quesos y leche UHT del estado actual de la planta (diciembre de 2026).
# Uso: python planos_hoy.py → svg + html; luego node ../vsm/exportar.mjs <archivo>.html 2000 1414
import json, os, sys

D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(D, '..', '..', '..', 'primera-entrega', '02_gestion-produccion', 'distribucion-planta'))
import plano as P

R = json.load(open(os.path.join(D, '..', 'simulacion-tecnomatix', 'linea-yogurts-hoy', 'resultados_hoy.json'), encoding='utf-8'))
miles = lambda x: f'{x:,.0f}'.replace(',', '.')
LECHE, CAJAS = 59_961, 9_132                                        # estado actual de la planta (documento 11)
ESTIBAS = round(CAJAS / (R['cajas_dia_total'] / R['estibas_dia']))   # 42 cajas por estiba, como en la simulación
LOTES = 35 / 6                                                       # documento 11: 35 lotes en 6 días

P.D = D                                              # los archivos se escriben aquí, no en la primera entrega
A = 'Arial, Helvetica, sans-serif'
P.FD = P.FB = P.FM = A
P.INK, P.MUTED, P.RULE, P.BG, P.ACC = '#000000', '#444444', '#000000', '#ffffff', '#000000'
P.LINEA = {'tronco': '#000000', 'yogurt': '#000000', 'queso': '#9a9a9a', 'uht': '#9a9a9a', 'serv': '#9a9a9a', 'frio': '#000000'}
P.GRIS = '#9a9a9a'
P.tinte = lambda c, a=0.13: '#ffffff'
P.ALMACENES = [a for a in P.ALMACENES if a[0] != 'U411']

# viajes por día con los datos de hoy
P.CAJAS = CAJAS
HOY = {'envases': round(50 * LECHE / 57_600),         # proporcional a la leche que va a yogurts
       'insumos': round(2 * LOTES),                     # ≈ 2 estibas por lote
       'fruta': 4,
       'calidad': round(6 * LOTES + 24),                # ≈ 6 muestras por lote + revisión horaria
       'montacargas': ESTIBAS, 'despacho': ESTIBAS,
       'supervisor': 9}
P.NOTAS = dict(P.NOTAS)
P.NOTAS.update({'insumos': (f'≈ 2 estibas por lote · {LOTES:.1f} lotes/día'.replace('.', ','), ''),
                'calidad': ('≈ 6 muestras por lote + revisión horaria', ''),
                'montacargas': (f'{ESTIBAS} estibas por día (42 cajas por estiba)', ''),
                'despacho': (f'{ESTIBAS} estibas por día (42 cajas por estiba)', '')})


def limpiar(h):
    h.S = [s.replace('rx="10"', 'rx="0"').replace('font-size="30" font-weight="800"', 'font-size="26" font-weight="700"')
           for s in h.S if 'Mekvra · APM 2026-2S · UNAL' not in s]


# espagueti
h = P.Hoja()
P.plano(h, 'yogurt', '', 'Diagrama de espagueti – estado actual',
        f'Línea de yogurts · recorridos que se repiten cada día con {miles(LECHE)} L/día de leche a yogurts', etiquetas_equipo=False)
limpiar(h)
xp = f'x="{P.X(86):.1f}"'
h.S = [s.replace(xp, f'x="{P.X(91.5):.1f}"') if 'PASILLO' in s else s for s in h.S]
filas, tot = P.espagueti(h, HOY, False)
P.tabla_rutas(h, filas, tot, 1585, 200, False)
h.svg('espagueti_linea_yogurts_hoy', 'Espagueti · línea de yogurts hoy')

# layouts con el color de cada línea en el contorno
P.LINEA = {'tronco': '#000000', 'yogurt': '#c33c64', 'queso': '#a37c12', 'uht': '#3d8a52', 'serv': '#6b7682', 'frio': '#2b7bb0'}
for nombre, enf, tit, sub in (('layout_planta_hoy', None, 'Distribución en planta – tres líneas',
                               f'Edificio de 110 × 60 m · 160.000 L/día: yogurts {miles(LECHE)}, quesos 44.119 y leche UHT 47.186 L/día · paletizado manual'),
                              ('layout_linea_yogurts_hoy', 'yogurt', 'Distribución en planta – línea de yogurts',
                               f'La línea de yogurts en color y las demás áreas en gris · {miles(CAJAS)} cajas y {ESTIBAS} estibas al día, paletizado manual con dos operarios')):
    h = P.Hoja()
    P.plano(h, enf, '', tit, sub)
    limpiar(h)
    for px_, py_ in ((98.3, 12.6), (100.8, 12.6)):
        h.S.append(f'<circle cx="{P.X(px_):.1f}" cy="{P.Y(py_):.1f}" r="5" fill="#c00000"/>')
    y = P.leyenda(h, 1585, 200, enf)
    h.S.append(f'<circle cx="1600" cy="{y - 14:.1f}" r="5" fill="#c00000"/>')
    h.t(1627, y - 10, 'Operario de paletizado manual', 11.5, '#000', 400, A)
    P.tabla_areas(h, 1585, y + 16)
    h.svg(nombre, tit)
print('ok', HOY, round(tot))
