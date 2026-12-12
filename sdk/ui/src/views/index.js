/*
 * The device view for a simulator, chosen by its app id (meta.app.id). A simulator without its own view
 * gets GenericView. Views load on demand (one chunk each), so a simulator only downloads its own drawing.
 * Add a view: draw it in views/<Name>View.jsx from parts.jsx and panel.jsx and register it here.
 */
import { lazy } from 'react';
import GenericView from './GenericView.jsx';

const VIEWS = {
  'omron-nx': () => import('./OmronView.jsx'),
  'enip-logix': () => import('./LogixView.jsx'),
  'enip-cheese': () => import('./CheeseView.jsx'),
  's7-siemens': () => import('./S7View.jsx'),
  'modbus-fanuc-robot': () => import('./RobotView.jsx'),
  'mtconnect-cnc': () => import('./CncView.jsx'),
  'modbus-energy': () => import('./EnergyView.jsx'),
  'modbus-distillery': () => import('./DistilleryView.jsx'),
  'ai-datacenter': () => import('./DataCenterView.jsx'),
  'openprotocol-torque': () => import('./TorqueView.jsx'),
  'i3x-packaging': () => import('./I3xView.jsx'),
  'mqtt-factory': () => import('./MqttFactoryView.jsx'),
  'mqtt-auto-plant': () => import('./AutoPlantView.jsx'),
  'mqtt-amr-fleet': () => import('./AmrFleetView.jsx'),
  'opcua-food-plant': () => import('./FoodPlantView.jsx'),
  'opcua-aerospace': () => import('./AerospaceView.jsx'),
  'opcua-mes': () => import('./MesView.jsx'),
  'bms-building': () => import('./BmsView.jsx'),
  'sap-ecc': () => import('./SapEccView.jsx'),
  'sap-s4hana': () => import('./SapS4View.jsx'),
  'zpl-printer': () => import('./PrinterView.jsx')
};

const cache = new Map();
export const viewFor = appId => {
  if (!VIEWS[appId]) { return GenericView; }
  if (!cache.has(appId)) { cache.set(appId, lazy(VIEWS[appId])); }
  return cache.get(appId);
};
export const hasOwnView = appId => !!VIEWS[appId];
export { signals } from './signals.js';
