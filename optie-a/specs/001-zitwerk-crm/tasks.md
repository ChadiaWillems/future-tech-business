# Tasks: Zitwerk CRM

**Input**: [spec.md](spec.md), [plan.md](plan.md)
`[P]` = kan parallel, `[USx]` = user story uit de spec.

## Fase 1: Setup
- [x] T001 Monorepo met npm workspaces `backend/` en `frontend/`, root-script `npm run start`
- [x] T002 `docker-compose.yml` met MongoDB, `.env.example`
- [x] T003 [P] NestJS-project (TypeScript, ConfigModule, MongooseModule, JwtModule, ScheduleModule, ValidationPipe)
- [x] T004 [P] Vue 3 + Vite-project met Vue Router, Pinia, vuedraggable; Vite-proxy `/api` → backend

## Fase 2: Fundament (blokkeert alle stories)
- [x] T005 Mongoose-schema's: users, companies, contacts, deals, products, quotes, tasks (`backend/src/schemas/`)
- [x] T006 Globale `JwtAuthGuard` + `@Public()` + `@CurrentUser()` (`backend/src/common/`)
- [x] T007 `ownerFilter()` / `assertOwner()` voor filteren op eigenaar
- [x] T008 `POST /auth/login` met bcrypt; `seed.ts` met testgebruikers (verkoper + directie + accountmanagers uit de CSV)
- [x] T009 Frontend: auth-store, `api()`-wrapper met token, route guard, loginscherm, navigatiebalk

## Fase 3: US1 CSV-import
- [x] T010 [US1] Duplicaat-matcher bedrijven (`companies/duplicates.ts`), getest op de 34 bedrijven: 4 duplicaten, 0 valse
- [x] T011 [US1] `ImportService`: parse met csv-parse, kolomcontrole, rapport per rij
- [x] T012 [US1] Bedrijven: samenvoegen (externeIds + aliassen), btw-formaat, onbekende accountmanager
- [x] T013 [US1] Contactpersonen: koppelen via externeIds, ontbrekend e-mailadres, ontbrekende toestemming → geen mailing, dubbele contacten
- [x] T014 [US1] Offertes → deals + offerte v1 + opvolgtaak; mogelijk dubbele deals
- [x] T015 [US1] Producten: upsert op artikelnummer
- [x] T016 [US1] `POST /import/:type` met Multer
- [x] T017 [US1] Importscherm: 4 vakken, meerdere bestanden tegelijk (herkend op naam), rapport gegroepeerd per soort melding

## Fase 4: US2 Pijplijn
- [x] T018 [US2] `GET/POST /deals`, `PATCH /deals/:id/stage`
- [x] T019 [US2] Deals-store (Pinia) met optimistische fasewijziging en rollback
- [x] T020 [US2] Kanbanbord: 6 kolommen, totaal per kolom, slepen met vuedraggable
- [x] T021 [US2] Modaal "Nieuwe lead" (bedrijf, contactpersoon, titel, waarde; directie kiest verkoper)

## Fase 5: US3 Offertes
- [x] T022 [US3] `POST /deals/:id/quotes`, `POST /quotes/:id/versions`, totaal in de backend
- [x] T023 [US3] `PATCH /quotes/:id/send`: status, taak +14 dagen, dealwaarde, fase → offerte
- [x] T024 [US3] Offerte-editor: catalogus, aantallen, totaal excl./incl. btw, versielijst, oude versie bekijken / als basis gebruiken

## Fase 6: US4 Herinneringen
- [x] T025 [US4] `GET /tasks?overdue=true`, `PATCH /tasks/:id`
- [x] T026 [US4] `TasksScheduler`: cron elke dag 07:00 (Europe/Brussels) + bij opstart
- [x] T027 [US4] Bel-icoon met teller (ververst elke minuut), takenscherm met filter "Te laat"

## Fase 7: US5 Rollen en dashboard
- [x] T028 [US5] `GET /dashboard`: verkoper (open taken, deals, te laat) / directie (waarde per fase, openstaande offertes, te laat, per verkoper)
- [x] T029 [US5] Dashboard-scherm met grafiek "waarde per pijplijnfase" (+ tabelweergave)

## Fase 8: US6 + US7 Bedrijven en GDPR
- [x] T030 [US6] Bedrijvenlijst met zoekbalk, tab contactpersonen
- [x] T031 [US6] `POST /companies` → 409 met bestaand bedrijf; waarschuwing + "Toch toevoegen"
- [x] T032 [US6] Detailpagina met contactpersonen, deals, offertes
- [x] T033 [US7] Toestemming wijzigen, `GET /contacts/:id/export`, `POST /contacts/:id/anonymize`

## Fase 9: Afwerking
- [x] T034 End-to-end test van de API (rollen, demo-flow, foutgevallen)
- [x] T035 Browsertest van het draaiboek (import → lead → slepen → offerte v1/v2 → versturen → bel → directie)
- [x] T036 README
## Fase 10: Iteratie 2 (na review)
- [x] T040 [US12] Rol `beheerder`, `@Rollen()` in de guard, gebruiker bij elke aanvraag uit de database (uitschakelen geldt meteen)
- [x] T041 [US12] Import en productbeheer enkel voor de beheerder; gebruikersbeheer (`POST/PATCH /users`)
- [x] T042 [US10] `PATCH /companies/:id/eigenaar`, `PATCH /deals/:id/eigenaar`, `POST /users/:id/overdragen`
- [x] T043 [US9] Collectie `activities`, `ActivitiesService.log()` vanuit deals, offertes, taken, contracten, overdrachten; component Tijdlijn
- [x] T044 [US8] Collectie `contracts`, verlengen/opzeggen, contract bij gewonnen onderhoud en bij import; voorbeeldcontracten in de testdata
- [x] T045 [US11] `PATCH /tasks/:id/afronden` (resultaat, notitie, volgende opvolging verplicht bij open kans), `heropenen`, `POST /tasks`; AfrondenModal en NieuweTaakModal
- [x] T046 [US11] Dagelijkse controle: contractherinneringen + stilgevallen verkoopkansen; taak bij nieuwe lead
- [x] T047 Faseregels: gewonnen enkel na verstuurde offerte, heropenen consistent, lead-taak sluit bij volgende fase
- [x] T048 Versies: identiek geweigerd, `basisVersie` (409 bij gelijktijdig bewerken), status "vervangen", één open opvolging per offerte
- [x] T049 "Te laat" = vóór vandaag (backend en frontend)
- [x] T050 Synchronisatie: `useVerversen` (30 s + bij focus) op dashboard, bord, taken, tijdlijn; bel meteen na fasewissel; `vorigeFase` (409)
- [x] T051 [US13] Gewogen forecast op het dashboard (totaal, per fase, per verkoper)
- [x] T052 Nieuwe klant aanmaken vanuit "Nieuwe verkoopkans" (met duplicaatcontrole)
- [x] T053 Beheerscherm: gebruikers, overdracht, producten
- [x] T054 API-test (48 controles) en browsertest van iteratie 2
- [ ] T055 Herinneringen ook per e-mail versturen
- [ ] T056 Winstkansen instelbaar maken

## Buiten scope
- [ ] T037 Outlook-koppeling (buiten scope)
- [ ] T038 Exact Online-koppeling (buiten scope)
- [ ] T039 Mobiele weergave (buiten scope)
