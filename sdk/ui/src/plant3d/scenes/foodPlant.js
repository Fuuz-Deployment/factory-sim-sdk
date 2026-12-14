/*
 * The fluid-milk plant (opcua-food-plant) as a 3D floor, bound to the same tags as views/FoodPlantView.jsx.
 *   back     tanker bay, two raw silos, the CIP set, utilities (boiler, ammonia compressor, air)
 *   middle   balance tank, HTST plate pack and hold tube, separator, homogenizer, finished product tanks
 *   front    filler, capper, checkweigher, metal detector, case packer and palletizer; the cold store
 */
import * as E from '../equipment.js';
import * as E2 from '../equipment2.js';
import { sceneKit, clamp, f, row, head, packmlTone, PACKML, textTone } from '../kit.js';
import { productLine } from '../lines.js';

export const SIZE = [40, 26];
const MILK = 0xfdfbf4, CAUSTIC = 0xe0dc8a, ACID = 0xf0a77c, WATER = 0xa9d4ee;

export function build(stage, M) {
  const k = sceneKit(stage, M);
  const { add, P, tag, setTag, lamp } = k;
  const [W, D] = SIZE;
  add(E.building(M, W, D, 9));
  add(E.walkway(M, -19, -11.6, 9, -4.4)); add(E.walkway(M, 10, -11.6, 19.5, -2)); add(E.walkway(M, -19, -3, 13, 3)); add(E.walkway(M, -19, 4.6, 11.5, 9.8));

  /* ---- reception and silos ---- */
  const truck = add(E2.tanker(M), -14.5, 0, -9);
  const silos = [1, 2].map(n => add(E.vessel(M, { r: 1.4, h: 6.2, liquid: MILK, agitator: true, legH: 0.9, insulated: true }), -6.6 + (n - 1) * 3.6, 0, -8.6));
  const rcvPump = add(E.pump(M), -9.8, 0, -6.4);
  const pRcv = P([[-10, 1.4, -8], [-10, 1.4, -6.4], [-10.6, 0.4, -6.4]], { r: 0.07, flowColor: MILK });
  const pToSilo = P([[-9.1, 0.4, -6.4], [-8.6, 0.4, -6.4], [-8.6, 8.2, -6.4], [-6.6, 8.2, -6.4], [-6.6, 8.2, -8.6]], { r: 0.07, flowColor: MILK });
  /* CIP set */
  const cipTanks = [['Caustic', CAUSTIC], ['Acid', ACID], ['Water', WATER]].map(([, c], i) => add(E.vessel(M, { r: 0.75, h: 2.4, liquid: c, legH: 0.6 }), 1.0 + i * 2.0, 0, -9.2));
  const cipPump = add(E.pump(M), 3.0, 0, -6.6);
  const pCip = P([[1.0, 0.4, -8.4], [1.0, 0.4, -7.6], [5.0, 0.4, -7.6], [5.0, 0.4, -6.6], [3.6, 0.4, -6.6]], { r: 0.06, flowColor: WATER });
  /* utilities */
  const blr = add(E2.boiler(M), 13.5, 0, -9.4);
  const nh3 = add(E2.compressor(M, { paint: M.paintGreen }), 17.4, 0, -9.6);
  const air = add(E2.compressor(M), 17.4, 0, -5.8, -Math.PI / 2);

  /* ---- process ---- */
  const bal = add(E.vessel(M, { r: 0.6, h: 1.4, liquid: MILK, legH: 0.6, top: 'open' }), -15.4, 0, 0);
  const booster = add(E.pump(M), -13.4, 0, 0);
  const hx = add(E2.plateHX(M), -9.8, 0, 0);
  /* hold tube: a serpentine of stainless tube on a stand */
  const holdPts = []; for (let i = 0; i < 6; i++) { holdPts.push([-7.6, 0.6 + i * 0.28, i % 2 ? 1.2 : -1.2]); holdPts.push([-7.6, 0.74 + i * 0.28, i % 2 ? -1.2 : 1.2]); }
  const pHold = P(holdPts, { r: 0.05, flowColor: MILK });
  const sep = add(E2.separator(M), -4.2, 0, 0);
  const hom = add(E2.homogenizer(M), -0.4, 0, 0);
  const finished = [1, 2].map(n => add(E.vessel(M, { r: 1.1, h: 3.6, liquid: MILK, agitator: true, legH: 0.8 }), 4.2 + (n - 1) * 3.0, 0, 0));
  const pProc = P([[-14.8, 0.4, 0], [-14.2, 0.4, 0]], { r: 0.06, flowColor: MILK });
  const pProc2 = P([[-12.7, 0.4, 0], [-11.3, 0.4, 0], [-11.3, 1.0, 0], [-10.9, 1.0, 0]], { r: 0.06, flowColor: MILK });
  const pProc3 = P([[-8.7, 1.0, 0.3], [-7.6, 1.0, 1.2]], { r: 0.06, flowColor: MILK });
  const pProc4 = P([[-7.6, 2.2, -1.2], [-7.6, 2.4, -1.6], [-4.2, 2.4, -1.6], [-4.2, 1.9, -0.2]], { r: 0.06, flowColor: MILK });
  const pProc5 = P([[-3.6, 0.9, 0.5], [-2.2, 0.9, 0.5], [-2.2, 1.0, 0.3], [-1.6, 1.0, 0.3]], { r: 0.06, flowColor: MILK });
  const pDivert = P([[-7.6, 2.4, -1.6], [-15.4, 2.4, -1.6], [-15.4, 2.4, 0]], { r: 0.05, flowColor: 0xffb070 });
  const pFin = P([[0.8, 1.6, 0], [1.6, 1.6, 0], [1.6, 6.0, -1.6], [7.2, 6.0, -1.6], [7.2, 6.0, 0]], { r: 0.06, flowColor: MILK });
  for (const x of [-11.3, -4.2, 1.6, 7.2]) { add(E.pipeStand(M, x, -1.6, x === -11.3 || x === -4.2 ? 2.3 : 5.9)); }

  /* ---- packaging ---- */
  const line = productLine(k, M, {
    x0: -18, x1: 10.4, z: 7.2, item: 'jug', stations: [
      { x: -15, w: 2.4, d: 1.7, h: 2.3, starts: true }, { x: -11, w: 1.6, d: 1.3, adds: 'cap' },
      { x: -7.4, build: E2.checkweigher, adds: 'label' }, { x: -4.4, build: E2.metalDetector },
      { x: 0.4, w: 3.0, d: 2.0, h: 2.3, consumes: true }, { x: 6.6, build: E2.palletizer }
    ]
  });
  const [filler, capper, cw, md, packer, pal] = line.stations;
  const load = add(E.palletLoad(M), 6.4, 0, 7.4);
  const cold = add(E2.coldRoom(M, { w: 6, d: 4.6 }), 15.6, 0, 6.6, -Math.PI / 2);
  const tower = add(E.stackLight(M, { h: 0.8, r: 0.1, pole: 3.2 }), 11.2, 0, 3.6);
  const cab = add(E.cabinet(M, { w: 1.4 }), 11.4, 0, -0.6, -Math.PI / 2);

  /* ---- tags ---- */
  const t = {
    truck: tag([-14.5, 4.0, -9]), silo: silos.map(v => tag([v.position.x, v.userData.top + 1.6, -8.6])), cip: tag([3.0, 4.2, -9.2]),
    blr: tag([13.5, 5.0, -9.4]), nh3: tag([17.4, 2.8, -9.6]), air: tag([17.4, 2.8, -5.8]),
    hx: tag([-9.8, 2.6, 0]), hold: tag([-7.6, 3.0, 0]), sep: tag([-4.2, 2.6, 0]), hom: tag([-0.4, 2.6, 0]),
    tank: finished.map(v => tag([v.position.x, v.userData.top + 1.5, 0])),
    filler: tag([-15, 2.9, 7.2]), capper: tag([-11, 2.6, 7.2]), cw: tag([-7.4, 1.9, 7.2]), md: tag([-4.4, 2.1, 7.2]), packer: tag([0.4, 2.9, 7.2]), pal: tag([6.6, 2.4, 7.2]),
    cold: tag([15.6, 4.0, 6.6])
  };

  const motion = { pal: false };
  k.onFrame((dt, tm) => { if (motion.pal) { pal.userData.robot.userData.pose(Math.sin(tm * 1.4) * 1.3, -0.35 + Math.sin(tm * 2.8) * 0.15, -0.6); } });

  function update(s) {
    const on = s.powered;
    const ex = m => on && s.num(`${m}_StateCurrent`) === 6;
    /* reception */
    const rcv = s.num('RCV_FlowRate'), receiving = on && rcv > 10;
    rcvPump.userData.setRun(receiving); pRcv.userData.setFlow(receiving); pToSilo.userData.setFlow(receiving);
    setTag(t.truck, head(`Tanker ${s.tag('RCV_TruckId') || ''}`, receiving ? 'Unloading' : '', receiving ? 'ok' : '') + row('Left', `${f(s.num('RCV_TruckVolume'), 0)} L`) + row('Milk', `${f(s.num('RCV_MilkTemp'), 1)} °C`) + row('Antibiotic', s.tag('RCV_AntibioticTest') || '—'), /pos/i.test(s.tag('RCV_AntibioticTest')) ? 'err' : '');
    silos.forEach((v, i) => {
      const n = i + 1;
      v.userData.setLevel(clamp(s.num(`SILO${n}_Level`) / 100)); v.userData.setRun(on && s.bool(`SILO${n}_AgitatorRun`));
      t.silo[i].set(head(`Silo ${n}`, s.tag(`SILO${n}_Product`) || '', on ? 'ok' : '') + row('Level', `${f(s.num(`SILO${n}_Level`), 0)} %`) + row('Temp', `${f(s.num(`SILO${n}_Temp`), 1)} °C`));
    });
    /* CIP */
    const cipOn = /cip/i.test(s.state), phase = s.num('CIP_Phase');
    const names = ['Idle', 'Pre-rinse', 'Caustic', 'Rinse', 'Acid', 'Final rinse'];
    pCip.userData.setFlow(cipOn && phase > 0); pCip.userData.setColor(phase === 2 ? CAUSTIC : phase === 4 ? ACID : WATER);
    cipPump.userData.setRun(on && s.bool('CIP_SupplyPumpRun'));
    cipTanks.forEach((v, i) => v.userData.setLevel(0.55 + 0.1 * i));
    const cipBad = s.bool('CIP_ConductivityLow') || s.bool('CIP_ReturnTempLow');
    setTag(t.cip, head('CIP set', cipOn ? names[phase] || '' : 'Idle', cipBad ? 'warn' : cipOn ? 'ok' : 'info') + row('Supply', `${f(s.num('CIP_SupplyTemp'), 1)} °C · ${f(s.num('CIP_SupplyFlow'), 0)} L/h`) + row('Return cond.', `${f(s.num('CIP_ReturnConductivity'), 2)} mS/cm`) + row('Left', `${f(s.num('CIP_PhaseTimeRemaining'), 0)} s`), cipBad ? 'warn' : '');
    /* utilities */
    blr.userData.setRun(on && s.bool('BLR_Firing'));
    t.blr.set(head('Boiler', s.bool('BLR_Firing') ? 'Firing' : 'Standby', s.bool('BLR_Firing') ? 'ok' : 'info') + row('Steam', `${f(s.num('BLR_SteamPressure'), 1)} bar`) + row('Stack', `${f(s.num('BLR_StackTemp'), 0)} °C`));
    const leak = s.num('NH3_LeakPpm');
    lamp(nh3, leak > 25 ? 'err' : on && s.bool('NH3_CompressorRun') ? 'ok' : 'info');
    setTag(t.nh3, head('NH3 compressor', leak > 25 ? 'LEAK' : s.bool('NH3_CompressorRun') ? 'Running' : 'Off', leak > 25 ? 'err' : s.bool('NH3_CompressorRun') ? 'ok' : '') + row('Suction / disch.', `${f(s.num('NH3_SuctionPressure'), 1)} / ${f(s.num('NH3_DischargePressure'), 1)} bar`) + row('Leak', `${f(leak, 1)} ppm`), leak > 25 ? 'err' : '');
    lamp(air, on ? 'ok' : 'info');
    t.air.set(head('Air', on ? 'Running' : '', on ? 'ok' : '') + row('Header', `${f(s.num('AIR_HeaderPressure'), 1)} bar`) + row('Dew point', `${f(s.num('AIR_DewPoint'), 0)} °C`));
    /* process */
    const run = on && s.bool('HTST_BoosterPumpRun');
    const divert = s.bool('HTST_Divert');
    bal.userData.setLevel(clamp(s.num('HTST_BalanceTankLevel') / 100));
    booster.userData.setRun(run);
    for (const p of [pProc, pProc2, pProc3]) { p.userData.setFlow(run); }
    pHold.userData.setFlow(run);
    pProc4.userData.setFlow(run && !divert); pProc5.userData.setFlow(run && !divert); pDivert.userData.setFlow(run && divert); pFin.userData.setFlow(run && !divert);
    t.hx.set(head('HTST', s.tag('HTST_ProductCode') || '', divert ? 'warn' : run ? 'ok' : '') + row('Heating media', `${f(s.num('HTST_HeatingMediaTemp'), 1)} °C`) + row('Cooling out', `${f(s.num('HTST_CoolingOutTemp'), 1)} °C`) + row('Flow', `${f(s.num('HTST_TimingPumpFlow'), 0)} L/h`));
    setTag(t.hold, head('Hold tube', divert ? 'DIVERT' : 'Forward', divert ? 'warn' : run ? 'ok' : '') + row('Temp', `${f(s.num('HTST_HoldTubeTemp'), 2)} ≥ ${f(s.num('HTST_CutInSetpoint'), 1)} °C`), divert ? 'warn' : '');
    sep.userData.setRun(run, clamp(s.num('SEP_BowlSpeed') / 7000));
    t.sep.set(head('Separator', run ? 'Running' : '', run ? 'ok' : '') + row('Bowl', `${f(s.num('SEP_BowlSpeed'), 0)} rpm`) + row('Cream / skim', `${f(s.num('SEP_CreamFat'), 1)} / ${f(s.num('SEP_SkimFat'), 2)} %`));
    hom.userData.setRun(on && s.bool('HOM_Running'));
    t.hom.set(head('Homogenizer', s.bool('HOM_Running') ? 'Running' : '', s.bool('HOM_Running') ? 'ok' : '') + row('Stage 1 / 2', `${f(s.num('HOM_Stage1Pressure'), 0)} / ${f(s.num('HOM_Stage2Pressure'), 0)} bar`));
    finished.forEach((v, i) => {
      const n = i + 1;
      v.userData.setLevel(clamp(s.num(`TANK${n}_Level`) / 100)); v.userData.setRun(on && s.bool(`TANK${n}_AgitatorRun`));
      const r = String(s.tag(`TANK${n}_Recipe`) || ''); v.userData.setLiquid(/CHOC/i.test(r) ? 0x7a4a2a : MILK);
      t.tank[i].set(head(`Tank ${n}`, r) + row('Level', `${f(s.num(`TANK${n}_Level`), 0)} %`) + row('Temp', `${f(s.num(`TANK${n}_Temp`), 1)} °C`));
    });
    /* packaging */
    const m = (name, obj, tg, extra = '') => {
      const st = s.num(`${name}_StateCurrent`), tone = on ? packmlTone(st) : '';
      lamp(obj, tone || 'info'); obj.userData.setAlarm?.(tone === 'err');
      setTag(tg, head(name.replace('CasePacker', 'Case packer'), s.tag(`${name}_StateCurrentText`) || PACKML[st] || '', tone) + row('Speed', `${f(s.num(`${name}_CurMachSpeed`), 0)} / ${f(s.num(`${name}_MachSpeed`), 0)}`) + extra, tone);
    };
    m('Filler', filler, t.filler, row('Bowl', `${f(s.num('Filler_BowlLevel'), 0)} %`));
    m('Capper', capper, t.capper);
    m('CasePacker', packer, t.packer, row('Cases', s.num('CasePacker_ProdProcessedCount')));
    m('Palletizer', pal, t.pal);
    const binFull = s.bool('CW_RejectBinFull');
    cw.userData.setBinFull(binFull); lamp(cw, binFull ? 'err' : on ? 'ok' : 'info');
    setTag(t.cw, head('Checkweigher', binFull ? 'BIN FULL' : '', binFull ? 'err' : on ? 'ok' : '') + row('Weight', `${f(s.num('CW_ActualWeight'), 1)} g`) + row('Rejects', s.num('CW_RejectCount')), binFull ? 'err' : '');
    const mdFault = s.bool('MD_Fault');
    md.userData.setAlarm(mdFault);
    setTag(t.md, head('Metal detector', mdFault ? 'FAULT' : s.bool('MD_TestDue') ? 'TEST DUE' : '', mdFault ? 'err' : s.bool('MD_TestDue') ? 'warn' : on ? 'ok' : '') + row('Signal', `${f(s.num('MD_SignalLevel'), 0)} %`), mdFault ? 'err' : '');
    line.setRun(ex('Filler'), Math.max(0.15, s.num('Filler_CurMachSpeed') / 300));
    motion.pal = ex('Palletizer');
    load.userData.setLayers(1 + (s.num('Palletizer_ProdProcessedCount') % 3));
    const door = s.bool('COLD_DoorOpen');
    cold.userData.setDoor(door);
    setTag(t.cold, head('Cold store', door ? 'DOOR OPEN' : '', door ? 'warn' : 'ok') + row('Room', `${f(s.num('COLD_RoomTemp'), 1)} °C`) + row('Pallets', s.num('COLD_PalletCount')), door ? 'warn' : '');
    tower.userData.set(s.stack); cab.userData.lamp.userData.set(s.stack);
  }
  return { update, pick: {} };
}
