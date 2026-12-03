# Ajusta el modelo 3D de la línea de yogurts (escenario actual, paletizado manual) a las cifras «Hoy» de la
# Guía técnica del 1 de diciembre de 2026 (secciones 1, 4 y 5) y lo corre 12 semanas.
# No toca el archivo de origen: guarda uno nuevo. Uso: python ajustar_hoy.py
#
# Cambios frente al modelo del 21-oct (auditoría):
#  1. Fermentadores: 8,1-9,0 h por lote CON llenado, vaciado y CIP (antes 7,45 h, sin el llenado).
#  2. Cambios de formato: U311 y U313 no tienen (antes 0,75 h en cada cambio de producto); U312 tiene 1,5 h al día,
#     que entran en su tiempo disponible igual que las 3,5 h diarias de CIP, arranque y relevos.
#  3. Resultados en leche cruda (L/día), kg de yogurt, cajas y estibas de 42 cajas, como la guía.
import os, json, time
import win32com.client as w

D = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(D, '..', '..', '..', '..'))
PRIMERA = os.path.join(RAIZ, 'primera-entrega', '02_gestion-produccion', 'simulacion-tecnomatix')
ORIGEN = os.path.join(PRIMERA, 'linea-yogures', 'linea_yogurts_resultados_12_semanas.spp')   # modelo 3D del 21-oct (copia local y en el Drive)
DESTINO = os.path.join(D, 'linea_yogurts_hoy_12_semanas.spp')
REC = json.load(open(os.path.join(PRIMERA, 'recetas_yogures.json'), encoding='utf-8'))
T, P = REC['tiempos'], REC['productos']
REFS = {r['codigo']: r for r in REC['referencias']}
LOTES = REC['supuestos']['lotes_semana_actual']                 # 13 YN · 9 YG · 13 YF = 35 por semana
OEE = REC['dia']['oee']['actual']                               # 0,90 × 0,80 × 0,97 = 69,8 %, 3,5 h de paradas
SEMANAS, DIAS = 12, 72
CHUNK_H = 0.05                                                  # cada entidad de llenado = 3 min a velocidad nominal
VEL = {'YF150': 12000, 'YN200': 10000}                          # llenadora de vasos de hoy
CAMBIOS_U312_H = 1.5                                            # guía §5: cambios de formato de U312 al día
CAJAS_ESTIBA = 42                                               # guía §1 y §7.3 (supuesto)

f_pq = 1 / (OEE['P'] * OEE['Q'])
t_chunk = lambda cambios: CHUNK_H * 3600 * f_pq * 24 / (24 - OEE['paradas_h'] - cambios)
T_FERM = sum(T[p]['fermentador_total'] * n for p, n in LOTES.items()) / sum(LOTES.values()) * 3600

ps = w.Dispatch("Tecnomatix.PlantSimulation.RemoteControl.24.4")
ps.SetLicenseType("Student")
ps.LoadModel(ORIGEN)
gv = lambda p: ps.GetValue('.Models.Model.' + p)
chunks = {'YF150': gv('Reparto_fresa.DismantleTable[2,1]'), 'YF1000': gv('Reparto_fresa.DismantleTable[2,2]'),
          'YF1750': gv('Reparto_fresa.DismantleTable[2,3]'), 'YN200': gv('Reparto_natural.DismantleTable[2,1]'),
          'YN1000': gv('Reparto_natural.DismantleTable[2,2]'), 'YG150': gv('Reparto_griego.DismantleTable[2,1]'),
          'YG500': gv('Reparto_griego.DismantleTable[2,2]')}
und_chunk = {c: REFS[c]['und_lote'] / n for c, n in chunks.items()}

L = ['var m: object := .Models.Model']
for f in ('U211_Fermentador', 'U212_Fermentador', 'U213_Fermentador', 'U218_Fermentador'):
    L.append(f'm.{f}.ProcTime := {round(T_FERM)}')
L += [f'm.U311_Vasos.SetupTime := 0', f'm.U313_Griego.SetupTime := 0', f'm.U312_Botellas.SetupTime := 0',
      f'm.U311_Vasos.ProcTime := {round(t_chunk(0))}', f'm.U313_Griego.ProcTime := {round(t_chunk(0))}',
      f'm.U312_Botellas.ProcTime := {round(t_chunk(CAMBIOS_U312_H))}',
      'm.EventController.reset', f'm.EventController.End := {DIAS * 24 * 3600}']
ps.ExecuteSimTalk('\n'.join(L))
t0 = time.time()
ps.ExecuteSimTalk('.Models.Model.EventController.startWithoutAnimation')
time.sleep(1)
while ps.IsSimulationRunning() and time.time() - t0 < 1800:
    time.sleep(1)
print('simulado', round(time.time() - t0), 's', flush=True)

R = {'fuente': 'Guía técnica 1-dic-2026, columnas «Hoy»', 'dias_produccion': DIAS, 'fermentador_h': round(T_FERM / 3600, 3),
     'llenadora_s_por_entidad': {'U311': round(t_chunk(0)), 'U312': round(t_chunk(CAMBIOS_U312_H)), 'U313': round(t_chunk(0))}}
lotes = {p: gv(f'Reparto_{n}.StatNumIn') for p, n in (('YF', 'fresa'), ('YN', 'natural'), ('YG', 'griego'))}
R['lotes_dia'] = {p: round(v / DIAS, 3) for p, v in lotes.items()}
R['lotes_dia_total'] = round(sum(lotes.values()) / DIAS, 3)
R['leche_cruda_L_dia'] = round(sum(lotes[p] * P[p]['leche']['cruda_L'] for p in lotes) / DIAS)
R['yogurt_kg_dia'] = round(sum(lotes[p] * P[p]['producto_kg'] for p in lotes) / DIAS)
und = {c: gv(f'Despacho_{c}.StatNumIn') * und_chunk[c] / DIAS for c in chunks}
cajas = {c: und[c] / REFS[c]['und_caja'] for c in chunks}
R['envases_dia'] = {c: round(v) for c, v in und.items()}
R['cajas_dia'] = {c: round(v) for c, v in cajas.items()}
R['cajas_dia_total'] = round(sum(cajas.values()))
R['estibas_dia'] = round(sum(cajas.values()) / CAJAS_ESTIBA, 1)
U = {}
for o in ['U111_Recepcion', 'U121_Pasteurizador', 'U201_Formulacion', 'U202_Tratamiento', 'U211_Fermentador', 'U212_Fermentador',
          'U213_Fermentador', 'U218_Fermentador', 'U215_Enfriamiento', 'U216_Separador_griego', 'U311_Vasos', 'U312_Botellas',
          'U313_Griego', 'U341_Paletizado', 'U342_Envolvedora']:
    u = {k: round(gv(f'{o}.Stat{a}Portion'), 4) for k, a in (('trabajando', 'Working'), ('cambio', 'Setup'), ('falla', 'Fail'),
                                                              ('bloqueado', 'Blocking'), ('esperando', 'Waiting'))}
    u['ocupado'] = round(u['trabajando'] + u['cambio'] + u['falla'], 4)
    U[o] = u
R['uso'] = U
R['fermentadores_prom'] = round(sum(U[f]['ocupado'] for f in ('U211_Fermentador', 'U212_Fermentador', 'U213_Fermentador', 'U218_Fermentador')) / 4, 4)
# uso del día como lo define la guía: lo ocupado más las horas de CIP/relevos (y cambios en U312), que el modelo descuenta del tiempo
for k, cam in (('U311_Vasos', 0), ('U312_Botellas', CAMBIOS_U312_H), ('U313_Griego', 0)):
    R.setdefault('uso_dia_guia', {})[k] = round(U[k]['ocupado'] * (24 - OEE['paradas_h'] - cam) / 24 + (OEE['paradas_h'] + cam) / 24, 4)
print(json.dumps(R, ensure_ascii=False), flush=True)
json.dump(R, open(os.path.join(D, 'resultados_hoy.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

# textos del 2D: leyenda y caja de resultados con las cifras nuevas (se tapan las anteriores)
n1 = lambda x, d=0: f'{x:,.{d}f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
rgb = lambda c: f'makeRGBValue({c[0]}, {c[1]}, {c[2]})'
NAVY, INK = (27, 42, 120), (20, 33, 61)
G = ['var m: object := .Models.Model',
     f'm.drawRectangle(3, 76, 706, 2150, 24, {rgb((255, 255, 255))}, -1)',
     f'm.drawText(3, 80, 712, {rgb(INK)}, 10, "U202 hace un CIP-C de 1,4 h al cambiar de producto. U311 y U313 no tienen cambios de formato; U312 tiene 1,5 h al día. Fermentador: 8,1-9,0 h por lote con llenado y CIP (guía 1-dic, Hoy).")',
     f'm.drawRectangle(3, 1250, 785, 760, 150, {rgb((255, 255, 255))}, -1)', f'm.drawRectangle(3, 1250, 785, 760, 150, {rgb(NAVY)}, 2)']
res = [f'Resultados Hoy ({DIAS} días de producción, 12 semanas)',
       f'Leche cruda a yogurts: {n1(R["leche_cruda_L_dia"])} L/día · {n1(R["lotes_dia_total"], 2)} lotes/día · {n1(R["yogurt_kg_dia"])} kg/día',
       f'Cajas: {n1(R["cajas_dia_total"])}/día · estibas de 42 cajas: {n1(R["estibas_dia"], 0)}/día',
       f'Uso del día U311: {n1(R["uso_dia_guia"]["U311_Vasos"] * 100)} % · U312: {n1(R["uso_dia_guia"]["U312_Botellas"] * 100)} % · U313: {n1(R["uso_dia_guia"]["U313_Griego"] * 100)} %',
       f'Fermentadores: {n1(R["fermentadores_prom"] * 100)} % · paletizado manual U341: {n1(U["U341_Paletizado"]["ocupado"] * 100)} %']
for i, s in enumerate(res):
    G.append(f'm.drawText(3, 1268, {795 + i * 27}, {rgb(NAVY if i == 0 else INK)}, {12 if i == 0 else 11}, "{s}")')
ps.ExecuteSimTalk('\n'.join(G))
try:
    ps.ExecuteSimTalk('.Models.Model.Analizador_cuellos.analyzeModel')
except Exception as e:
    print('analizador:', str(e)[:80])
ps.SaveModel(DESTINO)
print('guardado', DESTINO, flush=True)
ps.Quit()
