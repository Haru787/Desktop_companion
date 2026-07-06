const MAP_CENTER = [137.4831706, 35.2964580];
const MAP_ZOOM = 17;
const MAP_MIN_ZOOM = 0;
const MAP_TILE_MAX_ZOOM = 19;
const MAP_MAX_ZOOM = 22;
const MAP_LAYER_MAX_ZOOM = 24;
const MAP_INIT_MAX_RETRIES = 19;

const MAP_HOSTS = {
  'map-container': { elementId: 'maplibre-2d', controls: true },
  'paths-map-container': { elementId: 'maplibre-paths', controls: false },
  'geofence-map-container': { elementId: 'maplibre-geofence', controls: false },
};

const MAP_VIEW_IDS = ['map-2d', 'paths-mapping', 'geofence'];

function clampMapZoom(zoom) {
  return Math.min(MAP_MAX_ZOOM, Math.max(MAP_MIN_ZOOM, zoom));
}

const mapScreenState = {
  center: MAP_CENTER.slice(),
  zoom: clampMapZoom(MAP_ZOOM),
  bearing: 0,
  pitch: 0,
  displayMode: 'drone-id',
};

const maps = {};
const initRetries = {};
let mapSyncLock = false;

function createEsriImageryStyle() {
  return {
    version: 8,
    sources: {
      'esri-world-imagery': {
        type: 'raster',
        tiles: [
          'https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        scheme: 'xyz',
        maxzoom: MAP_TILE_MAX_ZOOM,
        attribution:
          'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
      },
    },
    layers: [
      {
        id: 'esri-world-imagery-layer',
        type: 'raster',
        source: 'esri-world-imagery',
        minzoom: MAP_MIN_ZOOM,
        // Keep above MAP_MAX_ZOOM: at zoom >= layer maxzoom the layer is hidden (black map).
        maxzoom: MAP_LAYER_MAX_ZOOM,
      },
    ],
  };
}

function captureViewStateFromMap(map) {
  return {
    center: map.getCenter().toArray(),
    zoom: clampMapZoom(map.getZoom()),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
}

function applyViewStateToMap(map, state, sourceMap) {
  if (!map || map._removed || map === sourceMap) return;
  map.jumpTo({
    center: state.center,
    zoom: clampMapZoom(state.zoom),
    bearing: state.bearing,
    pitch: state.pitch,
  });
}

function syncViewportFromMap(sourceMap) {
  if (mapSyncLock || !sourceMap || sourceMap._removed) return;
  Object.assign(mapScreenState, captureViewStateFromMap(sourceMap));
  mapSyncLock = true;
  Object.values(maps).forEach(map => applyViewStateToMap(map, mapScreenState, sourceMap));
  mapSyncLock = false;
}

function bindMapZoomLimits(map) {
  if (map._zoomLimitBound) return;
  map._zoomLimitBound = true;
  map.setMinZoom(MAP_MIN_ZOOM);
  map.setMaxZoom(MAP_MAX_ZOOM);

  map.on('zoomend', () => {
    if (mapSyncLock || map._removed) return;
    const clamped = clampMapZoom(map.getZoom());
    if (Math.abs(map.getZoom() - clamped) > 0.0001) {
      mapSyncLock = true;
      map.setZoom(clamped);
      mapSyncLock = false;
    }
    mapScreenState.zoom = clamped;
  });
}

function refreshPathDroneDotSizes() {
  const pathsHost = document.getElementById('paths-map-container');
  if (pathsHost && typeof updatePathDroneDotSizes === 'function') {
    updatePathDroneDotSizes(pathsHost);
  }
}

function bindMapViewportSync(map) {
  if (map._viewportSyncBound) return;
  map._viewportSyncBound = true;
  map.on('moveend', () => syncViewportFromMap(map));
  map.on('move', () => {
    if (typeof refreshAllShowCenterMarkers === 'function') {
      refreshAllShowCenterMarkers();
    }
    refreshPathDroneDotSizes();
  });
}

function setMapDisplayMode(mode) {
  if (!mode) return;
  mapScreenState.displayMode = mode;
  Object.keys(MAP_HOSTS).forEach(hostId => {
    const host = document.getElementById(hostId);
    if (!host) return;
    host.querySelectorAll('.map-toggle-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
  });
}

function initSharedMapDisplayMode() {
  document.querySelectorAll('.map-container--satellite .map-toggle-btn').forEach(btn => {
    if (btn._sharedDisplayBound) return;
    btn._sharedDisplayBound = true;
    btn.addEventListener('click', () => {
      setMapDisplayMode(btn.dataset.mode);
    });
  });
  setMapDisplayMode(mapScreenState.displayMode);
}

function refreshSharedMapScreen() {
  mapSyncLock = true;
  Object.values(maps).forEach(map => {
    if (!map._removed) {
      map.jumpTo({
        center: mapScreenState.center,
        zoom: clampMapZoom(mapScreenState.zoom),
        bearing: mapScreenState.bearing,
        pitch: mapScreenState.pitch,
      });
    }
  });
  mapSyncLock = false;

  setMapDisplayMode(mapScreenState.displayMode);

  if (typeof renderGridOverlayAll === 'function') {
    renderGridOverlayAll();
  }
  if (typeof applySharedFences === 'function') {
    applySharedFences();
  }

  if (typeof refreshAllShowCenterMarkers === 'function') {
    refreshAllShowCenterMarkers();
  }
  refreshPathDroneDotSizes();
}

function attachMapResizeObserver(hostId, map) {
  const host = document.getElementById(hostId);
  if (!host || host._mapResizeObserved) return;
  host._mapResizeObserved = true;

  const resizeIfVisible = () => {
    const mapContainer = host.querySelector('.maplibre-map');
    if (host.offsetWidth > 0 && host.offsetHeight > 0) {
      if (mapContainer) syncMapContainerSize(host, mapContainer);
      if (!map._removed) map.resize();
    }
  };

  const observer = new ResizeObserver(resizeIfVisible);
  observer.observe(host);
  resizeIfVisible();
}

function syncMapContainerSize(host, container) {
  const rect = host.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  container.style.width = `${Math.floor(rect.width)}px`;
  container.style.height = `${Math.floor(rect.height)}px`;
  return true;
}

function initMapLibreForHost(hostId) {
  if (maps[hostId]) return maps[hostId];

  const config = MAP_HOSTS[hostId];
  if (!config) return null;

  if (typeof maplibregl === 'undefined') {
    console.error('[MapLibre] maplibregl is not loaded. Check vendor/maplibre-gl/maplibre-gl.js');
    return null;
  }

  const host = document.getElementById(hostId);
  const container = document.getElementById(config.elementId);
  if (!host || !container) return null;

  if (!syncMapContainerSize(host, container)) {
    initRetries[hostId] = (initRetries[hostId] || 0) + 1;
    if (initRetries[hostId] <= MAP_INIT_MAX_RETRIES) {
      setTimeout(() => ensureMapLibreForHost(hostId), 100);
    } else {
      console.error('[MapLibre] container has zero size:', hostId);
    }
    return null;
  }

  const map = new maplibregl.Map({
    container,
    style: createEsriImageryStyle(),
    center: mapScreenState.center,
    zoom: clampMapZoom(mapScreenState.zoom),
    bearing: mapScreenState.bearing,
    pitch: mapScreenState.pitch,
    minZoom: MAP_MIN_ZOOM,
    maxZoom: MAP_MAX_ZOOM,
    attributionControl: { compact: true },
    antialias: true,
  });

  bindMapZoomLimits(map);

  if (config.controls) {
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
  }

  map.on('error', e => {
    console.error('[MapLibre]', hostId, e.error || e);
  });

  map.on('load', () => {
    map.setMinZoom(MAP_MIN_ZOOM);
    map.setMaxZoom(MAP_MAX_ZOOM);
    mapSyncLock = true;
    map.jumpTo({
      center: mapScreenState.center,
      zoom: clampMapZoom(mapScreenState.zoom),
      bearing: mapScreenState.bearing,
      pitch: mapScreenState.pitch,
    });
    mapSyncLock = false;
    map.resize();
    bindMapViewportSync(map);
  });

  attachMapResizeObserver(hostId, map);
  maps[hostId] = map;
  delete initRetries[hostId];
  return map;
}

function ensureMapLibreForHost(hostId) {
  const existing = maps[hostId];
  if (existing && !existing._removed) {
    const host = document.getElementById(hostId);
    const mapContainer = host && host.querySelector('.maplibre-map');
    if (host && mapContainer) syncMapContainerSize(host, mapContainer);
    existing.setMinZoom(MAP_MIN_ZOOM);
    existing.setMaxZoom(MAP_MAX_ZOOM);
    bindMapZoomLimits(existing);
    mapSyncLock = true;
    existing.jumpTo({
      center: mapScreenState.center,
      zoom: clampMapZoom(mapScreenState.zoom),
      bearing: mapScreenState.bearing,
      pitch: mapScreenState.pitch,
    });
    mapSyncLock = false;
    existing.resize();
    requestAnimationFrame(() => existing.resize());
    return existing;
  }

  const map = initMapLibreForHost(hostId);
  if (!map) return null;

  const resize = () => {
    if (map._removed) return;
    map.resize();
  };

  resize();
  requestAnimationFrame(resize);
  setTimeout(resize, 50);
  setTimeout(resize, 200);
  setTimeout(resize, 500);
  return map;
}

function resizeAllMapLibre() {
  Object.values(maps).forEach(map => {
    if (!map._removed) map.resize();
  });
}

function initSharedMapScreen() {
  initSharedMapDisplayMode();
}

window.addEventListener('resize', () => {
  resizeAllMapLibre();
  if (typeof refreshAllShowCenterMarkers === 'function') {
    refreshAllShowCenterMarkers();
  }
  refreshPathDroneDotSizes();
});

function ensureMapLibre2D() {
  return ensureMapLibreForHost('map-container');
}

function getMapLibreForHost(hostId) {
  const map = maps[hostId];
  return map && !map._removed ? map : null;
}

function resizeMapLibre2D() {
  resizeAllMapLibre();
}

function refreshVisibleMapLibre() {
  MAP_VIEW_IDS.forEach(viewId => {
    const hostId = viewId === 'map-2d'
      ? 'map-container'
      : viewId === 'paths-mapping'
        ? 'paths-map-container'
        : 'geofence-map-container';
    const view = document.getElementById('view-' + viewId);
    if (view && view.classList.contains('active')) {
      ensureMapLibreForHost(hostId);
      refreshSharedMapScreen();
    }
  });
}
