// SQLx validates the bytes of applied migrations, including line endings.
// These hashes preserve the Windows personal database's released migrations.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RELEASED_MIGRATIONS = {
  "001_local_foundation.sql": "271901d0052c95ab14514ca9ff7518a11ae0509b5fa4044e601f992f22a50e9e04a4b6b10990a8ddc41fe9d55ea933c1",
  "002_ape_notebook.sql": "0bccd8f0efc78af82a7e655b3e3458e806938533d98ed8402828158321615ee84797d3306cc669f353d14f92bb6f9ce2",
  "003_local_recovery_rows.sql": "6f9d9366b8c1d5bdb823421f7abaac4946835e7cb8e52e97d4f095596860d7a95a8292810a1e7fad41af133e14533ceb",
  "004_local_institutions.sql": "c35def80f34bfff3070cad7d046ebe4cb4ecbd288fa1f305bc496d47acf43a8124595d83c4b2d595343b3eb746c385de",
  "005_local_favorites.sql": "4c4d8898a8f8d23d0fd0468546eae15e411912acb325bccfba9c8d4bb2df7b46ab7d8c1acbcbac0012518d1881dcc9c3",
  "006_institution_settings.sql": "8ccc8ee960b4c79ea078da0276a9d75bb61590870206622ee2759951416c97f6b116c30906dc277369679fb00d9315a0",
  "007_glossary_dictionary.sql": "2e314f19f4f7666dceecb99be8ca649e0ac54bebc0b11ae5c66de639ce110c9e424481b1f5eac8a26f04161defc3de1f",
  "008_institution_trash.sql": "496b3ea9c2538c1cd6e0a0e4d7143138066faa70bc2fd3ea819015cdc2738a0364d6433022483889cf26945ff3e3432a",
  "009_card_doubts.sql": "c307438805ef7d4c7f82b34cc6b5c88248df8759eb284f37dc72806aacc490689f31fa49fe2d00b6e37704d3b8c62292",
  "010_sync_ready.sql": "74b44d99363908b0f75161392676e44a01a5383af2baefd31bd1115579e0d2023b00c59697adf417ba5e62ad4831fbb4",
  "011_study_items.sql": "8641e489eb89ca77dfba5fdd07ddd7b4afcd1c1bfa2a48ea408eef5afc2f86026cf7946b2f7daf28ace0d6f4a6644e6e",
  "012_mcp_access_keys.sql": "5f9f2979afc61e4bd0a565f998a7dd37306f7535c051ee3d486a90a8ae905c4db5e3c07989cd427c4997b3599c334ab1",
  "013_item_notes.sql": "aa2e0cde3a96acce481e5457be77cc537e6bcd3d9724bd64edf1ad44e30f2ca25c09ecb59292073f36743c1e57b243cd",
  "014_sync_logical_clock.sql": "15d5b976031ad4442a762835ae99c4bf09b1605573b784b0c6742391bcff061fd37565306ac7dc4fcc4709c1fc9557ba",
};

export function validateReleasedMigrations(directory, read = readFileSync) {
  const failures = [];
  for (const [name, expected] of Object.entries(RELEASED_MIGRATIONS)) {
    try {
      const actual = createHash("sha384").update(read(path.join(directory, name))).digest("hex");
      if (actual !== expected) failures.push(name);
    } catch {
      failures.push(name);
    }
  }
  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const failures = validateReleasedMigrations(path.join(root, "src-tauri", "migrations"));
  if (failures.length) {
    console.error(`Migrações publicadas divergentes: ${failures.join(", ")}. Não compile para uma base existente.`);
    process.exitCode = 1;
  } else {
    console.log(`Checksums de ${Object.keys(RELEASED_MIGRATIONS).length} migrações publicadas conferidos.`);
  }
}
