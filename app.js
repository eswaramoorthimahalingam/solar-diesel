const CONFIG = {
  pvCapacityW: 6480,
  moduleCount: 18,
  modulePowerW: 360,
  pumpPowerW: 4386.471,
  pumpHydraulicW: 3728.5,
  pumpRatedSpeedRpm: 3600,
  pumpHeadM: 50,
  batteryNominalWh: 48 * 900,
  minSoc: 20,
  maxSoc: 80,
  batteryChargeLimitW: 5000,
  batteryDischargeLimitW: 5000,
  chargeEfficiency: 0.9,
  dischargeEfficiency: 0.92,
  generatorRatedW: 6000,
  tempCoeffPerC: -0.004,
  fluidDensity: 1000,
  gravity: 9.81,
};

const PROFILES = {
  clear: {
    label: "Clear high sun",
    irradiance: [0, 0, 0, 0, 0, 80, 240, 470, 690, 840, 960, 1000, 980, 900, 760, 560, 310, 110, 0, 0, 0, 0, 0, 0, 0],
    temperature: [18, 18, 17, 17, 17, 18, 20, 23, 26, 29, 31, 33, 34, 34, 32, 30, 27, 24, 22, 21, 20, 20, 19, 19, 18],
  },
  mixed: {
    label: "Mixed clouds",
    irradiance: [0, 0, 0, 0, 0, 50, 180, 390, 610, 430, 820, 700, 520, 880, 620, 340, 210, 70, 0, 0, 0, 0, 0, 0, 0],
    temperature: [17, 17, 17, 16, 16, 18, 20, 22, 24, 25, 28, 29, 28, 30, 29, 27, 24, 22, 20, 19, 18, 18, 18, 17, 17],
  },
  overcast: {
    label: "Low irradiance",
    irradiance: [0, 0, 0, 0, 0, 25, 70, 140, 230, 310, 380, 420, 390, 340, 260, 180, 100, 30, 0, 0, 0, 0, 0, 0, 0],
    temperature: [15, 15, 15, 15, 15, 16, 17, 18, 19, 20, 21, 22, 22, 22, 21, 20, 19, 18, 17, 17, 16, 16, 16, 15, 15],
  },
};

const MPPT = {
  anfis: { label: "ANFIS reference model", efficiency: 0.985 },
  po: { label: "P&O comparison", efficiency: 0.94 },
  none: { label: "No MPPT", efficiency: 0.56 },
};

const MODEL_STORAGE_KEY = "solarDieselPvModel";
const TRAINING_DATA_STORAGE_KEY = "solarDieselTrainingCsv";

const RULES = {
  HIGH_HIGH: { battery: "Discharging", rpm: 0, status: "OFF" },
  HIGH_MEDIUM: { battery: "Charge/Discharge", rpm: 0, status: "OFF" },
  HIGH_LOW: { battery: "Charging", rpm: 0, status: "OFF" },
  MEDIUM_HIGH: { battery: "Discharging", rpm: 0, status: "OFF" },
  MEDIUM_MEDIUM: { battery: "Charge/Discharge", rpm: 2400, status: "ON" },
  MEDIUM_LOW: { battery: "Charging", rpm: 2600, status: "ON" },
  LOW_HIGH: { battery: "Discharging", rpm: 0, status: "OFF" },
  LOW_MEDIUM: { battery: "Charge/Discharge", rpm: 2600, status: "ON" },
  LOW_LOW: { battery: "Charging", rpm: 2800, status: "ON" },
};

let lastRows = [];
let localPvModel = loadStoredModel();

const elements = {
  weatherProfile: document.querySelector("#weatherProfile"),
  mpptMode: document.querySelector("#mpptMode"),
  trainingData: document.querySelector("#trainingData"),
  trainingState: document.querySelector("#trainingState"),
  trainingSummary: document.querySelector("#trainingSummary"),
  trainModel: document.querySelector("#trainModel"),
  loadSampleData: document.querySelector("#loadSampleData"),
  clearModel: document.querySelector("#clearModel"),
  initialSoc: document.querySelector("#initialSoc"),
  initialSocValue: document.querySelector("#initialSocValue"),
  pumpStart: document.querySelector("#pumpStart"),
  pumpRuntime: document.querySelector("#pumpRuntime"),
  fuelRate: document.querySelector("#fuelRate"),
  runSimulation: document.querySelector("#runSimulation"),
  exportCsv: document.querySelector("#exportCsv"),
  scenarioTitle: document.querySelector("#scenarioTitle"),
  controllerState: document.querySelector("#controllerState"),
  waterPumped: document.querySelector("#waterPumped"),
  dieselRuntime: document.querySelector("#dieselRuntime"),
  fuelUsed: document.querySelector("#fuelUsed"),
  finalSoc: document.querySelector("#finalSoc"),
  pvNow: document.querySelector("#pvNow"),
  batteryNow: document.querySelector("#batteryNow"),
  dieselNow: document.querySelector("#dieselNow"),
  pumpNow: document.querySelector("#pumpNow"),
  ruleList: document.querySelector("#ruleList"),
  dispatchChart: document.querySelector("#dispatchChart"),
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatNumber(value, digits = 1) {
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function interpolate(values, hour) {
  const lower = Math.floor(hour);
  const upper = Math.min(values.length - 1, lower + 1);
  const fraction = hour - lower;
  return values[lower] + (values[upper] - values[lower]) * fraction;
}

function classifyPv(powerW) {
  if (powerW < 2160) return "LOW";
  if (powerW < 4320) return "MEDIUM";
  return "HIGH";
}

function classifySoc(soc) {
  if (soc < 20) return "LOW";
  if (soc < 80) return "MEDIUM";
  return "HIGH";
}

function fuzzyRule(pvClass, socClass) {
  return RULES[`${pvClass}_${socClass}`];
}

function baseMppPower(irradiance, temperature, efficiency = MPPT.anfis.efficiency) {
  const tempFactor = 1 + CONFIG.tempCoeffPerC * (temperature - 25);
  const raw = CONFIG.pvCapacityW * (irradiance / 1000) * tempFactor;
  return clamp(raw * efficiency, 0, CONFIG.pvCapacityW);
}

function mppPower(irradiance, temperature, mpptMode) {
  if (mpptMode === "anfis" && localPvModel) {
    return predictLocalPvModel(localPvModel, irradiance, temperature);
  }
  return baseMppPower(irradiance, temperature, MPPT[mpptMode].efficiency);
}

function generatorPowerFromRpm(rpm) {
  if (!rpm) return 0;
  const fraction = clamp((rpm - 2300) / 600, 0, 1);
  return 2600 + fraction * (CONFIG.generatorRatedW - 2600);
}

function rpmForPower(powerW) {
  if (powerW <= 0) return 0;
  const fraction = clamp((powerW - 2600) / (CONFIG.generatorRatedW - 2600), 0, 1);
  return Math.round(2300 + fraction * 600);
}

function pumpFlowM3h() {
  return (CONFIG.pumpHydraulicW / (CONFIG.fluidDensity * CONFIG.gravity * CONFIG.pumpHeadM)) * 3600;
}

function safeLocalStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

function safeLocalStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    // Browser storage can be unavailable in private or locked-down contexts.
  }
}

function safeLocalStorageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    // Nothing to clean up if storage is blocked.
  }
}

function loadStoredModel() {
  const raw = safeLocalStorageGet(MODEL_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.coefficients) || parsed.coefficients.length !== 6) return null;
    return parsed;
  } catch (error) {
    return null;
  }
}

function defaultTrainingCsv() {
  const irradianceValues = [30, 120, 222, 360, 440, 560, 633, 760, 850, 960, 1000];
  const temperatureValues = [15.2, 20.1, 25.2, 30.6, 35.0];
  const rows = ["irradiance_w_m2,temperature_c,max_power_w"];

  irradianceValues.forEach((irradiance) => {
    temperatureValues.forEach((temperature) => {
      const power = baseMppPower(irradiance, temperature, MPPT.anfis.efficiency);
      rows.push(`${irradiance},${temperature},${power.toFixed(1)}`);
    });
  });

  return rows.join("\n");
}

function initializeTrainingUi() {
  const storedCsv = safeLocalStorageGet(TRAINING_DATA_STORAGE_KEY);
  elements.trainingData.value = storedCsv || defaultTrainingCsv();
  renderTrainingStatus();
}

function parseTrainingCsv(csv) {
  return csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/[,;\t ]+/).map(Number))
    .filter((values) => values.length >= 3 && values.every(Number.isFinite))
    .map(([irradiance, temperature, power]) => ({ irradiance, temperature, power }));
}

function featureVector(irradiance, temperature) {
  const g = clamp(irradiance, 0, 1200) / 1000;
  const t = (clamp(temperature, -10, 60) - 25) / 25;
  return [1, g, t, g * t, g * g, t * t];
}

function trainPvModel(samples) {
  if (samples.length < 6) {
    throw new Error("Use at least 6 numeric training rows.");
  }

  const size = 6;
  const matrix = Array.from({ length: size }, () => Array(size).fill(0));
  const vector = Array(size).fill(0);

  samples.forEach((sample) => {
    const features = featureVector(sample.irradiance, sample.temperature);
    const target = clamp(sample.power, 0, CONFIG.pvCapacityW) / CONFIG.pvCapacityW;

    for (let row = 0; row < size; row += 1) {
      vector[row] += features[row] * target;
      for (let column = 0; column < size; column += 1) {
        matrix[row][column] += features[row] * features[column];
      }
    }
  });

  for (let i = 0; i < size; i += 1) matrix[i][i] += 1e-6;

  const coefficients = solveLinearSystem(matrix, vector);
  const errors = samples.map((sample) => predictLocalPvModel({ coefficients }, sample.irradiance, sample.temperature) - sample.power);
  const rmse = Math.sqrt(errors.reduce((sum, error) => sum + error * error, 0) / errors.length);

  return {
    coefficients,
    rmse,
    samples: samples.length,
    trainedAt: new Date().toISOString(),
  };
}

function solveLinearSystem(matrix, vector) {
  const size = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    }

    if (Math.abs(augmented[pivot][column]) < 1e-12) {
      throw new Error("Training data is too repetitive. Add rows with different irradiance and temperature.");
    }

    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    const divisor = augmented[column][column];
    for (let item = column; item <= size; item += 1) augmented[column][item] /= divisor;

    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = augmented[row][column];
      for (let item = column; item <= size; item += 1) {
        augmented[row][item] -= factor * augmented[column][item];
      }
    }
  }

  return augmented.map((row) => row[size]);
}

function predictLocalPvModel(model, irradiance, temperature) {
  const features = featureVector(irradiance, temperature);
  const normalizedPower = model.coefficients.reduce((sum, coefficient, index) => sum + coefficient * features[index], 0);
  return clamp(normalizedPower * CONFIG.pvCapacityW, 0, CONFIG.pvCapacityW);
}

function renderTrainingStatus(message = "") {
  if (localPvModel) {
    elements.trainingState.textContent = "Trained";
    elements.trainingSummary.textContent =
      message || `Local model active: ${localPvModel.samples} samples, RMSE ${formatNumber(localPvModel.rmse, 1)} W.`;
  } else {
    elements.trainingState.textContent = "Built-in";
    elements.trainingSummary.textContent = message || "Paste measured PV data, train locally, then run the day again.";
  }
}

function trainFromTextarea() {
  const samples = parseTrainingCsv(elements.trainingData.value);
  try {
    localPvModel = trainPvModel(samples);
    safeLocalStorageSet(MODEL_STORAGE_KEY, JSON.stringify(localPvModel));
    safeLocalStorageSet(TRAINING_DATA_STORAGE_KEY, elements.trainingData.value);
    renderTrainingStatus(`Local model trained with ${localPvModel.samples} samples. RMSE ${formatNumber(localPvModel.rmse, 1)} W.`);
    run();
  } catch (error) {
    renderTrainingStatus(error.message);
  }
}

function loadSampleTrainingData() {
  elements.trainingData.value = defaultTrainingCsv();
  safeLocalStorageSet(TRAINING_DATA_STORAGE_KEY, elements.trainingData.value);
  renderTrainingStatus("Sample PV training data loaded. Train the model to use it.");
}

function clearLocalModel() {
  localPvModel = null;
  safeLocalStorageRemove(MODEL_STORAGE_KEY);
  renderTrainingStatus("Built-in ANFIS approximation is active.");
  run();
}

function getInputs() {
  return {
    profileKey: elements.weatherProfile.value,
    mpptMode: elements.mpptMode.value,
    initialSoc: Number(elements.initialSoc.value),
    pumpStart: Number(elements.pumpStart.value),
    pumpRuntime: Number(elements.pumpRuntime.value),
    fuelRate: Number(elements.fuelRate.value),
  };
}

function simulateDay(inputs) {
  const profile = PROFILES[inputs.profileKey];
  const dt = 0.25;
  const minBatteryWh = CONFIG.batteryNominalWh * (CONFIG.minSoc / 100);
  const maxBatteryWh = CONFIG.batteryNominalWh * (CONFIG.maxSoc / 100);
  let batteryWh = CONFIG.batteryNominalWh * (inputs.initialSoc / 100);
  let lastRule = null;
  const rows = [];

  for (let hour = 0; hour < 24; hour += dt) {
    const irradiance = interpolate(profile.irradiance, hour);
    const temperature = interpolate(profile.temperature, hour);
    const pvW = mppPower(irradiance, temperature, inputs.mpptMode);
    const pumpOn = hour >= inputs.pumpStart && hour < inputs.pumpStart + inputs.pumpRuntime;
    const loadW = pumpOn ? CONFIG.pumpPowerW : 0;
    const socBefore = (batteryWh / CONFIG.batteryNominalWh) * 100;
    const pvClass = classifyPv(pvW);
    const socClass = classifySoc(socBefore);
    const rule = fuzzyRule(pvClass, socClass);
    lastRule = { pvClass, socClass, ...rule };

    let pvToLoadW = Math.min(pvW, loadW);
    let loadGapW = Math.max(0, loadW - pvToLoadW);
    let batteryToLoadW = 0;
    let pvToBatteryW = 0;
    let generatorToLoadW = 0;
    let generatorToBatteryW = 0;
    let generatorW = 0;
    let generatorRpm = 0;
    let batteryMode = "Idle";

    const allowBatteryDischarge = rule.battery !== "Charging" && socBefore > CONFIG.minSoc;
    if (loadGapW > 0 && allowBatteryDischarge) {
      const availableDischargeW = ((batteryWh - minBatteryWh) * CONFIG.dischargeEfficiency) / dt;
      batteryToLoadW = clamp(loadGapW, 0, Math.min(CONFIG.batteryDischargeLimitW, availableDischargeW));
      batteryWh -= (batteryToLoadW * dt) / CONFIG.dischargeEfficiency;
      loadGapW -= batteryToLoadW;
      if (batteryToLoadW > 10) batteryMode = "Discharging";
    }

    const fuzzyGeneratorW = pumpOn ? generatorPowerFromRpm(rule.rpm) : 0;
    if (pumpOn && (loadGapW > 0 || fuzzyGeneratorW > 0)) {
      generatorW = Math.min(CONFIG.generatorRatedW, Math.max(loadGapW, fuzzyGeneratorW));
      generatorToLoadW = Math.min(loadGapW, generatorW);
      loadGapW -= generatorToLoadW;
      const spareGeneratorW = Math.max(0, generatorW - generatorToLoadW);
      if (batteryWh < maxBatteryWh && (rule.battery === "Charging" || socBefore < 45)) {
        const chargeRoomW = ((maxBatteryWh - batteryWh) / CONFIG.chargeEfficiency) / dt;
        generatorToBatteryW = Math.min(spareGeneratorW, CONFIG.batteryChargeLimitW, chargeRoomW);
        batteryWh += generatorToBatteryW * dt * CONFIG.chargeEfficiency;
      }
      generatorRpm = Math.max(rule.rpm, rpmForPower(generatorW));
    }

    const remainingPvW = Math.max(0, pvW - pvToLoadW);
    if (remainingPvW > 0 && batteryWh < maxBatteryWh) {
      const chargeRoomW = ((maxBatteryWh - batteryWh) / CONFIG.chargeEfficiency) / dt;
      pvToBatteryW = Math.min(remainingPvW, CONFIG.batteryChargeLimitW, chargeRoomW);
      batteryWh += pvToBatteryW * dt * CONFIG.chargeEfficiency;
      if (pvToBatteryW > 10) batteryMode = batteryMode === "Discharging" ? "Balancing" : "Charging";
    }

    batteryWh = clamp(batteryWh, minBatteryWh, CONFIG.batteryNominalWh);
    const servedW = pvToLoadW + batteryToLoadW + generatorToLoadW;
    const pumpFraction = loadW > 0 ? clamp(servedW / loadW, 0, 1) : 0;
    const pumpSpeed = loadW > 0 ? CONFIG.pumpRatedSpeedRpm * Math.sqrt(pumpFraction) : 0;
    const busVoltage = loadW > 0 ? 240 * pumpFraction : 240;
    const socAfter = (batteryWh / CONFIG.batteryNominalWh) * 100;

    rows.push({
      hour,
      irradiance,
      temperature,
      pvW,
      loadW,
      pvToLoadW,
      pvToBatteryW,
      batteryToLoadW,
      generatorToLoadW,
      generatorToBatteryW,
      generatorW,
      generatorRpm,
      batteryMode,
      pumpSpeed,
      busVoltage,
      soc: socAfter,
      deficitW: Math.max(0, loadW - servedW),
      waterM3: pumpFlowM3h() * pumpFraction * dt,
      pvClass,
      socClass,
      rule,
    });
  }

  const totals = rows.reduce(
    (acc, row) => {
      acc.pvKWh += (row.pvW * dt) / 1000;
      acc.loadKWh += (row.loadW * dt) / 1000;
      acc.generatorKWh += (row.generatorW * dt) / 1000;
      acc.generatorLoadKWh += (row.generatorToLoadW * dt) / 1000;
      acc.deficitKWh += (row.deficitW * dt) / 1000;
      acc.dieselRuntime += row.generatorW > 50 ? dt : 0;
      acc.waterM3 += row.waterM3;
      return acc;
    },
    { pvKWh: 0, loadKWh: 0, generatorKWh: 0, generatorLoadKWh: 0, deficitKWh: 0, dieselRuntime: 0, waterM3: 0 }
  );

  return {
    rows,
    totals,
    finalSoc: rows.at(-1).soc,
    midpoint: pickPumpMidpoint(rows, inputs),
    lastRule,
  };
}

function pickPumpMidpoint(rows, inputs) {
  const target = inputs.pumpStart + inputs.pumpRuntime / 2;
  return rows.reduce((closest, row) => {
    return Math.abs(row.hour - target) < Math.abs(closest.hour - target) ? row : closest;
  }, rows[0]);
}

function renderRules() {
  const visibleRules = [
    "HIGH + HIGH SOC: battery may discharge, VSDG off.",
    "HIGH + LOW SOC: battery charges, VSDG off.",
    "MEDIUM + MEDIUM SOC: VSDG low speed support.",
    "MEDIUM + LOW SOC: VSDG medium speed, battery protected.",
    "LOW + MEDIUM SOC: VSDG medium speed support.",
    "LOW + LOW SOC: VSDG high speed support.",
  ];
  elements.ruleList.innerHTML = visibleRules.map((rule) => `<li>${rule}</li>`).join("");
}

function renderResults(result, inputs) {
  const profile = PROFILES[inputs.profileKey];
  const mpptLabel = inputs.mpptMode === "anfis" && localPvModel ? "Trained ANFIS reference model" : MPPT[inputs.mpptMode].label;
  const fuelLitres = result.totals.generatorKWh * inputs.fuelRate;
  const midpoint = result.midpoint;
  const lastDecision = midpoint.rule.status === "ON" ? "VSDG on" : "PV/Battery";

  elements.scenarioTitle.textContent = `${profile.label}, ${mpptLabel}`;
  elements.controllerState.textContent = lastDecision;
  elements.waterPumped.textContent = `${formatNumber(result.totals.waterM3, 1)} m3`;
  elements.dieselRuntime.textContent = `${formatNumber(result.totals.dieselRuntime, 2)} h`;
  elements.fuelUsed.textContent = `${formatNumber(fuelLitres, 2)} L`;
  elements.finalSoc.textContent = `${formatNumber(result.finalSoc, 0)}%`;

  elements.pvNow.textContent = `${formatNumber(midpoint.pvW / 1000, 1)} kW`;
  elements.batteryNow.textContent = midpoint.batteryMode;
  elements.dieselNow.textContent = midpoint.generatorRpm > 0 ? `${Math.round(midpoint.generatorRpm)} rpm` : "Off";
  elements.pumpNow.textContent = `${Math.round(midpoint.pumpSpeed)} rpm`;

  drawChart(result.rows);
}

function drawChart(rows) {
  const canvas = elements.dispatchChart;
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const cssWidth = canvas.clientWidth || 900;
  const cssHeight = canvas.clientHeight || 360;
  canvas.width = cssWidth * ratio;
  canvas.height = cssHeight * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, cssWidth, cssHeight);

  const padding = { left: 54, right: 44, top: 28, bottom: 44 };
  const width = cssWidth - padding.left - padding.right;
  const height = cssHeight - padding.top - padding.bottom;
  const maxPower = Math.max(CONFIG.generatorRatedW, CONFIG.pvCapacityW, CONFIG.pumpPowerW);

  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, cssWidth, cssHeight);
  context.strokeStyle = "#d8dde3";
  context.lineWidth = 1;
  context.fillStyle = "#626a73";
  context.font = "12px Segoe UI, Arial";

  for (let i = 0; i <= 4; i += 1) {
    const y = padding.top + (height / 4) * i;
    context.beginPath();
    context.moveTo(padding.left, y);
    context.lineTo(padding.left + width, y);
    context.stroke();
    const kw = ((maxPower / 1000) * (4 - i)) / 4;
    context.fillText(`${formatNumber(kw, 1)} kW`, 8, y + 4);
  }

  for (let hour = 0; hour <= 24; hour += 4) {
    const x = padding.left + (hour / 24) * width;
    context.beginPath();
    context.moveTo(x, padding.top);
    context.lineTo(x, padding.top + height);
    context.stroke();
    context.fillText(`${hour}:00`, x - 14, padding.top + height + 25);
  }

  drawSeries(context, rows, (row) => row.pvW, maxPower, padding, width, height, "#258456", "PV");
  drawSeries(context, rows, (row) => row.loadW, maxPower, padding, width, height, "#208b9a", "Load");
  drawSeries(context, rows, (row) => row.generatorW, maxPower, padding, width, height, "#d64f3f", "VSDG");
  drawSeries(context, rows, (row) => (row.soc / 100) * maxPower, maxPower, padding, width, height, "#2364aa", "SOC");

  const legend = [
    ["PV", "#258456"],
    ["Load", "#208b9a"],
    ["VSDG", "#d64f3f"],
    ["SOC", "#2364aa"],
  ];
  legend.forEach(([label, color], index) => {
    const x = padding.left + index * 86;
    context.fillStyle = color;
    context.fillRect(x, 10, 20, 4);
    context.fillStyle = "#181a1f";
    context.fillText(label, x + 27, 15);
  });

  context.fillStyle = "#626a73";
  context.fillText("SOC is scaled to the power axis for readability.", padding.left + 355, 15);
}

function drawSeries(context, rows, accessor, maxValue, padding, width, height, color) {
  context.beginPath();
  rows.forEach((row, index) => {
    const x = padding.left + (row.hour / 24) * width;
    const y = padding.top + height - (accessor(row) / maxValue) * height;
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  });
  context.strokeStyle = color;
  context.lineWidth = 3;
  context.stroke();
}

function run() {
  const inputs = getInputs();
  const result = simulateDay(inputs);
  lastRows = result.rows;
  renderResults(result, inputs);
}

function exportCsv() {
  if (!lastRows.length) run();
  const header = [
    "hour",
    "irradiance_w_m2",
    "temperature_c",
    "pv_model",
    "pv_w",
    "load_w",
    "battery_mode",
    "generator_w",
    "generator_rpm",
    "pump_rpm",
    "bus_voltage",
    "soc_percent",
    "water_m3",
  ];
  const pvModelName = elements.mpptMode.value === "anfis" && localPvModel ? "trained_anfis" : elements.mpptMode.value;
  const lines = lastRows.map((row) =>
    [
      row.hour.toFixed(2),
      row.irradiance.toFixed(1),
      row.temperature.toFixed(1),
      pvModelName,
      row.pvW.toFixed(1),
      row.loadW.toFixed(1),
      row.batteryMode,
      row.generatorW.toFixed(1),
      row.generatorRpm.toFixed(0),
      row.pumpSpeed.toFixed(0),
      row.busVoltage.toFixed(1),
      row.soc.toFixed(1),
      row.waterM3.toFixed(3),
    ].join(",")
  );
  const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "solar-diesel-dispatch-output.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

elements.initialSoc.addEventListener("input", () => {
  elements.initialSocValue.textContent = `${elements.initialSoc.value}%`;
});

elements.runSimulation.addEventListener("click", run);
elements.exportCsv.addEventListener("click", exportCsv);
elements.trainModel.addEventListener("click", trainFromTextarea);
elements.loadSampleData.addEventListener("click", loadSampleTrainingData);
elements.clearModel.addEventListener("click", clearLocalModel);
window.addEventListener("resize", () => {
  if (lastRows.length) drawChart(lastRows);
});

initializeTrainingUi();
renderRules();
run();
