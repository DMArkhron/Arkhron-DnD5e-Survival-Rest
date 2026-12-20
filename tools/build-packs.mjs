import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile, access } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { languageCatalog, catalogIdentity } from "../scripts/compendium.mjs";
import { categoryLabel } from "../scripts/descriptions.mjs";
import { LANGUAGES } from "../scripts/i18n.mjs";

const [classicLevelPath] = process.argv.slice(2);
if (!classicLevelPath) throw new Error("Pass the path to classic-level/index.js.");
const { ClassicLevel } = await import(pathToFileURL(resolve(classicLevelPath)));
const manifestURL = new URL("../module.json", import.meta.url);
const manifest = JSON.parse(await readFile(manifestURL, "utf8"));
const packsURL = new URL("../packs/", import.meta.url);
try {
  await access(packsURL);
  throw new Error("Run this generator in a clean copy without a packs directory.");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
await mkdir(packsURL);

const stableId = (key) => createHash("sha256").update(key).digest("hex").slice(0, 16);

async function buildPack(name, label, type, records) {
  const path = "packs/" + name;
  const db = new ClassicLevel(fileURLToPath(new URL("../" + path, import.meta.url)), { valueEncoding: "json" });
  try {
    await db.batch(records.map(([key, value]) => ({ type: "put", key, value })));
    await db.compactRange("!", "~");
  } finally {
    await db.close();
  }
  return { name, label, path, type, system: "dnd5e" };
}

const packs = [];
const folders = [];
for (const [lang, folderLabel] of Object.entries(LANGUAGES)) {
  const { itemPack, guidePack, labels, items, journal } = languageCatalog(lang);
  const itemRecords = [];
  const categories = new Map();
  for (const { source, category } of items) {
    if (!categories.has(category)) {
      const _id = stableId(itemPack + "/" + category);
      categories.set(category, _id);
      itemRecords.push(["!folders!" + _id, { _id, name: categoryLabel(category, lang), type: "Item", folder: null, sorting: "a" }]);
    }
    const _id = stableId(itemPack + "/" + catalogIdentity(source.flags[manifest.id]));
    itemRecords.push(["!items!" + _id, { ...source, _id, folder: categories.get(category), effects: [] }]);
  }
  const journalId = stableId(guidePack + "/guide");
  const pageId = stableId(guidePack + "/page");
  const journalRecords = [
    ["!journal!" + journalId, { ...journal, _id: journalId, pages: [pageId] }],
    ["!journal.pages!" + journalId + "." + pageId, { ...journal.pages[0], _id: pageId }]
  ];

  packs.push(await buildPack(itemPack, labels[0], "Item", itemRecords));
  packs.push(await buildPack(guidePack, labels[1], "JournalEntry", journalRecords));
  folders.push({ name: folderLabel, sorting: "a", packs: [itemPack, guidePack] });
}

manifest.packs = packs;
manifest.packFolders = [{ name: "Arkhron - Survival & Rest", sorting: "a", packs: [], folders }];
await writeFile(manifestURL, JSON.stringify(manifest, null, 2) + "\n");


