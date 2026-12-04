import {HandPerformance} from './hand-performance.js?v=0.6.0';

// One live right-hand interaction; no sweep/pick/grip submodes.
export class PerformanceGestures extends HandPerformance {
 update(state,now,options={}){return super.update({...state,aspect:options.aspect??state.aspect??1},now,options);}
}
