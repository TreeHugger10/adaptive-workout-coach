/**
 * The workout engine.
 *
 * Everything in this folder is a pure function of its inputs: no database, no
 * network, no clock of its own. That is what makes the adaptive behaviour
 * testable and the AI layer optional.
 *
 * Pipeline:
 *
 *   equipment.ts  filter the library to what the user can actually use
 *   coverage.ts   score muscle coverage from completed exercises, with decay
 *   cardio.ts     damp lower-body volume after recent running
 *   bias.ts       turn coverage + goals + cardio into per-muscle priorities
 *   rotation.ts   discourage repeats and options the user keeps declining
 *   sizing.ts     map session length to pool size, sets and target completions
 *   select.ts     build the numbered pool in explicit, guaranteed passes
 *   generate.ts   assemble the workout, title and explanation
 *   logging.ts    translate completed numbers back into training data
 *   analyze.ts    deterministic post-session summary
 */

export * from './analyze';
export * from './bias';
export * from './cardio';
export * from './coverage';
export * from './equipment';
export * from './generate';
export * from './logging';
export * from './rotation';
export * from './select';
export * from './sizing';
export * from './types';
