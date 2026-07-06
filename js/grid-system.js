const MAP_GRID_HOSTS = ['paths-map-container', 'map-container', 'geofence-map-container'];
const PATHS_GRID_HOST = 'paths-map-container';
const PATH_DRONE_CELL_METERS = 1.5;
const PATH_DRONE_CELL_GAP_RATIO = 0.32;
const PATH_DRONE_EARTH_CIRCUMFERENCE_M = 40075016.686;
const PATH_DRONE_DOT_BORDER_WIDTH = 1;

const gridState = {
  grids: [],
  nextId: 1,
  drag: null,
  dronePositions: null,
};

function calcGridPaths(xSize, ySize) {
  const x = Math.max(1, parseInt(xSize, 10) || 1);
  const y = Math.max(1, parseInt(ySize, 10) || 1);
  return x * y;
}

function getGridPathOffset(index) {
  let offset = 0;
  for (let i = 0; i < index; i++) {
    offset += gridState.grids[i].paths;
  }
  return offset;
}

function cornersToPct(corners, width, height) {
  const w = width || 1;
  const h = height || 1;
  return {
    tl: { xPct: (corners.tl.x / w) * 100, yPct: (corners.tl.y / h) * 100 },
    tr: { xPct: (corners.tr.x / w) * 100, yPct: (corners.tr.y / h) * 100 },
    bl: { xPct: (corners.bl.x / w) * 100, yPct: (corners.bl.y / h) * 100 },
    br: { xPct: (corners.br.x / w) * 100, yPct: (corners.br.y / h) * 100 },
  };
}

function cornersFromPct(cornersPct, width, height) {
  const w = width || 1;
  const h = height || 1;
  return {
    tl: { x: (cornersPct.tl.xPct / 100) * w, y: (cornersPct.tl.yPct / 100) * h },
    tr: { x: (cornersPct.tr.xPct / 100) * w, y: (cornersPct.tr.yPct / 100) * h },
    bl: { x: (cornersPct.bl.xPct / 100) * w, y: (cornersPct.bl.yPct / 100) * h },
    br: { x: (cornersPct.br.xPct / 100) * w, y: (cornersPct.br.yPct / 100) * h },
  };
}

function getGridCornersForContainer(grid, containerEl) {
  if (!grid.cornersPct) return grid.corners;
  const rect = containerEl.getBoundingClientRect();
  return cornersFromPct(grid.cornersPct, rect.width || 600, rect.height || 400);
}

function syncGridCornersPct(grid, containerEl) {
  const rect = containerEl.getBoundingClientRect();
  grid.cornersPct = cornersToPct(grid.corners, rect.width || 600, rect.height || 400);
}

function createGrid(xSize, ySize, containerEl) {
  const rect = containerEl.getBoundingClientRect();
  const w = rect.width || 600;
  const h = rect.height || 400;
  const gridW = Math.min(w * 0.45, xSize * 28);
  const gridH = Math.min(h * 0.55, ySize * 28);
  const cx = w / 2;
  const cy = h / 2;
  const offsetX = (gridState.grids.length % 3) * 40 - 40;
  const offsetY = Math.floor(gridState.grids.length / 3) * 30;

  const corners = {
    tl: { x: cx - gridW / 2 + offsetX, y: cy - gridH / 2 + offsetY },
    tr: { x: cx + gridW / 2 + offsetX, y: cy - gridH / 2 + offsetY },
    bl: { x: cx - gridW / 2 + offsetX, y: cy + gridH / 2 + offsetY },
    br: { x: cx + gridW / 2 + offsetX, y: cy + gridH / 2 + offsetY },
  };

  const grid = {
    id: gridState.nextId++,
    xSize,
    ySize,
    paths: calcGridPaths(xSize, ySize),
    corners,
    cornersPct: cornersToPct(corners, w, h),
  };
  gridState.grids.push(grid);
  reassignAllGridPathRanges();
  return grid;
}

function deleteGrid(id) {
  gridState.grids = gridState.grids.filter(g => g.id !== id);
  reassignAllGridPathRanges();
}

function reassignAllGridPathRanges() {
  gridState.grids.forEach((grid, index) => {
    const offset = getGridPathOffset(index);
    grid.pathStart = offset + 1;
    grid.pathEnd = offset + grid.paths;
  });
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function bilinear(corners, u, v) {
  const top = { x: lerp(corners.tl.x, corners.tr.x, u), y: lerp(corners.tl.y, corners.tr.y, u) };
  const bottom = { x: lerp(corners.bl.x, corners.br.x, u), y: lerp(corners.bl.y, corners.br.y, u) };
  return { x: lerp(top.x, bottom.x, v), y: lerp(top.y, bottom.y, v) };
}

function dot2(a, b) {
  return a.x * b.x + a.y * b.y;
}

function computeLabelMapping(grid) {
  const xs = grid.xSize;
  const ys = grid.ySize;
  const { tl, tr, bl, br } = grid.corners;

  const rightMid = { x: (tr.x + br.x) / 2, y: (tr.y + br.y) / 2 };
  const leftMid = { x: (tl.x + bl.x) / 2, y: (tl.y + bl.y) / 2 };
  const topMid = { x: (tl.x + tr.x) / 2, y: (tl.y + tr.y) / 2 };
  const bottomMid = { x: (bl.x + br.x) / 2, y: (bl.y + br.y) / 2 };

  const rightVec = { x: rightMid.x - leftMid.x, y: rightMid.y - leftMid.y };
  const downVec = { x: bottomMid.x - topMid.x, y: bottomMid.y - topMid.y };

  const colScores = [];
  for (let col = 0; col < xs; col++) {
    let sum = 0;
    for (let row = 0; row < ys; row++) {
      const center = bilinear(grid.corners, (col + 0.5) / xs, (row + 0.5) / ys);
      sum += dot2(center, rightVec);
    }
    colScores.push({ col, score: sum / ys });
  }

  const rowScores = [];
  for (let row = 0; row < ys; row++) {
    let sum = 0;
    for (let col = 0; col < xs; col++) {
      const center = bilinear(grid.corners, (col + 0.5) / xs, (row + 0.5) / ys);
      sum += dot2(center, downVec);
    }
    rowScores.push({ row, score: sum / xs });
  }

  const colFromRight = new Array(xs);
  [...colScores]
    .sort((a, b) => b.score - a.score)
    .forEach((item, visualCol) => {
      colFromRight[item.col] = visualCol;
    });

  const rowFromTop = new Array(ys);
  [...rowScores]
    .sort((a, b) => a.score - b.score)
    .forEach((item, visualRow) => {
      rowFromTop[item.row] = visualRow;
    });

  return { colFromRight, rowFromTop };
}

function getCellIndex(grid, col, row, mapping) {
  const localIndex = mapping.colFromRight[col] * grid.ySize + mapping.rowFromTop[row] + 1;
  return (grid.pathStart ?? 1) + localIndex - 1;
}

function renderGridOverlay(containerEl, options = {}) {
  const interactive = options.interactive === true;
  if (!containerEl) return;
  containerEl.querySelectorAll('.interactive-grid').forEach(el => el.remove());

  gridState.grids.forEach(grid => {
    const corners = getGridCornersForContainer(grid, containerEl);
    const labelMapping = computeLabelMapping({ ...grid, corners });
    const wrapper = document.createElement('div');
    wrapper.className = 'interactive-grid';
    if (!interactive) wrapper.classList.add('interactive-grid--readonly');
    wrapper.dataset.gridId = grid.id;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('grid-lines');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    wrapper.appendChild(svg);

    const cellsLayer = document.createElement('div');
    cellsLayer.className = 'grid-cells-layer';
    wrapper.appendChild(cellsLayer);

    const xs = grid.xSize;
    const ys = grid.ySize;

    for (let row = 0; row < ys; row++) {
      for (let col = 0; col < xs; col++) {
        const u = (col + 0.5) / xs;
        const v = (row + 0.5) / ys;
        const center = bilinear(corners, u, v);

        const cell = document.createElement('div');
        cell.className = 'grid-cell-interactive';
        cell.textContent = getCellIndex(grid, col, row, labelMapping);
        cell.style.left = `${center.x}px`;
        cell.style.top = `${center.y}px`;
        cellsLayer.appendChild(cell);
      }
    }

    drawGridLines(svg, { ...grid, corners });
    if (interactive) {
      drawGridDragSurface(svg, { ...grid, corners });
    }

    if (interactive) {
      ['tl', 'tr', 'bl', 'br'].forEach(corner => {
        const handle = document.createElement('div');
        handle.className = `grid-handle grid-handle-${corner}`;
        handle.dataset.corner = corner;
        handle.dataset.gridId = grid.id;
        handle.style.left = `${corners[corner].x}px`;
        handle.style.top = `${corners[corner].y}px`;
        wrapper.appendChild(handle);
      });
    }

    containerEl.appendChild(wrapper);
  });
}

function renderGridOverlayAll() {
  MAP_GRID_HOSTS.forEach(hostId => {
    const container = document.getElementById(hostId);
    if (!container) return;
    renderGridOverlay(container, { interactive: hostId === PATHS_GRID_HOST });
  });
}

function drawGridLines(svg, grid) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const xs = grid.xSize;
  const ys = grid.ySize;

  for (let i = 0; i <= xs; i++) {
    const u = xs > 0 ? i / xs : 0;
    const p0 = bilinear(grid.corners, u, 0);
    const p1 = bilinear(grid.corners, u, 1);
    addSvgLine(svg, p0, p1);
  }
  for (let j = 0; j <= ys; j++) {
    const v = ys > 0 ? j / ys : 0;
    const p0 = bilinear(grid.corners, 0, v);
    const p1 = bilinear(grid.corners, 1, v);
    addSvgLine(svg, p0, p1);
  }
}

function drawGridDragSurface(svg, grid) {
  const { tl, tr, bl, br } = grid.corners;
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
  poly.setAttribute(
    'points',
    `${tl.x},${tl.y} ${tr.x},${tr.y} ${br.x},${br.y} ${bl.x},${bl.y}`
  );
  poly.setAttribute('fill', 'rgba(200,255,0,0.04)');
  poly.setAttribute('stroke', 'none');
  poly.classList.add('grid-drag-surface');
  poly.dataset.gridId = String(grid.id);
  svg.insertBefore(poly, svg.firstChild);
}

function addSvgLine(svg, p0, p1) {
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  line.setAttribute('x1', p0.x);
  line.setAttribute('y1', p0.y);
  line.setAttribute('x2', p1.x);
  line.setAttribute('y2', p1.y);
  line.setAttribute('stroke', 'rgba(200,255,0,0.85)');
  line.setAttribute('stroke-width', '1.5');
  line.setAttribute('pointer-events', 'none');
  svg.appendChild(line);
}

function getContainerPoint(container, clientX, clientY) {
  const rect = container.getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function cloneCorners(corners) {
  return {
    tl: { ...corners.tl },
    tr: { ...corners.tr },
    bl: { ...corners.bl },
    br: { ...corners.br },
  };
}

function initGridInteraction(containerEl) {
  if (!containerEl || containerEl._gridBound) return;
  containerEl._gridBound = true;

  const onMove = (clientX, clientY) => {
    if (!gridState.drag) return;
    const grid = gridState.grids.find(g => g.id === gridState.drag.gridId);
    if (!grid) return;
    const pt = getContainerPoint(containerEl, clientX, clientY);

    if (gridState.drag.type === 'corner') {
      grid.corners[gridState.drag.corner] = { x: pt.x, y: pt.y };
    } else if (gridState.drag.type === 'move') {
      const dx = pt.x - gridState.drag.startPt.x;
      const dy = pt.y - gridState.drag.startPt.y;
      const start = gridState.drag.startCorners;
      ['tl', 'tr', 'bl', 'br'].forEach(key => {
        grid.corners[key] = {
          x: start[key].x + dx,
          y: start[key].y + dy,
        };
      });
    }

    syncGridCornersPct(grid, containerEl);
    renderGridOverlayAll();
  };

  const startCornerDrag = (gridId, corner) => {
    gridState.drag = { type: 'corner', gridId, corner };
  };

  const startMoveDrag = (gridId, clientX, clientY) => {
    const grid = gridState.grids.find(g => g.id === gridId);
    if (!grid) return;
    gridState.drag = {
      type: 'move',
      gridId,
      startPt: getContainerPoint(containerEl, clientX, clientY),
      startCorners: cloneCorners(grid.corners),
    };
  };

  containerEl.addEventListener('mousedown', e => {
    const handle = e.target.closest('.grid-handle');
    if (handle) {
      e.preventDefault();
      startCornerDrag(parseInt(handle.dataset.gridId, 10), handle.dataset.corner);
      return;
    }

    const surface = e.target.closest('.grid-drag-surface');
    if (surface) {
      e.preventDefault();
      startMoveDrag(parseInt(surface.dataset.gridId, 10), e.clientX, e.clientY);
    }
  });

  document.addEventListener('mousemove', e => {
    if (!gridState.drag) return;
    onMove(e.clientX, e.clientY);
  });

  document.addEventListener('mouseup', () => {
    gridState.drag = null;
  });

  containerEl.addEventListener('touchstart', e => {
    const handle = e.target.closest('.grid-handle');
    if (handle) {
      e.preventDefault();
      startCornerDrag(parseInt(handle.dataset.gridId, 10), handle.dataset.corner);
      return;
    }

    const surface = e.target.closest('.grid-drag-surface');
    if (surface && e.touches.length) {
      e.preventDefault();
      startMoveDrag(parseInt(surface.dataset.gridId, 10), e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: false });

  document.addEventListener('touchmove', e => {
    if (!gridState.drag || !e.touches.length) return;
    onMove(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  document.addEventListener('touchend', () => {
    gridState.drag = null;
  });
}

function refreshAllGridNumbering() {
  reassignAllGridPathRanges();
  refreshGridListLabels();
  renderGridOverlayAll();
  updatePathsCounts();
}

function addGridFromInputs() {
  const inputRow = document.querySelector('#grid-rows .grid-row-input');
  if (!inputRow) return;
  const xSize = Math.max(1, parseInt(inputRow.querySelector('.grid-x').value, 10) || 1);
  const ySize = Math.max(1, parseInt(inputRow.querySelector('.grid-y').value, 10) || 1);
  const container = document.getElementById(PATHS_GRID_HOST);
  if (!container) return;

  syncGridInputPaths();
  const grid = createGrid(xSize, ySize, container);
  appendGridListRow(grid);
  refreshAllGridNumbering();
}

function getGridPathRange(index) {
  const start = getGridPathOffset(index) + 1;
  const end = start + gridState.grids[index].paths - 1;
  return { start, end };
}

function getTotalPaths() {
  return getGridPathOffset(gridState.grids.length);
}

function syncGridInputPaths() {
  const inputRow = document.querySelector('#grid-rows .grid-row-input');
  if (!inputRow) return;
  const x = inputRow.querySelector('.grid-x').value;
  const y = inputRow.querySelector('.grid-y').value;
  inputRow.querySelector('.grid-paths').value = calcGridPaths(x, y);
}

function updatePathsCounts() {
  const currentEl = document.getElementById('paths-current-count');
  const requiredEl = document.getElementById('paths-required-count');
  if (currentEl) currentEl.textContent = getTotalPaths();
  if (requiredEl) requiredEl.textContent = DRONE_COUNT;
}

function appendGridListRow(grid) {
  const container = document.getElementById('grid-rows');
  const index = gridState.grids.findIndex(g => g.id === grid.id);
  const { start, end } = getGridPathRange(index);
  const block = document.createElement('div');
  block.className = 'grid-item-block';
  block.dataset.gridId = grid.id;
  block.innerHTML = `
    <div class="grid-item-label">GRID #${index + 1} (${start} ~ ${end})</div>
    <div class="grid-row grid-row-item">
      <input type="number" value="${grid.xSize}" class="grid-x" readonly>
      <input type="number" value="${grid.ySize}" class="grid-y" readonly>
      <input type="number" value="${grid.paths}" class="grid-paths" readonly>
      <button type="button" class="grid-btn del" title="Delete grid">🗑</button>
    </div>
  `;
  block.querySelector('.grid-btn.del').addEventListener('click', () => {
    deleteGrid(grid.id);
    block.remove();
    refreshAllGridNumbering();
  });
  container.appendChild(block);
}

function refreshGridListLabels() {
  document.querySelectorAll('#grid-rows .grid-item-block').forEach(block => {
    const gridId = parseInt(block.dataset.gridId, 10);
    const gridIndex = gridState.grids.findIndex(g => g.id === gridId);
    if (gridIndex < 0) return;
    const { start, end } = getGridPathRange(gridIndex);
    block.querySelector('.grid-item-label').textContent = `GRID #${gridIndex + 1} (${start} ~ ${end})`;
  });
}

function pathDroneMetersPerPixel(lat, zoom) {
  return (PATH_DRONE_EARTH_CIRCUMFERENCE_M * Math.cos(lat * Math.PI / 180)) / (256 * Math.pow(2, zoom));
}

function getPathDroneDotMetrics(containerEl) {
  const map = typeof getMapLibreForHost === 'function' ? getMapLibreForHost(containerEl.id) : null;
  if (!map || map._removed) {
    return { cellPx: 15, borderWidth: PATH_DRONE_DOT_BORDER_WIDTH };
  }

  const mpp = pathDroneMetersPerPixel(map.getCenter().lat, map.getZoom());
  const pitchPx = PATH_DRONE_CELL_METERS / mpp;
  const gapPx = pitchPx * PATH_DRONE_CELL_GAP_RATIO;
  const cellPx = pitchPx - gapPx;

  return { cellPx, borderWidth: PATH_DRONE_DOT_BORDER_WIDTH };
}

function applyPathDroneDotStyles(dot, metrics) {
  const size = metrics.cellPx;
  dot.style.width = `${size}px`;
  dot.style.height = `${size}px`;
  dot.style.borderWidth = `${metrics.borderWidth}px`;
}

function updatePathDroneDotSizes(containerEl) {
  if (!containerEl) return;
  const metrics = getPathDroneDotMetrics(containerEl);
  containerEl.querySelectorAll('.map-drone-dot').forEach(dot => {
    applyPathDroneDotStyles(dot, metrics);
  });
}

function initPathsMapDrones(containerEl) {
  if (!containerEl) return;
  const rect = containerEl.getBoundingClientRect();
  const w = rect.width || 600;
  const h = rect.height || 400;
  const cols = 10;
  const rows = 10;
  const marginX = w * 0.18;
  const marginY = h * 0.14;
  const areaW = w - marginX * 2;
  const areaH = h - marginY * 2;
  const formationSize = Math.min(areaW, areaH);
  const offsetX = marginX + (areaW - formationSize) / 2;
  const offsetY = marginY + (areaH - formationSize) / 2;
  const cell = formationSize / cols;

  gridState.dronePositions = [];
  for (let i = 0; i < DRONE_COUNT; i++) {
    const col = i % cols;
    const rowFromBottom = Math.floor(i / cols);
    const rowFromTop = rows - 1 - rowFromBottom;
    gridState.dronePositions.push({
      id: BASE_ID + i,
      x: offsetX + (col + 0.5) * cell,
      y: offsetY + (rowFromTop + 0.5) * cell,
    });
  }
  renderMapDrones(containerEl);
}

function renderMapDrones(containerEl) {
  if (!containerEl) return;
  containerEl.querySelectorAll('.map-drones-layer').forEach(el => el.remove());
  if (!gridState.dronePositions) return;

  const layer = document.createElement('div');
  layer.className = 'map-drones-layer';
  gridState.dronePositions.forEach(drone => {
    const marker = document.createElement('div');
    marker.className = 'map-drone-marker';
    marker.style.left = `${drone.x}px`;
    marker.style.top = `${drone.y}px`;
    marker.innerHTML = `
      <span class="map-drone-id">${drone.id}</span>
      <span class="map-drone-dot" aria-hidden="true"></span>
    `;
    layer.appendChild(marker);
  });
  containerEl.appendChild(layer);
  updatePathDroneDotSizes(containerEl);
}

function initPathsMapGrid() {
  const container = document.getElementById('paths-map-container');
  if (!container) return;
  initGridInteraction(container);
}
