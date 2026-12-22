/** The text of a chosen file. Excel often saves CSV in the Windows encoding, and then the accents would be lost. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class ImportFileError extends Error {}

export interface ImportFileText {
  text: string;
  /** The file was not in UTF-8 and was read as Windows-1252: the accents deserve a look. */
  guessedEncoding: boolean;
}

const startsWith = (bytes: Uint8Array, ...values: number[]) => values.every((value, i) => bytes[i] === value);

export function decodeImportBytes(bytes: Uint8Array): ImportFileText {
  // "PK" is a zip (.xlsx, .ods); D0 CF 11 E0 is the old .xls.
  if (startsWith(bytes, 0x50, 0x4b, 0x03, 0x04) || startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) {
    throw new ImportFileError("Este arquivo é uma planilha. No Excel ou no Google Planilhas, salve como CSV e escolha o arquivo .csv.");
  }
  if (startsWith(bytes, 0xff, 0xfe)) return { text: new TextDecoder("utf-16le").decode(bytes), guessedEncoding: false };
  if (startsWith(bytes, 0xfe, 0xff)) return { text: new TextDecoder("utf-16be").decode(bytes), guessedEncoding: false };
  if (bytes.includes(0)) throw new ImportFileError("Este arquivo não é de texto. Escolha um arquivo .csv, .tsv, .txt ou .json.");
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes), guessedEncoding: false };
  } catch {
    return { text: new TextDecoder("windows-1252").decode(bytes), guessedEncoding: true };
  }
}

export async function readImportFile(file: File): Promise<ImportFileText> {
  if (file.size > MAX_FILE_BYTES) throw new ImportFileError("Este arquivo é grande demais. Use um arquivo de até 20 MB.");
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new ImportFileError("Não consegui ler este arquivo.");
  }
  return decodeImportBytes(bytes);
}
