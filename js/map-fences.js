const MAP_FENCE_HOSTS = ['map-container', 'paths-map-container', 'geofence-map-container'];

const ANIMATION_FENCE_PADDING_METERS = 2;

const fenceState = {
  animationLoaded: false,
  polygonGenerated: false,
  geofenceStyles: {
    yellow: { top: '10%', left: '15%', width: '70%', height: '80%', borderRadius: '12px' },
    red: { top: '5%', left: '10%', width: '80%', height: '90%', borderRadius: '16px' },
  },
};

function getAnimationFenceLayout(host) {
  if (typeof getShowCenterScreenLayout !== 'function') return null;
  const layout = getShowCenterScreenLayout(host);
  if (!layout) return null;

  const paddingPx = ANIMATION_FENCE_PADDING_METERS / layout.mpp;

  return {
    left: layout.left,
    top: layout.top,
    width: layout.gridW + paddingPx * 2,
    height: layout.gridH + paddingPx * 2,
    angle: layout.angle,
    borderRadius: '8px',
  };
}

function applyFenceStyle(el, style) {
  el.style.top = style.top;
  el.style.left = style.left;
  el.style.width = style.width;
  el.style.height = style.height;
  el.style.borderRadius = style.borderRadius;
  el.style.transform = '';
}

function applyAnimationWhiteFence(el, host) {
  const layout = getAnimationFenceLayout(host);
  if (!layout) return;

  el.style.left = `${layout.left}px`;
  el.style.top = `${layout.top}px`;
  el.style.width = `${layout.width}px`;
  el.style.height = `${layout.height}px`;
  el.style.borderRadius = layout.borderRadius;
  el.style.transform = `translate(-50%, -50%) rotate(${layout.angle}deg)`;
}

function ensureSharedFences(hostId) {
  const host = document.getElementById(hostId);
  if (!host || host.querySelector('.map-fence-layer')) return;

  const layer = document.createElement('div');
  layer.className = 'map-fence-layer';
  layer.innerHTML = `
    <div class="map-fence white map-shared-fence" data-fence="white"></div>
    <div class="map-fence yellow map-shared-fence" data-fence="yellow"></div>
    <div class="map-fence red map-shared-fence" data-fence="red"></div>
  `;
  const bottomBar = host.querySelector('.map-bottom-bar');
  if (bottomBar) {
    host.insertBefore(layer, bottomBar);
  } else {
    host.appendChild(layer);
  }
}

function initSharedMapFences() {
  MAP_FENCE_HOSTS.forEach(ensureSharedFences);
  applySharedFences();
}

function applySharedFences() {
  MAP_FENCE_HOSTS.forEach(hostId => {
    const host = document.getElementById(hostId);
    if (!host) return;

    host.querySelectorAll('.map-shared-fence').forEach(el => {
      const type = el.dataset.fence;

      if (type === 'white') {
        if (!fenceState.animationLoaded) {
          el.style.display = 'none';
          return;
        }
        applyAnimationWhiteFence(el, host);
        el.style.display = 'block';
        return;
      }

      const style = fenceState.geofenceStyles[type];
      if (!style) return;
      applyFenceStyle(el, style);
      el.style.display = fenceState.polygonGenerated ? 'block' : 'none';
    });
  });
}

function setAnimationFenceLoaded(loaded) {
  fenceState.animationLoaded = !!loaded;
  applySharedFences();
}

function setGeofencePolygonGenerated(generated) {
  fenceState.polygonGenerated = !!generated;
  applySharedFences();
}

function syncGeofencePolygonFromState(appState) {
  if (appState && appState.geofencePolygonGenerated) {
    setGeofencePolygonGenerated(true);
  }
}

function syncAnimationFenceFromState(appState) {
  if (appState && appState.animationLoaded) {
    setAnimationFenceLoaded(true);
  }
}

function refreshAnimationWhiteFence() {
  if (!fenceState.animationLoaded) return;
  applySharedFences();
}
