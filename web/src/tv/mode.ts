/** True in the TV build. Known at build time, so the other builds contain none of the TV code. */
export const TV = import.meta.env.MODE === 'tv';
