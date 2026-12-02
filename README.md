# Consultancy pitch – een CRM voor Zitwerk BV

Opdracht voor **Future Technologies (Howest MCT), lesweek 9 – Business**.

Zitwerk BV (fictief) wil een CRM en twijfelt tussen **zelf laten bouwen** en **een bestaand pakket implementeren**. Als consultancyteam werken we beide opties volledig uit, met per optie een demo en een offerte, en geven we een onderbouwde aanbeveling.

| Teamlid | Verantwoordelijk voor |
| --- | --- |
| Chadia Willems | Optie B – bestaand CRM (Odoo) |
| Elias Dequidt | Optie A – maatwerk met AI-gedreven ontwikkeling |

---

## Inhoud van deze repository

```text
future-tech-business/
├── README.md
├── bestaand CRM/                         ← optie B
│   ├── Offerte-optie-B-Odoo-Zitwerk.pdf  ← offerte optie B
│   ├── demo-optie-B.mov                  ← demo-opname optie B
│   └── import-data/                      ← CSV's voorbereid voor de Odoo-import
│       ├── zitwerk-bedrijven-odoo.csv
│       ├── zitwerk-contactpersonen-odoo.csv
│       └── zitwerk-offertes-odoo.csv
└── optie-a/                              ← optie A (maatwerk: backend, frontend, data, specs)
```

---

## Optie A – Maatwerk met AI-gedreven ontwikkeling

_Wordt aangevuld door Elias Dequidt._

- Aanpak: spec-gedreven ontwikkeling met AI (bv. Spec Kit)
- Stack: Vue.js (frontend), NestJS (backend), MongoDB (database)
- Demo: _[link]_
- Installatie en opstarten: _[stappen]_

---

## Optie B – Bestaand CRM: Odoo

We stellen voor om **Odoo (Custom-abonnement, Odoo Online)** in te voeren voor ± 20 gebruikers.

| | Bedrag (excl. btw) |
| --- | --- |
| Eenmalig (416 uur × €85, incl. 15% buffer) | €35.360 |
| Per jaar (licenties €8.976 + Exact-connector €900 + support €1.360) | €11.236 |
| **Totaal over 3 jaar** | **€69.068** |

**Waarom Odoo?** Offertes uit een productcatalogus, onderhoudscontracten met verlengingsherinneringen, rollen en rechten, data in de EU, en Nadia kan het zonder code zelf aanpassen. De volledige offerte staat in [`bestaand CRM/Offerte-optie-B-Odoo-Zitwerk.pdf`](bestaand%20CRM/Offerte-optie-B-Odoo-Zitwerk.pdf).

**Afgevallen alternatieven**

| Pakket | Prijs 20 gebruikers/jaar | Waarom afgevallen |
| --- | --- | --- |
| Pipedrive | €9.360 (Growth) / €14.160 (Premium) | Goedkoop plan mist "verkoper ziet enkel eigen klanten", Premium is boven budget; geen contractbeheer |
| Zoho CRM Enterprise | €9.600 | Geen contractbeheer en geen standaardkoppeling met Exact Online |

_Prijzen gecontroleerd op 30 november 2026; indicatief._

### Demo

- Video: [`bestaand CRM/demo-optie-B.mov`](bestaand%20CRM/demo-optie-B.mov) – online link: _[link naar video]_
- Wat de demo toont:
  1. De pijplijn met de fases van Zitwerk (lead, bezoek, offerte, onderhandeling, gewonnen) en de geïmporteerde offertes
  2. Duplicaten samenvoegen (Technova Software BV / Technova Software)
  3. Een lead die doorschuift naar de fase Offerte
  4. Een offerte uit de productcatalogus, met online goedkeuren en ondertekenen
  5. Een automatische herinnering "Offerte opvolgen" na 14 dagen
  6. Rollen: verkoper Bart Wouters ziet enkel zijn eigen kansen

### De demo-omgeving zelf opzetten

1. Start een gratis Odoo-proefversie met de apps **CRM**, **Verkoop**, **Abonnementen** en **Studio**.
2. **Pijplijnfases** (CRM → Configuratie → Fases): Lead, Bezoek, Offerte, Onderhandeling, Gewonnen. "Verloren" is geen fase maar de knop *Verloren* op een verkoopkans.
3. **Importeren**, in deze volgorde:

   | Bestand | Waar | Belangrijkste koppelingen |
   | --- | --- | --- |
   | `zitwerk-producten.csv` (origineel) | Verkoop → Producten | artikelnummer → Interne referentie, omschrijving → Naam, prijs_excl_btw → Verkoopprijs |
   | `zitwerk-bedrijven-odoo.csv` | Verkoop → Orders → Klanten | id → Externe ID, naam → Naam, gemeente → Plaats |
   | `zitwerk-contactpersonen-odoo.csv` | Verkoop → Orders → Klanten | bedrijf_id → Gerelateerd bedrijf / Externe ID, naam, functie, email, telefoon |
   | `zitwerk-offertes-odoo.csv` | CRM → Pijplijn | klant_id → Contact / Externe ID, naam → Verkoopkans, verwachte_omzet, fase, actief |

4. **Automatisering** (Studio → Automatiseringen): trigger *Fase is ingesteld op Offerte* → actie *Activiteit plannen*: Bellen, "Offerte opvolgen", vervaldatum 14 dagen, toegewezen aan de verkoper.
5. **Rechten**: gebruiker *Bart Wouters* met Verkoop-recht "Gebruiker: alleen eigen documenten"; een paar verkoopkansen aan hem toewijzen.

### Voorbereiding van de importdata

De originele CSV's uit de klantcase bevatten bewust fouten. Wat we vonden en aanpasten:

| Probleem | Gevonden | Aanpak |
| --- | --- | --- |
| Dubbele bedrijven | 4 van de 34 (o.a. Delta Logistiek NV / Delta Logistics N.V.), zonder btw-nummer en vaak met een andere account manager | Bewust mee geïmporteerd en in Odoo samengevoegd (demo) |
| Naam in twee kolommen | voornaam + familienaam | Samengevoegd tot één kolom `naam` |
| Toestemming mailing leeg | 10 van de 64 contacten | Ingevuld als `onbekend` = geen toestemming (GDPR) |
| Ontbrekend e-mailadres | 5 contacten | Ongewijzigd geïmporteerd, opvolgen door de account manager |
| Statussen offertes | kleine letters, "verloren" is geen fase in Odoo | Fasenamen met hoofdletter; verloren offertes geïmporteerd als niet-actief |
| Offertes zonder productlijnen | alle 45 | Geïmporteerd als verkoopkansen met verwachte omzet |

Open pijplijn na import: **€919.800** over 28 open leads en offertes.

---

## Vergelijking en aanbeveling

_Wordt samen aangevuld: overzichtstabel optie A en B volgens de criteria van de klant (dekking must haves 30%, kost over 3 jaar 25%, risico en haalbaarheid 20%, onderhoudbaarheid en leveranciersafhankelijkheid 15%, demo en pitch 10%) en onze aanbeveling._

---

## Inlevering

- [ ] Pitch (slides)
- [ ] Offerte met beide voorstellen en de vergelijking (PDF)
- [ ] Demo optie A (link)
- [x] Demo optie B (video in deze repository) – _online link nog toevoegen_
- [ ] Repository optie A met README
- [ ] Reflectie per teamlid (max. 100 woorden)
- [ ] AI-verantwoording

---

## AI-verantwoording

### Tools

| Tool | Wie | Waarvoor |
| --- | --- | --- |
| Claude (Claude Code, desktop-app) | Chadia | Klantcase en CSV's analyseren, CRM-pakketten vergelijken, opzet offerte en urenraming, stap-voor-stap uitleg bij het instellen van Odoo, importbestanden aanpassen, demoscript, demovideo inkorten, README |
| _[tool optie A]_ | Elias | _[aanvullen]_ |

### Optie B (Chadia)

**Belangrijkste prompts**

- "Kan je me helpen met optie B?", samen met de opdrachttekst en de klantcase
- "Ik wil niet dat jij alles doet, je moet mij helpen." Daarna liet ik me coachen bij de pakketkeuze in plaats van alles te laten schrijven.
- "Kijk eens op deze site", voor de officiële prijzen van Zoho CRM
- "Help me met de demo", en daarna per stap screenshots uit Odoo met de vraag wat ik moest doen
- "Kan je dit bekijken en bijknippen waar nodig?", voor de demovideo
- "Kijk naar de offerte van optie A en maak die van optie B ook zo."

**Wat ik zelf deed of aanpaste**

- De pakketkeuze zelf onderbouwd: Salesforce, Twenty en HubSpot geschrapt; Pipedrive en Zoho CRM als afgevallen alternatieven
- Het uurtarief van €95 naar €85 gebracht, zodat optie A en B vergelijkbaar zijn
- Odoo zelf ingesteld (fases, import, automatische herinnering, gebruiker Bart) en importfouten opgelost
- De demo twee keer opgenomen na feedback; het demoscript uit de offerte gehaald

**Welke cijfers ik zelf controleerde**

- Prijzen van Zoho CRM op de officiële prijspagina (€14, €23, €40 en €52 per gebruiker per maand)
- De offertetotalen in Odoo, bv. de offerte uit de catalogus: €16.816 excl. btw
- De cijfers van optie A nagerekend: 612 × €85 = €52.020, over 3 jaar €77.520
- _[aanvullen: prijzen Odoo en Pipedrive op de officiële sites, urenraming nagekeken, …]_

**Wat niet gecontroleerd is**

- De prijs van de connector met Exact Online (€75 per maand) is een schatting.

### Optie A (Elias)

_[aanvullen: prompts, wat aangepast, welke cijfers zelf gecontroleerd]_

---

## Reflectie

_Max. 100 woorden per teamlid: sterkste en zwakste punt van ons voorstel, en wat we de klant eerlijk zouden afraden._

**Chadia Willems** – **Sterkste punt:** onze offertes zijn concreet en vergelijkbaar: hetzelfde uurtarief, dezelfde opbouw en echte data van Zitwerk in beide demo's. In de CSV's vonden we zelf de duplicaten en ontbrekende toestemmingen. **Zwakste punt:** de jaarkost van Odoo ligt met €11.236 vlak onder het budget van €12.000. Een prijsstijging van Odoo duwt Zitwerk er snel over. Ook zijn sommige prijzen schattingen, zoals de connector met Exact Online. **Eerlijk afraden:** de boekhouding nu al van Exact naar Odoo verhuizen. Dat lijkt handig, maar het maakt het project groter en riskanter dan nodig binnen 5 maanden.

**Elias Dequidt** – _[aanvullen]_
