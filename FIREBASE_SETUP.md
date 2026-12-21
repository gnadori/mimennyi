# Firebase Realtime Database beállítása (Mi mennyi? — Élő mód)

A kivetítős, többjátékos mód (`host.html` és `play.html`) az ingyenes **Firebase Spark** csomagot használja, szerver üzemeltetése nélkül. A beállítás kb. 5 perc:

## 1. Projekt létrehozása
1. Nyisd meg a [Firebase Console](https://console.firebase.google.com/) oldalt és jelentkezz be Google-fiókkal.
2. Kattints az **Add project / Projekt létrehozása** gombra (pl. `mimennyi-live`).
3. A Google Analytics kikapcsolható, majd kattints a **Create project** gombra.

## 2. Webalkalmazás hozzáadása (konfig adatok)
1. A projekt főoldalán kattints a web ikonra (`</>`).
2. Adj nevet (pl. `mimennyi-web`), a Firebase Hosting opciót hagyd kikapcsolva (GitHub Pages-en fut a játék).
3. A megjelenő `firebaseConfig` objektum értékeit másold át a `js/firebase-config.js` fájlba.

## 3. Realtime Database bekapcsolása
1. A bal oldali menüben: **Build → Realtime Database → Create Database**.
2. Régióként válaszd a **Belgium (`europe-west1`)** régiót.
3. Indításnál választhatod a **Start in locked mode** opciót.

## 4. Biztonsági szabályok beállítása
1. A Realtime Database **Rules / Szabályok** fülén cseréld le a teljes szöveget a repóban lévő `database.rules.json` fájl tartalmára.
2. Kattints a **Publish / Közzététel** gombra.

## 5. Feltöltés GitHubra
1. Ellenőrizd, hogy a `js/firebase-config.js` már a saját projekted `apiKey`, `databaseURL` és `projectId` értékeit tartalmazza.
2. Commitold és pushold a változtatásokat — a GitHub Pages automatikusan élesíti a játékot:
   - Egyjátékos mód: `https://gnadori.github.io/mimennyi/`
   - Admin / kivetítő: `https://gnadori.github.io/mimennyi/host.html`
   - Játékos belépés: `https://gnadori.github.io/mimennyi/play.html`
