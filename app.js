// === CONFIG ===
const DEFAULT_CENTER = [-34.6037, -58.3816]; // Buenos Aires
const DEFAULT_ZOOM = 13;
const SEARCH_RADIUS_M = 1500;

const CATEGORY_QUERIES = {
    restaurant: { osm: 'amenity=restaurant', icon: '🍽️', label: 'Restaurante' },
    cafe:       { osm: 'amenity=cafe',       icon: '☕', label: 'Café' },
    bar:        { osm: 'amenity=bar',        icon: '🍺', label: 'Bar' },
    supermarket:{ osm: 'shop=supermarket',   icon: '🛒', label: 'Supermercado' },
    pharmacy:   { osm: 'amenity=pharmacy',   icon: '💊', label: 'Farmacia' },
    bakery:     { osm: 'shop=bakery',        icon: '🥐', label: 'Panadería' },
    atm:        { osm: 'amenity=atm',        icon: '🏧', label: 'Cajero' },
    fuel:       { osm: 'amenity=fuel',       icon: '⛽', label: 'Estación' },
    clothes:    { osm: 'shop=clothes',       icon: '👕', label: 'Ropa' },
};

const ALL_CATEGORIES = Object.keys(CATEGORY_QUERIES);

// === STATE ===
let map;
let userMarker = null;
let userLocation = null;
let poiMarkers = [];
let currentResults = [];
let currentCategory = 'all';
let isLoading = false;

// === MAP INIT ===
function initMap() {
    map = L.map('map', {
        zoomControl: false,
        attributionControl: true,
    }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);

    // CartoDB Dark — modern dark tiles
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://openstreetmap.org">OSM</a> · <a href="https://carto.com/">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 19,
    }).addTo(map);
}

// === GEOLOCATION ===
function locateUser() {
    if (!navigator.geolocation) {
        showToast('Tu navegador no soporta geolocalización', true);
        return;
    }

    const btn = document.getElementById('locate');
    btn.classList.add('locating');
    showToast('Buscando tu ubicación...');

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            btn.classList.remove('locating');
            const { latitude, longitude } = pos.coords;
            userLocation = [latitude, longitude];
            setUserMarker(latitude, longitude);
            map.flyTo(userLocation, 16, { duration: 1.2 });
            showToast('¡Listo! Buscando comercios...');
            fetchNearbyPOIs();
        },
        (err) => {
            btn.classList.remove('locating');
            const msg = err.code === 1
                ? 'Permiso de ubicación denegado'
                : 'No pudimos obtener tu ubicación';
            showToast(msg, true);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
}

function setUserMarker(lat, lng) {
    if (userMarker) map.removeLayer(userMarker);
    const icon = L.divIcon({
        className: '',
        html: '<div class="user-marker"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
    });
    userMarker = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
}

// === OVERPASS QUERY ===
async function fetchNearbyPOIs() {
    if (!userLocation || isLoading) return;
    isLoading = true;

    const [lat, lng] = userLocation;
    const cats = currentCategory === 'all' ? ALL_CATEGORIES : [currentCategory];

    // Build Overpass query — node, way, relation for each tag
    const filters = cats.map((c) => {
        const tag = CATEGORY_QUERIES[c].osm;
        return `
            node[${tag}](around:${SEARCH_RADIUS_M},${lat},${lng});
            way[${tag}](around:${SEARCH_RADIUS_M},${lat},${lng});
        `;
    }).join('');

    const query = `[out:json][timeout:25];(${filters});out center tags 60;`;

    showSkeletons();

    try {
        const res = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: 'data=' + encodeURIComponent(query),
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const pois = parseOverpassResults(data.elements || []);
        renderResults(pois);
    } catch (err) {
        console.error(err);
        showToast('Error al buscar comercios. Reintentá.', true);
        renderResults([]);
    } finally {
        isLoading = false;
    }
}

function parseOverpassResults(elements) {
    const seen = new Set();
    const pois = [];

    for (const el of elements) {
        const tags = el.tags || {};
        const lat = el.lat ?? el.center?.lat;
        const lon = el.lon ?? el.center?.lon;
        if (lat == null || lon == null) continue;

        const category = detectCategory(tags);
        if (!category) continue;

        const name = tags.name || tags['name:es'] || `${CATEGORY_QUERIES[category].label} sin nombre`;
        const key = `${name}|${lat.toFixed(5)}|${lon.toFixed(5)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const distance = haversine(userLocation[0], userLocation[1], lat, lon);

        pois.push({
            id: `${el.type}/${el.id}`,
            name,
            lat,
            lon,
            category,
            distance,
            tags,
        });
    }

    pois.sort((a, b) => a.distance - b.distance);
    return pois.slice(0, 80);
}

function detectCategory(tags) {
    for (const [key, cfg] of Object.entries(CATEGORY_QUERIES)) {
        const [tagKey, tagVal] = cfg.osm.split('=');
        if (tags[tagKey] === tagVal) return key;
    }
    return null;
}

// === DISTANCE ===
function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
              Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
              Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
}

function formatDistance(m) {
    return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

// === RENDER RESULTS ===
function renderResults(pois) {
    currentResults = pois;
    clearPoiMarkers();

    const list = document.getElementById('results');
    const count = document.getElementById('resultsCount');
    count.textContent = pois.length;

    if (pois.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-ico">🔍</div>
                <h3>Sin resultados</h3>
                <p>No encontramos comercios en esta zona. Probá con otra categoría o movete a otra ubicación.</p>
            </div>`;
        return;
    }

    list.innerHTML = '';
    pois.forEach((poi, idx) => {
        const cfg = CATEGORY_QUERIES[poi.category];
        const card = document.createElement('div');
        card.className = 'result-card';
        card.dataset.idx = idx;
        card.innerHTML = `
            <div class="result-icon">${cfg.icon}</div>
            <div class="result-info">
                <div class="result-name">${escapeHtml(poi.name)}</div>
                <div class="result-meta">
                    <span class="result-type">${cfg.label}</span>
                    <span>·</span>
                    <span class="result-distance">${formatDistance(poi.distance)}</span>
                </div>
            </div>`;
        card.addEventListener('click', () => focusPoi(idx));
        list.appendChild(card);

        addPoiMarker(poi, idx);
    });
}

function showSkeletons() {
    const list = document.getElementById('results');
    list.innerHTML = '';
    for (let i = 0; i < 5; i++) {
        const sk = document.createElement('div');
        sk.className = 'skeleton-card';
        sk.innerHTML = `
            <div class="skeleton-pulse" style="width:42px;height:42px;border-radius:10px;flex-shrink:0;"></div>
            <div style="flex:1;">
                <div class="skeleton-pulse" style="height:14px;width:70%;margin-bottom:8px;"></div>
                <div class="skeleton-pulse" style="height:11px;width:40%;"></div>
            </div>`;
        list.appendChild(sk);
    }
}

// === MARKERS ===
function clearPoiMarkers() {
    poiMarkers.forEach((m) => map.removeLayer(m));
    poiMarkers = [];
}

function addPoiMarker(poi, idx) {
    const cfg = CATEGORY_QUERIES[poi.category];
    const icon = L.divIcon({
        className: '',
        html: `<div class="poi-marker"><span>${cfg.icon}</span></div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -32],
    });

    const marker = L.marker([poi.lat, poi.lon], { icon })
        .bindPopup(`
            <strong>${escapeHtml(poi.name)}</strong>
            <small>${cfg.label} · ${formatDistance(poi.distance)}</small>
        `)
        .on('click', () => focusPoi(idx));

    marker.addTo(map);
    poiMarkers.push(marker);
}

function focusPoi(idx) {
    const poi = currentResults[idx];
    if (!poi) return;

    document.querySelectorAll('.result-card').forEach((c, i) => {
        c.classList.toggle('selected', i === idx);
    });
    document.querySelectorAll('.poi-marker').forEach((m, i) => {
        m.classList.toggle('selected', i === idx);
    });

    const card = document.querySelector(`.result-card[data-idx="${idx}"]`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    map.flyTo([poi.lat, poi.lon], 17, { duration: 0.8 });
    poiMarkers[idx]?.openPopup();
}

// === SEARCH (Nominatim) ===
let searchTimeout;
function setupSearch() {
    const input = document.getElementById('search');
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            clearTimeout(searchTimeout);
            doSearch(input.value.trim());
        }
    });
    input.addEventListener('input', () => {
        clearTimeout(searchTimeout);
        const q = input.value.trim();
        if (q.length < 3) return;
        searchTimeout = setTimeout(() => doSearch(q), 700);
    });
}

async function doSearch(q) {
    if (!q) return;
    try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`;
        const res = await fetch(url, { headers: { 'Accept-Language': 'es' } });
        const data = await res.json();
        if (!data.length) {
            showToast('No encontramos esa dirección', true);
            return;
        }
        const { lat, lon } = data[0];
        userLocation = [parseFloat(lat), parseFloat(lon)];
        setUserMarker(userLocation[0], userLocation[1]);
        map.flyTo(userLocation, 16, { duration: 1.2 });
        fetchNearbyPOIs();
    } catch (err) {
        showToast('Error al buscar', true);
    }
}

// === UI ===
function setupCategoryChips() {
    document.querySelectorAll('.chip').forEach((chip) => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
            chip.classList.add('active');
            currentCategory = chip.dataset.category;
            if (userLocation) fetchNearbyPOIs();
        });
    });
}

function setupControls() {
    document.getElementById('locate').addEventListener('click', locateUser);
    document.getElementById('zoomIn').addEventListener('click', () => map.zoomIn());
    document.getElementById('zoomOut').addEventListener('click', () => map.zoomOut());

    const sidebar = document.getElementById('sidebar');
    const toggle = document.getElementById('sidebarToggle');
    const label = document.getElementById('toggleLabel');
    toggle.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        label.textContent = sidebar.classList.contains('collapsed') ? 'Lista' : 'Mapa';
    });
}

let toastTimer;
function showToast(msg, isError = false) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.classList.toggle('error', isError);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

function escapeHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// === BOOT ===
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    setupControls();
    setupCategoryChips();
    setupSearch();

    // Auto-locate on first load
    setTimeout(locateUser, 400);
});
