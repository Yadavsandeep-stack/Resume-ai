import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import migration from "../electron/data-migration.cjs";

test("copies user-layer files without changing the source", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "career-ops-desktop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  const destination = path.join(root, "destination");
  mkdirSync(path.join(source, "data"), { recursive: true });
  writeFileSync(path.join(source, "data", "applications.md"), "# Tracker\n");

  const result = migration.migrateUserData(source, destination);

  assert.deepEqual(result, { copied: 1, unchanged: 0 });
  assert.equal(readFileSync(path.join(source, "data", "applications.md"), "utf8"), "# Tracker\n");
  assert.equal(readFileSync(path.join(destination, "data", "applications.md"), "utf8"), "# Tracker\n");
});

test("stops before copying when an existing destination differs", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "career-ops-desktop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  const destination = path.join(root, "destination");
  mkdirSync(path.join(source, "data"), { recursive: true });
  mkdirSync(path.join(destination, "data"), { recursive: true });
  writeFileSync(path.join(source, "data", "applications.md"), "# New tracker\n");
  writeFileSync(path.join(destination, "data", "applications.md"), "# Existing tracker\n");
  writeFileSync(path.join(source, "cv.md"), "CV source\n");

  assert.throws(() => migration.migrateUserData(source, destination), /No files were copied/);
  assert.equal(existsSync(path.join(destination, "cv.md")), false);
  assert.equal(readFileSync(path.join(destination, "data", "applications.md"), "utf8"), "# Existing tracker\n");
});

test("leaves matching destination files alone", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "career-ops-desktop-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  const destination = path.join(root, "destination");
  mkdirSync(path.join(source, "data"), { recursive: true });
  mkdirSync(path.join(destination, "data"), { recursive: true });
  writeFileSync(path.join(source, "data", "applications.md"), "# Same tracker\n");
  writeFileSync(path.join(destination, "data", "applications.md"), "# Same tracker\n");

  assert.deepEqual(migration.migrateUserData(source, destination), { copied: 0, unchanged: 1 });
});
