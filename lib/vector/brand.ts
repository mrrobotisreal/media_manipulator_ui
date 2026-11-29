/**
 * The user-facing brand of the SVG + animation editor (design §1, ticket
 * MM42 decision 6). Every code identifier says `vector`; UI copy says this.
 * The brand is swappable like Darkroom's: change it here and in i18n.
 *
 * This is the ONLY place the brand word may appear as a string literal
 * outside the i18n JSON (`brand.test.ts` enforces it). Never confuse it with
 * the `motion` npm package: the editor never imports it (MM145 added it only for the
 * Magic UI pieces on /sign-up, components/magicui).
 */
export const MOTION_BRAND = 'Motion';
