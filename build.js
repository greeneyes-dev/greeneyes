import esbuild from "esbuild";
import fs from "fs";
import path from "path";
import archiver from "archiver";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

//
// -------------------------------
// Paths
// -------------------------------
const projectRoot = path.join(__dirname, "../greeneyes");
const staticSrc = path.join(projectRoot, "static");
const templatesSrc = path.join(projectRoot, "templates");

const distRoot = path.join(projectRoot, "dist");
const tempOut = path.join(distRoot, "webapp-temp");
const staticOut = path.join(tempOut, "static");
const templatesOut = path.join(tempOut, "templates");

//
// -------------------------------
// AGPL-3.0 Banner (clean + official style)
// -------------------------------
const agplBanner =
`/*
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │                     GREENEYES TELEMETRY SERVER                       │
 * │                   Web Application Component (AGPL)                   │
 * ├──────────────────────────────────────────────────────────────────────┤
 * │ Copyright (C) 2025 Garret Kaye                                       │
 * │                                                                      │
 * │ Licensed under the GNU AGPL v3 or later.                             │
 * │ You may modify and redistribute this work under its terms.           │
 * │                                                                      │
 * │ This software is provided WITHOUT WARRANTY; without even             │
 * │ the implied warranty of MERCHANTABILITY or FITNESS FOR A             │
 * │ PARTICULAR PURPOSE.                                                  │
 * │                                                                      │
 * │ Full license: https://www.gnu.org/licenses/agpl-3.0.html             │
 * ├──────────────────────────────────────────────────────────────────────┤
 * │ SPDX-License-Identifier: AGPL-3.0-or-later                           │
 * └──────────────────────────────────────────────────────────────────────┘
 * @preserve
 */`;

//
// -------------------------------
// Prepare output dirs
// -------------------------------
fs.rmSync(tempOut, { recursive: true, force: true });
fs.mkdirSync(staticOut, { recursive: true });
fs.mkdirSync(templatesOut, { recursive: true });

console.log("Cleaned & created build directories.");


//
// -------------------------------
// Build entry points
// -------------------------------
async function bundleControllers() {
    console.log("Bundling controllers...");

    function findBootstrapEntries() {
        const areasDir = path.join(staticSrc, "areas");
        const entries = [];

        for (const file of fs.readdirSync(areasDir)) {
            if (file.endsWith(".bootstrap.js")) {
                const name = file.replace(".bootstrap.js", "");
                const relPath = `static/areas/${file}`;
                entries.push([name, relPath]);
            }
        }

        return entries;
    }

    const entries = findBootstrapEntries().concat([['env', 'static/env.js']]);
    console.log("Detected controller entry points:", entries);

    const entryPoints = entries.map(([name, relPath]) =>
        path.join(projectRoot, relPath)
    );

    const res = await esbuild.build({
        entryPoints,
        splitting: false,
        bundle: true,
        format: "esm",
        outdir: path.join(staticOut, "build"),
        minify: true,
        target: "esnext",
        banner: { js: agplBanner },
        metafile: true,
        define: {
            __ENV_DEBUG__: "false",
            __ENV_IDE_SERVER__: "false"
        },
        entryNames: "[name]"
    });

    validateEsbuildMeta(res.metafile);
    console.log(`✔ Built bundles}`);
}

//
// ───────────────────────────────────────────────────────────────────────
// Duplicate Import Specifier Detection & Circular Dependency Detection
// ───────────────────────────────────────────────────────────────────────
function validateEsbuildMeta(meta) {
    const inputs = meta.inputs;
    if (!inputs) {
        throw new Error("Metafile missing `inputs` section.");
    }

    const real = (p) => {
        try { return fs.realpathSync(p); }
        catch { return null; }
    };

    // 1) Duplicate Import Specifier Detection
    const byRealPath = new Map(); // realpath -> [raw specifiers]

    for (const specifier of Object.keys(inputs)) {
        if (specifier.startsWith("<")) continue; // skip esbuild virtual modules
        const resolved = real(specifier);
        if (!resolved) continue;

        if (!byRealPath.has(resolved)) byRealPath.set(resolved, []);
        byRealPath.get(resolved).push(specifier);
    }

    const duplicateSpecifiers = [...byRealPath.entries()]
        .filter(([, specs]) => specs.length > 1);

    // 2) Circular Dependency Detection (DFS)
    const graph = {};
    for (const [module, data] of Object.entries(inputs)) {
        graph[module] = (data.imports || []).map(i => i.path);
    }

    const cycles = [];
    const visited = new Set();
    const stack = new Set();

    function dfs(node, path = []) {
        if (stack.has(node)) {
            const start = path.indexOf(node);
            cycles.push(path.slice(start).concat(node));
            return;
        }
        if (visited.has(node)) return;

        visited.add(node);
        stack.add(node);

        for (const dep of graph[node] || []) {
            dfs(dep, path.concat(node));
        }

        stack.delete(node);
    }

    for (const mod of Object.keys(graph)) dfs(mod);

    // Final Report + Throw If Issues
    if (duplicateSpecifiers.length === 0 && cycles.length === 0) {
        console.log("🟢 No duplicate specifiers or circular dependencies detected.");
        return; // Everything clean
    }
    let message = "\n🔴 ESBUILD METAFILE VALIDATION FAILED\n";

    if (duplicateSpecifiers.length > 0) {
        message += "\nDuplicate module specifiers detected:\n";
        for (const [realPath, specs] of duplicateSpecifiers) {
            message += `  • ${realPath}\n`;
            for (const s of specs) message += `     - ${s}\n`;
        }
    }
    if (cycles.length > 0) {
        message += "\nCircular dependencies detected:\n";
        for (const cycle of cycles) {
            message += `  • ${cycle.join(" → ")}\n`;
        }
    }
    console.error(message);
    throw new Error("Esbuild metafile validation failed. See above for details.");
}

//
// -------------------------------
// Copy static assets (excluding raw controllers)
// -------------------------------
function copyStatic() {
    console.log("Copying static assets...");

    function isAssetFile(filename) {
        return /\.(png|jpg|jpeg|gif|svg|ico|css|webp|avif|ttf|otf|woff|woff2|json|html|txt|map)$/i.test(filename);
    }

    function shouldSkipDir(dirPath) {
        const items = fs.readdirSync(dirPath);
        return items.length === 0 || items.some(item => item.endsWith(".js"));
    }

    function copyFiltered(srcDir, destDir) {
        for (const item of fs.readdirSync(srcDir)) {
            const src = path.join(srcDir, item);
            const dest = path.join(destDir, item);
            const stat = fs.statSync(src);

            // Skip any directory containing JS files
            if (stat.isDirectory()) {

                fs.mkdirSync(dest, { recursive: true });
                copyFiltered(src, dest);
                continue;
            }

            // Skip JS files
            if (stat.isFile() && item.endsWith(".js")) {
                console.log(`Skipping JS file: ${src}`);
                continue;
            }

            // Only allow asset files
            if (stat.isFile() && !isAssetFile(item)) {
                console.log(`Skipping non-asset file: ${src}`);
                continue;
            }

            fs.copyFileSync(src, dest);
        }
    }

    copyFiltered(staticSrc, staticOut);
    console.log("✔ Static asset copy complete.");
}


//
// -------------------------------
// Copy + patch templates
// -------------------------------
function patchTemplates() {
    console.log("Patching HTML templates...");

    fs.cpSync(templatesSrc, templatesOut, { recursive: true });

    for (const file of fs.readdirSync(templatesOut)) {
        if (file.endsWith(".html")) {
            const full = path.join(templatesOut, file);
            let html = fs.readFileSync(full, "utf8");

            // Replace imports like: static/areas/welcome.bootstrap.js and env.js
            html = html.replace(
                /areas\/([\w\-]+)\.bootstrap\.js/g,
                (_match, name) => `build/${name}.bootstrap.js`
            );
            html = html.replace(
                /env\.js/g,
                (_match, name) => `build/env.js`
            );

            fs.writeFileSync(full, html);
            console.log(`✔ Patched: ${file}`);
        }
    }
}

//
// -------------------------------
// Zip the final artifact
// -------------------------------
async function zipBuild() {
    console.log("Creating final ZIP...");

    const zipFilePath = path.join(distRoot, "greeneyes-webapp.zip");
    fs.rmSync(zipFilePath, { force: true });

    return new Promise((resolve, reject) => {
        const output = fs.createWriteStream(zipFilePath);
        const archive = archiver("zip", { zlib: { level: 9 } });

        output.on("close", () => {
            console.log(`✔ ZIP created: ${zipFilePath} (${archive.pointer()} bytes)`);
            resolve();
        });

        archive.on("error", (err) => reject(err));

        archive.pipe(output);
        archive.directory(tempOut, false);
        archive.finalize();
    });
}

//
// -------------------------------
// Execute the full build
// -------------------------------
(async () => {
    await bundleControllers();
    copyStatic();
    patchTemplates();
    await zipBuild();
    fs.rmSync(tempOut, { recursive: true, force: true });
    console.log("\n🎉 Webapp build complete! Artifact in dist/greeneyes-webapp.zip\n");
})();
