const fs = require("fs");
const path = require("path");

const srcDir = path.join(__dirname, "..", "generated", "prisma");
const outDir = path.join(__dirname, "..", "dist", "generated", "prisma");

// Copy the generated Prisma client to dist/ so relative imports resolve
// correctly from the compiled output location.
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

// Fix extensionless relative imports in .js files (Node.js ESM requires .js extensions)
function fixJsExtensions(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      fixJsExtensions(full);
    } else if (entry.isFile() && entry.name.endsWith(".js")) {
      let content = fs.readFileSync(full, "utf8");
      const original = content;
      // Add .js to relative imports that don't already have an extension
      content = content.replace(
        /from ['"](\.\.?\/[^"'\n]+?)['"]/g,
        (match, p1) => {
          if (!p1.endsWith(".js")) {
            return `from '${p1}.js'`;
          }
          return match;
        }
      );
      if (content !== original) {
        fs.writeFileSync(full, content);
      }
    }
  }
}

copyDir(srcDir, outDir);
fixJsExtensions(outDir);
console.log("Prisma client copied to dist/ with .js extensions fixed.");
