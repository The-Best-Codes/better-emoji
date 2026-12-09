export const cx = (base: string, extra?: unknown) =>
  extra ? `${base} ${extra}` : base;
