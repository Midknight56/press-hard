import { RENTAL_EXAMPLE_HASH } from './verify/example.js';

/** The words and the route of the first screen, shared by the landing page and the rental sample. */
export const FIRST_PROBLEM = 'Was that scratch there at pickup?';
export const FIRST_CONTEXT = 'See a made-up pickup and return side by side, with the changed line shown.';
export const FIRST_ACTION = 'Compare pickup and return';
/** From the app folder. The landing page uses the same hash from its own folder. */
export const FIRST_ROUTE = `../verify/${RENTAL_EXAMPLE_HASH}`;
