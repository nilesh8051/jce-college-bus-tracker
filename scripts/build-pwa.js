const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist-pwa');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const filesToCopy = ['index.html', 'student.html', 'manifest.json', 'sw.js'];
const dirsToCopy = ['css', 'js', 'assets'];

for (const file of filesToCopy) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(out, file));
  }
}

for (const dir of dirsToCopy) {
  const srcDir = path.join(root, dir);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(out, dir), { recursive: true });
  }
}

console.log('Built static Student PWA into dist-pwa/');
