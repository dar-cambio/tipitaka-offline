import { fileURLToPath } from 'node:url'

/** Root of the small fake tipitaka.lk checkout used by the tests. */
export const FIXTURES = fileURLToPath(new URL('./fixtures/src', import.meta.url))
export const SUTTA_SCOPE = /^(dn|mn|sn|an|kn)-/
