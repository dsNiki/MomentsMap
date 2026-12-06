// A piexifjs nem szállít típusdefiníciókat; csak a használt API-t írjuk le.
declare module 'piexifjs' {
  export interface PiexifObject {
    '0th'?: Record<string, unknown>;
    Exif?: Record<string, unknown>;
    GPS?: Record<string, unknown>;
    Interop?: Record<string, unknown>;
    '1st'?: Record<string, unknown>;
    thumbnail?: string | null;
    [section: string]: unknown;
  }

  export const load: (jpegData: string) => PiexifObject;
  export const dump: (exif: PiexifObject) => string;
  export const insert: (exifStr: string, jpegData: string) => string;

  export const ImageIFD: Record<string, number>;
  export const ExifIFD: Record<string, number>;
  export const GPSIFD: Record<string, number>;
}
