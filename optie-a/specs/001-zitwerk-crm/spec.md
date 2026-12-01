# Feature specification: Zitwerk CRM (demo, optie A)

**Feature branch**: `feature/option-A-demo`
**Status**: geïmplementeerd
**Input**: de case Zitwerk: leads, offertes en opvolgingen zitten nu verspreid over Excel-lijsten en mailboxen; verstuurde offertes worden vergeten.

## User scenarios & testing

### User story 1: Bestaande data inlezen (P1)
Als verkoper wil ik de vier bestaande CSV-lijsten (bedrijven, contactpersonen, offertes, producten) uploaden,
zodat ik niet opnieuw moet beginnen, en wil ik zien welke fouten erin zitten.

**Acceptatiecriteria**
1. **Gegeven** de vier CSV's, **wanneer** ik ze upload, **dan** zie ik per bestand een rapport, bv. "34 bedrijven ingelezen, 30 nieuw, 4 duplicaten gevonden".
2. **Gegeven** twee bedrijven met hetzelfde btw-nummer of dezelfde naam + gemeente (ook met varianten als "NV"/"N.V.", "&"/"en", "ZH"/"Ziekenhuis"), **dan** wordt het tweede samengevoegd met het eerste.
3. **Gegeven** een contactpersoon zonder e-mailadres, **dan** wordt die gemarkeerd.
4. **Gegeven** een contactpersoon zonder ingevulde toestemming, **dan** krijgt die de status "geen mailing".
5. **Gegeven** een contactpersoon of offerte die verwijst naar een samengevoegd bedrijf, **dan** komt die bij het overblijvende bedrijf terecht.

### User story 2: Lead aanmaken en door de pijplijn slepen (P1)
Als verkoper wil ik een nieuwe lead aanmaken en die op een kanbanbord van fase naar fase slepen.

**Acceptatiecriteria**
1. Een nieuwe lead verschijnt in de kolom "Lead".
2. Slepen naar een andere kolom wijzigt de fase in de database (PATCH /deals/:id/stage); na een refresh staat het kaartje nog in de nieuwe kolom.
3. Bovenaan elke kolom staat de totale waarde.
4. Zes kolommen: lead → bezoek → offerte → onderhandeling → gewonnen / verloren.

### User story 3: Offerte met versies (P1)
Als verkoper wil ik vanuit een deal een offerte samenstellen uit de productcatalogus, ze aanpassen en versturen.

**Acceptatiecriteria**
1. Ik kies producten en aantallen; het totaal wordt automatisch berekend.
2. "Opslaan als nieuwe versie" maakt een nieuw document met versienummer 2, 3…; oude versies blijven bewaard en zijn te bekijken.
3. "Versturen" zet de status op verstuurd en maakt automatisch een taak "Klant opvolgen" met vervaldatum 14 dagen later.

### User story 4: Herinneringen (P1)
Als verkoper wil ik gewaarschuwd worden als ik een klant te laat opvolg.

**Acceptatiecriteria**
1. Een dagelijkse controle zoekt taken waarvan de vervaldatum voorbij is.
2. Een bel-icoon bovenaan toont het aantal te late opvolgingen.
3. Het dashboard toont "te late opvolgingen" in het rood.
4. Na de import staat er minstens één te late opvolging klaar (de testdata bevat oude, niet-opgevolgde offertes).

### User story 5: Rollen (P1)
Als directie wil ik de hele pijplijn zien; een verkoper ziet enkel zijn eigen klanten.

**Acceptatiecriteria**
1. Twee testgebruikers: een verkoper en de directie.
2. De backend filtert bij elke aanvraag op eigenaar; een verkoper die het id van een andere klant opvraagt krijgt 404.
3. Dashboard directie: waarde per pijplijnfase, aantal openstaande offertes, te late opvolgingen.
4. Dashboard verkoper: open taken en eigen deals.

### User story 6: Bedrijven en contactpersonen (P2)
Lijst met zoekbalk; detailpagina met contactpersonen, deals en offertes; waarschuwing bij het toevoegen van een bestaand bedrijf.

### User story 7: GDPR (P2)
Veld "toestemming" (ja/nee/onbekend, datum, bron) op elk contact; knoppen "Exporteren" (inzage) en "Anonimiseren" (verwijdering).

### Edge cases
- Een CSV met verkeerde kolommen (bv. de productlijst geüpload als bedrijven) → duidelijke foutmelding, niets geïmporteerd.
- Contactpersonen importeren vóór de bedrijven → rijen met "bedrijf niet gevonden", overgeslagen.
- Hetzelfde bestand twee keer importeren → alles wordt als "al geïmporteerd" overgeslagen.
- Twee open deals met dezelfde omschrijving bij hetzelfde bedrijf → waarschuwing "mogelijk dubbele deal".
- Een offerte twee keer versturen → geweigerd.

## Requirements

- **FR-001** Login met e-mail + wachtwoord (bcrypt), JWT met rol `verkoper` of `directie`.
- **FR-002** Elke API-route behalve /auth/login vereist een geldige JWT.
- **FR-003** CSV-import voor `companies | contacts | quotes | products` met importrapport.
- **FR-004** Duplicaatdetectie bedrijven op btw-nummer of genormaliseerde naam + gemeente.
- **FR-005** Kanban met zes fases en totaalwaarde per kolom; slepen = PATCH /deals/:id/stage.
- **FR-006** Offertes als aparte documenten per versie, totaal berekend in de backend.
- **FR-007** Versturen maakt een taak "Klant opvolgen" (+14 dagen).
- **FR-008** Dagelijkse controle (@nestjs/schedule) op te late taken.
- **FR-009** GDPR-export en -anonimisering per contactpersoon.

### Key entities
users, companies, contacts, deals, products, quotes, tasks (zie plan.md).

## Iteratie 2: aanvullingen na review

Een review van de eerste versie tegenover de case leverde ontbrekende must-haves en logische fouten op.

### User story 8: Verlenging van onderhoudscontracten (P1, must have)
Als verkoper wil ik een herinnering krijgen voordat een onderhoudscontract afloopt, zodat we geen contracten meer verliezen "omdat niemand het merkt".
1. Een contract heeft een klant, omschrijving, jaarbedrag, start- en einddatum en een status (actief/opgezegd).
2. 60 dagen voor het einde maakt de dagelijkse controle een taak "Onderhoudscontract verlengen".
3. "Verlengen" schuift de einddatum een jaar op en sluit de herinnering; "Opzeggen" stopt de herinneringen.
4. Een gewonnen verkoopkans over onderhoud wordt automatisch een contract.

### User story 9: Alle communicatie op één plaats (P1, must have)
Als verkoper wil ik telefoons, bezoeken, e-mails en notities bij een klant noteren, zodat een collega het dossier kan overnemen.
1. Een tijdlijn per klant en per verkoopkans, nieuwste bovenaan.
2. De app legt zelf ook vast: fasewissels, verstuurde offertes, afgeronde opvolgingen (met resultaat), contracten, overdrachten.

### User story 10: Klanten herverdelen (P1)
Als directie wil ik een klant of verkoopkans aan een andere verkoper geven; als beheerder alle klanten van een vertrekkende verkoper in één keer.
1. Open verkoopkansen, open taken en contracten gaan mee. Afgesloten verkoopkansen blijven op naam van wie ze won of verloor.

### User story 11: Opvolging afronden met resultaat (P1)
Als verkoper rond ik een opvolging af door te noteren wat ze opleverde en de volgende opvolging te plannen.
1. Zolang de verkoopkans open is, is een volgende opvolging verplicht, tenzij de klant beslist (gewonnen/verloren).
2. Een per ongeluk afgeronde taak kan heropend worden.
3. Een nieuwe lead krijgt meteen een taak; een stilgevallen verkoopkans (14 dagen) krijgt er een; een verkoper kan zelf taken plannen.

### User story 12: Beheerder en rechten (P1)
Als beheerder (Nadia) beheer ik zelf gebruikers en producten. Enkel de beheerder importeert.
1. Rollen: verkoper, directie, beheerder. Uitschakelen of een rol wijzigen geldt meteen.

### User story 13: Forecast (P2)
Als sales manager wil ik een gewogen forecast: waarde × winstkans van de fase (10/25/50/75%), totaal en per verkoper.

### Bijkomende regels
- "Opslaan als versie" enkel na een wijziging; de backend weigert identieke kopieën.
- Bij een nieuwe verstuurde versie wordt de vorige "vervangen" en haar opvolgtaak afgesloten: één offerte, één herinnering. Oude concepten worden "vervangen".
- "Gewonnen" kan enkel na een verstuurde offerte. Heropenen zet de offerte terug op "verstuurd" en plant een opvolging.
- "Te laat" = vervaldag vóór vandaag.
- Schermen verversen elke 30 seconden; gelijktijdige wijzigingen (fase, offerteversie, taak) worden gedetecteerd (409) in plaats van overschreven.
- Een nieuwe klant kan je aanmaken vanuit het venster "Nieuwe verkoopkans".

## Buiten scope
Koppelingen met Outlook en Exact Online, mobiele weergave (wel in de offerte aan de klant opgenomen).

## Success criteria
- **SC-001** De demo (± 3 minuten) loopt van import tot directiedashboard zonder handmatige databasebewerkingen.
- **SC-002** Alle 4 bewust ingebouwde duplicaat-bedrijven in de testdata worden gevonden, zonder valse meldingen.
