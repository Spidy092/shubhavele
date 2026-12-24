#!/usr/bin/env node
/**
 * Agent 3: Deterministic synthetic fixture generator for customer, Studio, and gallery datasets.
 * Zero real personal data. Writes only under qa/agent-3/fixtures/generated/ (or stdout summary).
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, 'generated');

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function sha256(str) {
  return createHash('sha256').update(str).digest('hex');
}

export function generateCustomerFixtures() {
  return {
    generatedFor: 'agent3-synthetic-only',
    accounts: [
      { id: 'cust-alpha', email: 'alpha.synthetic@example.invalid', verified: true, role: 'personal' },
      { id: 'cust-beta', email: 'beta.synthetic@example.invalid', verified: true, role: 'personal' },
      { id: 'cust-unverified', email: 'pending.synthetic@example.invalid', verified: false, role: 'personal' },
    ],
    edgeCaseNames: [
      { label: 'english_standard', couple: 'Ananya Rao & Karthik Hegde', venue: 'Bengaluru Palace Courtyard' },
      { label: 'kannada_script', couple: 'ಅನನ್ಯ ರಾವ್ ಮತ್ತು ಕಾರ್ತಿಕ್ ಹೆಗ್ಡೆ', venue: 'ಬೆಂಗಳೂರು ಅರಮನೆ ಆವರಣ' },
      { label: 'mixed_script', couple: 'Ananya (ಅನನ್ಯ) & Karthik (ಕಾರ್ತಿಕ್)', venue: 'Mysuru ಮೈಸೂರು Heritage Hall' },
      { label: 'very_long_name', couple: 'Smt. Lakshminarayanamma Venkatasubramanya & Sri. Krishnamurthy Chandrasekharaiah-Chikkaballapura', venue: 'Sri Venkateshwara Kalyana Mandapa, Hall 3, East Wing, Opposite Old Banyan Circle, Indiranagar' },
      { label: 'special_chars_xss_probe', couple: '<script>alert(1)</script> & "O\'Brien"', venue: '=CMD|\' /C calc\'!A0' },
    ],
    dstBoundaries: [
      { zone: 'America/New_York', skipped: '2026-03-08T02:30:00', repeated: '2026-11-01T01:30:00', overnightStartUtc: '2026-11-01T04:00:00Z', overnightEndUtc: '2026-11-01T08:00:00Z', expectedHours: 4 },
      { zone: 'Asia/Kolkata', skipped: null, repeated: null, overnightStartUtc: '2026-12-10T18:00:00Z', overnightEndUtc: '2026-12-11T04:00:00Z', expectedHours: 10 },
    ],
  };
}

export function generateStudioFixtures() {
  return {
    generatedFor: 'agent3-synthetic-only',
    studios: [
      { id: 'st-synth-one', name: 'Aurelia Frames (Synthetic)', owner: 'owner-one', purchaseRef: 'test-purchase-s1' },
      { id: 'st-synth-two', name: 'Deccan Lens (Synthetic)', owner: 'owner-two', purchaseRef: 'test-purchase-s2' },
    ],
    duplicateNamedClients: [
      { studioId: 'st-synth-one', clientId: 'cli-1', name: 'Rao Family' },
      { studioId: 'st-synth-two', clientId: 'cli-2', name: 'Rao Family' },
    ],
    staff: [
      { studioId: 'st-synth-one', subject: 'staff-active', role: 'editor', active: true },
      { studioId: 'st-synth-one', subject: 'staff-revoked', role: 'editor', active: false },
    ],
  };
}

export function generateGalleryDataset(count, seed = 20261224) {
  const rand = seededRandom(seed + count);
  const ceremonies = ['Haldi', 'Mehendi', 'Sangeet', 'Muhurtham', 'Reception'];
  const cameras = ['CAM-A', 'CAM-B'];
  const duplicateNames = ['SHARED_FRAME.JPG', 'IMG_0001.JPG', '=SUM(1,1).JPG'];
  const rows = [];
  for (let i = 0; i < count; i++) {
    const isDup = i < 9;
    const filename = isDup
      ? duplicateNames[i % duplicateNames.length]
      : `DSC_${String(i + 1).padStart(5, '0')}.JPG`;
    const ceremony = ceremonies[Math.floor(rand() * ceremonies.length)];
    const camera = cameras[i % cameras.length];
    const assetId = `ast-${count}-${String(i + 1).padStart(6, '0')}`;
    const contentDigest = sha256(`${seed}:${count}:${i}:${camera}:${filename}`);
    rows.push({
      assetId,
      filename,
      ceremony,
      camera,
      contentDigest,
      bytes: 1200000 + Math.floor(rand() * 4800000),
      width: 6000,
      height: 4000,
      capturedAtUtc: new Date(Date.UTC(2026, 11, 20, 4, 0, 0) + i * 3000).toISOString(),
      syntheticOnly: true,
    });
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(OUT_DIR, { recursive: true });
  const customer = generateCustomerFixtures();
  const studio = generateStudioFixtures();
  writeFileSync(join(OUT_DIR, 'customer-fixtures.json'), JSON.stringify(customer, null, 2) + '\n');
  writeFileSync(join(OUT_DIR, 'studio-fixtures.json'), JSON.stringify(studio, null, 2) + '\n');

  const volumes = [100, 1000, 2500, 5000, 10000, 25000];
  const manifest = [];
  for (const vol of volumes) {
    const t0 = performance.now();
    const ds = generateGalleryDataset(vol);
    const ms = Math.round(performance.now() - t0);
    const dupFilenames = ds.length - new Set(ds.map((r) => r.filename)).size;
    const uniqueDigests = new Set(ds.map((r) => r.contentDigest)).size;
    const outPath = join(OUT_DIR, `gallery-meta-${vol}.json`);
    if (vol <= 5000) {
      writeFileSync(outPath, JSON.stringify(ds));
    }
    manifest.push({
      volume: vol,
      genMs: ms,
      duplicateFilenameCount: dupFilenames,
      uniqueDigests,
      persistedToDisk: vol <= 5000,
      note: 'metadata-only synthetic records; no full-resolution images',
    });
  }
  writeFileSync(join(OUT_DIR, 'gallery-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ outDir: OUT_DIR, manifest }, null, 2));
}
