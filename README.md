# NearBy 🗺️

App web para navegar un mapa real y descubrir los comercios más cercanos, con un diseño moderno (glass morphism + dark mode).

## Características

- **Mapa real** con Leaflet + tiles oscuros de CARTO (OpenStreetMap)
- **Geolocalización** del usuario con marcador animado
- **Búsqueda de comercios cercanos** (radio 1.5 km) en 9 categorías:
  - 🍽️ Restaurantes · ☕ Cafés · 🍺 Bares
  - 🛒 Súper · 💊 Farmacias · 🥐 Panaderías
  - 🏧 Cajeros · ⛽ Estaciones · 👕 Ropa
- **Búsqueda por dirección** (Nominatim)
- **Lista lateral** con distancia ordenada
- **Marcadores interactivos** sincronizados con la lista
- **Responsive** — bottom-sheet en móvil

## APIs usadas (todas gratis, sin API key)

- [Leaflet](https://leafletjs.com/) — mapas interactivos
- [CARTO Dark Tiles](https://carto.com/) — tiles modernos
- [Overpass API](https://overpass-api.de/) — datos de OpenStreetMap
- [Nominatim](https://nominatim.openstreetmap.org/) — geocoding

## Cómo correrla

No necesita build. Abrí `index.html` en un navegador, o serví localmente:

```bash
python3 -m http.server 8000
# y abrí http://localhost:8000
```

> ⚠️ La geolocalización requiere `https://` o `localhost`.

## Archivos

- `index.html` — estructura
- `styles.css` — diseño moderno (glass + dark)
- `app.js` — lógica del mapa y queries
