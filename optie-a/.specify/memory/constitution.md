# Zitwerk CRM: constitution

De principes waaraan elke spec, elk plan en elke taak in dit project zich houdt.

## I. De backend beslist
Rechten en berekeningen gebeuren in de NestJS-backend, nooit enkel in de frontend.
Een verkoper ziet enkel zijn eigen bedrijven, deals en taken: elke service filtert op eigenaar.
Offertetotalen worden in de backend berekend uit de catalogusprijzen.

## II. Data uit de praktijk is vuil
De CSV-bestanden van de klant bevatten bewust fouten. De import weigert geen volledig bestand
om één slechte rij, maar meldt elke afwijking (duplicaat, ontbrekend e-mailadres, ontbrekende
toestemming) in een leesbaar importrapport.

## III. Niets gaat verloren
Een nieuwe offerteversie is een nieuw document; oude versies blijven bewaard.
Een duplicaat wordt samengevoegd, niet weggegooid: het bestaande bedrijf onthoudt het CSV-id en de alternatieve naam.

## IV. GDPR by default
Zonder uitdrukkelijke toestemming: status "geen mailing". Elke contactpersoon kan geëxporteerd
(inzage) en geanonimiseerd (verwijdering) worden.

## IV-bis. Een herinnering verdwijnt nooit zonder resultaat
Een opvolging sluit je af met wat ze opleverde. Zolang een verkoopkans open is, staat er altijd een volgende opvolging gepland.
Eén offerte heeft één open herinnering.

## V. Eenvoud boven volledigheid
Wat niet in de demo zit (Outlook, Exact Online, mobiele weergave) bouwen we niet half;
het staat in de README onder "Nog niet af".

## VI. Nederlandstalig
De gebruikersinterface, foutmeldingen en het datamodel gebruiken Nederlandse termen
(bedrijf, deal, fase, offerte, taak), zodat code en case dezelfde taal spreken.
