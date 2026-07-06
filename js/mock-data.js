const DRONE_COUNT = 100;
const BASE_ID = 3501;
const VOLT_MAX = 17.0;
const VOLT_OK_MIN = 16.1;
const VOLT_LOW_MAX = 16.0;
const COMPASS_VARIANCE_TARGET = 23;
// 4S idle drain: ~0.003–0.008 V/min (connected, not flying)
const BATTERY_DRAIN_INTERVAL_MS = 60000;
const BATTERY_DRAIN_PER_TICK_MIN = 0.002;
const BATTERY_DRAIN_PER_TICK_MAX = 0.007;
const BATTERY_MIN_VOLT = 15.2;

function randomVoltInRange(min = VOLT_OK_MIN, max = VOLT_MAX) {
  return min + Math.random() * (max - min);
}

function formatVolt(v) {
  return v.toFixed(2) + 'V';
}

function parseVolt(voltStr) {
  return parseFloat(String(voltStr).replace('V', '')) || 0;
}

function parseHeading(headStr) {
  if (!headStr || headStr === '---' || headStr === '999°') return null;
  const n = parseInt(String(headStr).replace('°', ''), 10);
  return Number.isFinite(n) ? ((n % 360) + 360) % 360 : null;
}

function formatHeading(deg) {
  return Math.round(((deg % 360) + 360) % 360) + '°';
}

function circularMeanHeading(headings) {
  if (!headings.length) return 0;
  let sinSum = 0;
  let cosSum = 0;
  headings.forEach(h => {
    const rad = (h * Math.PI) / 180;
    sinSum += Math.sin(rad);
    cosSum += Math.cos(rad);
  });
  return ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
}

function angularDiff(a, b) {
  let diff = Math.abs(a - b) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff;
}

function getConnectedDrones(drones) {
  return drones.filter(d => d.connected !== false);
}

function getMinVolt(drones) {
  const connected = getConnectedDrones(drones);
  if (!connected.length) return VOLT_MAX;
  return Math.min(...connected.map(d => d.voltNum ?? parseVolt(d.volt)));
}

function getCompassVariance(drones) {
  const headings = getConnectedDrones(drones)
    .map(d => d.headNum ?? parseHeading(d.head))
    .filter(h => h !== null);
  if (headings.length < 2) return 0;
  const avg = circularMeanHeading(headings);
  return Math.max(...headings.map(h => angularDiff(h, avg)));
}

function isBatteryLow(drone) {
  return (drone.voltNum ?? parseVolt(drone.volt)) <= VOLT_LOW_MAX;
}

function generateDrones(count) {
  const baseHeading = 180;
  const drones = [];
  const outlierCount = 5 + Math.floor(Math.random() * 3);

  for (let i = 0; i < count; i++) {
    const id = BASE_ID + i;
    const voltNum = randomVoltInRange();
    const isCompassOutlier = i < outlierCount;
    let headNum = Math.round(baseHeading + (Math.random() * 6 - 3));
    if (isCompassOutlier) {
      const sign = Math.random() < 0.5 ? 1 : -1;
      headNum = Math.round(baseHeading + sign * (28 + Math.random() * 35));
    }
    headNum = ((headNum % 360) + 360) % 360;

    drones.push({
      id,
      status: 'READY',
      anim: false,
      auth: false,
      alt: '-',
      voltNum,
      volt: formatVolt(voltNum),
      gps: 'RTK+',
      satel: Math.floor(8 + Math.random() * 4),
      headNum,
      head: formatHeading(headNum),
      wifi: '5.0 Hz',
      radio: (Math.random() * 2).toFixed(1) + ' Hz',
      drift: Math.floor(Math.random() * 8000 - 3000) + 'ms',
      selected: false,
      errorType: null,
      connected: true,
      compassIssue: isCompassOutlier,
      compassFixMethod: Math.random() < 0.5 ? 'heading' : 'height',
    });
  }
  return drones;
}

function tickBatteryDrain(drones) {
  drones.forEach(d => {
    if (d.errorType) return;
    const current = d.voltNum ?? parseVolt(d.volt);
    const drain = BATTERY_DRAIN_PER_TICK_MIN
      + Math.random() * (BATTERY_DRAIN_PER_TICK_MAX - BATTERY_DRAIN_PER_TICK_MIN);
    d.voltNum = Math.max(BATTERY_MIN_VOLT, current - drain);
    d.volt = formatVolt(d.voltNum);
    d.batteryLow = isBatteryLow(d);
  });
}

function replaceBattery(drone) {
  drone.voltNum = randomVoltInRange();
  drone.volt = formatVolt(drone.voltNum);
  drone.batteryLow = false;
}

function replaceBatteries(drones) {
  drones.forEach(replaceBattery);
}

function randomLowVoltInRange() {
  return 15.5 + Math.random() * 0.48;
}

function applyDemoLowBattery(drones) {
  drones.forEach(d => {
    d.voltNum = randomLowVoltInRange();
    d.volt = formatVolt(d.voltNum);
    d.batteryLow = isBatteryLow(d);
  });
}

function tryCompassFix(drone, actionId) {
  if (!drone.compassIssue) {
    return { resolved: false, message: 'この機体に方位エラーはありません。' };
  }
  const method = drone.compassFixMethod;
  const correctAction = method === 'heading' ? 'compass-heading-check' : 'compass-raise-height';
  if (actionId === correctAction) {
    const others = getConnectedDrones(window._droneStateRef || []).filter(d => d.id !== drone.id);
    const headings = others.map(d => d.headNum ?? parseHeading(d.head)).filter(h => h != null);
    const baseHeading = headings.length ? circularMeanHeading(headings) : 180;
    drone.headNum = Math.round(baseHeading + (Math.random() * 4 - 2));
    drone.headNum = ((drone.headNum % 360) + 360) % 360;
    drone.head = formatHeading(drone.headNum);
    drone.compassIssue = false;
    return { resolved: true, message: `Drone ${drone.id} の方位を修正しました。` };
  }
  return {
    resolved: false,
    message: actionId === 'compass-heading-check'
      ? '向きチェックでは改善しませんでした。「高さ上げ」を試してください。'
      : '高さ上げでは改善しませんでした。「向きチェック」を試してください。',
  };
}

const MONITORING_CARD_DEFS = [
  { key: 'volt', label: 'Volt' },
  { key: 'gps', label: 'GPS Status' },
  { key: 'satellites', label: 'Satellites' },
  { key: 'wifi', label: 'WiFi' },
  { key: 'radio', label: 'Radio' },
  { key: 'drift', label: 'Time Drift' },
  { key: 'gyro', label: 'GYRO' },
  { key: 'accel', label: 'ACCEL' },
  { key: 'compass', label: 'COMPASS' },
  { key: 'sd', label: 'SD' },
  { key: 'ekf', label: 'EKF Variance' },
  { key: 'compassVar', label: 'COMPASS Variance' },
];

function computeMonitoringData(drones) {
  const connected = getConnectedDrones(drones);
  const minVolt = getMinVolt(drones);
  const compassVar = getCompassVariance(drones);
  const hasError = connected.some(d => !isDroneReady(d));
  const minSat = connected.length
    ? Math.min(...connected.map(d => d.satel))
    : 10;
  const minWifi = connected.length
    ? Math.min(...connected.map(d => parseFloat(d.wifi)))
    : 5;
  const maxDrift = connected.length
    ? Math.max(...connected.map(d => {
      const n = parseInt(d.drift, 10);
      return Number.isFinite(n) ? n : 0;
    }))
    : 0;

  return {
    volt: { value: formatVolt(minVolt), color: minVolt <= VOLT_LOW_MAX ? 'red' : 'green', icon: minVolt <= VOLT_LOW_MAX ? '⚠' : null },
    gps: { value: hasError ? 'CHECK' : 'RTK+', color: hasError ? 'red' : 'green', icon: hasError ? '⚠' : null },
    satellites: { value: String(minSat), color: minSat < 8 ? 'red' : 'green', icon: minSat < 8 ? '⚠' : null },
    wifi: { value: minWifi.toFixed(1) + 'Hz', color: minWifi < 1 ? 'red' : 'green', icon: minWifi < 1 ? '⚠' : null },
    radio: { value: '0Hz', color: 'red' },
    drift: { value: maxDrift + 'ms', color: maxDrift > 10000 ? 'red' : 'green', icon: maxDrift > 10000 ? '⚠' : null },
    gyro: { value: 'Good', color: 'green' },
    accel: { value: 'Good', color: 'green' },
    compass: { value: compassVar > COMPASS_VARIANCE_TARGET ? 'CHECK' : 'Good', color: compassVar > COMPASS_VARIANCE_TARGET ? 'red' : 'green', icon: compassVar > COMPASS_VARIANCE_TARGET ? '⚠' : null },
    sd: { value: 'Good', color: 'green' },
    ekf: { value: '0.014', color: 'green' },
    compassVar: { value: Math.round(compassVar) + '°', color: compassVar > COMPASS_VARIANCE_TARGET ? 'red' : 'green', icon: compassVar > COMPASS_VARIANCE_TARGET ? '⚠' : null },
  };
}

function monitoringPanelFooter(hintDismissed, demoStarted) {
  const hintHtml = hintDismissed ? '' : `
    <div class="monitoring-hint">
      <button type="button" class="monitoring-hint-close" aria-label="Close">×</button>
      <div class="monitoring-hint-head">
        <span class="monitoring-hint-icon" aria-hidden="true">?</span>
        <span class="monitoring-hint-title">Hint</span>
      </div>
      <p class="monitoring-hint-text">Selecting a panel will filter the drone list.</p>
    </div>`;
  return `
    ${hintHtml}
    <div class="monitoring-actions">
      <button class="btn btn-sm btn-monitor-show-all" type="button"${demoStarted ? '' : ' disabled'}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
        </svg>
        Show All
      </button>
      <button class="btn btn-sm btn-monitor-bad" type="button">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        Show Only Bad Status
      </button>
    </div>`;
}

function renderMonitoringPanel(containerId, drones, demoStarted = false, hintDismissed = false) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const connectedCount = getConnectedDrones(drones).length;
  const header = demoStarted
    ? `<div class="monitoring-header">Monitoring <span class="monitoring-badge">${connectedCount}</span></div>`
    : `<div class="monitoring-header">Monitoring</div>`;

  let cardsHtml;
  if (demoStarted) {
    const data = computeMonitoringData(drones);
    cardsHtml = MONITORING_CARD_DEFS.map(c => {
      const card = data[c.key];
      return `
        <div class="monitor-card ${card.color}">
          ${card.icon ? `<span class="mc-icon">${card.icon}</span>` : ''}
          <div class="mc-value">${card.value}</div>
          <div class="mc-label">${c.label}</div>
        </div>`;
    }).join('');
  } else {
    cardsHtml = MONITORING_CARD_DEFS.map(c => `
      <div class="monitor-card idle">
        <div class="mc-value">—</div>
        <div class="mc-label">${c.label}</div>
      </div>`).join('');
  }

  el.innerHTML = `
    ${header}
    <div class="monitoring-grid">${cardsHtml}</div>
    ${monitoringPanelFooter(hintDismissed, demoStarted)}
  `;
}

function refreshMonitoringPanels(drones, demoStarted = false, hintDismissed = false) {
  renderMonitoringPanel('monitoring-panel-global', drones, demoStarted, hintDismissed);
  renderMonitoringPanel('monitoring-showmode', drones, demoStarted, hintDismissed);
}

const DEMO_ERROR_TYPES = [
  { key: 'gyro', status: 'Gyro Inconsistent / Gyro Error' },
  { key: 'yaw', status: 'Yaw Inconsistent' },
  { key: 'mag', status: 'Mag Error' },
  { key: 'sd', status: 'SD Card Error' },
  { key: 'geofence', status: 'Vehicle breaching Polygon fence' },
];

const ERROR_ACTIONS = {
  sd: [
    { id: 'sd-reboot', label: 'ソフトウェアリブートを実行' },
    { id: 'sd-reinsert', label: 'SDカードの再挿入を確認' },
  ],
  mag: [
    { id: 'mag-high-reboot', label: '機体の高さを上げてハードウェアリブート' },
    { id: 'mag-restart', label: 'そのまま再起動' },
  ],
  yaw: [
    { id: 'yaw-hw-reboot', label: 'ハードウェアリブートを実施' },
    { id: 'yaw-raise-height', label: '高さを上げる' },
  ],
  gyro: [
    { id: 'gyro-soft-static', label: 'ソフトウェアリブート(静置状態)' },
    { id: 'gyro-soft-moving', label: '動かしながらリブート' },
  ],
};

const DRONE_CONTEXT_ACTIONS = {
  battery: { id: 'battery-replace', label: 'バッテリー交換' },
  compassHeading: { id: 'compass-heading-check', label: '向きチェック' },
  compassHeight: { id: 'compass-raise-height', label: '高さ上げ' },
};

function getDroneContextActions(drone) {
  const actions = [];
  if (isBatteryLow(drone) || (drone.voltNum ?? parseVolt(drone.volt)) < VOLT_OK_MIN) {
    actions.push(DRONE_CONTEXT_ACTIONS.battery);
  } else {
    actions.push(DRONE_CONTEXT_ACTIONS.battery);
  }
  if (drone.compassIssue) {
    actions.push(DRONE_CONTEXT_ACTIONS.compassHeading);
    actions.push(DRONE_CONTEXT_ACTIONS.compassHeight);
  }
  if (drone.errorType && drone.errorType !== 'geofence') {
    const errorActions = ERROR_ACTIONS[drone.errorType] || [];
    errorActions.forEach(a => {
      if (!actions.some(x => x.id === a.id)) actions.push(a);
    });
  }
  return actions;
}

function isDroneReady(drone) {
  if (drone.errorType) return false;
  return Object.values(getDroneSensors(drone)).every(s => s === 'ok');
}

function getStatusClass(drone) {
  if (drone.errorType) return 'error';
  return 'ready';
}

function getStatusLabel(drone) {
  if (drone.errorType) return 'ERROR';
  return 'READY';
}

const SENSOR_KEYS = ['prearm', 'gps', 'rc', 'compass', 'gyro', 'accel'];
const SENSOR_LABELS = {
  prearm: 'PREARM',
  gps: 'GPS',
  rc: 'RC',
  compass: 'COMPASS',
  gyro: 'GYRO',
  accel: 'ACCEL',
};

function getDroneSensors(drone) {
  const sensors = {
    prearm: 'ok',
    gps: 'ok',
    rc: 'ok',
    compass: 'ok',
    gyro: 'ok',
    accel: 'ok',
  };

  if (drone.compassIssue) sensors.compass = 'bad';

  if (drone.errorType) {
    switch (drone.errorType) {
      case 'gyro':
        sensors.gyro = 'bad';
        break;
      case 'yaw':
        sensors.gyro = 'bad';
        sensors.compass = 'bad';
        break;
      case 'mag':
        sensors.compass = 'bad';
        break;
      case 'sd':
        sensors.prearm = 'bad';
        break;
      case 'geofence':
        sensors.gps = 'bad';
        break;
    }
  }

  return sensors;
}

const SOFTWARE_REBOOT_RULES = {
  gyro: { chance: 1.0 },
  sd: { chance: 0.5 },
};

function getErrorMessage(drone) {
  if (drone.errorType) {
    const err = DEMO_ERROR_TYPES.find(e => e.key === drone.errorType);
    return err ? err.status : 'ERROR';
  }
  return null;
}

function canResolveBySoftwareReboot(errorType) {
  return Object.prototype.hasOwnProperty.call(SOFTWARE_REBOOT_RULES, errorType);
}

function trySoftwareReboot(drone) {
  const rule = SOFTWARE_REBOOT_RULES[drone.errorType];
  if (!rule) return false;
  if (Math.random() < rule.chance) {
    restoreDroneToReady(drone);
    return true;
  }
  return false;
}

function buildErrorLogs(drone, errorKey) {
  const err = DEMO_ERROR_TYPES.find(e => e.key === errorKey);
  if (!err) return [];
  const ts = formatLogTimestamp();
  const logs = [
    `${ts} ERROR: ${err.status}`,
    `${ts} PreArm: check failed`,
    `${ts} system_monitor: reporting anomaly`,
  ];
  if (errorKey === 'geofence') {
    logs.push(`${ts} Hint: Geofence → Generate Polygon → Confirm で解消`);
  } else if (canResolveBySoftwareReboot(errorKey)) {
    logs.push(`${ts} Hint: Header [Reboot] でソフトウェアリブート可能`);
  } else {
    logs.push(`${ts} Hint: Statusを右クリックして対処を選択`);
  }
  return logs;
}

function formatLogTimestamp() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  return `[${h}:${m}:${s}]`;
}

function getDroneLogs(drone) {
  if (drone.errorLogs && drone.errorLogs.length) return drone.errorLogs;
  const ts = formatLogTimestamp();
  const logs = [
    `${ts} PreArm: check passed`,
    `${ts} All sensors green`,
    `${ts} system_monitor: nominal`,
  ];
  if (isBatteryLow(drone)) {
    logs.unshift(`${ts} WARNING: Battery voltage low (${drone.volt})`);
  }
  if (drone.compassIssue) {
    logs.unshift(`${ts} WARNING: Compass heading deviation detected`);
  }
  return logs;
}

function renderDroneDetailRow(drone, colspan) {
  const logs = getDroneLogs(drone);
  const sensors = getDroneSensors(drone);
  const hasError = !!drone.errorType;
  return `
    <tr class="drone-detail-row" data-detail-for="${drone.id}">
      <td colspan="${colspan}">
        <div class="drone-detail-panel">
          <div class="drone-detail-logs">
            <div class="drone-detail-heading">LOGS</div>
            <div class="drone-log-lines">
              ${logs.map((line, i) =>
                `<div class="drone-log-line${hasError && i === 0 ? ' error-line' : ''}">${line}</div>`
              ).join('')}
            </div>
          </div>
          <div class="drone-detail-sensors">
            <div class="drone-detail-heading">Sensors</div>
            <div class="sensor-grid">
              ${SENSOR_KEYS.map(key => {
                const ok = sensors[key] === 'ok';
                return `<div class="sensor-chip ${ok ? 'ok' : 'bad'}">${SENSOR_LABELS[key]}</div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function snapshotDroneBaseline(drone) {
  if (!drone.demoBaseline) {
    drone.demoBaseline = {
      volt: drone.volt,
      voltNum: drone.voltNum,
      gps: drone.gps,
      satel: drone.satel,
      head: drone.head,
      headNum: drone.headNum,
      wifi: drone.wifi,
      radio: drone.radio,
      drift: drone.drift,
    };
  }
}

function getNormalHeading(drones) {
  const avg = circularMeanHeading(
    getConnectedDrones(drones || []).map(d => d.headNum ?? parseHeading(d.head)).filter(h => h != null)
  );
  return formatHeading(avg + (Math.random() * 4 - 2));
}

function applyDemoError(drone, errorKey) {
  snapshotDroneBaseline(drone);
  const err = DEMO_ERROR_TYPES.find(e => e.key === errorKey);
  if (!err) return;
  drone.errorType = errorKey;
  drone.status = 'ERROR';
  delete drone.yawRebootAttempted;
  delete drone.yawHeightRaised;

  switch (errorKey) {
    case 'gyro':
      drone.voltNum = 15.8 + Math.random() * 0.3;
      drone.volt = formatVolt(drone.voltNum);
      drone.drift = Math.floor(14000 + Math.random() * 4000) + 'ms';
      break;
    case 'yaw':
      drone.head = '---';
      delete drone.headNum;
      drone.voltNum = 15.9 + Math.random() * 0.2;
      drone.volt = formatVolt(drone.voltNum);
      break;
    case 'mag':
      drone.head = '999°';
      delete drone.headNum;
      break;
    case 'sd':
      drone.drift = 'ERROR';
      drone.wifi = '0.0 Hz';
      break;
    case 'geofence':
      drone.gps = 'OUT OF FENCE';
      drone.satel = Math.floor(3 + Math.random() * 3);
      break;
  }
  drone.errorLogs = buildErrorLogs(drone, errorKey);
}

function restoreDroneToReady(drone) {
  const baseline = drone.demoBaseline;
  drone.status = 'READY';
  drone.errorType = null;
  delete drone.yawRebootAttempted;
  delete drone.yawHeightRaised;
  delete drone.errorLogs;
  delete drone.demoBaseline;

  if (baseline) {
    drone.volt = baseline.volt;
    drone.voltNum = baseline.voltNum;
    drone.gps = baseline.gps;
    drone.satel = baseline.satel;
    drone.head = baseline.head;
    drone.headNum = baseline.headNum;
    drone.wifi = baseline.wifi;
    drone.radio = baseline.radio;
    drone.drift = baseline.drift;
  }
  drone.batteryLow = isBatteryLow(drone);
}

function resolveGeofenceErrors(drones) {
  let count = 0;
  drones.forEach(d => {
    if (d.errorType === 'geofence') {
      restoreDroneToReady(d);
      count++;
    }
  });
  return count;
}

function renderStatusCell(drone) {
  const cls = getStatusClass(drone);
  const label = getStatusLabel(drone);
  const cellCls = drone.errorType
    ? 'status-cell status-cell--error'
    : 'status-cell';
  return `<td class="${cellCls}" data-id="${drone.id}"><span class="status-${cls} status-badge-lg">${label}</span></td>`;
}

const TABLE_COLUMNS_FULL = [
  { key: 'id', label: 'ID', getValue: d => d.id },
  { key: 'status', label: 'Status', getValue: d => d.status },
  { key: 'anim', label: 'Anim', getValue: d => d.anim ? 1 : 0 },
  { key: 'auth', label: 'Auth.', getValue: d => d.auth ? 1 : 0 },
  { key: 'volt', label: 'Volt', getValue: d => d.voltNum ?? parseVolt(d.volt) },
  { key: 'gps', label: 'GPS', getValue: d => d.gps },
  { key: 'satel', label: 'Satel.', getValue: d => d.satel },
  { key: 'alt', label: 'ALT', getValue: d => d.alt },
  { key: 'head', label: 'Head.', getValue: d => d.headNum ?? parseInt(d.head, 10) },
  { key: 'wifi', label: 'WiFi', getValue: d => parseFloat(d.wifi) },
  { key: 'radio', label: 'Radio', getValue: d => parseFloat(d.radio) },
  { key: 'drift', label: 'Drift', getValue: d => parseInt(d.drift, 10) },
];

const TABLE_COLUMNS_COMPACT = [
  { key: 'id', label: 'ID', getValue: d => d.id },
  { key: 'status', label: 'Status', getValue: d => d.status },
  { key: 'volt', label: 'Volt', getValue: d => d.voltNum ?? parseVolt(d.volt) },
  { key: 'gps', label: 'GPS', getValue: d => d.gps },
];

function sortDrones(drones, column, direction) {
  if (!column) return drones;
  const cols = TABLE_COLUMNS_FULL.find(c => c.key === column)
    || TABLE_COLUMNS_COMPACT.find(c => c.key === column);
  if (!cols) return drones;
  const getValue = cols.getValue;
  const sorted = [...drones];
  sorted.sort((a, b) => {
    const va = getValue(a);
    const vb = getValue(b);
    let cmp;
    if (typeof va === 'number' && typeof vb === 'number') {
      cmp = va - vb;
    } else {
      cmp = String(va).localeCompare(String(vb), undefined, { numeric: true });
    }
    return direction === 'desc' ? -cmp : cmp;
  });
  return sorted;
}

function renderSortIcon(column, sortColumn, sortDirection) {
  if (column !== sortColumn) return '<span class="sort-icon">↕</span>';
  return sortDirection === 'asc'
    ? '<span class="sort-icon sort-active">↑</span>'
    : '<span class="sort-icon sort-active">↓</span>';
}

function renderDronesTable(container, drones, options = {}) {
  const {
    showAnim = false,
    showAuth = false,
    compact = false,
    sortColumn = null,
    sortDirection = 'asc',
    expandedDroneId = null,
    showData = true,
  } = options;
  const columns = compact ? TABLE_COLUMNS_COMPACT : TABLE_COLUMNS_FULL;
  const allSelected = showData && drones.length > 0 && drones.every(d => d.selected);
  const someSelected = showData && drones.some(d => d.selected);

  let html = `<div class="drones-table-wrap"><table class="drones-table"><thead><tr>`;
  html += `<th class="th-checkbox">`;
  html += `<input type="checkbox" class="select-all-cb" title="Select all / Deselect all"`;
  html += allSelected ? ' checked' : '';
  html += someSelected && !allSelected ? ' data-indeterminate="true"' : '';
  html += showData ? '' : ' disabled';
  html += `>`;
  html += `</th>`;
  columns.forEach(col => {
    const sortCls = col.key === sortColumn ? ` sort-${sortDirection}` : '';
    html += `<th class="sortable${sortCls}" data-sort="${col.key}">`;
    html += `${col.label}${renderSortIcon(col.key, sortColumn, sortDirection)}`;
    html += `</th>`;
  });
  html += `</tr></thead>`;

  if (!showData) {
    html += `</table><div class="drones-empty"><div class="drones-empty-icon" aria-hidden="true"></div><div class="drones-empty-text">No Data</div></div></div>`;
    container.innerHTML = html;
    return;
  }

  html += `<tbody>`;

  drones.forEach(d => {
    const rowCls = [d.selected ? 'selected' : '', expandedDroneId === d.id ? 'expanded' : '']
      .filter(Boolean).join(' ');
    html += `<tr class="${rowCls}" data-id="${d.id}">`;
    html += `<td><input type="checkbox" class="row-cb" ${d.selected ? 'checked' : ''} data-id="${d.id}"></td>`;
    html += `<td>${d.id}</td>`;
    if (!compact) {
      html += renderStatusCell(d);
      html += `<td>${showAnim ? (d.anim ? '✓' : '☐') : (d.anim ? '<span class="check-icon">✓</span>' : '☐')}</td>`;
      html += `<td>${showAuth ? (d.auth ? '🔒' : '☐') : '<span class="lock-icon">🔒</span>'}</td>`;
      html += `<td class="${isBatteryLow(d) ? 'volt-low' : ''}">${d.volt}</td>`;
      html += `<td>${d.gps}</td>`;
      html += `<td>${d.satel}</td>`;
      html += `<td>${d.alt ?? '-'}</td>`;
      html += `<td>${d.head}</td>`;
      html += `<td>${d.wifi}</td>`;
      html += `<td>${d.radio}</td>`;
      html += `<td>${d.drift}</td>`;
      html += `</tr>`;
      if (expandedDroneId === d.id) {
        html += renderDroneDetailRow(d, columns.length + 1);
      }
    } else {
      html += renderStatusCell(d);
      html += `<td class="${isBatteryLow(d) ? 'volt-low' : ''}">${d.volt}</td>`;
      html += `<td>${d.gps}</td>`;
      html += `</tr>`;
    }
  });

  html += `</tbody></table></div>`;
  container.innerHTML = html;

  const selectAll = container.querySelector('.select-all-cb');
  if (selectAll && selectAll.dataset.indeterminate === 'true') {
    selectAll.indeterminate = true;
  }
}

function buildMapGrid(containerId, size = 10, startNum = 3501) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.style.gridTemplateColumns = `repeat(${size}, 28px)`;
  el.innerHTML = '';
  for (let i = 0; i < size * size; i++) {
    const cell = document.createElement('div');
    cell.className = 'map-cell';
    cell.textContent = startNum + (size * size - 1 - i);
    el.appendChild(cell);
  }
}
