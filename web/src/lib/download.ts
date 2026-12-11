/** Saves `blob` as a file named `name`, made on the device: nothing is uploaded. */
export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Saves `content` as a file named `name`, made on the device: nothing is uploaded. */
export function download(name: string, type: string, content: string): void {
  downloadBlob(name, new Blob([content], { type }));
}

/** Today as YYYY-MM-DD, for export file names. */
export const stamp = (): string => new Date().toISOString().slice(0, 10);
