# KPI medidos en Tecnomatix para los dos escenarios de la línea de yogurts (hoy y con la propuesta).
# Corre de nuevo cada modelo (sobre una copia, sin guardar) avanzando de a PASO_H horas y leyendo, en cada paso,
# cuántos lotes han entrado a la recepción U111 y cuántas partes de los lotes de fresa han salido de la cámara U411
# al despacho (YF150, YF1000 y YF1750). Con eso mide:
#   · el tiempo de un lote de fresa, de la recepción a la salida de la cámara (la misma definición del VSM),
#   · el takt real (tiempo promedio entre lotes que entran),
# y saca la OEE de la llenadora de vasos U311 de la corrida de 12 semanas, con los datos de máquina cargados en el modelo
# (velocidad nominal, fallas con su disponibilidad y su MTTR, CIP y relevos) y lo que la máquina hizo:
#   disponibilidad        = tiempo trabajando ÷ (tiempo trabajando + tiempo en falla)
#   rendimiento × calidad = horas que tomaría llenar a velocidad nominal los vasos producidos ÷ horas trabajando
#   OEE                   = horas a velocidad nominal ÷ (horas trabajando + horas en falla)
# (el modelo no separa envases malos, así que rendimiento y calidad salen juntos).
# Uso: python medir_kpi.py      → kpi_simulacion.json
import os, json, time, shutil, tempfile, statistics as st
import win32com.client as w

D = os.path.dirname(os.path.abspath(__file__))
ESC = {'hoy': ('linea-yogurts-hoy', 'linea_yogurts_hoy_12_semanas.spp', 'resultados_hoy.json', (12000, 10000)),
       'propuesta': ('linea-yogurts-propuesta', 'linea_yogurts_propuesta_12_semanas.spp', 'resultados_propuesta.json', (21600, 18000))}
HORAS_ENVASADO = 24 - 3.5                                       # el modelo reparte las 3,5 h de CIP y relevos en el tiempo de proceso
DIAS, SEMANA_H = 72, 144
DIAS_MED, PASO_H = 42, 0.25                                   # 7 semanas, pasos de 15 min
FRESA = ('YF150', 'YF1000', 'YF1750')


def medir(esc):
    carpeta, spp, res, vel = ESC[esc]
    tmp = os.path.join(tempfile.mkdtemp(), spp)
    shutil.copy(os.path.join(D, carpeta, spp), tmp)
    ps = w.Dispatch("Tecnomatix.PlantSimulation.RemoteControl.24.4")
    ps.SetLicenseType("Student")
    ps.LoadModel(tmp)
    gv = lambda p: ps.GetValue('.Models.Model.' + p)
    X = ps.ExecuteSimTalk
    n_prog = int(gv('Programa_semanal.YDim'))
    prog = [gv(f'Programa_semanal[3,{i}]') for i in range(1, n_prog + 1)]
    chunks = {c: int(gv(f'Reparto_fresa.DismantleTable[2,{i}]')) for i, c in enumerate(FRESA, 1)}
    X('.Models.Model.EventController.reset')
    ini, salidas = [], {c: [] for c in FRESA}
    n_ini, n_sal = 0, {c: 0 for c in FRESA}
    for k in range(1, int(DIAS_MED * 24 / PASO_H) + 1):
        t = k * PASO_H * 3600
        X(f'.Models.Model.EventController.End := {t}')
        X('.Models.Model.EventController.startWithoutAnimation')
        while ps.IsSimulationRunning():
            time.sleep(0.02)
        a = int(gv('U111_Recepcion.StatNumIn'))
        ini += [t] * (a - n_ini); n_ini = a
        for c in FRESA:
            b = int(gv(f'Despacho_{c}.StatNumIn'))
            salidas[c] += [t] * (b - n_sal[c]); n_sal[c] = b
        if k % int(7 * 24 / PASO_H) == 0:
            print(esc, 'día', round(t / 86400), 'lotes', n_ini, n_sal, flush=True)
    RES = json.load(open(os.path.join(D, carpeta, res), encoding='utf-8'))
    U, ENV = RES['uso']['U311_Vasos'], RES['envases_dia']
    ps.Quit()

    # lotes de fresa en orden de entrada (la fuente sigue el programa en ciclo) y sus partes en orden de salida
    fresa_ini = [t for k, t in enumerate(ini) if prog[k % n_prog] == 'Lote_YF']
    lead = []
    for j, t_in in enumerate(fresa_ini):
        fines = []
        for c in FRESA:
            a, b = j * chunks[c], (j + 1) * chunks[c]
            if b <= len(salidas[c]):
                fines.append(salidas[c][b - 1])
        if len(fines) == len(FRESA) and t_in > SEMANA_H * 3600:          # sin la primera semana (línea vacía)
            lead.append((max(fines) - t_in) / 3600)
    entre = [(b - a) / 3600 for a, b in zip(ini, ini[1:])]
    lotes_sem = len(ini) / (DIAS_MED / 6)
    h_trab, h_falla = U['trabajando'] * HORAS_ENVASADO, U['falla'] * HORAS_ENVASADO
    h_nominal = ENV['YF150'] / vel[0] + ENV['YN200'] / vel[1]
    A, PQ = h_trab / (h_trab + h_falla), h_nominal / h_trab
    return {'lotes_medidos': len(lead), 'lead_time_fresa_h': round(st.mean(lead), 1),
            'resolucion_h': PASO_H, 'lead_time_fresa_min_max_h': [round(min(lead), 1), round(max(lead), 1)],
            'lotes_por_semana': round(lotes_sem, 1), 'takt_h': round(SEMANA_H / lotes_sem, 2),
            'takt_entre_lotes_prom_h': round(st.mean(entre), 2),
            'U311_horas_dia': {'nominal': round(h_nominal, 2), 'trabajando': round(h_trab, 2), 'falla': round(h_falla, 2)},
            'U311_disponibilidad': round(A, 4), 'U311_rendimiento_x_calidad': round(PQ, 4), 'U311_oee': round(A * PQ, 4),
            'throughput_kg_h': round(RES['yogurt_kg_dia'] / 24)}


R = {}
for e in ESC:
    print('midiendo', e, flush=True)
    R[e] = medir(e)
    print(e, R[e], flush=True)
json.dump(R, open(os.path.join(D, 'kpi_simulacion.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('listo', flush=True)
