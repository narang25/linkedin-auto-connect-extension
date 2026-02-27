// Run this script with Node.js to generate placeholder icons
// node generate-icons.js

const fs = require('fs');
const { createCanvas } = require('canvas');

function generateIcon(size, filePath) {
  // Since canvas module may not be installed, create a simple SVG
  // and we'll note that the user should replace these with proper icons
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${size * 0.15}" fill="#0A66C2"/>
  <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="${size * 0.45}" font-weight="bold">in</text>
  <text x="50%" y="82%" dominant-baseline="middle" text-anchor="middle" fill="white" font-family="Arial, sans-serif" font-size="${size * 0.15}" font-weight="bold">AC</text>
</svg>`;
  fs.writeFileSync(filePath, svg);
}

// Generate SVG icons (Chrome supports SVG icons too)
generateIcon(16, 'icons/icon16.svg');
generateIcon(48, 'icons/icon48.svg');
generateIcon(128, 'icons/icon128.svg');

console.log('SVG icons generated! You can convert them to PNG or update manifest to use SVGs.');
