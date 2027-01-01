import Compressor from "compressorjs";
export interface CompressConfig {
  convertSize?: number;
  quality?: number;
}
export function getExtName(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index !== -1 ? fileName.slice(index + 1).toLowerCase() : "";
}
export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024,
    units = ["B", "KB", "MB", "GB", "TB"],
    i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(2)} ${units[i]}`;
}
export function fileToBase64(file: Blob, type = false): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const value = String(reader.result);
      resolve(type ? value : value.split(",")[1] || "");
    };
    reader.onerror = reject;
  });
}
export function base64Size(base64String: string): number {
  const padding = (base64String.match(/=*$/) || [""])[0].length;
  return (base64String.length * 3) / 4 - padding;
}
export function compressImage(
  file: File,
  config: CompressConfig = {},
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (file.size < (config.convertSize || 1024 * 1024)) {
      resolve(file);
      return;
    }
    new Compressor(file, {
      quality: config.quality || 0.8,
      mimeType: "image/jpeg",
      success: (result) => resolve(result),
      error: reject,
    });
  });
}
