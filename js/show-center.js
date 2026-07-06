const SHOW_CENTER_MAP_IDS = ['map-container', 'paths-map-container', 'geofence-map-container'];
const ANIMATION_GRID_COLS = 10;
const ANIMATION_GRID_ROWS = 10;
const ANIMATION_CELL_METERS = 1.5;
const ANIMATION_CELL_GAP_RATIO = 0.32;
const EARTH_CIRCUMFERENCE_M = 40075016.686;

const showCenterState = {
  visible: false,
  lng: null,
  lat: null,
  angle: 89.8,
  animationLoaded: false,
  pendingContainerId: null,
  pendingX: 0,
  pendingY: 0,
  drag: null,
};

function getMapForHost(hostId) {
  if (typeof getMapLibreForHost === 'function') {
    return getMapLibreForHost(hostId);
  }
  return null;
}

function metersPerPixel(lat, zoom) {
  return (EARTH_CIRCUMFERENCE_M * Math.cos(lat * Math.PI / 180)) / (256 * Math.pow(2, zoom));
}

function getAnimationGridPixelMetrics(map, lat) {
  const mpp = metersPerPixel(lat, map.getZoom());
  const pitchPx = ANIMATION_CELL_METERS / mpp;
  const gapPx = pitchPx * ANIMATION_CELL_GAP_RATIO;
  const cellPx = pitchPx - gapPx;
  const gridW = ANIMATION_GRID_COLS * pitchPx - gapPx;
  const gridH = ANIMATION_GRID_ROWS * pitchPx - gapPx;
  return { mpp, pitchPx, cellPx, gapPx, gridW, gridH };
}

function clientToMapPoint(container, clientX, clientY) {
  const mapEl = container.querySelector('.maplibre-map');
  if (!mapEl) return null;
  const rect = mapEl.getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function getShowCenterAnchorLngLat(map) {
  if (showCenterState.visible && showCenterState.lng != null && showCenterState.lat != null) {
    return { lng: showCenterState.lng, lat: showCenterState.lat };
  }
  const center = map.getCenter();
  return { lng: center.lng, lat: center.lat };
}

function getShowCenterScreenLayout(container) {
  const map = getMapForHost(container.id);
  if (!map || map._removed) return null;

  const anchor = getShowCenterAnchorLngLat(map);
  const point = map.project([anchor.lng, anchor.lat]);
  const metrics = getAnimationGridPixelMetrics(map, anchor.lat);

  return {
    left: point.x,
    top: point.y,
    angle: showCenterState.angle,
    ...metrics,
  };
}

function getShowCenterContainer(containerId) {
  return document.getElementById(containerId);
}

function buildAnimationGridCells(parent) {
  const total = ANIMATION_GRID_COLS * ANIMATION_GRID_ROWS;
  for (let i = 0; i < total; i++) {
    const cell = document.createElement('div');
    cell.className = 'animation-grid-cell';
    cell.textContent = String(i + 1);
    parent.appendChild(cell);
  }
}

function updateAnimationGridLayout(assembly, metrics) {
  const rotateEl = assembly.querySelector('.show-center-rotate');
  const grid = assembly.querySelector('.animation-grid-inner');
  const core = assembly.querySelector('.show-center-core');
  if (!rotateEl || !grid || !metrics) return;

  rotateEl.style.width = `${metrics.gridW}px`;
  rotateEl.style.height = `${metrics.gridH}px`;
  grid.style.width = `${metrics.gridW}px`;
  grid.style.height = `${metrics.gridH}px`;

  const cells = grid.querySelectorAll('.animation-grid-cell');
  cells.forEach((cell, i) => {
    const col = i % ANIMATION_GRID_COLS;
    const row = Math.floor(i / ANIMATION_GRID_COLS);
    const pitchPx = metrics.pitchPx;
    const inset = metrics.gapPx / 2;
    cell.style.width = `${metrics.cellPx}px`;
    cell.style.height = `${metrics.cellPx}px`;
    cell.style.left = `${col * pitchPx + inset}px`;
    cell.style.top = `${row * pitchPx + inset}px`;
    cell.style.fontSize = `${Math.max(5, metrics.cellPx * 0.38)}px`;
  });

  if (core) {
    const coreSize = Math.max(metrics.gridW, metrics.gridH) * 1.08;
    core.style.width = `${coreSize}px`;
    core.style.height = `${coreSize}px`;
  }
}

function buildShowCenterAssemblyEl() {
  const assembly = document.createElement('div');
  assembly.className = 'show-center-assembly';
  assembly.setAttribute('aria-hidden', 'true');

  const rotate = document.createElement('div');
  rotate.className = 'show-center-rotate';

  const grid = document.createElement('div');
  grid.className = 'animation-grid-inner';
  buildAnimationGridCells(grid);

  const core = document.createElement('div');
  core.className = 'show-center-core';
  core.innerHTML = `
    <div class="show-center-ring" aria-hidden="true"></div>
    <div class="show-center-crosshair" aria-hidden="true">
      <span class="show-center-arm show-center-arm--v show-center-arm--top"></span>
      <span class="show-center-arm show-center-arm--v show-center-arm--bottom show-center-arm--front"></span>
      <span class="show-center-arm show-center-arm--h show-center-arm--left"></span>
      <span class="show-center-arm show-center-arm--h show-center-arm--right"></span>
    </div>
    <div class="show-center-drag-hit" title="Drag to move show center"></div>
  `;

  rotate.appendChild(grid);
  rotate.appendChild(core);
  assembly.appendChild(rotate);
  return assembly;
}

function ensureShowCenterAssembly(container) {
  if (!container) return null;
  let assembly = container.querySelector('.show-center-assembly');
  if (!assembly) {
    assembly = buildShowCenterAssemblyEl();
    container.appendChild(assembly);
    bindShowCenterDrag(assembly, container);
  }
  return assembly;
}

function applyShowCenterToContainer(container) {
  if (!container) return;
  const assembly = ensureShowCenterAssembly(container);
  if (!assembly) return;

  const showAssembly = showCenterState.visible && showCenterState.animationLoaded;
  assembly.classList.toggle('visible', showAssembly);
  assembly.classList.toggle('is-dragging', !!showCenterState.drag);

  if (!showAssembly) return;

  const layout = getShowCenterScreenLayout(container);
  if (!layout) return;

  assembly.style.left = `${layout.left}px`;
  assembly.style.top = `${layout.top}px`;

  const rotateEl = assembly.querySelector('.show-center-rotate');
  if (rotateEl) {
    rotateEl.style.transform = `rotate(${layout.angle}deg)`;
  }

  updateAnimationGridLayout(assembly, layout);
  container.appendChild(assembly);
}

function refreshAllShowCenterMarkers() {
  SHOW_CENTER_MAP_IDS.forEach(id => {
    applyShowCenterToContainer(getShowCenterContainer(id));
  });
  if (typeof refreshAnimationWhiteFence === 'function') {
    refreshAnimationWhiteFence();
  }
}

function setShowCenterAngle(angle) {
  showCenterState.angle = angle;
  refreshAllShowCenterMarkers();
}

function placeShowCenterAt(container, clientX, clientY) {
  const map = getMapForHost(container.id);
  if (!map) return;
  const pt = clientToMapPoint(container, clientX, clientY);
  if (!pt) return;
  const lngLat = map.unproject([pt.x, pt.y]);
  showCenterState.lng = lngLat.lng;
  showCenterState.lat = lngLat.lat;
  showCenterState.visible = true;
  refreshAllShowCenterMarkers();
}

function hideShowCenterContextMenu() {
  const menu = document.getElementById('show-center-context-menu');
  if (!menu) return;
  menu.classList.remove('visible');
  menu.hidden = true;
  showCenterState.pendingContainerId = null;
}

function showShowCenterContextMenu(containerId, clientX, clientY) {
  const menu = document.getElementById('show-center-context-menu');
  if (!menu || !getShowCenterContainer(containerId)) return;
  showCenterState.pendingContainerId = containerId;
  showCenterState.pendingX = clientX;
  showCenterState.pendingY = clientY;

  menu.hidden = false;
  menu.style.left = `${Math.min(clientX, window.innerWidth - 220)}px`;
  menu.style.top = `${Math.min(clientY, window.innerHeight - 56)}px`;
  menu.classList.add('visible');
}

function bindShowCenterDrag(assembly, container) {
  if (assembly._dragBound) return;
  assembly._dragBound = true;

  const core = assembly.querySelector('.show-center-core');
  if (!core) return;

  const startDrag = (clientX, clientY) => {
    if (!showCenterState.visible) return;
    const dragContainer = getShowCenterContainer(container.id);
    const map = getMapForHost(container.id);
    if (!dragContainer || !map) return;
    const pt = clientToMapPoint(dragContainer, clientX, clientY);
    if (!pt) return;
    const anchor = map.project([showCenterState.lng, showCenterState.lat]);
    showCenterState.drag = {
      containerId: container.id,
      offsetX: pt.x - anchor.x,
      offsetY: pt.y - anchor.y,
    };
    assembly.classList.add('is-dragging');
  };

  const onMove = (clientX, clientY) => {
    if (!showCenterState.drag) return;
    const dragContainer = getShowCenterContainer(showCenterState.drag.containerId);
    const map = getMapForHost(showCenterState.drag.containerId);
    if (!dragContainer || !map) return;
    const pt = clientToMapPoint(dragContainer, clientX, clientY);
    if (!pt) return;
    const lngLat = map.unproject([
      pt.x - showCenterState.drag.offsetX,
      pt.y - showCenterState.drag.offsetY,
    ]);
    showCenterState.lng = lngLat.lng;
    showCenterState.lat = lngLat.lat;
    refreshAllShowCenterMarkers();
  };

  const endDrag = () => {
    if (!showCenterState.drag) return;
    showCenterState.drag = null;
    assembly.classList.remove('is-dragging');
  };

  core.addEventListener('mousedown', e => {
    if (!showCenterState.visible || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    startDrag(e.clientX, e.clientY);
  });

  document.addEventListener('mousemove', e => {
    if (!showCenterState.drag) return;
    e.preventDefault();
    onMove(e.clientX, e.clientY);
  });

  document.addEventListener('mouseup', endDrag);

  core.addEventListener('touchstart', e => {
    if (!showCenterState.visible || !e.touches.length) return;
    e.preventDefault();
    e.stopPropagation();
    startDrag(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });

  document.addEventListener('touchmove', e => {
    if (!showCenterState.drag || !e.touches.length) return;
    onMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  document.addEventListener('touchend', endDrag);
}

function hideLegacyMapGrids() {
  ['map-grid', 'geofence-grid'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
}

function onAnimationDataLoaded() {
  showCenterState.animationLoaded = true;
  hideLegacyMapGrids();
  refreshAllShowCenterMarkers();
  if (typeof setAnimationFenceLoaded === 'function') {
    setAnimationFenceLoaded(true);
  }
}

function initShowCenterMaps(isAnimationLoaded) {
  const menuBtn = document.getElementById('show-center-menu-btn');
  if (menuBtn && !menuBtn._bound) {
    menuBtn._bound = true;
    menuBtn.addEventListener('click', e => {
      e.stopPropagation();
      const containerId = showCenterState.pendingContainerId;
      const x = showCenterState.pendingX;
      const y = showCenterState.pendingY;
      hideShowCenterContextMenu();
      if (!containerId) return;
      const container = getShowCenterContainer(containerId);
      if (!container) return;
      placeShowCenterAt(container, x, y);
      if (typeof showToast === 'function') {
        showToast('Show Center', 'Show center placed.');
      }
    });
  }

  SHOW_CENTER_MAP_IDS.forEach(containerId => {
    const container = getShowCenterContainer(containerId);
    if (!container || container._showCenterBound) return;
    container._showCenterBound = true;

    container.addEventListener('contextmenu', e => {
      if (!isAnimationLoaded()) return;
      if (e.target.closest('.show-center-assembly')) return;
      e.preventDefault();
      showShowCenterContextMenu(containerId, e.clientX, e.clientY);
    });

    container.addEventListener('click', e => {
      if (e.target.closest('#show-center-context-menu')) return;
      hideShowCenterContextMenu();
    });
  });

  document.addEventListener('click', e => {
    if (e.target.closest('#show-center-context-menu')) return;
    hideShowCenterContextMenu();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') hideShowCenterContextMenu();
  });

  window.addEventListener('resize', () => {
    if (showCenterState.visible) {
      refreshAllShowCenterMarkers();
    }
  });

  const angleSlider = document.getElementById('slider-angle');
  if (angleSlider) {
    showCenterState.angle = parseFloat(angleSlider.value) || 89.8;
  }

  if (isAnimationLoaded()) {
    onAnimationDataLoaded();
  }
}
