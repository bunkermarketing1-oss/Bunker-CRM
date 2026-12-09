const LOGO_MAX_SIDE_PX = 256;
const LOGO_QUALITY = 0.9;

/**
 * Reduce una imagen a un logo pequeño (máximo 256 px por lado) y la devuelve como dirección de datos. Se guarda
 * dentro de la ficha de la marca y viaja en cada lista de marcas: una foto de celular sin reducir (varios MB) volvería
 * lenta toda la plataforma.
 */
export function resizeImageToLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, LOGO_MAX_SIDE_PX / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return reject(new Error("No se pudo procesar la imagen."));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/webp", LOGO_QUALITY));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("El archivo no es una imagen válida."));
    };
    image.src = url;
  });
}
