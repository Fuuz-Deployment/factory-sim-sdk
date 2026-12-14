/*
 * The 3D plant floors, by app id. Each loads on demand with three.js in its own chunk, so a simulator without one,
 * or a page that never opens Live View, downloads nothing extra.
 */
import React, { lazy } from 'react';

const SCENES = {
  'modbus-distillery': () => import('./scenes/distillery.js'),
  'opcua-food-plant': () => import('./scenes/foodPlant.js'),
  'enip-cheese': () => import('./scenes/cheese.js'),
  'ai-datacenter': () => import('./scenes/dataCenter.js'),
  'bms-building': () => import('./scenes/bms.js'),
  'mqtt-auto-plant': () => import('./scenes/autoPlant.js'),
  'mqtt-factory': () => import('./scenes/mqttFactory.js'),
  'i3x-packaging': () => import('./scenes/i3xPackaging.js'),
  'opcua-aerospace': () => import('./scenes/aerospace.js'),
  's7-siemens': () => import('./scenes/s7Line.js'),
  'mqtt-amr-fleet': () => import('./scenes/amrFleet.js'),
  'mtconnect-cnc': () => import('./scenes/cncCell.js'),
  'modbus-fanuc-robot': () => import('./scenes/robotCell.js'),
  'openprotocol-torque': () => import('./scenes/torqueStation.js'),
  'coil-line': () => import('./scenes/coilLine.js'),
  'ecoat-line': () => import('./scenes/ecoatLine.js'),
  'omron-nx': () => import('./scenes/omronCell.js'),
  'enip-logix': () => import('./scenes/logixLine.js'),
  'opcua-mes': () => import('./scenes/mesFloor.js'),
  'modbus-energy': () => import('./scenes/energy.js'),
  'zpl-printer': () => import('./scenes/printer.js')
};

let gl;
export function webglAvailable() {
  if (gl === undefined) { try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { gl = false; } }
  return gl;
}

export const has3D = appId => !!SCENES[appId];

const cache = new Map();
/* a component <Floor s state hmi /> for the app, or null */
export function floorFor(appId) {
  if (!SCENES[appId]) { return null; }
  if (!cache.has(appId)) {
    cache.set(appId, lazy(async () => {
      const [{ default: Plant3D }, scene] = await Promise.all([import('./Plant3D.jsx'), SCENES[appId]()]);
      return { default: props => React.createElement(Plant3D, { ...props, scene }) };
    }));
  }
  return cache.get(appId);
}
