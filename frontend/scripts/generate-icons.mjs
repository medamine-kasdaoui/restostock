// Genere les icones PWA a partir d'un dessin SVG (npm run icons).
// sharp est deja installe avec Next.js pour l'optimisation des images.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const BRAND = "#0f766e";

// Pictogramme : une assiette (cercle) et une caisse de stock stylisee.
const art = (pad) => `
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">
    <circle cx="256" cy="256" r="150" fill="none" stroke="#fff" stroke-width="28"/>
    <circle cx="256" cy="256" r="88" fill="none" stroke="#99f6e4" stroke-width="16"/>
    <rect x="206" y="214" width="100" height="84" rx="10" fill="#fff"/>
    <rect x="206" y="214" width="100" height="22" rx="6" fill="#ccfbf1"/>
  </g>`;

const svg = ({ rounded, pad }) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="${BRAND}"/>${art(pad)}</svg>`);

await mkdir("public/icons", { recursive: true });
const standard = svg({ rounded: true, pad: 40 });
// Icone "maskable" : fond plein et dessin dans la zone sure (80 % central), car Android la decoupe.
const maskable = svg({ rounded: false, pad: 96 });

await sharp(standard).resize(192, 192).png().toFile("public/icons/icon-192.png");
await sharp(standard).resize(512, 512).png().toFile("public/icons/icon-512.png");
await sharp(maskable).resize(512, 512).png().toFile("public/icons/icon-maskable-512.png");
await sharp(maskable).resize(180, 180).png().toFile("public/icons/apple-touch-icon.png");
console.log("Icones generees dans public/icons/");
