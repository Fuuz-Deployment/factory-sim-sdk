/* COPY of apps/qms-compliance/_shared/multiChip.ts. Do not edit here. */
/* GENERATED COPY of screens/_shared/theme/multiChip.ts (comments stripped: read the canonical file) -- edit the canonical file; colorSourceRecipe.mjs / syncLight.mjs write the copies */

export const MULTI_CHIP = {
  minWidth: { desk: 160, touch: 220 },
  inputMinWidth: 48,
  toolbarLimitTags: 2,
} as const;
export const SELECT_MIN_WIDTH = MULTI_CHIP.minWidth;
export const NATURAL_WIDTH_IN = ['.MuiTablePagination-root', '.MuiTableCell-root', '.MuiInputAdornment-root', '.MuiDataGrid-root', '.ag-root-wrapper', '.mes-natural-width'] as const;
const OUTSIDE = NATURAL_WIDTH_IN.map((c) => `:not(${c} *)`).join('') + ':not(.mes-natural-width)';
const SELECT_EL = ':is(.MuiSelect-select, .MuiNativeSelect-select)';
const FRAMED = ':not(.MuiInput-root:not(.MuiInput-underline))';
export interface MultiChipOptions {
  minHeight?: number;
  touch?: boolean;
}
const AC = '&.MuiAutocomplete-root';
const AC_INPUT = `${AC} .MuiAutocomplete-inputRoot.MuiInputBase-root`;
const SELECT_INPUT = '&.MuiInputBase-root.MuiInputBase-root:has(> .MuiSelect-multiple .MuiChip-root)';
export function singleLineHeight(ownerState: any, o: MultiChipOptions = {}): number {
  if (o.minHeight) return o.minHeight;
  return ownerState?.size === 'small' ? 40 : 56;
}
export function multiChipRoot(ownerState: any, o: MultiChipOptions = {}): Record<string, any> {
  if (!ownerState?.multiple) return {};
  const minHeight = singleLineHeight(ownerState, o);
  return {
    [AC]: { maxWidth: '100%', boxSizing: 'border-box' },
    [AC_INPUT]: { flexWrap: 'wrap', height: 'auto', alignItems: 'center', alignContent: 'center', minHeight, boxSizing: 'border-box' },
    [`${AC_INPUT} > .MuiAutocomplete-tag.MuiChip-root`]: { maxWidth: 'calc(100% - 6px)', minWidth: 0 },
    [`${AC_INPUT} > .MuiAutocomplete-input`]: { minWidth: MULTI_CHIP.inputMinWidth, flexGrow: 1, width: 0 },
    [`${AC}:not(.Mui-focused) .MuiAutocomplete-inputRoot.MuiInputBase-root > .MuiAutocomplete-tag ~ .MuiAutocomplete-input`]: { minWidth: 0, paddingLeft: 0, paddingRight: 0 },
  };
}
export function multiSelectRoot(ownerState: any, o: MultiChipOptions = {}): Record<string, any> {
  return {
    [SELECT_INPUT]: { height: 'auto', minHeight: singleLineHeight(ownerState, o) },
    [`${SELECT_INPUT} > .MuiSelect-multiple.MuiSelect-select`]: { whiteSpace: 'normal', height: 'auto', flexWrap: 'wrap', overflow: 'hidden', paddingTop: 3, paddingBottom: 3 },
  };
}
export function ownMinWidth(ownerState: any): number | null | 'unknown' {
  const list = Array.isArray(ownerState?.sx) ? ownerState.sx : [ownerState?.sx];
  let own: number | null | 'unknown' = null;
  for (const sx of list) {
    if (!sx || typeof sx !== 'object' || !('minWidth' in sx)) continue;
    const v = sx.minWidth;
    if (typeof v === 'number' && (v === 0 || v > 1)) own = v;
    else if (typeof v === 'string' && /^\d+(\.\d+)?px$/.test(v.trim())) own = parseFloat(v);
    else own = 'unknown';
  }
  return own;
}
export function selectMinWidth(o: MultiChipOptions = {}, ownerState?: any): string | null {
  const floor = `min(${o.touch ? SELECT_MIN_WIDTH.touch : SELECT_MIN_WIDTH.desk}px, 100%)`;
  const own = ownMinWidth(ownerState);
  if (own === 'unknown') return null;
  return own ? `max(${floor}, ${own}px)` : floor;
}
const rule = (sel: string, o: MultiChipOptions, ownerState: any) => { const w = selectMinWidth(o, ownerState); return w ? { [sel]: { minWidth: w } } : {}; };
export function selectWidthAutocomplete(o: MultiChipOptions = {}, ownerState?: any): Record<string, any> {
  return rule(`${AC}${OUTSIDE}`, o, ownerState);
}
const HOLDS_SELECT = `:has(> .MuiInputBase-root${FRAMED} > ${SELECT_EL})`;
export function selectWidthTextField(o: MultiChipOptions = {}, ownerState?: any): Record<string, any> {
  return rule(`&.MuiTextField-root${OUTSIDE}${HOLDS_SELECT}`, o, ownerState);
}
export function selectWidthFormControl(o: MultiChipOptions = {}, ownerState?: any): Record<string, any> {
  return rule(`&.MuiFormControl-root:not(.MuiTextField-root)${OUTSIDE}${HOLDS_SELECT}`, o, ownerState);
}
export function selectWidthSelect(o: MultiChipOptions = {}, ownerState?: any): Record<string, any> {
  return rule(`&.MuiInputBase-root.MuiInputBase-root${OUTSIDE}${FRAMED}:has(> ${SELECT_EL})`, o, ownerState);
}
export function selectWidthInput(o: MultiChipOptions = {}, ownerState?: any): Record<string, any> {
  return rule(`&.MuiInputBase-root${OUTSIDE}${FRAMED}:has(> ${SELECT_EL})`, o, ownerState);
}
const resolve = (s: any, props: any) => (typeof s === 'function' ? s(props) : s) || {};
const merge = (a: any, b: any): any => {
  const out: any = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' ? merge(out[k], v) : v;
  return out;
};
const withRoot = (comp: any, extra: (props: any) => Record<string, any>) => {
  const prev = comp?.styleOverrides?.root;
  return { ...comp, styleOverrides: { ...comp?.styleOverrides, root: (props: any) => merge(resolve(prev, props), extra(props)) } };
};
export function withMultiChip<C extends Record<string, any>>(components: C, o: MultiChipOptions = {}, inherited?: Record<string, any>): C {
  const keep = (name: string) => {
    const c = { ...inherited?.[name], ...(components as any)[name], styleOverrides: { ...inherited?.[name]?.styleOverrides, ...(components as any)[name]?.styleOverrides } };
    if (!(components as any)[name]?.styleOverrides?.root) c.styleOverrides.root = inherited?.[name]?.styleOverrides?.root;
    return c;
  };
  return {
    ...components,
    MuiAutocomplete: withRoot(keep('MuiAutocomplete'), ({ ownerState }) => merge(selectWidthAutocomplete(o, ownerState), multiChipRoot(ownerState, o))),
    MuiInputBase: withRoot(keep('MuiInputBase'), ({ ownerState }) => merge(selectWidthInput(o, ownerState), multiSelectRoot(ownerState, o))),
    MuiFormControl: withRoot(keep('MuiFormControl'), ({ ownerState }) => selectWidthFormControl(o, ownerState)),
    MuiTextField: withRoot(keep('MuiTextField'), ({ ownerState }) => selectWidthTextField(o, ownerState)),
    MuiSelect: withRoot(keep('MuiSelect'), ({ ownerState }) => selectWidthSelect(o, ownerState)),
  };
}
