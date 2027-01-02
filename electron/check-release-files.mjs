import fs from "node:fs";

const formats = {
  mac: [".dmg"],
  win: [".exe"],
  linux: [".AppImage", ".deb", ".pkg.tar.zst"],
};
const expected = formats[process.argv[2]];
if (!expected) throw new Error("Expected platform: mac, win, or linux");
const files = fs.readdirSync("release");
const missing = expected.filter(ext => !files.some(file => file.endsWith(ext)));
if (missing.length) throw new Error("Missing installer formats: " + missing.join(", "));
console.log("Verified installer formats: " + expected.join(", "));
