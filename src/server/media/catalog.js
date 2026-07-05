import { readdir } from "node:fs/promises";
import path from "node:path";

const IMAGE_EXTENSIONS = new Set([".gif", ".jpg", ".jpeg", ".png", ".webp"]);
const VALID_CATEGORIES = ["sfw", "nsfw", "furry"];

function isImageFile(filename) {
  return IMAGE_EXTENSIONS.has(path.extname(filename).toLowerCase());
}

async function listImageFiles(dirPath) {
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && isImageFile(entry.name))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

async function scanCategory(mediaRoot, category) {
  const categoryPath = path.join(mediaRoot, category);
  const types = new Map();

  async function walk(currentPath, relativePath) {
    const images = await listImageFiles(currentPath);
    if (images.length > 0 && relativePath) {
      types.set(relativePath, images);
    }

    let entries;
    try {
      entries = await readdir(currentPath, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) {
        continue;
      }

      const nextRelative = relativePath ? `${relativePath}/${entry.name}` : entry.name;
      await walk(path.join(currentPath, entry.name), nextRelative);
    }
  }

  await walk(categoryPath, "");
  return types;
}

export function createMediaCatalog(mediaRoot) {
  const catalog = {
    sfw: new Map(),
    nsfw: new Map(),
    furry: new Map(),
  };

  async function refresh() {
    for (const category of VALID_CATEGORIES) {
      catalog[category] = await scanCategory(mediaRoot, category);
    }
  }

  function listTypes(category) {
    const types = catalog[category];
    if (!types) {
      return [];
    }

    return [...types.keys()].sort((a, b) => a.localeCompare(b));
  }

  function pickRandomImage(category, type) {
    const files = catalog[category]?.get(type);
    if (!files || files.length === 0) {
      return null;
    }

    const index = Math.floor(Math.random() * files.length);
    const filename = files[index];
    const ext = path.extname(filename).toLowerCase();

    return {
      category,
      type,
      filename,
      contentType: contentTypeForExtension(ext),
    };
  }

  function getImagePath(category, type, filename) {
    if (!catalog[category]?.has(type)) {
      return null;
    }

    const safeName = path.basename(filename);
    const files = catalog[category].get(type);
    if (!files?.includes(safeName)) {
      return null;
    }

    return path.join(mediaRoot, category, type, safeName);
  }

  return {
    refresh,
    listTypes,
    pickRandomImage,
    getImagePath,
    getCategories: () => VALID_CATEGORIES,
  };
}

function contentTypeForExtension(ext) {
  switch (ext) {
    case ".gif":
      return "image/gif";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".webp":
      return "image/webp";
    default:
      return "application/octet-stream";
  }
}
