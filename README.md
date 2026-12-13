# kynetik.nl

De website van Kynetik. Alles in deze map komt live op https://kynetik.nl.

Gewone HTML, CSS en JavaScript, geen build nodig.

- `index.html` homepage, `hyrox.html` HYROX-landingspagina, `contact.html`, `plan.html` (strategiecall), `privacy.html`, `algemene-voorwaarden.html`
- `styles.css` en `main.js` zijn gedeeld; `hyrox.css` hoort bij de HYROX-pagina
- `brand/` huisstijl (logo's, iconen, tokens, klantlogo's, teamfoto's)
- `video/` voorbeeldfilms en beeld voor de HYROX-pagina
- `api/` PHP-scripts:
  - `contact.php` en `hyrox.php` sturen een mail naar info@kynetik.nl en bewaren elk bericht in `../../kynetik-data/` (buiten de websitemap)
  - `instagram.php` haalt de laatste posts op; het token staat op de server in `../../kynetik-data/instagram-token.txt`

Lokaal bekijken: `python3 -m http.server 8000` in deze map. De PHP-scripts werken alleen op de server.
