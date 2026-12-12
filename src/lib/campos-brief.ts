/** Campos del brief del lead. Sin dependencias de servidor: lo usa también el cliente. */
export const CAMPOS_BRIEF = [
  ['quien', 'Quién'],
  ['ultimo', 'Último'],
  ['le_gusto', 'Le gustó'],
  ['objeciones', 'Objeciones'],
  ['objetivo', 'Objetivo'],
  ['no_hacer', 'No hacer'],
] as const
export type CampoBrief = (typeof CAMPOS_BRIEF)[number][0]
