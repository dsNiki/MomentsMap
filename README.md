# MomentsMap

Nyomkövetés alapú fotóböngésző Androidra: a fényképeket a saját GPS-koordinátájuk alapján helyezi térképre, és térben is, tematikusan is kereshetővé teszi. A metaadat helyi térbeli adatbázisba kerül, az alkalmazás pedig olvassa és írja is a képek EXIF adatait.

[![CI](https://github.com/dsNiki/MomentsMap/actions/workflows/ci.yml/badge.svg)](https://github.com/dsNiki/MomentsMap/actions/workflows/ci.yml)

Expo SDK 57 · React Native 0.86 · TypeScript · SQLite

---

## Tartalom

- [Mit tud](#mit-tud)
- [Képernyőképek](#képernyőképek)
- [Indulás](#indulás)
- [Projektstruktúra](#projektstruktúra)
- [Adatmodell](#adatmodell)
- [Térbeli működés](#térbeli-működés)
- [EXIF olvasás és írás](#exif-olvasás-és-írás)
- [Export](#export)
- [Tesztelés és CI](#tesztelés-és-ci)
- [Build és frissítés](#build-és-frissítés)
- [Ismert korlátok](#ismert-korlátok)

---

## Mit tud

**Fotó felvitele**
- Kamerából vagy a galériából
- A kép az alkalmazás saját könyvtárába másolódik, így később sem tűnik el
- Cím, leírás, kategória, címkék, pozíció és felvételi irány megadása
- A pozíció a kép EXIF adatából jön; ha nincs benne, a felület jelzi, hogy a jelenlegi helyzetet használja
- A pozíció kézzel is kijelölhető térképen, domborzati alaptérképen

**Keresés és szűrés**
- Szabad szöveges keresés a címben, a leírásban és a címkenevekben
- Szűrés kategóriára és dátumtartományra
- Térbeli szűrés középpont és rádiusz alapján
- Térbeli szűrés szabadon rajzolt poligon területre
- A szűrők egymás után alkalmazva kombinálódnak, és a térkép- meg a listanézet ugyanazt az állapotot használja

**Térkép**
- Csepp alakú pinek a kategória színével
- Rács alapú klaszterezés, a csoportosítás a nagyítással változik
- Egymásra csúszó fotóknál a klaszter listát nyit zoomolás helyett
- Útvonal overlay a felvételi idő szerint, a megtett út hosszával
- Alaptérkép: műhold, térkép vagy domborzat

**Egyéb**
- Beállítások: kategóriák és színeik, klaszterszín, kiemelőszín, engedélyek állapota
- Export GeoJSON és CSV formátumban
- Teljesen offline működés, szerver nélkül

---

## Képernyőképek

A képek helye: `docs/screenshots/`. Tedd be őket, és hivatkozz rájuk innen.

| Térkép | Lista | Felvitel | Beállítások |
|---|---|---|---|
| ![Térkép](docs/screenshots/map.png) | ![Lista](docs/screenshots/list.png) | ![Felvitel](docs/screenshots/add.png) | ![Beállítások](docs/screenshots/settings.png) |

---

## Indulás

### Követelmények

- Node.js 20 vagy újabb
- Android készülék vagy emulátor
- Google Maps API kulcs Androidra

### 1. Függőségek

```bash
npm install
```

### 2. Google Maps API kulcs

A térkép kulcs nélkül üres marad. Hozz létre egy `.env` fájlt a projekt gyökerében:

```
GOOGLE_MAPS_API_KEY_ANDROID=ide-jon-a-kulcs
```

A `.env` nincs verziókövetve. A kulcsot az `app.config.js` olvassa be, és adja át a `react-native-maps` plugin natív konfigurációjának.

### 3. Fejlesztői build

Az alkalmazás natív modulokat használ (SQLite, térkép, médiakönyvtár), ezért **Expo Go-ban nem fut**. Fejlesztői build kell:

```bash
npx expo run:android
```

vagy a felhőben, helyi Android SDK nélkül:

```bash
npx eas-cli@latest build --profile development --platform android
```

### 4. Fejlesztői szerver

```bash
npx expo start --dev-client
```

### Parancsok

| Parancs | Mit csinál |
|---|---|
| `npm start` | fejlesztői szerver |
| `npm run android` | indítás Androidon |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | típusellenőrzés |
| `npm test` | tesztek |
| `npm run test:ci` | tesztek CI módban |

---

## Projektstruktúra

```
src/
  app/              képernyők (Expo Router, minden fájl egy útvonal)
    index.tsx       belépési pont
    map.tsx         térképnézet
    list.tsx        listanézet
    settings.tsx    beállítások
    photo/          felvitel, szerkesztés, részletek, pozíció- és területválasztó
  components/       újrahasznosított felületi elemek
  context/          globális állapot (fotók, szűrők, kiemelőszín, folyamatban lévő felvitel)
  db/               SQLite séma, migráció és repositoryk
  hooks/            adatbetöltés és képválasztás
  services/         tiszta logika: EXIF, geometria, szűrés, klaszterezés, export
  utils/            formázó segédfüggvények
  __tests__/        unit tesztek
```

A rétegek sorrendje: **repository → service → hook és context → képernyő**. A térbeli és az EXIF logika tiszta függvényekben van, felületi kód nélkül, ezért önállóan tesztelhető.

---

## Adatmodell

SQLite, az `expo-sqlite` csomagon keresztül, a készüléken.

| Tábla | Tartalom |
|---|---|
| `photos` | fájl útvonala, cím, leírás, felvételi és felvitel ideje, szélesség, hosszúság, irányszög, képméret, rekesz, záridő, ISO, kategória |
| `categories` | kategória neve és színe |
| `tags` | címkenevek |
| `photo_tags` | fotó és címke sok a sokhoz kapcsolata |
| `settings` | kulcs-érték beállítások, például a klaszter- és a kiemelőszín |

A koordináták WGS84 földrajzi koordináták (EPSG:4326), tizedes fokban.

---

## Térbeli működés

**Távolság.** A rádiusz szűrő Haversine-képlettel számol gömbi nagy körös távolságot, tehát nem síkra vetít. Fokban megadott koordinátáknál ez azért számít, mert a hosszúsági fok hossza a szélességgel változik.

**Pont a poligonban.** A területszűrő ray casting algoritmust használ: a pontból húzott félegyenes és a poligon éleinek metszéseit számolja, és a paritás dönt. A poligon élére eső pontot külön határvizsgálat kezeli, és a területen belülinek veszi.

**Klaszterezés.** A térkép látható kiterjedése nyolc-nyolc cellára oszlik, és ami egy cellába esik, az egy markerré olvad. Ezért változik a csoportosítás a nagyítással. Ha a csoport kiterjedése huszonöt méter alatt van, a klaszter koppintásra listát nyit, mert az egymásra csúszó pineket zoomolással sem lehetne szétválogatni.

**Útvonal.** A fotók felvételi idő szerint rendezve adják a nyomvonalat, a hossz szakaszonkénti Haversine-távolságok összege.

---

## EXIF olvasás és írás

**Olvasás.** A koordináta három forrásból jöhet, ebben a sorrendben:

1. a képválasztó által átadott EXIF objektum,
2. a fájlból közvetlenül, piexifjs-szel beolvasott EXIF,
3. a rendszer médiakönyvtára (`expo-media-library`), azonosító alapján, annak híján fájlnév vagy képméret alapján keresve.

Mindhárom forrás más csatornán jut az adathoz, és más okból bukhat el, ezért nem helyettesítik egymást. Androidon a rendszer a galériából átadott másolatból kiszűrheti a helyadatot, ilyenkor csak a harmadik forrás ad eredményt, és ahhoz külön `ACCESS_MEDIA_LOCATION` engedély kell.

Az értelmező elfogad fok-perc-másodperc hármast és tizedes fokot is; az előjelet a referencia tag (N/S, E/W) adja. A nullanulla koordinátapár hiányzó adatnak számít, mert a helyadat-szűrés nyoma, nem a Guineai-öböl.

Ha mind a három forrás üres, a felvitel az eszköz aktuális helyzetét ajánlja fel, és a mező címkéje ezt jelzi: `Helyszín (jelenlegi pozíció)`.

**Írás.** A piexifjs a koordinátát, az irányszöget és a felvételi időt az alkalmazás saját példányába írja. A galériában lévő eredeti kép soha nem módosul. A részletek képernyő a fájlból olvassa vissza és jeleníti meg az EXIF-et, így az írás eredménye ellenőrizhető. Korlát: az írás csak JPEG fájlra működik.

---

## Export

| Formátum | Jellemzők |
|---|---|
| GeoJSON | RFC 7946, `FeatureCollection`, tengelysorrend `[hosszúság, szélesség]`, a hely nélküli fotó `null` geometriával kerül be |
| CSV | RFC 4180 idézőjelezés, lapos tábla WKT nélkül, CRLF sorvégek |

A kész fájl a rendszer megosztó felületén adható tovább.

---

## Tesztelés és CI

```bash
npm run test:ci
```

209 teszt, 9 csoportban. Lefedett: EXIF értelmezés és összeállítás, geometria, szűrés, klaszterezés, export, dátumformázás és a szűrőállapot reducer.

A tesztek a natív határ előtti tiszta logikára mennek, ahol az eredmény determinisztikus. Komponens render teszt nincs, a felületet eszközön validáltuk.

A GitHub Actions minden `main` ágra nyomott commitnál és minden pull requestnél lefuttatja a lintet, a típusellenőrzést és a teszteket.

---

## Build és frissítés

```bash
# telepíthető APK belső terjesztésre
npx eas-cli@latest build --profile preview --platform android

# JavaScript javítás kiküldése új build nélkül
npx eas-cli@latest update --channel preview --message "javitas leirasa"
```

Az EAS Update két csatornát használ: `preview` és `production`. A futásidő-verzió az alkalmazás verziójához kötött, ezért natív változás után új build kell.

---

## Ismert korlátok

- Az EXIF írás csak JPEG fájlra működik
- A klaszterezés abszolút rácshoz igazodik, ezért cellahatár szétvághat két közeli fotót
- A térkép a látható területen kívüli fotókra is készít markert
- Nincs térbeli index, a szűrés lineáris végigjárás; néhány száz fotóig ez nem érezhető
- Az alkalmazás újratelepítése törli a helyi adatbázist; import funkció még nincs, csak export
- Az OpenStreetMap alapú automatikus címkézés nem készült el

---

## Licenc

MIT, lásd a [LICENSE](LICENSE) fájlt.
