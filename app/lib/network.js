// Schematischer Linienplan zwischen Köln und Bonn. Haltestellen, Reihenfolge und Farben
// stammen aus den Fahrplandaten, die Lage ist wie bei einem Netzplan vereinfacht.

export const SIZE = { width: 360, height: 532 };
export const RHINE = [[206, -10], [206, 24], [222, 40], [222, 542]];

export const LINES = [
  { name: '18', color: '#85D1F5', points: [[132, 32], [132, 150], [82, 200], [82, 336], [132, 386], [132, 410]] },
  { name: '16', color: '#07ADA5', points: [[140, 32], [140, 150], [184, 194], [184, 342], [140, 386], [140, 410]] },
  { name: 'S12', color: '#4DB857', points: [[148, 70], [236, 70], [262, 96], [262, 286]] },
  { name: '66', color: '#D4417D', points: [[262, 286], [262, 384], [236, 410], [148, 410], [148, 444], [164, 460], [250, 460], [262, 472], [262, 514]] },
];

// Linienschilder direkt auf der Strecke
export const SIGNS = [
  { line: '18', x: 120, y: 14 }, { line: '16', x: 152, y: 14 },
  { line: 'S12', x: 262, y: 128 }, { line: '66', x: 262, y: 314 },
];

// label: Seite der Beschriftung, name: volle Bezeichnung für die Abfahrtstafel
export const STATIONS = [
  { label: 'Ebertplatz', name: 'Köln Ebertplatz', id: 'de-DELFI_de:05315:11810:1:11', lat: 50.951, lon: 6.9595, x: 136, y: 38, side: 'left', lines: ['18', '16'] },
  { label: 'Köln Hbf', name: 'Köln Hbf', id: 'de-DELFI_de:05315:11201', lat: 50.943, lon: 6.9587, x: 140, y: 70, side: 'left', lines: ['18', '16', 'S12'], hub: true },
  { label: 'Neumarkt', name: 'Köln Neumarkt', id: 'de-DELFI_de:05315:11111:1:11', lat: 50.935, lon: 6.9493, x: 136, y: 108, side: 'left', lines: ['18', '16'] },
  { label: 'Barbarossaplatz', name: 'Köln Barbarossaplatz', id: 'de-DELFI_de:05315:11511:1:11', lat: 50.9291, lon: 6.9434, x: 136, y: 146, side: 'left', lines: ['18', '16'] },
  { label: 'Hermülheim', name: 'Hürth-Hermülheim', id: 'de-DELFI_de:05362:83911:1:11', lat: 50.8805, lon: 6.8947, x: 82, y: 222, side: 'left', lines: ['18'] },
  { label: 'Brühl Mitte', name: 'Brühl Mitte', id: 'de-DELFI_de:05362:84110:1:11', lat: 50.8292, lon: 6.8991, x: 82, y: 268, side: 'left', lines: ['18'] },
  { label: 'Bornheim', name: 'Bornheim', id: 'de-DELFI_de:05382:53211:1:11', lat: 50.7613, lon: 6.9896, x: 82, y: 314, side: 'left', lines: ['18'] },
  { label: 'Rodenkirchen', name: 'Köln Rodenkirchen Bf', id: 'de-DELFI_de:05315:12711:1:11', lat: 50.8907, lon: 6.9902, x: 184, y: 245, side: 'left', lines: ['16'] },
  { label: 'Wesseling', name: 'Wesseling', id: 'de-DELFI_de:05362:85111:1:11', lat: 50.823, lon: 6.9793, x: 184, y: 292, side: 'left', lines: ['16'] },
  { label: 'Messe/Deutz', name: 'Köln Messe/Deutz Bf', id: 'de-DELFI_de:05315:11901', lat: 50.9409, lon: 6.975, x: 262, y: 96, side: 'right', lines: ['S12'] },
  { label: 'Porz', name: 'Köln Porz Bf', id: 'de-DELFI_de:05315:17301', lat: 50.8829, lon: 7.0647, x: 262, y: 170, side: 'right', lines: ['S12'] },
  { label: 'Troisdorf', name: 'Troisdorf Bf', id: 'de-DELFI_de:05382:54701', lat: 50.814, lon: 7.1504, x: 262, y: 228, side: 'right', lines: ['S12'] },
  { label: 'Siegburg', name: 'Siegburg Bf', id: 'de-DELFI_de:05382:55101', lat: 50.7939, lon: 7.203, x: 262, y: 286, side: 'right', lines: ['S12', '66'], hub: true },
  { label: 'St. Augustin', name: 'Sankt Augustin Zentrum', id: 'de-DELFI_de:05382:55711:1:12', lat: 50.7767, lon: 7.1879, x: 262, y: 342, side: 'right', lines: ['66'] },
  { label: 'Beuel', name: 'Bonn Beuel Konrad-Adenauer-Platz', id: 'de-DELFI_de:05314:65115:1:14', lat: 50.7395, lon: 7.118, x: 262, y: 384, side: 'right', lines: ['66'] },
  { label: 'Bonn Hbf', name: 'Bonn Hbf', id: 'de-DELFI_de:05314:61101', lat: 50.732, lon: 7.0971, x: 140, y: 410, side: 'left', lines: ['18', '16', '66'], hub: true },
  { label: 'Museumsmeile', name: 'Bonn Heussallee/Museumsmeile', id: 'de-DELFI_de:05314:62116:1:12', lat: 50.7165, lon: 7.1208, x: 164, y: 460, side: 'left', lines: ['66'] },
  { label: 'Ramersdorf', name: 'Bonn Ramersdorf', id: 'de-DELFI_de:05314:68715:1:12', lat: 50.7223, lon: 7.1553, x: 262, y: 472, side: 'right', lines: ['66'] },
  { label: 'Bad Honnef', name: 'Bad Honnef Bf', id: 'de-DELFI_de:05382:56111:1:12', lat: 50.6444, lon: 7.2168, x: 262, y: 512, side: 'right', lines: ['66'] },
];
