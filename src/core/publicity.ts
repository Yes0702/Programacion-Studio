/**
 * Pantallas de publicidad (circuito propio de la red): torres empresariales y médicas, centros comerciales,
 * supermercados, gimnasios, gran formato… Los anunciantes no son clientes con pantallas propias: pagan por
 * salir en estas pantallas. Aquí se sabe a cuáles llega un arte según su medida.
 * Las pantallas vienen de la base de pantallas de la empresa (datos/pantallas.json); sin ella, la lista queda vacía.
 */
import { useSyncExternalStore } from 'react';
import { DATA } from './companyData';
import { withinTolerance, type ClientFormat } from './naming';

export interface PubFormat {
  code: string;
  name: string;
}

/** Formatos de publicidad, en el orden en que se muestran. */
export const PUB_FORMATS: PubFormat[] = [
  { code: 'TEM', name: 'Torres empresariales' },
  { code: 'TME', name: 'Torres médicas' },
  { code: 'C.C', name: 'Centros comerciales' },
  { code: 'SUP', name: 'Supermercados' },
  { code: 'GYM', name: 'Gimnasios' },
  { code: 'GRA', name: 'Gran formato' },
  { code: 'VAL', name: 'Vallas' },
  { code: 'PUB', name: 'Públicos' },
];

/** Del nombre del display (…_BOG_TE_…) o de la etiqueta del sitio ("Torres empresariales · …") al formato. */
const BY_TOKEN: Record<string, string> = { TE: 'TEM', TEM: 'TEM', TM: 'TME', TME: 'TME', CC: 'C.C', 'C.C': 'C.C', SM: 'SUP', SUP: 'SUP', GM: 'GYM', GYM: 'GYM', GF: 'GRA', GRA: 'GRA', VAL: 'VAL', VA: 'VAL', PUB: 'PUB' };
const BY_LABEL: Record<string, string> = {
  'TORRES EMPRESARIALES': 'TEM',
  'TORRES MEDICAS': 'TME',
  'CENTROS COMERCIALES': 'C.C',
  SUPERMERCADOS: 'SUP',
  GIMNASIOS: 'GYM',
  'GRAN FORMATO': 'GRA',
  VALLAS: 'VAL',
  PUBLICOS: 'PUB',
};

const CITY: Record<string, string> = {
  BOG: 'Bogotá',
  MED: 'Medellín',
  MDE: 'Medellín',
  CAL: 'Cali',
  CLO: 'Cali',
  BAR: 'Barranquilla',
  BAQ: 'Barranquilla',
  CAR: 'Cartagena',
  CTG: 'Cartagena',
  BUC: 'Bucaramanga',
  PER: 'Pereira',
  PEI: 'Pereira',
  CUC: 'Cúcuta',
  MAN: 'Manizales',
  MZL: 'Manizales',
  VILL: 'Villavicencio',
  VVC: 'Villavicencio',
  ARM: 'Armenia',
  AXM: 'Armenia',
};
export const cityName = (c: string) => CITY[c.toUpperCase()] ?? c;

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();

export interface PubScreen {
  format: string;
  city: string;
  site: string;
  width: number;
  height: number;
  /** Agregada a mano en Medidas de publicidad. */
  added?: boolean;
}

/** Fila de la base de pantallas: [cliente, nombre, ancho, alto, país, ciudad, id, origen, sitio, …]. */
type SiteRow = [string, string, number, number, string, string, string, number, string, ...unknown[]];

/** Pantallas de publicidad de la base de pantallas (las del circuito propio de la red). */
export function pubScreens(rows: readonly unknown[] | null): PubScreen[] {
  if (!rows || !DATA.mallCircuit) return [];
  const out: PubScreen[] = [];
  for (const raw of rows as SiteRow[]) {
    if (raw[0] !== DATA.mallCircuit || !raw[2] || !raw[3]) continue;
    const parts = String(raw[8] ?? '').split(' · ');
    const format = BY_LABEL[plain(parts[0] ?? '')] ?? BY_TOKEN[plain(String(raw[1]).split('_')[2] ?? '')];
    if (!format) continue;
    out.push({ format, city: cityName(raw[5]), site: parts[1] ?? '', width: raw[2], height: raw[3] });
  }
  return out;
}

/** Medidas de publicidad como "formatos" (sin nombre de pantalla): sirven para sugerir la marcación. */
export function pubMeasures(screens: PubScreen[]): ClientFormat[] {
  const n = new Map<string, ClientFormat>();
  for (const s of screens) {
    const k = `${s.width}x${s.height}`;
    const f = n.get(k);
    if (f) f.uses++;
    else n.set(k, { name: '', width: s.width, height: s.height, uses: 1 });
  }
  return [...n.values()].sort((a, b) => b.uses - a.uses);
}

export interface Reach {
  format: PubFormat;
  screens: number;
  cities: [string, number][];
  sites: string[];
}

/** A qué pantallas de publicidad llega un arte de esa medida (±tolerancia), por formato. */
export function reachOf(screens: PubScreen[], w: number, h: number, tol: number): Reach[] {
  const hits = screens.filter((s) => withinTolerance(w, h, s.width, s.height, tol));
  return PUB_FORMATS.map((format) => {
    const own = hits.filter((s) => s.format === format.code);
    const cities = new Map<string, number>();
    for (const s of own) cities.set(s.city, (cities.get(s.city) ?? 0) + 1);
    return { format, screens: own.length, cities: [...cities].sort((a, b) => b[1] - a[1]), sites: [...new Set(own.map((s) => s.site).filter(Boolean))] };
  }).filter((r) => r.screens > 0);
}

/** Resumen de medidas por formato: "TEM: HH 152, VV 1". */
export function formatSummary(screens: PubScreen[]): { format: PubFormat; total: number; top: [string, number][] }[] {
  return PUB_FORMATS.map((format) => {
    const own = screens.filter((s) => s.format === format.code);
    const m = new Map<string, number>();
    for (const s of own) {
      const k = s.width === 1920 && s.height === 1080 ? 'HH' : s.width === 1080 && s.height === 1920 ? 'VV' : `${s.width}×${s.height}`;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return { format, total: own.length, top: [...m].sort((a, b) => b[1] - a[1]) };
  }).filter((x) => x.total > 0);
}

// ---------- Medidas agregadas a mano (pantallas nuevas o que cambiaron) ----------

export interface PubExtra {
  id: string;
  format: string;
  width: number;
  height: number;
  /** Sitio o pantalla (opcional). */
  site: string;
  city: string;
  /** Cuántas pantallas de esa medida. */
  count: number;
  note: string;
}
export interface PubCustom {
  extras: PubExtra[];
  /** Medidas de Broadsign que ya no se usan ("formato|ancho x alto"). */
  hidden: string[];
}

const PUB_KEY = 'bqc.pub.custom.v1';
let custom: PubCustom = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(PUB_KEY) ?? '') as PubCustom;
    return { extras: Array.isArray(v.extras) ? v.extras : [], hidden: Array.isArray(v.hidden) ? v.hidden : [] };
  } catch {
    return { extras: [], hidden: [] };
  }
})();
const subs = new Set<() => void>();
export function setPubCustom(next: PubCustom): void {
  custom = next;
  localStorage.setItem(PUB_KEY, JSON.stringify(next));
  subs.forEach((f) => f());
}
export const getPubCustom = () => custom;
export function usePubCustom(): PubCustom {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => custom,
  );
}
export const hiddenKey = (format: string, w: number, h: number) => `${format}|${w}x${h}`;

/** Pantallas de Broadsign sin las medidas ocultas, más las agregadas a mano. */
export function withCustom(screens: PubScreen[], c: PubCustom): PubScreen[] {
  const hidden = new Set(c.hidden);
  const out = screens.filter((s) => !hidden.has(hiddenKey(s.format, s.width, s.height)));
  for (const e of c.extras) for (let i = 0; i < Math.max(1, e.count); i++) out.push({ format: e.format, city: e.city || 'Sin ciudad', site: e.site, width: e.width, height: e.height, added: true });
  return out;
}
