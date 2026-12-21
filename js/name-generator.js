const ADJECTIVES = [
  'Fürge',
  'Bölcs',
  'Kozmikus',
  'Vidám',
  'Bátor',
  'Kíváncsi',
  'Ravasz',
  'Szélsebes',
  'Turbó',
  'Csillag',
  'Lelkes',
  'Precíz',
  'Mágikus',
  'Kalandos',
  'Frappáns',
  'Ragyogó',
  'Váratlan',
  'Repülő',
  'Aranyos',
  'Óriás',
  'Apró',
  'Fényes',
  'Szelíd',
  'Villámgyors',
  'Derűs',
  'Éles',
  'Gördülő',
  'Huncut',
  'Lendületes',
  'Merész',
  'Nyugodt',
  'Pörgős',
  'Remek',
  'Szuper',
  'Töprengő',
  'Zseniális',
  'Lebegő',
  'Kockás'
];

const NOUNS = [
  'Tacskó',
  'Elefánt',
  'Bálna',
  'Albatrosz',
  'Galamb',
  'Cickány',
  'Teknős',
  'Muslica',
  'Sajtburger',
  'Túrórudi',
  'Piramis',
  'Busz',
  'Titanic',
  'Gyémánt',
  'Villám',
  'Balaton',
  'Vénusz',
  'Bagoly',
  'Róka',
  'Vidra',
  'Pingvin',
  'Delfin',
  'Gepárd',
  'Sas',
  'Sün',
  'Hód',
  'Hiúz',
  'Bölény',
  'Flamingó',
  'Kaméleon',
  'Koala',
  'Panda',
  'Rizsszem',
  'Medence',
  'Fenyő',
  'Parlament',
  'Űrhajós',
  'Logarléc'
];

function randomItem(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export function generatePlayerName(existingNames = []) {
  const taken = new Set(
    Array.from(existingNames, (n) => String(n || '').trim().toLocaleLowerCase('hu'))
  );

  for (let attempt = 0; attempt < 250; attempt++) {
    const candidate = `${randomItem(ADJECTIVES)} ${randomItem(NOUNS)}`;
    if (!taken.has(candidate.toLocaleLowerCase('hu'))) {
      return candidate;
    }
  }

  // Fallback if room somehow has over a thousand players
  for (let suffix = 2; suffix < 9999; suffix++) {
    const candidate = `${randomItem(ADJECTIVES)} ${randomItem(NOUNS)} ${suffix}`;
    if (!taken.has(candidate.toLocaleLowerCase('hu'))) {
      return candidate;
    }
  }
  return `Játékos ${Math.floor(1000 + Math.random() * 9000)}`;
}

export function generateRoomPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}
