const state = {
  drones: generateDrones(DRONE_COUNT),
  currentView: 'drones-list',
  flowVisible: false,
  currentFlow: null,
  authorized: false,
  animationLoaded: false,
  uploadProgress: 0,
  surveyRunning: false,
  armed: false,
  filterBad: false,
  showStartTime: '14:59:00',
  takeoffAlt: 10,
  tableSort: { column: null, direction: 'asc' },
  lastCheckboxIndex: null,
  ledActiveColor: null,
  expandedDroneId: null,
  geofencePolygonGenerated: false,
  demoStarted: false,
  monitoringHintDismissed: false,
};

window._droneStateRef = state.drones;

function getSelectedCount() {
  return state.drones.filter(d => d.selected).length;
}

function updateStats() {
  const sel = getSelectedCount();
  const err = state.drones.filter(d => !isDroneReady(d)).length;
  const total = state.demoStarted ? DRONE_COUNT : 0;
  const connected = state.demoStarted ? getConnectedDrones(state.drones).length : 0;

  document.getElementById('stat-selected').textContent = sel;
  document.getElementById('stat-total').textContent = total;
  document.getElementById('stat-connected').textContent = connected;
  document.getElementById('stat-total2').textContent = total;
  document.getElementById('stat-error').textContent = state.demoStarted ? err : 0;
  document.getElementById('stat-total3').textContent = total;
  const ledCount = document.getElementById('led-selected-count');
  if (ledCount) ledCount.textContent = `${sel}/${DRONE_COUNT}`;
  refreshMonitoringPanels(state.drones, state.demoStarted, state.monitoringHintDismissed);
}

function showToast(title, sub) {
  const toast = document.getElementById('toast');
  document.getElementById('toast-title').textContent = title;
  document.getElementById('toast-sub').textContent = sub || '';
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), 3000);
}

function updateClock() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const t = `${h}:${m}:${s}`;
  ['clock-current', 'timeline-current', 'auth-current', 'sm-clock'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  });
}

const MAP_VIEW_HOSTS = {
  'map-2d': 'map-container',
  'paths-mapping': 'paths-map-container',
  'geofence': 'geofence-map-container',
};

function activateSharedMapView(viewId) {
  const hostId = MAP_VIEW_HOSTS[viewId];
  if (!hostId) return;

  const run = () => {
    const host = document.getElementById(hostId);
    if (!host) return;

    if (viewId === 'paths-mapping') {
      if (!gridState.dronePositions) initPathsMapDrones(host);
      else renderMapDrones(host);
    }

    renderGridOverlayAll();
    applySharedFences();
    applyShowCenterToContainer(host);
    ensureMapLibreForHost(hostId);
    refreshSharedMapScreen();
  };

  setTimeout(run, 50);
  setTimeout(run, 300);
}

function switchView(viewId) {
  state.currentView = viewId;
  document.querySelectorAll('.view, .flow-view').forEach(v => v.classList.remove('active'));
  const el = document.getElementById('view-' + viewId);
  if (el) el.classList.add('active');

  if (MAP_VIEW_HOSTS[viewId]) {
    activateSharedMapView(viewId);
  }

  const isFlow = ['survey','animation','paths-mapping','geofence','upload','show-data','authorize'].includes(viewId);
  if (!state.flowVisible) {
    document.getElementById('content-tabs').classList.toggle('hidden', isFlow);
  }
  document.getElementById('main-header').style.display = isFlow && viewId !== 'upload' ? 'none' : 'flex';

  if (viewId === 'upload') {
    renderTableInContainer(document.getElementById('upload-drones-table'), { showAnim: true });
  }
}

function switchFlow(flow) {
  state.currentFlow = flow;
  document.querySelectorAll('.flow-pill-menu .flow-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.flow === flow);
  });
  switchView(flow);
}

function getSortedDrones() {
  return sortDrones(state.drones, state.tableSort.column, state.tableSort.direction);
}

function getTableRenderOptions(extra = {}) {
  return {
    sortColumn: state.tableSort.column,
    sortDirection: state.tableSort.direction,
    expandedDroneId: state.expandedDroneId,
    ...extra,
  };
}

function setDroneSelection(id, selected) {
  const drone = state.drones.find(d => d.id === id);
  if (drone) drone.selected = selected;
}

function syncRowSelectionUI(container) {
  container.querySelectorAll('tr[data-id]').forEach(row => {
    const id = parseInt(row.dataset.id, 10);
    const drone = state.drones.find(d => d.id === id);
    if (!drone) return;
    row.classList.toggle('selected', drone.selected);
    const cb = row.querySelector('.row-cb');
    if (cb) cb.checked = drone.selected;
  });
  updateSelectAllCheckbox(container);
  updateStats();
}

function updateSelectAllCheckbox(container) {
  const selectAll = container.querySelector('.select-all-cb');
  if (!selectAll) return;
  const sorted = getSortedDrones();
  const allSelected = sorted.length > 0 && sorted.every(d => d.selected);
  const someSelected = sorted.some(d => d.selected);
  selectAll.checked = allSelected;
  selectAll.indeterminate = someSelected && !allSelected;
}

function bindTableEvents(container) {
  const sortedDrones = getSortedDrones();

  const selectAll = container.querySelector('.select-all-cb');
  if (selectAll) {
    selectAll.addEventListener('change', e => {
      const checked = e.target.checked;
      sortedDrones.forEach(d => { d.selected = checked; });
      state.lastCheckboxIndex = null;
      syncRowSelectionUI(container);
    });
  }

  container.querySelectorAll('.row-cb').forEach((cb, index) => {
    cb.addEventListener('click', e => {
      const checked = e.target.checked;
      const id = parseInt(e.target.dataset.id, 10);

      if (e.shiftKey && state.lastCheckboxIndex !== null) {
        const start = Math.min(state.lastCheckboxIndex, index);
        const end = Math.max(state.lastCheckboxIndex, index);
        for (let i = start; i <= end; i++) {
          setDroneSelection(sortedDrones[i].id, checked);
        }
      } else {
        setDroneSelection(id, checked);
      }

      state.lastCheckboxIndex = index;
      syncRowSelectionUI(container);
    });
  });

  container.querySelectorAll('th.sortable').forEach(th => {
    th.addEventListener('click', () => {
      const column = th.dataset.sort;
      if (state.tableSort.column === column) {
        state.tableSort.direction = state.tableSort.direction === 'asc' ? 'desc' : 'asc';
      } else {
        state.tableSort.column = column;
        state.tableSort.direction = 'asc';
      }
      state.lastCheckboxIndex = null;
      renderTableInContainer(container);
    });
  });

  container.querySelectorAll('tr[data-id]').forEach(row => {
    row.addEventListener('click', e => {
      if (e.target.type === 'checkbox') return;
      const id = parseInt(row.dataset.id, 10);
      state.expandedDroneId = state.expandedDroneId === id ? null : id;
      renderTableInContainer(container);
    });
  });

  container.querySelectorAll('tr[data-id]').forEach(row => {
    row.addEventListener('contextmenu', e => {
      if (e.target.type === 'checkbox') return;
      e.preventDefault();
      e.stopPropagation();
      const id = parseInt(row.dataset.id, 10);
      const drone = state.drones.find(d => d.id === id);
      if (!drone) return;
      const actions = getDroneContextActions(drone);
      if (actions.length) showDroneContextMenu(e.clientX, e.clientY, drone, actions);
    });
  });
}

function renderTableInContainer(container, options = {}) {
  if (Object.keys(options).length > 0) {
    container._tableOptions = { ...container._tableOptions, ...options };
  }
  const tableOptions = container._tableOptions || {};
  const sorted = getSortedDrones();
  const renderOptions = {
    ...getTableRenderOptions(tableOptions),
    showData: container.id !== 'drones-table-container' || state.demoStarted,
  };
  renderDronesTable(container, sorted, renderOptions);
  bindTableEvents(container);
}

function tickBatteryAndUpdateUI() {
  tickBatteryDrain(state.drones);
  refreshMonitoringPanels(state.drones, state.demoStarted, state.monitoringHintDismissed);

  const err = state.drones.filter(d => !isDroneReady(d)).length;
  document.getElementById('stat-error').textContent = state.demoStarted ? err : 0;

  ['drones-table-container', 'upload-drones-table', 'showmode-drones-table'].forEach(id => {
    const container = document.getElementById(id);
    if (!container) return;
    container.querySelectorAll('tbody tr[data-id]').forEach(row => {
      const droneId = parseInt(row.dataset.id, 10);
      const drone = state.drones.find(d => d.id === droneId);
      if (!drone) return;
      const cells = row.querySelectorAll('td');
      if (cells.length >= 6) {
        const voltCell = cells[5];
        voltCell.textContent = drone.volt;
        voltCell.classList.toggle('volt-low', isBatteryLow(drone));
      } else if (cells.length >= 4) {
        const voltCell = cells[3];
        voltCell.textContent = drone.volt;
        voltCell.classList.toggle('volt-low', isBatteryLow(drone));
      }
    });
  });
}

function refreshDronesTable() {
  const container = document.getElementById('drones-table-container');
  renderTableInContainer(container);
  updateStats();
}

function startDemoErrors() {
  state.demoStarted = true;
  state.drones.forEach(d => {
    if (d.errorType) restoreDroneToReady(d);
  });

  const errorCount = 3 + Math.floor(Math.random() * 3);
  const pool = [...state.drones].sort(() => Math.random() - 0.5);
  const keys = DEMO_ERROR_TYPES.map(e => e.key);

  for (let i = 0; i < errorCount; i++) {
    const errorKey = keys[Math.floor(Math.random() * keys.length)];
    applyDemoError(pool[i], errorKey);
  }

  const lowBatteryCount = 2 + Math.floor(Math.random() * 3);
  applyDemoLowBattery(pool.slice(errorCount, errorCount + lowBatteryCount));

  refreshDronesTable();
  showToast('デモスタート', `${errorCount}機にエラー、${lowBatteryCount}機を低電圧状態にしました`);
}

function hideDroneContextMenu() {
  const menu = document.getElementById('drone-context-menu');
  menu.classList.remove('visible');
  delete menu.dataset.droneId;
}

function showDroneContextMenu(x, y, drone, actions) {
  const menu = document.getElementById('drone-context-menu');
  menu.innerHTML = actions.map(a =>
    `<button type="button" class="drone-context-item" data-action="${a.id}" role="menuitem">${a.label}</button>`
  ).join('');
  menu.dataset.droneId = String(drone.id);
  menu.style.left = `${Math.min(x, window.innerWidth - 300)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - actions.length * 44 - 20)}px`;
  menu.classList.add('visible');
}

function getSelectedDrones() {
  return state.drones.filter(d => d.selected);
}

function getContextActionTargets(clickedDrone) {
  const selected = getSelectedDrones();
  if (selected.length > 1 && selected.some(d => d.id === clickedDrone.id)) {
    return selected;
  }
  return [clickedDrone];
}

function handleDroneContextAction(clickedDrone, actionId) {
  const targets = getContextActionTargets(clickedDrone);

  if (actionId === 'battery-replace') {
    replaceBatteries(targets);
    if (targets.length > 1) {
      return { resolved: true, message: `${targets.length}機のバッテリーを交換しました。` };
    }
    return {
      resolved: true,
      message: `Drone ${targets[0].id} のバッテリーを交換しました（${targets[0].volt}）。`,
    };
  }

  let resolved = 0;
  let failed = 0;
  let lastMessage = 'エラーは解消されませんでした。';

  targets.forEach(drone => {
    let result;
    if (actionId === 'compass-heading-check' || actionId === 'compass-raise-height') {
      if (!drone.compassIssue) return;
      result = tryCompassFix(drone, actionId);
    } else {
      result = tryResolveError(drone, actionId);
    }
    if (result.resolved) {
      resolved++;
    } else if (result.message) {
      failed++;
      lastMessage = result.message;
    }
  });

  if (resolved > 0 && failed === 0) {
    const msg = targets.length > 1
      ? `${resolved}機の操作が完了しました。`
      : `Drone ${targets[0].id} が READY に復帰しました。`;
    return { resolved: true, message: msg };
  }

  if (resolved > 0) {
    return {
      resolved: true,
      message: `${resolved}機を解消（${failed}機は未解消）`,
    };
  }

  return { resolved: false, message: lastMessage };
}

function tryResolveError(drone, actionId) {
  if (!drone.errorType) return { resolved: false, message: '' };

  let resolved = false;
  let message = 'エラーは解消されませんでした。';

  switch (drone.errorType) {
    case 'geofence':
      message = 'Geofenceエラーは Geofence → Generate Polygon → Confirm で解消してください。';
      break;
    case 'sd':
      if (actionId === 'sd-reinsert') {
        resolved = true;
      } else if (actionId === 'sd-reboot') {
        resolved = trySoftwareReboot(drone);
        if (!resolved) {
          message = 'ソフトウェアリブートでは解消しませんでした。SDカードの再挿入を確認してください。';
        }
      }
      break;
    case 'mag':
      if (actionId === 'mag-high-reboot') {
        resolved = true;
      } else {
        message = 'そのまま再起動では Mag Error は解消できません。';
      }
      break;
    case 'yaw':
      if (actionId === 'yaw-raise-height') {
        drone.yawHeightRaised = true;
        message = '高さを上げました。再度ハードウェアリブートを実行してください。';
      } else if (actionId === 'yaw-hw-reboot') {
        if (drone.yawHeightRaised) {
          resolved = true;
        } else if (Math.random() < 0.45) {
          resolved = true;
        } else {
          drone.yawRebootAttempted = true;
          message = 'ハードウェアリブートでは解消できませんでした。「高さを上げる」後に再度リブートしてください。';
        }
      }
      break;
    case 'gyro':
      if (actionId === 'gyro-soft-static') {
        resolved = trySoftwareReboot(drone);
      } else {
        message = '動かしながらのリブートではキャリブレーションに失敗しました。静置状態で再試行してください。';
      }
      break;
  }

  if (resolved) {
    if (actionId === 'mag-high-reboot') {
      restoreDroneToReady(drone);
      drone.head = getNormalHeading(state.drones);
      drone.headNum = parseHeading(drone.head);
    } else if (!isDroneReady(drone)) {
      restoreDroneToReady(drone);
    }
    return { resolved: true, message: `Drone ${drone.id} が READY に復帰しました。` };
  }

  return { resolved: false, message };
}

function initDemoErrorSystem() {
  document.getElementById('btn-demo-start').addEventListener('click', startDemoErrors);

  const menu = document.getElementById('drone-context-menu');
  menu.addEventListener('click', e => {
    const btn = e.target.closest('.drone-context-item');
    if (!btn) return;
    e.stopPropagation();
    const id = parseInt(menu.dataset.droneId, 10);
    const drone = state.drones.find(d => d.id === id);
    if (!drone) return;
    const result = handleDroneContextAction(drone, btn.dataset.action);
    hideDroneContextMenu();
    refreshDronesTable();
    showToast(result.resolved ? '完了' : '未解消', result.message);
  });

  document.addEventListener('click', hideDroneContextMenu);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') hideDroneContextMenu();
  });
  document.addEventListener('scroll', hideDroneContextMenu, true);
}

function selectAllDrones() {
  state.drones.forEach(d => d.selected = true);
  refreshDronesTable();
}

function setTopNavActive(id) {
  document.querySelectorAll('#top-toolbar .top-nav-group > .top-nav-btn, #top-toolbar .flow-menu-cluster > .top-nav-btn').forEach(b => {
    b.classList.remove('active');
  });
  if (id) {
    const btn = document.getElementById(id);
    if (btn) btn.classList.add('active');
  }
}

function expandFlowMenu() {
  document.getElementById('flow-pill').classList.add('expanded');
  document.getElementById('content-tabs').classList.add('hidden');
  state.flowVisible = true;
  collapseToolsRail();
  if (!state.currentFlow) switchFlow('survey');
  else switchFlow(state.currentFlow);
}

function collapseFlowMenu() {
  document.getElementById('flow-pill').classList.remove('expanded');
  document.getElementById('content-tabs').classList.remove('hidden');
  state.flowVisible = false;
}

function initNavigation() {
  document.getElementById('nav-drones').addEventListener('click', () => {
    setTopNavActive('nav-drones');
    collapseFlowMenu();
    collapseToolsRail();
    switchView('drones-list');
  });

  document.getElementById('nav-flow').addEventListener('click', (e) => {
    e.stopPropagation();
    const pill = document.getElementById('flow-pill');
    if (pill.classList.contains('expanded')) {
      collapseFlowMenu();
      setTopNavActive('nav-drones');
      switchView('drones-list');
    } else {
      expandFlowMenu();
    }
  });

  document.getElementById('nav-showmode').addEventListener('click', () => {
    document.getElementById('show-mode').classList.add('active');
    renderTableInContainer(document.getElementById('showmode-drones-table'), { compact: true });
    startIgnitionBar();
  });

  document.querySelectorAll('.flow-pill-menu .flow-tab').forEach(tab => {
    tab.addEventListener('click', () => switchFlow(tab.dataset.flow));
  });

  document.querySelectorAll('.content-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.content-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      switchView(tab.dataset.tab);
    });
  });
}

function expandToolsRail(showMenu = true) {
  document.getElementById('tools-rail').classList.add('expanded');
  if (showMenu) showToolsMenu();
}

function collapseToolsRail() {
  document.getElementById('tools-rail').classList.remove('expanded');
  showToolsMenu();
}

function openToolScreen(tool) {
  expandToolsRail(false);
  document.getElementById('tools-menu').style.display = 'none';
  document.querySelectorAll('.tools-screen').forEach(s => s.classList.remove('active'));
  document.getElementById('tools-' + tool).classList.add('active');
}

function showToolsMenu() {
  document.getElementById('tools-menu').style.display = 'block';
  document.querySelectorAll('.tools-screen').forEach(s => s.classList.remove('active'));
}

function initTools() {
  document.getElementById('btn-tools-toggle').addEventListener('click', () => {
    expandToolsRail(true);
  });

  document.getElementById('tools-close').addEventListener('click', collapseToolsRail);

  document.querySelectorAll('.tools-menu-item').forEach(item => {
    item.addEventListener('click', () => openToolScreen(item.dataset.tool));
  });

  document.querySelectorAll('.tools-mini .tools-icon-btn[data-tool]').forEach(btn => {
    btn.addEventListener('click', () => openToolScreen(btn.dataset.tool));
  });

  document.querySelectorAll('.tools-back').forEach(btn => {
    btn.addEventListener('click', showToolsMenu);
  });

  document.getElementById('arm-toggle').addEventListener('click', e => {
    const btn = e.target.closest('.arm-toggle-btn');
    if (!btn) return;
    state.armed = btn.dataset.state === 'arm';
    document.getElementById('arm-toggle').classList.toggle('armed', state.armed);
    showToast(state.armed ? 'Arm' : 'Disarm', `Command sent to ${getSelectedCount() || DRONE_COUNT} drones`);
  });

  document.getElementById('led-brightness').addEventListener('input', e => {
    document.getElementById('led-brightness-val').textContent = e.target.value + '%';
  });

  document.getElementById('led-color-box').addEventListener('click', () => {
    const colors = ['#ff0000','#00ff00','#0000ff','#ffffff','#ffff00','#ff00ff'];
    const c = colors[Math.floor(Math.random() * colors.length)];
    document.getElementById('led-color-box').style.background = c;
    const r = parseInt(c.slice(1,3),16), g = parseInt(c.slice(3,5),16), b = parseInt(c.slice(5,7),16);
    document.getElementById('led-color-label').textContent = `ColorRGB(${r}, ${g}, ${b})`;
  });

  document.getElementById('btn-light-up').addEventListener('click', () => {
    showToast('LED', `Light up sent to ${getSelectedCount() || DRONE_COUNT} drones`);
  });

  document.getElementById('btn-params-upload').addEventListener('click', () => {
    showToast('Success', 'Parameters upload finished.');
  });
}

function setActiveLedControl(color) {
  state.ledActiveColor = color;
  document.querySelectorAll('#light-up-capsule .led-dot, #light-up-capsule .led-dot-off').forEach(el => {
    el.classList.toggle('active', el.dataset.color === color);
  });
}

function sendLedCommand(color) {
  setActiveLedControl(color);
  const count = getSelectedCount() || DRONE_COUNT;
  const labels = {
    blue: 'Blue',
    green: 'Green',
    red: 'Red',
    white: 'White',
    off: 'Off',
  };
  const label = labels[color] || color;
  const title = color === 'off' ? 'LED OFF' : 'LED';
  const action = color === 'off' ? 'Lights off command sent' : `${label} light up sent`;
  showToast(title, `${action} to ${count} drones`);
}

function handleRebootClick() {
  const selected = getSelectedDrones();
  const targets = selected.length > 0 ? selected : state.drones.filter(d => d.errorType);

  let resolved = 0;
  let rebootable = 0;
  let failed = 0;

  targets.forEach(d => {
    if (!canResolveBySoftwareReboot(d.errorType)) return;
    rebootable++;
    if (trySoftwareReboot(d)) {
      resolved++;
    } else {
      failed++;
    }
  });

  refreshDronesTable();

  const count = targets.length;
  if (selected.length > 0 && rebootable === 0) {
    showToast('Reboot', `${count}機にリブートを送信しました`);
    return;
  }

  if (rebootable === 0) {
    showToast('Reboot', `Reboot sent to ${count} drones`);
    return;
  }

  if (resolved > 0) {
    const sub = failed > 0
      ? `${resolved}機を解消（${failed}機は未解消 — SD Card Error 等）`
      : selected.length > 1
        ? `${resolved}機のソフトウェアエラーを解消しました`
        : `${resolved}機のソフトウェアエラーを解消しました`;
    showToast('Reboot', sub);
  } else {
    showToast('Reboot', selected.length > 1
      ? `${count}機にリブートを送信しました（未解消）`
      : 'ソフトウェアリブートでは解消できませんでした');
  }
}

function initHeaderActions() {
  document.getElementById('btn-reboot').addEventListener('click', handleRebootClick);
  document.getElementById('btn-refresh').addEventListener('click', () => {
    refreshDronesTable();
    showToast('Refresh', 'Screen refreshed.');
  });

  document.getElementById('btn-lightup-header').addEventListener('click', () => {
    const color = state.ledActiveColor || 'white';
    sendLedCommand(color);
  });

  document.querySelectorAll('#light-up-capsule .led-dot').forEach(dot => {
    dot.addEventListener('click', () => sendLedCommand(dot.dataset.color));
  });

  document.getElementById('btn-lightup-header-off').addEventListener('click', () => {
    sendLedCommand('off');
  });
}

function updateSliderFill(slider) {
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  const val = parseFloat(slider.value);
  const pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
  slider.style.setProperty('--slider-pct', pct + '%');
}

function initSliders() {
  const sliders = [
    ['slider-takeoff-alt', 'val-takeoff-alt', v => v.toFixed(1) + 'm', v => { state.takeoffAlt = v; document.getElementById('auth-takeoff-alt').textContent = v + 'm'; }],
    ['slider-takeoff-speed', 'val-takeoff-speed', v => v.toFixed(1) + 'm/s'],
    ['slider-landing-speed', 'val-landing-speed', v => v.toFixed(1) + 'm/s'],
    ['slider-angle', 'val-angle', v => v.toFixed(1) + '°', v => setShowCenterAngle(v)],
    ['slider-alt-offset', 'val-alt-offset', v => v.toFixed(1), v => { document.getElementById('auth-geofence-alt').textContent = v + 'm'; }],
    ['slider-poly-offset', 'val-poly-offset', v => v.toFixed(1)],
    ['slider-poly-points', 'val-poly-points', v => v.toFixed(1)],
    ['slider-hard-dist', 'val-hard-dist', v => v.toFixed(1)],
  ];
  sliders.forEach(([sid, vid, fmt, cb]) => {
    const s = document.getElementById(sid);
    if (!s) return;
    if (s.classList.contains('geofence-slider')) updateSliderFill(s);
    s.addEventListener('input', () => {
      const v = parseFloat(s.value);
      document.getElementById(vid).textContent = fmt(v);
      if (cb) cb(v);
      if (s.classList.contains('geofence-slider')) updateSliderFill(s);
    });
  });
}

const SURVEY_OBS_MAX = 120;
const SURVEY_TILE_IDS = ['tile-rtk', 'tile-radio', 'tile-sat', 'tile-base'];
const SURVEY_TILE_STATES = [
  { value: 'Connected', state: 'active' },
  { value: 'Connected', state: 'active' },
  { value: '12', state: 'warning' },
  { value: 'Fixed', state: 'active' },
];
let surveyObsInterval = null;

function resetSurveyUI() {
  SURVEY_TILE_IDS.forEach(id => {
    const tile = document.getElementById(id);
    tile.classList.remove('active', 'warning');
    tile.querySelector('.tile-value').textContent = '—';
  });
  document.getElementById('survey-status').classList.remove('running');
  document.getElementById('survey-accuracy').textContent = '—';
  document.getElementById('survey-obs').textContent = '—';
  document.getElementById('survey-lat').textContent = '—';
  document.getElementById('survey-lon').textContent = '—';
  document.getElementById('survey-alt').textContent = '—';
  document.getElementById('survey-source').value = '';
  document.getElementById('survey-target').value = '';
  if (surveyObsInterval) {
    clearInterval(surveyObsInterval);
    surveyObsInterval = null;
  }
}

function startSurveyUI() {
  document.getElementById('survey-source').value = '/dev/cu.usbmodem1101';
  document.getElementById('survey-target').value = '/dev/cu.usbserial-AV0KBJLF';
  document.getElementById('survey-status').classList.add('running');
  document.getElementById('survey-lat').textContent = '35.681236°';
  document.getElementById('survey-lon').textContent = '139.767125°';
  document.getElementById('survey-alt').textContent = '42.5m';

  SURVEY_TILE_IDS.forEach((id, i) => {
    setTimeout(() => {
      if (!state.surveyRunning) return;
      const tile = document.getElementById(id);
      const { value, state: tileState } = SURVEY_TILE_STATES[i];
      tile.classList.remove('active', 'warning');
      tile.classList.add(tileState);
      tile.querySelector('.tile-value').textContent = value;
    }, (i + 1) * 600);
  });

  let obs = 0;
  surveyObsInterval = setInterval(() => {
    if (!state.surveyRunning) {
      clearInterval(surveyObsInterval);
      surveyObsInterval = null;
      return;
    }
    if (obs >= SURVEY_OBS_MAX) return;
    obs++;
    document.getElementById('survey-obs').textContent = obs + ' s';
    document.getElementById('survey-accuracy').textContent =
      Math.max(0.787, 5 - obs * (4.213 / SURVEY_OBS_MAX)).toFixed(3) + ' m';
  }, 1000);
}

function initSurvey() {
  resetSurveyUI();
  document.getElementById('btn-survey-start').addEventListener('click', () => {
    const btn = document.getElementById('btn-survey-start');
    state.surveyRunning = !state.surveyRunning;
    btn.textContent = state.surveyRunning ? 'Stop' : 'Start';
    btn.classList.toggle('running', state.surveyRunning);

    if (state.surveyRunning) {
      startSurveyUI();
    } else {
      resetSurveyUI();
    }
  });
}

function initAnimation() {
  const animationData = {
    filename: '📄 20250519_東洋音響動作テスト_100drones.essps',
    drones: '100',
    frames: '2541',
    fps: '24',
    colorFps: '24',
    colorFrames: '2541',
    duration: '105.88s',
    scale: '1',
    bbox: '4.5 x 4.5 x 4.5m',
    maxSpeed: '—',
    minDistance: '—',
  };

  document.getElementById('animation-file-box').addEventListener('click', () => {
    if (state.animationLoaded) return;
    state.animationLoaded = true;
    const box = document.getElementById('animation-file-box');
    box.classList.add('loaded');
    box.innerHTML = animationData.filename;
    document.getElementById('anim-drones').textContent = animationData.drones;
    document.getElementById('anim-frames').textContent = animationData.frames;
    document.getElementById('anim-fps').textContent = animationData.fps;
    document.getElementById('anim-color-fps').textContent = animationData.colorFps;
    document.getElementById('anim-color-frames').textContent = animationData.colorFrames;
    document.getElementById('anim-duration').textContent = animationData.duration;
    document.getElementById('anim-scale').textContent = animationData.scale;
    document.getElementById('anim-bbox').textContent = animationData.bbox;
    document.getElementById('anim-max-speed').textContent = animationData.maxSpeed;
    document.getElementById('anim-min-distance').textContent = animationData.minDistance;
    onAnimationDataLoaded();
    showToast('Success', 'Animation file loaded.');
  });
}

function initUpload() {
  document.getElementById('btn-upload-start').addEventListener('click', () => {
    let progress = 0;
    const fill = document.getElementById('upload-progress-fill');
    const interval = setInterval(() => {
      progress += 5;
      fill.style.width = progress + '%';
      document.getElementById('upload-count').textContent = Math.min(100, progress) + '/100';
      if (progress >= 100) {
        clearInterval(interval);
        state.drones.forEach(d => d.anim = true);
        renderTableInContainer(document.getElementById('upload-drones-table'), { showAnim: true });
        showToast('Success', 'Upload finished.');
      }
    }, 150);
  });

  document.getElementById('btn-showtime-upload').addEventListener('click', () => {
    let progress = 0;
    const fill = document.getElementById('showtime-progress-fill');
    fill.style.width = '0%';
    const interval = setInterval(() => {
      progress += 5;
      fill.style.width = progress + '%';
      document.getElementById('showtime-upload-count').textContent = Math.min(100, progress);
      if (progress >= 100) {
        clearInterval(interval);
        showToast('Success', 'Show time uploaded.');
      }
    }, 150);
  });
}

function initSetupToggles() {
  document.querySelectorAll('#view-show-data .setup-segment').forEach(group => {
    group.querySelectorAll('.setup-segment-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.setup-segment-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  });
}

function initPathsMapping() {
  const tabs = document.querySelectorAll('#paths-sub-tabs .sub-tab');
  const panels = {
    'paths-mapping': document.getElementById('paths-panel-mapping'),
    'show-data': document.getElementById('paths-panel-show-data'),
  };

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      Object.values(panels).forEach(p => p.classList.remove('active'));
      const panel = panels[tab.dataset.sub];
      if (panel) panel.classList.add('active');
    });
  });

  const addBtn = document.querySelector('#grid-rows .grid-btn.add');
  if (addBtn) {
    addBtn.addEventListener('click', () => addGridFromInputs());
  }

  const inputRow = document.querySelector('#grid-rows .grid-row-input');
  if (inputRow) {
    syncGridInputPaths();
    inputRow.querySelectorAll('.grid-x, .grid-y').forEach(inp => {
      inp.addEventListener('input', syncGridInputPaths);
    });
  }

  initPathsMapGrid();
  updatePathsCounts();
}

function initGeofence() {
  document.getElementById('btn-generate-polygon').addEventListener('click', () => {
    state.geofencePolygonGenerated = true;
    setGeofencePolygonGenerated(true);
    showToast('Geofence', 'Polygon generated.');
  });
  document.getElementById('btn-confirm-geofence').addEventListener('click', () => {
    if (state.geofencePolygonGenerated) {
      const count = resolveGeofenceErrors(state.drones);
      refreshDronesTable();
      if (count > 0) {
        showToast('解消', `${count}機の Geofence エラーを解消しました。`);
      } else {
        showToast('Success', 'Geofence confirmed.');
      }
    } else {
      showToast('Geofence', '先に Generate Polygon を実行してください。');
    }
  });
  document.getElementById('btn-confirm-mapping').addEventListener('click', () => {
    showToast('Success', 'Path mapping confirmed.');
  });
  document.getElementById('btn-index-grid').addEventListener('click', () => {
    showToast('Mapping', 'Drones indexed to grid.');
  });
}

function initAuthorize() {
  document.getElementById('btn-authorize').addEventListener('click', () => {
    state.authorized = !state.authorized;
    const btn = document.getElementById('btn-authorize');
    if (state.authorized) {
      btn.textContent = '✕ Cancel flight';
      btn.classList.add('cancel');
      showToast('Authorized', '100 drones authorized to fly.');
    } else {
      btn.textContent = '🕐 Authorize 100 drones to fly';
      btn.classList.remove('cancel');
      showToast('Cancelled', 'Flight authorization cancelled.');
    }
  });
}

function initMap() {
  initSharedMapScreen();
  initSharedMapFences();
  syncGeofencePolygonFromState(state);
  syncAnimationFenceFromState(state);
  initShowCenterMaps(() => state.animationLoaded);
}

function initToggles() {
  document.querySelectorAll('.toggle-group').forEach(group => {
    group.querySelectorAll('.toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  });
}

function initShowMode() {
  document.getElementById('btn-exit-showmode').addEventListener('click', () => {
    document.getElementById('show-mode').classList.remove('active');
  });
  ['btn-emergency-land','btn-emergency-rtl','btn-emergency-disarm'].forEach(id => {
    document.getElementById(id).addEventListener('click', () => {
      const cmd = id.replace('btn-emergency-','').toUpperCase();
      showToast(cmd, 'Emergency command sent.');
    });
  });
}

let ignitionInterval = null;
function startIgnitionBar() {
  if (ignitionInterval) clearInterval(ignitionInterval);
  let progress = 0;
  const fill = document.getElementById('ignition-fill');
  fill.style.width = '0%';
  ignitionInterval = setInterval(() => {
    progress += 0.3;
    fill.style.width = Math.min(100, progress) + '%';
    if (progress >= 100) clearInterval(ignitionInterval);
  }, 200);
}

function initMonitoringPanel() {
  document.addEventListener('click', e => {
    const closeBtn = e.target.closest('.monitoring-hint-close');
    if (!closeBtn) return;
    state.monitoringHintDismissed = true;
    refreshMonitoringPanels(state.drones, state.demoStarted, state.monitoringHintDismissed);
  });
}

function init() {
  refreshDronesTable();
  refreshMonitoringPanels(state.drones, state.demoStarted, state.monitoringHintDismissed);
  buildMapGrid('map-grid', 10, 3501);
  buildMapGrid('geofence-grid', 4, 3501);
  buildMapGrid('auth-map-grid', 10, 3501);

  initNavigation();
  initTools();
  initHeaderActions();
  initDemoErrorSystem();
  initMonitoringPanel();
  initSliders();
  initSurvey();
  initAnimation();
  initUpload();
  initSetupToggles();
  initGeofence();
  initPathsMapping();
  initAuthorize();
  initMap();
  initToggles();
  initShowMode();

  updateClock();
  setInterval(updateClock, 1000);
  setInterval(tickBatteryAndUpdateUI, BATTERY_DRAIN_INTERVAL_MS);
}

document.addEventListener('DOMContentLoaded', init);
