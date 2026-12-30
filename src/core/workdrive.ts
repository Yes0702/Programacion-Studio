/**
 * Enviar a Zoho WorkDrive sin descargar: con WorkDrive TrueSync, las carpetas de WorkDrive están en el equipo como
 * carpetas normales. El ejecutivo elige una vez la carpeta de cada cliente; la app guarda ahí los artes listos
 * (en la carpeta AAMMDD_CLIENTE_CAMPAÑA) y TrueSync los sube solo. Funciona en Edge y Chrome.
 * La carpeta elegida se recuerda en este navegador (IndexedDB); el navegador pide permiso para escribir en ella.
 */

/* Tipos de la API de carpetas del navegador (no están en todas las versiones de TypeScript). */
interface DirHandle {
  kind: "directory";
  name: string;
  getDirectoryHandle(
    name: string,
    o?: { create?: boolean },
  ): Promise<DirHandle>;
  getFileHandle(
    name: string,
    o?: { create?: boolean },
  ): Promise<{
    createWritable(): Promise<{
      write(b: Blob): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
  queryPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission(o: { mode: "readwrite" }): Promise<PermissionState>;
}
type Picker = (o?: {
  id?: string;
  mode?: "readwrite";
  startIn?: DirHandle | "documents";
}) => Promise<DirHandle>;
const picker = () =>
  (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/** ¿El navegador permite guardar en una carpeta del equipo? (Edge y Chrome sí; Firefox no.) */
export const canSaveToFolder = () =>
  typeof window !== "undefined" &&
  typeof picker() === "function" &&
  window.isSecureContext;

const DB = "bqc-workdrive";
const STORE = "carpetas";
const db = () =>
  new Promise<IDBDatabase>((ok, ko) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
const tx = async <T>(
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest,
): Promise<T> => {
  const d = await db();
  return new Promise<T>((ok, ko) => {
    const q = f(d.transaction(STORE, mode).objectStore(STORE));
    q.onsuccess = () => ok(q.result as T);
    q.onerror = () => ko(q.error);
  });
};

const keyOf = (clientCode: string) => clientCode.trim().toUpperCase();

/** Carpeta de WorkDrive guardada para el cliente (o undefined). */
export async function folderFor(
  clientCode: string,
): Promise<DirHandle | undefined> {
  try {
    return await tx<DirHandle | undefined>("readonly", (s) =>
      s.get(keyOf(clientCode)),
    );
  } catch {
    return undefined;
  }
}

/** La última carpeta elegida (para que el selector abra cerca: casi siempre los clientes están en la misma carpeta de WorkDrive). */
const lastFolder = () =>
  tx<DirHandle | undefined>("readonly", (s) => s.get("__ultima")).catch(
    () => undefined,
  );

/** Pide al ejecutivo la carpeta de WorkDrive del cliente y la recuerda. undefined si cancela. */
export async function chooseFolder(
  clientCode: string,
): Promise<DirHandle | undefined> {
  const pick = picker();
  if (!pick) return undefined;
  const near = await lastFolder();
  let h: DirHandle;
  try {
    h = await pick({
      id: "workdrive",
      mode: "readwrite",
      startIn: near ?? "documents",
    });
  } catch {
    try {
      h = await pick({ id: "workdrive", mode: "readwrite" });
    } catch {
      return undefined; // canceló
    }
  }
  await tx("readwrite", (s) => s.put(h, keyOf(clientCode))).catch(
    () => undefined,
  );
  await tx("readwrite", (s) => s.put(h, "__ultima")).catch(() => undefined);
  return h;
}

/** Olvida la carpeta del cliente (para elegir otra). */
export async function forgetFolder(clientCode: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(keyOf(clientCode))).catch(
    () => undefined,
  );
}

/** Permiso para escribir (el navegador lo pide una vez por sesión). */
async function canWrite(h: DirHandle): Promise<boolean> {
  if ((await h.queryPermission({ mode: "readwrite" })) === "granted")
    return true;
  return (await h.requestPermission({ mode: "readwrite" })) === "granted";
}

/** Nombre válido en Windows para una carpeta o archivo. */
const safe = (s: string) =>
  s
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/[. ]+$/, "")
    .trim() || "SIN NOMBRE";

/**
 * Guarda los archivos en carpeta/<subcarpeta> (o carpeta/<sub>/<sub>…). Si un archivo ya está (se reenvía una corrección), se reemplaza.
 * Devuelve cuántos se guardaron.
 */
export async function saveToFolder(
  h: DirHandle,
  subfolder: string | string[],
  files: { name: string; blob: Blob }[],
  onProgress?: (pct: number) => void,
): Promise<number> {
  if (!(await canWrite(h)))
    throw new Error(
      "El navegador no dio permiso para guardar en la carpeta de WorkDrive.",
    );
  // Varias carpetas: p. ej. [ANUNCIANTE, AAMMDD_ANUNCIANTE_CAMPAÑA] (una carpeta por cliente, de respaldo).
  let dir = h;
  for (const part of Array.isArray(subfolder) ? subfolder : [subfolder])
    dir = await dir.getDirectoryHandle(safe(part), { create: true });
  let done = 0;
  for (const f of files) {
    const fh = await dir.getFileHandle(safe(f.name), { create: true });
    const w = await fh.createWritable();
    await w.write(f.blob);
    await w.close();
    done++;
    onProgress?.((done / files.length) * 100);
  }
  return done;
}

export type { DirHandle };
