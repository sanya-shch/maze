import { SKINS, TILESET_URLS, type SkinId } from "../config";

export interface Assets {
  tileset: HTMLImageElement;
  skins: ReadonlyMap<SkinId, HTMLImageElement>;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve(image);
    };
    image.onerror = () => {
      reject(new Error(`Failed to load image: ${url}`));
    };
    image.src = url;
  });
}

export async function loadAssets(tilesetName = "forest"): Promise<Assets> {
  const tilesetUrl = TILESET_URLS[tilesetName];
  if (!tilesetUrl) throw new Error(`Unknown tileset: ${tilesetName}`);

  const [tileset, ...skinImages] = await Promise.all([
    loadImage(tilesetUrl),
    ...SKINS.map((skin) => loadImage(skin.url)),
  ]);
  const skins = new Map<SkinId, HTMLImageElement>(
    SKINS.map((skin, i) => [skin.id, skinImages[i] as HTMLImageElement]),
  );
  return { tileset, skins };
}
