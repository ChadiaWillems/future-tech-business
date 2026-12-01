# Implementation plan: Zitwerk CRM

**Branch**: `feature/option-A-demo` | **Spec**: [spec.md](spec.md)

## Technical context

| Laag | Technologie | Waarvoor |
|---|---|---|
| Frontend | Vue 3 + Vite | schermen |
| | Vue Router | navigatie, route guard voor login |
| | Pinia | ingelogde gebruiker, deals (pijplijn), te late taken (bel) |
| | vuedraggable 4 | kanban slepen |
| Backend | NestJS | API en logica |
| | Mongoose (@nestjs/mongoose) | MongoDB |
| | @nestjs/jwt + bcrypt | login en rollen |
| | csv-parse + Multer | CSV-upload |
| | @nestjs/schedule | dagelijkse controle op te late opvolgingen |
| | class-validator | validatie van de request bodies |
| Database | MongoDB | lokaal via Docker of Atlas (EU) |

## Constitution check
- I. Backend beslist → `ownerFilter()` en `assertOwner()` in elke service; globale `JwtAuthGuard`; totaal berekend in `QuotesService`.
- II. Vuile data → import per rij, rapport met duplicaten / waarschuwingen / fouten.
- III. Niets gaat verloren → `quotes` één document per versie; duplicaat-bedrijven bewaren `externeIds` en `aliassen`.
- IV. GDPR → `mailingStatus` afgeleid uit e-mail + toestemming; export- en anonymize-routes.

## Projectstructuur

```
backend/src/
  common/          constants (fases, 14 dagen), auth-user (ownerFilter), auth.guard, object-id.pipe
  schemas/         user, company, contact, deal, product, quote, task + ModelsModule
  auth/            POST /auth/login, GET /auth/me, GET /users
  companies/       lijst/zoeken, detail, aanmaken met duplicaatcontrole; duplicates.ts (matcher)
  contacts/        lijst, aanmaken, toestemming, export, anonymize
  deals/           lijst, detail, aanmaken, PATCH stage
  products/        catalogus
  quotes/          offertes + versies + versturen
  tasks/           takenlijst, afvinken, TasksScheduler (cron)
  import/          POST /import/:type, ImportService
  dashboard/       GET /dashboard (per rol)
  seed.ts          testgebruikers
frontend/src/
  stores/          auth, deals, tasks
  views/           Login, Dashboard, Companies, CompanyDetail, Pipeline, QuoteEditor, Tasks, Import
  components/      NieuweLeadModal, FaseChart, TeLaatLijst
```

## Data model

- **users**: naam, email (uniek), wachtwoord (bcrypt, `select: false`), rol (verkoper / directie / beheerder), actief
- **companies**: naam, btwNummer, gemeente, eigenaar → users, type, sector, bron, externeIds[], aliassen[]
- **contacts**: bedrijf → companies, voornaam, naam, functie, email, telefoon, toestemming { gegeven: ja/nee/null, datum, bron }, mailingStatus, emailOntbreekt, geanonimiseerd
- **deals**: bedrijf, contactpersoon, titel, fase, waarde, eigenaar, faseGewijzigdOp, externId
- **products**: artikelnummer (uniek), naam, prijs
- **quotes**: deal, versienummer (uniek per deal), productlijnen [{ product, artikelnummer, omschrijving, aantal, prijs }], totaal, status, datumVerstuurd, geimporteerd
- **tasks**: deal, bedrijf, contract, soort (offerte / lead / stil / contract / eigen), omschrijving, vervaldatum, afgewerkt, afgewerktOp, resultaat, notitie, toegewezenAan
- **contracts**: bedrijf, eigenaar, omschrijving, jaarbedrag, startdatum, einddatum, status (actief / opgezegd), deal
- **activities**: bedrijf, deal, soort (telefoon / bezoek / e-mail / notitie / fase / offerte / taak / contract / overdracht), tekst, auteur, datum

## API contract

```
POST   /auth/login                 { email, wachtwoord } → { access_token, user }
GET    /companies?zoek=            POST /companies   (409 + duplicaat, tenzij forceer=true)
GET    /companies/:id              detail met contacten, deals, offertes
GET    /contacts?bedrijf=&zoek=    POST /contacts
PATCH  /contacts/:id/toestemming   GET /contacts/:id/export   POST /contacts/:id/anonymize
GET    /deals                      POST /deals        GET /deals/:id
PATCH  /deals/:id/stage            { fase }
GET    /products
GET    /deals/:id/quotes           POST /deals/:id/quotes   (nieuwe offerte)
POST   /quotes/:id/versions        (nieuwe versie)
PATCH  /quotes/:id/send            (versturen + taak aanmaken)
GET    /tasks?overdue=true         GET /tasks?status=open|afgewerkt|alle   PATCH /tasks/:id
POST   /import/:type               multipart, veld "file"; type = companies | contacts | quotes | products
GET    /dashboard
```

## Beslissingen

1. **Offerte-CSV = deals.** De kolom `status` bevat de pijplijnfases. Elke rij wordt een deal; vanaf fase "offerte" ook een offerte (versie 1, één vrije lijn met het bedrag); voor open offertes een opvolgtaak op `laatste_opvolging` (of `datum_offerte`) + 14 dagen. Daardoor staan er na de import meteen te late opvolgingen klaar.
2. **Duplicaatnaam-matching** normaliseert (kleine letters, geen leestekens, rechtsvormen en vulwoorden weg, ZH → ziekenhuis) en vergelijkt woorden ongeacht volgorde met een tolerantie voor tikfouten (Levenshtein ≥ 0,75 per woord). Enkel binnen dezelfde gemeente, en nooit als beide een verschillend btw-nummer hebben.
3. **Samenvoegen in plaats van overslaan**: zo komen de contactpersonen van een duplicaat bij het juiste bedrijf.
4. **"Te laat" wordt live berekend** (vervaldatum < nu en niet afgewerkt). De cron markeert dagelijks `teLaatSinds` en logt het aantal; een uitbreiding (e-mail naar de verkoper) kan daar.
5. **Versturen** zet ook de dealwaarde op het offertetotaal en schuift een deal in lead/bezoek door naar "offerte". Gewonnen/verloren sluit de opvolgtaken af.

## Beslissingen iteratie 2

6. **Rechten in de guard.** `@Rollen('beheerder')` op routes; de guard leest de gebruiker bij elke aanvraag uit de database, zodat uitschakelen of een rolwijziging meteen geldt (niet pas als het token verloopt).
7. **Herinneringen kunnen niet stilgezet worden.** Afronden vraagt een resultaat; bij een open verkoopkans is een volgende opvolging verplicht. "Klant gaat akkoord/haakt af" zet de fase.
8. **Gelijktijdigheid met optimistische controle**: de client stuurt mee wat hij zag (`vorigeFase`, `basisVersie`); klopt dat niet meer, dan antwoordt de API 409 in plaats van te overschrijven. Daarnaast verversen de schermen elke 30 seconden. Websockets zijn voor later.
9. **Forecast** = waarde × vaste winstkans per fase (10/25/50/75/100/0%).
10. **Voorbeeldcontracten**: de CSV's bevatten geen contracten; de testdata zet er 4 klaar met een einddatum relatief tegenover vandaag.
