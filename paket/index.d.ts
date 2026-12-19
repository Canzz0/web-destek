export interface ModulAyarlari {
  /** Web Destek sunucusunun adresi, örn. https://destek.firma.com */
  server: string;
  /** Firmanın backend'inin personel için ürettiği token */
  token: string;
  lang?: 'tr' | 'en';
  theme?: 'light' | 'dark' | 'auto';
  /** Ana renk, örn. #2563eb */
  accent?: string;
  /** Canlı destekte hızlı sayfa butonları, örn. { Faturalar: '/faturalar' } */
  links?: Record<string, string>;
  /** false: panodaki "Kodla bağlan" ve "Müşteriye bağlan" gizlenir */
  support?: boolean;
  /** Sabit yükseklik, örn. '720px'. Verilmezse modülün yüksekliğine uyar. */
  height?: string;
}

export interface Modul {
  destroy(): void;
}

export function pano(container: Element, options: ModulAyarlari): Modul;
export function destek(container: Element, options: ModulAyarlari): Modul;
export function oturumlar(container: Element, options: ModulAyarlari): Modul;
export function personel(container: Element, options: ModulAyarlari): Modul;
export function destekButonu(options: { server: string; container?: Element; label?: string; lang?: 'tr' | 'en'; theme?: 'light' | 'dark' | 'auto'; accent?: string; position?: 'right' | 'left'; zIndex?: number }): void;
