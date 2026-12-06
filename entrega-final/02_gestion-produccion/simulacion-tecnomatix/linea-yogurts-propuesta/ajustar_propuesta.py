# Escenario «Propuesta» de la línea de yogurts en Tecnomatix: parte del modelo «Hoy» (linea-yogurts-hoy) y cambia solo lo que
# cambia la propuesta de automatización (12_Propuesta_resumida, diciembre de 2026). Corre 12 semanas y guarda un modelo nuevo.
#  1. Programa: 52 lotes por semana (18 fresa, 20 natural, 14 griego) en 6 días → un lote cada 2,77 h.
#  2. U311: llenadora rotativa R-LINE, 21.600 vasos/h de 150 g y 18.000 de 200 g (1,8 veces la de hoy),
#     OEE 80,0 % = disponibilidad 92,5 % × rendimiento 88,3 % × calidad 98,0 %; siguen las 3,5 h diarias de CIP y relevos.
#  3. U321: la encajonadora de vasos sigue el ritmo de la R-LINE (70 % de su tiempo, como en el modelo de hoy).
#  4. U341: celda robotizada IRB 660, 942 cajas/h de diseño (60 % de los 1.570 ciclos/h de catálogo), en lugar del estibado a mano.
#  5. U312 y U313: OEE de 75 % en lugar de 69,8 % (guía técnica, sección 11: «U312 y U313 0,75», meta con la propuesta).
#     Se deja la disponibilidad de hoy (90 %, sus fallas) y sube rendimiento × calidad a 0,75 ÷ 0,90.
# Lo demás (fermentadores, tiempos de proceso, fallas, 1,5 h de cambios de U312) queda igual que hoy.
# Uso: python ajustar_propuesta.py            (parte del modelo de hoy)
#      python ajustar_propuesta.py --encima   (reaplica los cambios sobre el modelo de la propuesta, conservando su escena 3D)
import sys
import os, json, time
import win32com.client as w

D = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.abspath(os.path.join(D, '..', '..', '..', '..'))
DESTINO = os.path.join(D, 'linea_yogurts_propuesta_12_semanas.spp')
ORIGEN = DESTINO if '--encima' in sys.argv else os.path.join(D, '..', 'linea-yogurts-hoy', 'linea_yogurts_hoy_12_semanas.spp')
REC = json.load(open(os.path.join(RAIZ, 'primera-entrega', '02_gestion-produccion', 'simulacion-tecnomatix', 'recetas_yogures.json'), encoding='utf-8'))
HOY = json.load(open(os.path.join(D, '..', 'linea-yogurts-hoy', 'resultados_hoy.json'), encoding='utf-8'))
P, REFS = REC['productos'], {r['codigo']: r for r in REC['referencias']}
DIAS, PARADAS_H, CAMBIOS_U312_H, CAJAS_ESTIBA = 72, 3.5, 1.5, 42
A, PR, Q = 0.925, 0.883, 0.98                                   # OEE de la R-LINE (propuesta, §4.2)
FACTOR_RLINE = 21600 / 12000                                    # = 18.000 / 10.000
ROBOT_CAJAS_H = 942
OEE_U312_U313, A_HOY, PQ_HOY = 0.75, 0.90, 0.80 * 0.97              # guía §11 · disponibilidad y P × Q de hoy
# programa de la semana: natural → griego → fresa dentro de cada día
DIAS_PROG = [(4, 2, 3), (3, 3, 3), (3, 3, 3), (4, 2, 3), (3, 2, 3), (3, 2, 3)]
SEQ = [p for n, g, f in DIAS_PROG for p in ['YN'] * n + ['YG'] * g + ['YF'] * f]
assert len(SEQ) == 52 and SEQ.count('YF') == 18 and SEQ.count('YN') == 20 and SEQ.count('YG') == 14

t_chunk_hoy_nominal = 0.05 * 3600                               # cada entidad = 3 min de llenado a la velocidad de hoy
t_u311 = t_chunk_hoy_nominal / FACTOR_RLINE / (PR * Q) * 24 / (24 - PARADAS_H)
PQ_75 = OEE_U312_U313 / A_HOY
t_u312 = t_chunk_hoy_nominal / PQ_75 * 24 / (24 - PARADAS_H - CAMBIOS_U312_H)
t_u313 = t_chunk_hoy_nominal / PQ_75 * 24 / (24 - PARADAS_H)

ps = w.Dispatch("Tecnomatix.PlantSimulation.RemoteControl.24.4")
ps.SetLicenseType("Student")
ps.LoadModel(ORIGEN)
gv = lambda p: ps.GetValue('.Models.Model.' + p)
chunks = {'YF150': gv('Reparto_fresa.DismantleTable[2,1]'), 'YF1000': gv('Reparto_fresa.DismantleTable[2,2]'),
          'YF1750': gv('Reparto_fresa.DismantleTable[2,3]'), 'YN200': gv('Reparto_natural.DismantleTable[2,1]'),
          'YN1000': gv('Reparto_natural.DismantleTable[2,2]'), 'YG150': gv('Reparto_griego.DismantleTable[2,1]'),
          'YG500': gv('Reparto_griego.DismantleTable[2,2]')}
und_chunk = {c: REFS[c]['und_lote'] / n for c, n in chunks.items()}
prod = {c: c[:2] for c in chunks}
# cajas por entidad, promedio con la mezcla de la propuesta → tiempo del robot por entidad
ent = sum(chunks[c] * SEQ.count(prod[c]) for c in chunks)
caj = sum(chunks[c] * und_chunk[c] / REFS[c]['und_caja'] * SEQ.count(prod[c]) for c in chunks)
t_robot = caj / ent * 3600 / ROBOT_CAJAS_H

L = ['var m: object := .Models.Model', 'var t: object := m.Programa_semanal', 't.delete']
for i, p in enumerate(SEQ, 1):
    L += [f't[1, {i}] := .MUs.Lote_{p}', f't[2, {i}] := 1', f't[3, {i}] := "Lote_{p}"']
L += [f'm.Cisternas.Interval := {round(6 * 24 * 3600 / 52)}',
      f'm.U311_Vasos.ProcTime := {round(t_u311)}', f'm.U311_Vasos.Failures.Falla.Availability := {A * 100}',
      f'm.U321_Encajonadora_vasos.ProcTime := {round(t_u311 * 0.7)}',
      f'm.U312_Botellas.ProcTime := {round(t_u312)}', f'm.U313_Griego.ProcTime := {round(t_u313)}',
      f'm.U341_Paletizado.ProcTime := {round(t_robot, 1)}',
      'm.EventController.reset', f'm.EventController.End := {DIAS * 24 * 3600}']
ps.ExecuteSimTalk('\n'.join(L))
print('ajustado · U311', round(t_u311), 's · U312', round(t_u312), 's · U313', round(t_u313), 's · robot', round(t_robot, 1), 's por entidad ·', round(caj / ent, 2), 'cajas por entidad', flush=True)
t0 = time.time()
ps.ExecuteSimTalk('.Models.Model.EventController.startWithoutAnimation')
time.sleep(1)
while ps.IsSimulationRunning() and time.time() - t0 < 1800:
    time.sleep(1)
print('simulado', round(time.time() - t0), 's', flush=True)

R = {'fuente': 'Propuesta de automatización, diciembre de 2026 (52 lotes por semana, R-LINE y robot IRB 660)', 'dias_produccion': DIAS,
     'lotes_semana': {'YF': 18, 'YN': 20, 'YG': 14},
     'parametros': {'U311_s_por_entidad': round(t_u311), 'U312_s_por_entidad': round(t_u312), 'U313_s_por_entidad': round(t_u313), 'oee_U312_U313': OEE_U312_U313, 'U321_s_por_entidad': round(t_u311 * 0.7), 'robot_s_por_entidad': round(t_robot, 1),
                    'robot_cajas_h_diseno': ROBOT_CAJAS_H, 'oee_rline': {'A': A, 'P': PR, 'Q': Q, 'OEE': round(A * PR * Q, 4)}}}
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
          'U313_Griego', 'U321_Encajonadora_vasos', 'U341_Paletizado', 'U342_Envolvedora']:
    u = {k: round(gv(f'{o}.Stat{a}Portion'), 4) for k, a in (('trabajando', 'Working'), ('cambio', 'Setup'), ('falla', 'Fail'),
                                                              ('bloqueado', 'Blocking'), ('esperando', 'Waiting'))}
    u['ocupado'] = round(u['trabajando'] + u['cambio'] + u['falla'], 4)
    U[o] = u
R['uso'] = U
R['fermentadores_prom'] = round(sum(U[f]['ocupado'] for f in ('U211_Fermentador', 'U212_Fermentador', 'U213_Fermentador', 'U218_Fermentador')) / 4, 4)
for k, cam in (('U311_Vasos', 0), ('U312_Botellas', CAMBIOS_U312_H), ('U313_Griego', 0)):
    R.setdefault('uso_dia_guia', {})[k] = round(U[k]['ocupado'] * (24 - PARADAS_H - cam) / 24 + (PARADAS_H + cam) / 24, 4)
# robot: ocupación en las 20,5 h de envasado, como la mide la propuesta (cajas por hora ÷ capacidad de diseño)
R['robot_uso_envasado'] = round(U['U341_Paletizado']['trabajando'] * 24 / (24 - PARADAS_H), 4)
R['robot_cajas_h'] = round(sum(cajas.values()) / (24 - PARADAS_H))
print(json.dumps(R, ensure_ascii=False), flush=True)
json.dump(R, open(os.path.join(D, 'resultados_propuesta.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

n1 = lambda x, d=0: f'{x:,.{d}f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
rgb = lambda c: f'makeRGBValue({c[0]}, {c[1]}, {c[2]})'
NAVY, INK = (27, 42, 120), (20, 33, 61)
G = ['var m: object := .Models.Model',
     f'm.drawRectangle(3, 76, 706, 2150, 24, {rgb((255, 255, 255))}, -1)',
     f'm.drawText(3, 80, 712, {rgb(INK)}, 10, "Propuesta: 52 lotes por semana. U311 = llenadora rotativa R-LINE (21.600 vasos/h, OEE 80 %). U341 = celda robotizada IRB 660 (942 cajas/h de diseño). U312 y U313 con OEE 75 %. Lo demás, igual que hoy.")',
     f'm.drawRectangle(3, 1250, 785, 760, 150, {rgb((255, 255, 255))}, -1)', f'm.drawRectangle(3, 1250, 785, 760, 150, {rgb(NAVY)}, 2)']
res = [f'Resultados Propuesta ({DIAS} días de producción, 12 semanas)',
       f'Leche cruda a yogurts: {n1(R["leche_cruda_L_dia"])} L/día · {n1(R["lotes_dia_total"], 2)} lotes/día · {n1(R["yogurt_kg_dia"])} kg/día',
       f'Cajas: {n1(R["cajas_dia_total"])}/día · estibas de 42 cajas: {n1(R["estibas_dia"], 0)}/día · robot: {n1(R["robot_uso_envasado"] * 100)} %',
       f'Uso del día U311: {n1(R["uso_dia_guia"]["U311_Vasos"] * 100)} % · U312: {n1(R["uso_dia_guia"]["U312_Botellas"] * 100)} % · U313: {n1(R["uso_dia_guia"]["U313_Griego"] * 100)} %',
       f'Fermentadores: {n1(R["fermentadores_prom"] * 100)} % · estibado a mano: 0 cajas']
for i, s in enumerate(res):
    G.append(f'm.drawText(3, 1268, {795 + i * 27}, {rgb(NAVY if i == 0 else INK)}, {12 if i == 0 else 11}, "{s}")')
ps.ExecuteSimTalk('\n'.join(G))
ps.SaveModel(DESTINO)
print('guardado', DESTINO, flush=True)
ps.Quit()
