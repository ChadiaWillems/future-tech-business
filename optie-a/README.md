# Zitwerk CRM

Een eenvoudig CRM voor Zitwerk: bestaande Excel-lijsten inlezen, verkoopkansen opvolgen op een kanbanbord,
offertes met versies maken, en geen opvolging of contractverlenging meer vergeten.

## Wat de app doet

- **Login en rollen**: verkoper, directie en beheerder (zie hieronder). De backend controleert de rechten bij elke aanvraag, niet enkel de frontend.
- **CSV-import** (beheerder): de 4 lijsten (bedrijven, contactpersonen, offertes, producten) inlezen, met een importrapport dat duplicaten en ontbrekende gegevens toont.
- **Bedrijven en contactpersonen**: lijst met zoekbalk, detailpagina met contactpersonen, verkoopkansen, offertes, onderhoudscontracten en de tijdlijn, en een waarschuwing als je een bedrijf toevoegt dat al bestaat.
- **Verkoopkansen** (de pijplijn uit de case): kanbanbord met zes fases (lead → bezoek → offerte → onderhandeling → gewonnen / verloren). Slepen wijzigt de fase, met regels (zie verder). Bovenaan elke kolom staat de totale waarde. Een nieuwe klant maak je meteen mee aan in het venster "Nieuwe verkoopkans".
- **Offertes met versies**: producten uit de catalogus kiezen, totaal wordt automatisch berekend, elke versie blijft bewaard, versturen maakt een opvolgtaak.
- **Herinneringen**: voor nieuwe leads, verstuurde offertes, stilgevallen verkoopkansen en aflopende onderhoudscontracten. Een bel-icoon toont het aantal te late opvolgingen, het dashboard toont ze in het rood.
- **Opvolgingen registreren**: je noteert wat het opleverde en plant meteen de volgende opvolging. Een herinnering verdwijnt dus niet zonder dat er iets gebeurd is.
- **Tijdlijn**: alle communicatie met een klant op één plaats: telefoons, bezoeken, e-mails en notities van verkopers, plus wat de app zelf vastlegt (fasewissels, offertes, afgeronde opvolgingen, contracten, overdrachten). Is een verkoper ziek, dan ziet een collega meteen wat er al besproken is.
- **Onderhoudscontracten**: per klant, met verlengen en opzeggen. Twee maanden voor het einde krijgt de verkoper automatisch een herinnering.
- **Dashboard**: de verkoper ziet zijn taken, verkoopkansen en forecast; de directie ziet de waarde per fase, de **gewogen forecast** (per verkoper), de openstaande offertes, de te late opvolgingen en de contracten die binnenkort aflopen.
- **Klanten herverdelen**: de directie draagt een klant of verkoopkans over aan een andere verkoper; de beheerder draagt alle klanten van een vertrekkende verkoper in één keer over.
- **Beheer** (beheerder): gebruikers toevoegen, rol wijzigen, wachtwoord resetten, uitschakelen; producten en prijzen beheren.
- **GDPR**: toestemming per contactpersoon, en knoppen "Exporteren" (inzage) en "Anonimiseren" (verwijdering).

### Rollen

| | Verkoper | Directie | Beheerder |
|---|---|---|---|
| Eigen klanten, verkoopkansen, offertes, taken | ✓ | ✓ | ✓ |
| Klanten van iedereen zien, dashboard met forecast per verkoper | | ✓ | ✓ |
| Klant of verkoopkans overdragen aan een andere verkoper | | ✓ | ✓ |
| Gebruikers en producten beheren, importeren | | | ✓ |

Een uitgeschakelde gebruiker of een gewijzigde rol geldt meteen: de backend leest de gebruiker bij elke aanvraag opnieuw uit de database.

## Lokaal starten

Nodig: Node.js 20 of nieuwer, en Docker (of een MongoDB Atlas-cluster in de EU).

```bash
npm install                 # installeert backend en frontend (npm workspaces)
cp .env.example .env        # pas MONGODB_URI aan als je Atlas gebruikt
npm run db:up               # start MongoDB in Docker (sla over bij Atlas)
npm run start               # API op http://localhost:3000, app op http://localhost:5173
```

Is de database leeg, dan laadt de API bij het opstarten zelf de testgebruikers en de 4 CSV's uit `data/`. Je hoeft dus niets te importeren om te beginnen.

| Commando | Wat het doet |
|---|---|
| `npm run seed` | Database leegmaken, testgebruikers aanmaken en `data/` importeren (terug naar de beginsituatie) |
| `npm run seed:empty` | Database leegmaken en enkel de testgebruikers aanmaken. Gebruik dit voor de opname van de demo: log in als Nadia en upload de CSV's zelf via **Importeren**, dan zie je het importrapport. |

`.env`:

```
MONGODB_URI=mongodb://localhost:27017/zitwerk
JWT_SECRET=verander-dit-geheim
PORT=3000
```

**Testgebruikers** (wachtwoord `zitwerk123`; tijdens het ontwikkelen staan op het loginscherm knoppen om ze in te vullen):

| Rol | E-mail |
|---|---|
| Verkoper | `jonas@zitwerk.be` (Jonas Peeters) |
| Directie | `directie@zitwerk.be` |
| Beheerder | `nadia@zitwerk.be` (Nadia) |

De andere accountmanagers uit de CSV's (Kevin, Lien, Ines, Bart, Sofie) bestaan ook als verkoper, zodat de import elk bedrijf en elke verkoopkans aan de juiste eigenaar koppelt.

**Voorbeeldcontracten.** De CSV's bevatten geen lopende onderhoudscontracten. Om de verlengingsherinnering te kunnen tonen, zet de app bij het inladen 4 voorbeeldcontracten klaar met een einddatum over 12, 25, 50 en 140 dagen. Dat zijn verzonnen voorbeeldgegevens.

De kleuren komen uit het palet "Oranjerood" (`#d34817`, `#9b2d1f`, `#a28e6a`, `#956251`, `#918485`, `#855d5d`, `#696464`, `#e9e5dc`) en staan als CSS-variabelen bovenaan `frontend/src/style.css`.

## Technologieën

| Laag | Technologie | Waarvoor |
|---|---|---|
| Frontend | Vue 3 (met Vite) | De schermen |
| | Vue Router | Navigeren tussen pagina's, schermen per rol afschermen |
| | Pinia | De data in de frontend: ingelogde gebruiker, verkoopkansen op het kanbanbord, te late opvolgingen voor het bel-icoon |
| | vuedraggable | Verkoopkansen verslepen op het kanbanbord |
| Backend | NestJS | De API en de logica |
| | Mongoose (@nestjs/mongoose) | Praten met MongoDB |
| | JWT (@nestjs/jwt) + bcrypt | Login en rollen |
| | csv-parse + Multer | CSV-bestanden uploaden en inlezen |
| | @nestjs/schedule | De dagelijkse controle (contracten, stilgevallen verkoopkansen) |
| | class-validator | Invoer controleren |
| Database | MongoDB | Lokaal via Docker, of MongoDB Atlas in de EU |
| AI-aanpak | Spec Kit | Specs → plan → taken → code (`specs/`) |

### Structuur

```
backend/src/    NestJS: één map per onderdeel (auth, companies, contacts, deals, quotes, tasks,
                contracts, activities, import, dashboard, products)
frontend/src/   Vue: views/ (schermen), components/, stores/ (Pinia)
specs/          Spec Kit: spec.md, plan.md, tasks.md
.specify/       Spec Kit: constitution
data/           de 4 CSV-bestanden van de case
```

### API

```
POST   /auth/login
GET    /users                        POST /users        PATCH /users/:id        POST /users/:id/overdragen
GET    /companies   POST /companies  GET /companies/:id PATCH /companies/:id/eigenaar
GET    /contacts    POST /contacts
PATCH  /contacts/:id/toestemming     GET /contacts/:id/export   POST /contacts/:id/anonymize
GET    /deals       POST /deals      GET /deals/:id     PATCH /deals/:id/eigenaar
PATCH  /deals/:id/stage              { fase, vorigeFase }
GET    /products    POST /products   PATCH /products/:id
POST   /deals/:id/quotes             (nieuwe offerte)
POST   /quotes/:id/versions          (nieuwe versie)  { productlijnen, basisVersie }
PATCH  /quotes/:id/send              (versturen + taak aanmaken)
GET    /tasks?overdue=true           POST /tasks
PATCH  /tasks/:id/afronden           { resultaat, notitie, volgendeOpvolging }
PATCH  /tasks/:id/heropenen
GET    /contracts   POST /contracts  PATCH /contracts/:id/verlengen   PATCH /contracts/:id/opzeggen
GET    /activities?bedrijf=|deal=    POST /activities
POST   /import/:type                 (companies | contacts | quotes | products)
GET    /dashboard
```

Elke route behalve `/auth/login` vraagt een JWT (`Authorization: Bearer …`). Routes voor beheer of herverdeling controleren ook de rol (`@Rollen(...)`).

## Hoe de CSV-import werkt

Enkel de **beheerder** kan importeren: een import wijzigt gegevens van iedereen, ook de prijzen in de productcatalogus.

Upload de bestanden op het scherm **Importeren**. Je kan de 4 bestanden in één keer kiezen; de app herkent ze aan hun naam en importeert ze in de juiste volgorde: **producten → bedrijven → contactpersonen → offertes** (contactpersonen en offertes verwijzen naar bedrijven).

De backend (`POST /import/:type`) leest het bestand met csv-parse, controleert of de verwachte kolommen er zijn en verwerkt het rij per rij. Een slechte rij stopt de import niet: ze komt in het rapport.

| Bestand | Wat er gecontroleerd wordt |
|---|---|
| Bedrijven | **Duplicaten** op btw-nummer of op naam + gemeente → **samengevoegd** met het bestaande bedrijf. Ontbrekend of ongeldig btw-nummer, onbekende accountmanager. |
| Contactpersonen | **Ontbrekend e-mailadres** → gemarkeerd. **Ontbrekende toestemming** → status "geen mailing". Dubbele contacten (zelfde e-mail of zelfde naam bij hetzelfde bedrijf) → overgeslagen. Verwijzing naar een onbekend bedrijf → fout. |
| Offertes | Elke rij wordt een verkoopkans op het kanbanbord (de kolom `status` is de fase). Mogelijk dubbele verkoopkansen, onbekende status, ongeldig bedrag, verstuurde offertes zonder enige opvolging. Een gewonnen onderhoudscontract wordt een contract van een jaar. |
| Producten | Nieuw artikel → toegevoegd; bestaand artikel met andere prijs → bijgewerkt. |

**Duplicaten herkennen.** De testdata bevat varianten als "Delta Logistiek NV" / "Delta Logistics N.V.", "Architecten Dewaele & Co" / "Dewaele en Co architecten" en "Ziekenhuis Sint-Elooi" / "ZH Sint-Elooi", zonder btw-nummer. Een exacte vergelijking vindt die niet. Daarom normaliseert `backend/src/companies/duplicates.ts` de naam (kleine letters, leestekens en rechtsvormen als NV/BV/VZW weg, ZH → ziekenhuis) en vergelijkt de woorden ongeacht de volgorde, met een kleine tolerantie voor tikfouten. Dat gebeurt enkel binnen dezelfde gemeente.

**Samenvoegen in plaats van overslaan.** Het bestaande bedrijf onthoudt het CSV-id en de naam van het duplicaat. Zo komen de contactpersonen die naar het duplicaat verwijzen toch bij het juiste bedrijf terecht.

Het resultaat met de testdata:

> 34 bedrijven ingelezen, 30 nieuw, 4 duplicaten gevonden.
> 64 contactpersonen ingelezen, 64 nieuw, 5 contacten zonder e-mailadres, 10 zonder toestemming (krijgen geen mailings), 8 hoorden bij een dubbel bedrijf.
> 45 offertes ingelezen, 45 nieuwe verkoopkansen, 17 opvolgtaken aangemaakt, waarvan 14 te laat, 1 onderhoudscontract, 3 mogelijk dubbele verkoopkansen.

Dezelfde controle gebeurt bij het manueel toevoegen van een bedrijf (ook in het venster "Nieuwe verkoopkans"): de API antwoordt dan `409` met het bestaande bedrijf, en de app toont een waarschuwing met de keuze om het bestaande bedrijf te gebruiken of toch een nieuw te maken.

## Hoe een lead een offerte wordt

In de app heet een lead een **verkoopkans**; de eerste kolom van het kanbanbord heet, zoals in de case, **Lead**.

1. **Verkoopkans aanmaken**: Verkoopkansen → "Nieuwe verkoopkans". Kies een bedrijf, of maak een nieuw bedrijf en contactpersoon meteen mee aan. Het kaartje verschijnt in de kolom **Lead**, en de verkoper krijgt een taak **"Eerste contact opnemen"** binnen 3 dagen.
2. **Verslepen**: naar **Bezoek**, daarna **Offerte**. Elke verplaatsing is een `PATCH /deals/:id/stage`; de totalen bovenaan de kolommen passen zich aan. Zodra de lead verder gaat, is de taak "Eerste contact opnemen" afgerond.
3. **Offerte maken**: op het kaartje "Offerte maken". Kies producten uit de catalogus en typ de aantallen; het totaal (excl. en incl. 21% btw) wordt meteen berekend. De backend berekent het totaal opnieuw uit de catalogusprijzen, zodat de frontend het niet kan vervalsen.
4. **Versies**: "Opslaan als versie 1". Pas een aantal aan en klik "Opslaan als versie 2". Elke versie is een apart document in de collectie `quotes`; oude versies blijven bewaard en je kan ze bekijken of als basis gebruiken.
   - De knop is enkel actief als er iets gewijzigd is; de backend weigert ook een identieke kopie.
   - Een nieuwe versie begint als kopie van de vorige. Bestond een offerte al vóór de app (enkel een totaalbedrag), dan staat dat bedrag als regel met een vaste prijs in de nieuwe versie.
   - Een ouder concept krijgt de status **vervangen**.
5. **Versturen**: enkel de nieuwste versie. Ze krijgt status **verstuurd** en een datum, de verkoopkans krijgt het offertetotaal als waarde, en er komt een taak **"Klant opvolgen"** over 14 dagen. Was er al een eerdere versie verstuurd, dan wordt die **vervangen** en wordt haar opvolgtaak afgesloten: één offerte, één herinnering.
6. **Gewonnen of verloren**: op de pagina van de offerte staat bovenaan **"Heeft de klant beslist?"** met de knoppen **✓ Gewonnen** en **✕ Verloren…** (met een optionele opmerking of reden, die in de tijdlijn komt). Je kan ook het kaartje naar de kolom slepen, of bij een opvolging "Klant gaat akkoord" / "Klant haakt af" kiezen. De verstuurde offerte krijgt dezelfde status en alle open taken worden afgesloten. Een gewonnen verkoopkans over onderhoud wordt automatisch een onderhoudscontract van een jaar.

**Regels op het kanbanbord**

- "Gewonnen" kan pas als er een verstuurde offerte is. Een lead kan dus niet rechtstreeks naar "Gewonnen" springen. "Verloren" kan vanuit elke open fase.
- Sleep je een verkoopkans terug uit "Gewonnen" of "Verloren", of klik je "Heropenen" op de offertepagina, dan gaat de offerte terug naar "verstuurd" en komt er een nieuwe opvolging. Zo zegt niets meer "gewonnen" terwijl de kans weer open is.

## Hoe de herinneringen werken

| Waar komt de herinnering vandaan? | Taak | Vervaldag |
|---|---|---|
| Nieuwe verkoopkans | Eerste contact opnemen | na 3 dagen |
| Offerte verstuurd | Klant opvolgen | na 14 dagen |
| Open verkoopkans die 14 dagen niet bewogen heeft en geen open taak heeft | Verkoopkans opvolgen | vandaag |
| Onderhoudscontract dat binnen 60 dagen afloopt | Onderhoudscontract verlengen | 30 dagen voor het einde |
| Zelf gepland ("Taak plannen") | bv. Terugbellen, Bezoek inplannen | gekozen datum |

- **Te laat** betekent: de vervaldag ligt vóór vandaag. Een taak die vandaag vervalt, staat bij de open taken met het label "vandaag" en telt nog niet mee in de bel.
- **De dagelijkse controle** (`TasksScheduler`, `@Cron` elke dag om 07:00 Brussel, en één keer bij het opstarten) maakt de herinneringen voor aflopende contracten en stilgevallen verkoopkansen aan, en logt hoeveel opvolgingen te laat zijn. Of een taak te laat is, berekent de API op het moment van de vraag.
- **Opvolging registreren**: in Taken (of op de pagina van de verkoopkans) klik je "Opvolging registreren…" (bv. na een telefoon). Je kiest wat het opleverde (klant gesproken, geen antwoord, klant gaat akkoord, klant haakt af) en noteert kort wat er gezegd is. Zolang de verkoopkans open is, **moet** je een volgende opvolging plannen: de bel stilzetten zonder iets te doen kan niet. Het resultaat komt in de tijdlijn. Per ongeluk afgerond? Bij "Afgewerkt" staat een knop "Heropenen".
- **Bel-icoon en dashboard**: `GET /tasks?overdue=true` geeft de te late opvolgingen (een verkoper enkel de zijne). De bel toont het aantal, het dashboard een rode lijst. Klikken op de bel opent de takenlijst met filter "Te laat".
- **Testdata**: de offerte-CSV bevat verstuurde offertes waarvan de laatste opvolging maanden geleden is. De import maakt daarvoor opvolgtaken aan (laatste opvolging + 14 dagen), dus na het inladen staan er meteen te late opvolgingen klaar (1 voor Jonas, 14 voor de directie), plus 3 contractherinneringen.

## Met meerdere mensen tegelijk

- Het dashboard, het kanbanbord, de takenlijst, de tijdlijn en de bel verversen elke 30 seconden. Is de server heel even weg (bv. tijdens een herstart), dan probeert de app het opnieuw en blijft wat je zag gewoon staan.
- Ze verversen ook meteen als je terugkeert naar het tabblad. Het bord ververst niet terwijl je een kaartje sleept of een venster open hebt.
- Na het verslepen naar "Gewonnen" of "Verloren" en na het afronden van een taak wordt de bel meteen bijgewerkt.
- **Gelijktijdig bewerken**:
  - Verplaatst iemand anders een verkoopkans terwijl jij het oude bord bekijkt, dan weigert de backend je verplaatsing (`409`), meldt dat en vernieuwt het bord.
  - Slaat een collega intussen een nieuwe versie van dezelfde offerte op, dan krijg je bij het opslaan een melding en een knop "Offerte vernieuwen", in plaats van zijn werk te overschrijven.
  - Rondt iemand een taak af die al afgerond is, dan meldt de app dat.

## Nog niet af

- **Koppeling met Outlook** (mails en afspraken automatisch in de tijdlijn): zit in de offerte, niet in deze demo. Nu noteer je ze zelf in de tijdlijn.
- **Koppeling met Exact Online** (gewonnen offertes doorzetten naar de boekhouding): zit in de offerte, niet in deze demo.
- **Mobiele weergave**: de app werkt op een laptop/desktop; een aangepaste weergave voor gsm zit in de offerte, niet in deze demo.
- **Herinneringen per e-mail**: de herinneringen staan in de app (bel, dashboard, takenlijst), maar er wordt nog geen e-mail verstuurd.
- **Live samenwerken**: schermen verversen om de 30 seconden; er is nog geen directe (websocket-)update.
- **Winstkansen** per fase zijn vaste waarden (lead 10%, bezoek 25%, offerte 50%, onderhandeling 75%); ze zijn nog niet instelbaar in het scherm Beheer.
- De offerte wordt nog niet als PDF gegenereerd of echt gemaild; "Versturen" registreert dat ze verstuurd is.

## Hoe we AI gebruikt hebben

We werkten met **Spec Kit**: eerst specs, dan liet AI de code schrijven, en wij controleerden alles.

1. **Constitution** (`.specify/memory/constitution.md`): de principes, bv. "de backend beslist", "niets gaat verloren", "GDPR by default".
2. **Spec** (`specs/001-zitwerk-crm/spec.md`): user stories met acceptatiecriteria, gebaseerd op de case en ons functioneel ontwerp (datamodel, functies, API-routes, schermen, draaiboek).
3. **Plan** (`specs/001-zitwerk-crm/plan.md`): technologiekeuze, projectstructuur, datamodel, API-contract en de ontwerpbeslissingen.
4. **Taken** (`specs/001-zitwerk-crm/tasks.md`): de takenlijst per user story, die de AI-assistent (Claude Code) één voor één heeft uitgevoerd.

**Prompts** die we gebruikten:

- Ons volledige functioneel ontwerp (technologieën, datamodel, functies, API-routes, schermen en draaiboek) als startprompt.
- Een review van de eerste versie tegenover de case (must-haves, rechten, logica, synchronisatie) als tweede prompt.
- *Vul hier jullie eigen vervolgprompts aan.*

**Wat de AI-assistent tijdens het bouwen zelf gecontroleerd en bijgestuurd heeft:**

- De duplicaatdetectie op exacte naam + gemeente vond de duplicaten in de testdata niet (ze hebben geen btw-nummer en een andere schrijfwijze). Ze werd vervangen door een genormaliseerde vergelijking en getest op alle 34 bedrijven: 4 duplicaten, geen valse meldingen.
- Een fout in de Mongoose-schema's (`Types.ObjectId` in plaats van `SchemaTypes.ObjectId`) zorgde ervoor dat offertes en taken van een verkoopkans niet gevonden werden. Een end-to-end test van de API bracht dit aan het licht.
- De volledige demo is in een browser doorlopen (import → lead → slepen → offerte v1/v2 → versturen → bel → directie), en op basis van de schermafbeeldingen zijn kleine lay-outfouten verbeterd.
- Na de review werden alle punten met een API-test van 48 controles nagekeken (rechten, faseregels, versies, afronden, contracten, herverdelen, forecast) en in de browser doorlopen.

**Wat wij zelf aangepast hebben:**

- *Vul hier aan wat jullie na het nalezen van de code veranderd of beslist hebben.*
