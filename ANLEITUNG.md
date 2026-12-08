# Kritzel-Riff online stellen: GitHub Pages und Supabase

Das Kritzel-Riff ist eine einzige Datei, `index.html`. Damit Freunde von überall Tiere hineinmalen können, braucht es zwei Dinge:

- **GitHub Pages** zeigt die Seite unter einer festen Adresse, zum Beispiel `https://dein-name.github.io/kritzel-riff/`. Eine eigene Website ist nicht nötig. Eine eigene Domain lässt sich später in GitHub dazuschalten.
- **Supabase** speichert die Tiere, damit alle dasselbe Riff sehen. Ohne Supabase landen Tiere nur im Browser, in dem sie gemalt wurden.

Beides ist für ein Riff unter Freunden kostenlos. Die Reihenfolge ist egal: Du kannst das Riff zuerst auf GitHub stellen (Abschnitt 3) und Supabase später nachtragen. Bis dahin sieht jeder nur die Tiere aus seinem eigenen Browser.

## 1. Supabase einrichten (etwa 10 Minuten)

1. Auf [supabase.com](https://supabase.com) ein Konto anlegen und ein neues Projekt erstellen. Region: Frankfurt (`eu-central-1`). Das Datenbank-Passwort wird für das Riff nicht gebraucht, sollte aber sicher aufbewahrt werden.
2. Im Projekt links **SQL Editor** öffnen, **New query**, den ganzen Inhalt von [`supabase.sql`](supabase.sql) einfügen und **Run** drücken. Das legt die Tabelle `tiere` an und regelt, wer was darf:
   - Alle dürfen alle Tiere sehen.
   - Jeder Browser darf Tiere hinzufügen und seine eigenen ändern oder wieder entfernen.
   - Fremde Tiere ändert oder wirft nur raus, wer den Verwalter-Code kennt (Schritt 3).

   Hast du die Datei schon einmal ausgeführt, führe sie nach einem Update einfach noch einmal aus. Vorhandene Tiere bleiben dabei erhalten.
3. Deinen **Verwalter-Code** festlegen. Damit kannst du später im Riff jedes Tier ändern und rauswerfen, auch fremde. Im SQL Editor eine neue Abfrage mit dieser Zeile ausführen, `dein-langer-code` vorher ersetzen (lang und schwer zu raten, zum Beispiel vier zufällige Wörter):

   ```sql
   insert into public.riff_geheim (id, code_hash) values (1, extensions.crypt('dein-langer-code', extensions.gen_salt('bf'))) on conflict (id) do update set code_hash = excluded.code_hash;
   ```

   Den Code nur dort eintippen, nicht in eine Datei schreiben, die auf GitHub landet. Gespeichert wird nur ein Hash, aus dem sich der Code nicht zurückrechnen lässt. Dieselbe Zeile mit einem neuen Code ändert ihn.
4. **Mitmach-Passwort (freiwillig).** Ohne Passwort darf jeder mit dem Link Tiere hinzufügen. Mit Passwort fragt das Riff beim ersten Tier einmal danach; danach merkt sich der Browser, dass er mitmachen darf. Anschauen können das Riff weiterhin alle mit dem Link. Im SQL Editor ausführen, `unser-riff-passwort` vorher ersetzen (darf kürzer sein als der Verwalter-Code, du gibst es ja an Freunde weiter):

   ```sql
   insert into public.riff_passwort (id, code_hash) values (1, extensions.crypt('unser-riff-passwort', extensions.gen_salt('bf'))) on conflict (id) do update set code_hash = excluded.code_hash;
   ```

   Dieselbe Zeile mit neuem Passwort ändert es; Browser, die schon drin sind, bleiben drin. Passwort ganz abschalten: `delete from public.riff_passwort;`
5. **Authentication > Sign In / Providers** öffnen und **Allow anonymous sign-ins** einschalten. Jeder Browser meldet sich damit unsichtbar an. So weiß das Riff, wer ein Tier gemalt hat, ohne dass jemand ein Konto braucht.
6. Unter **Project Settings > API** zwei Werte kopieren: die **Project URL** und den Schlüssel **anon public**. Der anon-Schlüssel darf öffentlich in der Seite stehen; was er darf, legen die Regeln aus Schritt 2 fest. Den Schlüssel **service_role** niemals in die Seite eintragen.

## 2. Die Werte eintragen

In [`source/src/store.js`](source/src/store.js) oben bei `KCONF` eintragen:

```js
supabase: { url: 'https://xxxx.supabase.co', key: 'eyJ…' },
```

Dann die Seite neu bauen (braucht [Node.js](https://nodejs.org)):

```bash
cd source && node build.mjs --readable
```

Das schreibt die fertige `index.html` ins Hauptverzeichnis.

**Ohne Node.js, direkt auf GitHub:** Im Repository die Datei `index.html` öffnen, auf den Stift (**Edit**) klicken, mit der Suche nach `supabase: { url: ''` springen und die beiden Werte zwischen die leeren Anführungszeichen setzen. Dann **Commit changes**. Trag sie zusätzlich in `source/src/store.js` ein, sonst fehlen sie, wenn die Seite irgendwann neu gebaut wird.

## 3. Auf GitHub Pages stellen

1. Ein neues Repository auf GitHub anlegen, zum Beispiel `kritzel-riff`. Für GitHub Pages mit einem kostenlosen Konto muss es öffentlich sein.
2. Den **Inhalt** dieses Ordners hochladen, nicht den Ordner selbst: `index.html` muss ganz oben im Repository liegen. Auf der Webseite geht das über **Add file > Upload files** und Hineinziehen. Auf dem Mac blendet der Finder Dateien mit Punkt am Anfang aus (`.github`, `.nojekyll`); mit **⌘ + ⇧ + .** werden sie sichtbar und lassen sich mit auswählen. `.github` enthält nur die Bilder für diese Beschreibung; das Riff läuft auch ohne.
3. Im Repository **Settings > Pages** öffnen, bei **Source** „Deploy from a branch“ wählen, Branch `main`, Ordner `/ (root)`, speichern.
4. Nach ein bis zwei Minuten läuft das Riff unter `https://<dein-name>.github.io/kritzel-riff/`.

Die Seite für Handys hat dieselbe Adresse mit `#handy` am Ende. Im Riff zeigt der Knopf **Vom Handy** einen QR-Code dafür.

## Gut zu wissen

- **Browser:** Das Riff braucht WebGPU, also Chrome oder Edge am Computer, auf neueren Handys auch Safari. Die Handy-Seite zum Hochladen braucht kein WebGPU.
- **Geräusche aufnehmen:** Auf GitHub Pages funktioniert das Mikrofon, anders als im claude.ai-Artifact.
- **Pause:** Kostenlose Supabase-Projekte werden nach etwa einer Woche ohne Zugriffe pausiert. Im Dashboard lassen sie sich mit einem Klick wieder starten.
- **Platz:** Ein Tier braucht etwa 20 bis 40 KB, mit Geräusch bis 100 KB. Die kostenlose Datenbank (500 MB) reicht für Tausende.
- **Tiere ändern und rauswerfen:** In der Liste **Bewohner** hat jedes eigene Tier einen Stift zum Ändern und einen Mülleimer zum Rauswerfen; die Karte eines angeklickten Tiers hat dieselben Knöpfe. Beim Ändern öffnet sich das Formular mit allem, was schon eingetragen war: Name, „Gemalt von“, Bewegung, Blickrichtung, Wohnort, Geräusch und das gemalte Rig. Ein neues Foto ersetzt das Bild. Rauswerfen fragt einmal nach. Für fremde Tiere unten in der Liste bei „Du hast dieses Riff angelegt?“ einmal den Verwalter-Code eingeben und **Freischalten** drücken; das gilt danach in diesem Browser. Notfalls geht beides auch im Supabase-Dashboard unter **Table Editor > tiere**.
- **Tour:** Der Knopf **Tour** (Taste T) besucht die Bewohner nacheinander, immer den nächsten, der noch nicht dran war. Oben steht, wer gerade zu sehen ist; **Weiter** springt zum nächsten. Die **Rundfahrt durchs Riff** (im Fenster **Orte**) fährt dagegen eine feste Strecke und schaut unterwegs kurz bei jedem Bewohner vorbei, an dem sie nah vorbeikommt.
- **Füttern:** Der Knopf **Füttern** (Taste G) streut eine Prise Futter vor dir ins Wasser. Bewohner in der Nähe schwimmen hin und fressen es, die Fischschwärme kreisen darum. Scheue Tiere trauen sich erst, wenn du etwas Abstand hältst.
- **Charakter:** Jedes Tier reagiert, wenn man in seine Nähe schwimmt: neugierige kommen näher, scheue hauen ab, verspielte tanzen und schlagen Purzelbäume, gemütliche dösen ein. Wählen lässt sich das im Formular, sonst bekommt das Tier zufällig einen.
- **„Gemalt von“:** Freiwillig, ohne Anmeldung. Der Name steht auf der Karte und in der Liste, sichtbar für alle im Riff. Der Browser merkt sich ihn für das nächste Tier.
- **iPhone-Fotos (HEIC):** Safari öffnet sie selbst. Andere Browser wandeln sie beim Hochladen mit der Bibliothek heic2any um, die dafür einmal von cdnjs geladen wird.
- **Missbrauch:** Ohne Mitmach-Passwort (Schritt 1.4) kann jeder mit dem Link Tiere hinzufügen. Mit Passwort nur, wer es kennt; Unpassendes wirfst du als Verwalter raus.
- **Danksagung:** Die Unterwasserwelt ist [Abyssal Garden](https://github.com/Noniv/abyssal-garden) von Maksymilian Dendura (MIT-Lizenz). Die Lizenz in [`LICENSE`](LICENSE) und der Hinweis in der Seite müssen bleiben.
