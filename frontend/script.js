// Sharna Healthcare Frontend Logic

const STORAGE_KEYS = {
    API_URL: "diacare_api_url",
    HISTORY: "diacare_prediction_history",
    THEME: "diacare_theme"
};

const SAMPLE_PROFILES = {
    low: { Pregnancies: 1, Glucose: 88, BloodPressure: 68, SkinThickness: 20, Insulin: 75, BMI: 22.4, DiabetesPedigreeFunction: 0.245, Age: 26 },
    moderate: { Pregnancies: 3, Glucose: 124, BloodPressure: 82, SkinThickness: 29, Insulin: 130, BMI: 28.6, DiabetesPedigreeFunction: 0.52, Age: 39 },
    high: { Pregnancies: 6, Glucose: 168, BloodPressure: 88, SkinThickness: 38, Insulin: 210, BMI: 36.2, DiabetesPedigreeFunction: 0.895, Age: 52 }
};

const LIFESTYLE_SAMPLES = {
    low: {
        age: 28, sex: "female", height: 165, weight: 60, waist: "normal",
        family: "none", sugary: "rarely", active: true, produce: true, bp: false, gestational: false,
        symptoms: []
    },
    moderate: {
        age: 44, sex: "male", height: 175, weight: 86, waist: "moderate",
        family: "second_degree", sugary: "sometimes", active: false, produce: true, bp: false, gestational: false,
        symptoms: ["Unexplained fatigue"]
    },
    high: {
        age: 54, sex: "female", height: 162, weight: 88, waist: "high",
        family: "first_degree", sugary: "daily", active: false, produce: false, bp: true, gestational: true,
        symptoms: ["Frequent urination", "Excessive thirst", "Unexplained fatigue"]
    }
};

let lastPatientData = null;
let lastPrediction = null;
let chatHistory = [];
let featureImportanceChart = null;
let outcomeDistChart = null;
let averagesBarChart = null;
let historyTrendChart = null;
let datasetStatsLoaded = false;

function getDefaultApiUrl() {
    const cfg = window.DIACARE_CONFIG || {};
    const host = window.location.hostname;
    const isLocal = host === "localhost" || host === "127.0.0.1" || window.location.protocol === "file:";
    return isLocal
        ? (cfg.LOCAL_API_URL || "http://127.0.0.1:5000")
        : (cfg.PRODUCTION_API_URL || "https://diabetes-prediction-ml-o4zt.onrender.com");
}

function getApiBaseUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.API_URL);
    return (saved || getDefaultApiUrl()).replace(/\/+$/, "");
}

// --- Toast Notifications ---
function showToast(message, type = "info") {
    const container = document.getElementById("toast-container");
    const toast = document.createElement("div");
    const colors = {
        success: "bg-emerald-700 text-white",
        error: "bg-rose-700 text-white",
        info: "bg-[#1b2a4a] text-white border border-[#2d4473]"
    };
    toast.className = `pointer-events-auto px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg animate-fade-up ${colors[type] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = "0";
        toast.style.transition = "opacity 0.25s ease";
        setTimeout(() => toast.remove(), 250);
    }, 2800);
}

// --- Theme (Dark / Light) ---
function applyTheme(theme) {
    const html = document.documentElement;
    const moon = document.getElementById("theme-icon-moon");
    const sun = document.getElementById("theme-icon-sun");
    if (theme === "dark") {
        html.classList.add("dark");
        moon?.classList.add("hidden");
        sun?.classList.remove("hidden");
    } else {
        html.classList.remove("dark");
        moon?.classList.remove("hidden");
        sun?.classList.add("hidden");
    }
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
    if (lastPrediction?.feature_importances) renderFeatureImportanceChart(lastPrediction.feature_importances);
    if (datasetStatsLoaded) loadDatasetStats();
}

function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    applyTheme(saved || (prefersDark ? "dark" : "light"));
}

// --- Mode Switcher (No Lab vs Lab Report) ---
function switchScreeningMode(mode) {
    const lsForm = document.getElementById("lifestyle-form");
    const labForm = document.getElementById("prediction-form");
    const btnLs = document.getElementById("mode-btn-lifestyle");
    const btnLab = document.getElementById("mode-btn-lab");

    const activeCls = "mode-switch-btn py-2 px-3 rounded-lg text-xs font-bold bg-[#1b2a4a] text-white shadow-sm transition flex items-center justify-center gap-1.5";
    const idleCls = "mode-switch-btn py-2 px-3 rounded-lg text-xs font-semibold text-[#475467] dark:text-[#b7c9d4] hover:text-[#101828] dark:hover:text-white transition flex items-center justify-center gap-1.5";

    if (mode === "lifestyle") {
        lsForm.classList.remove("hidden");
        labForm.classList.add("hidden");
        btnLs.className = activeCls;
        btnLab.className = idleCls;
    } else {
        labForm.classList.remove("hidden");
        lsForm.classList.add("hidden");
        btnLab.className = activeCls;
        btnLs.className = idleCls;
    }
}

// --- Lifestyle Helpers ---
function computeLifestyleBmi() {
    const h = parseFloat(document.getElementById("ls-height").value);
    const w = parseFloat(document.getElementById("ls-weight").value);
    const pill = document.getElementById("ls-bmi-pill");
    if (h > 0 && w > 0) {
        const bmi = Number((w / Math.pow(h / 100, 2)).toFixed(1));
        pill.textContent = `BMI: ${bmi}`;
        return bmi;
    }
    pill.textContent = "BMI: —";
    return 24.0;
}

function applyLifestyleSample(key) {
    const s = LIFESTYLE_SAMPLES[key];
    if (!s) return;
    document.getElementById("ls-age").value = s.age;
    document.getElementById("ls-sex").value = s.sex;
    document.getElementById("ls-height").value = s.height;
    document.getElementById("ls-weight").value = s.weight;
    document.getElementById("ls-waist").value = s.waist;
    document.getElementById("ls-family").value = s.family;
    document.getElementById("ls-sugary").value = s.sugary;
    document.getElementById("ls-active").checked = s.active;
    document.getElementById("ls-produce").checked = s.produce;
    document.getElementById("ls-bp").checked = s.bp;
    document.getElementById("ls-gestational").checked = s.gestational;
    document.getElementById("ls-gestational-row").classList.toggle("hidden", s.sex !== "female");
    document.querySelectorAll(".ls-symptom").forEach(cb => {
        cb.checked = s.symptoms.includes(cb.value);
    });
    computeLifestyleBmi();
}

// --- Live Metric Badges & Sliders (Lab Mode) ---
function updateLiveBadge(metric, val) {
    const badge = document.getElementById(`live-badge-${metric}`);
    if (!badge) return;
    if (Number.isNaN(val)) {
        badge.textContent = "—";
        badge.className = "px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300";
        return;
    }

    let status = "Normal";
    let cls = "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300";

    if (metric === "Glucose") {
        if (val >= 140) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
        else if (val >= 100) { status = "Borderline"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
    } else if (metric === "BMI") {
        if (val >= 30) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
        else if (val >= 25) { status = "Overweight"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
    } else if (metric === "BloodPressure") {
        if (val >= 90) { status = "High"; cls = "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"; }
        else if (val >= 80) { status = "Elevated"; cls = "bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300"; }
    }

    badge.textContent = status;
    badge.className = `px-1.5 py-0.5 rounded text-[10px] font-semibold ${cls}`;
}

function bindSliderAndInput(inputId, sliderId, metricName) {
    const input = document.getElementById(inputId);
    const slider = document.getElementById(sliderId);
    if (!input || !slider) return;

    slider.addEventListener("input", () => {
        input.value = slider.value;
        updateLiveBadge(metricName, parseFloat(slider.value));
    });
    input.addEventListener("input", () => {
        const v = parseFloat(input.value);
        if (!Number.isNaN(v)) slider.value = v;
        updateLiveBadge(metricName, v);
    });
}

// --- API Health Check ---
async function checkBackendHealth() {
    const dot = document.getElementById("api-status-dot");
    const text = document.getElementById("api-status-text");
    const pill = document.getElementById("api-status-pill");

    dot.className = "w-2 h-2 rounded-full bg-amber-400 animate-pulse";
    text.textContent = "Checking API...";

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(`${getApiBaseUrl()}/health`, { signal: controller.signal });
        clearTimeout(timer);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.status === "healthy") {
            dot.className = "w-2 h-2 rounded-full bg-emerald-500";
            text.textContent = "API Online";
            pill.className = "flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800";
            return true;
        }
        throw new Error("Unhealthy");
    } catch {
        dot.className = "w-2 h-2 rounded-full bg-rose-500";
        text.textContent = "API Offline / Cold";
        pill.className = "flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800";
        return false;
    }
}

// --- Tabs ---
function switchTab(tabName) {
    document.querySelectorAll(".tab-panel").forEach(panel => panel.classList.add("hidden"));
    document.getElementById(`tab-${tabName}`)?.classList.remove("hidden");

    document.querySelectorAll(".tab-nav-btn").forEach(btn => {
        const active = btn.dataset.tab === tabName;
        btn.className = active
            ? "tab-nav-btn px-4 py-1.5 rounded-lg text-sm font-semibold bg-white dark:bg-[#0d1722] text-[#101828] dark:text-white shadow-sm transition"
            : "tab-nav-btn px-4 py-1.5 rounded-lg text-sm font-medium text-[#475467] dark:text-[#b7c9d4] hover:text-[#101828] dark:hover:text-white transition";
    });

    if (tabName === "insights" && !datasetStatsLoaded) {
        loadDatasetStats();
    }
    if (tabName === "history") {
        renderHistory();
    }
}

function fillForm(values) {
    const form = document.getElementById("prediction-form");
    Object.entries(values).forEach(([key, val]) => {
        const input = form.elements.namedItem(key);
        if (input) input.value = val;
    });
    if (values.Glucose !== undefined) {
        document.getElementById("glucose-slider").value = values.Glucose;
        updateLiveBadge("Glucose", values.Glucose);
    }
    if (values.BMI !== undefined) {
        document.getElementById("bmi-slider").value = values.BMI;
        updateLiveBadge("BMI", values.BMI);
    }
    if (values.BloodPressure !== undefined) {
        document.getElementById("bp-slider").value = values.BloodPressure;
        updateLiveBadge("BloodPressure", values.BloodPressure);
    }
}

function getStatusBadgeStyle(status) {
    if (status === "High") return "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800";
    if (status === "Borderline" || status === "Elevated") return "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800";
    return "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800";
}

function renderPredictionResult(data) {
    document.getElementById("result-empty-state").classList.add("hidden");
    document.getElementById("result-container").classList.remove("hidden");

    const diabeticProb = data.confidence_scores.Diabetic * 100;
    const nonDiabeticProb = data.confidence_scores["Non-Diabetic"] * 100;
    const isDiabetic = data.prediction_label === "Diabetic";
    const tier = data.risk_tier || (isDiabetic ? "High" : "Low");

    const circle = document.getElementById("gauge-circle");
    const offset = 314.16 - (314.16 * Math.min(100, Math.max(0, diabeticProb))) / 100;
    circle.style.strokeDashoffset = offset.toFixed(2);
    circle.style.stroke = diabeticProb >= 50 ? "#e11d48" : diabeticProb >= 25 ? "#d97706" : "#0e7c86";
    document.getElementById("gauge-percent").textContent = `${diabeticProb.toFixed(1)}%`;

    document.getElementById("bar-non-diabetic").style.width = `${nonDiabeticProb.toFixed(1)}%`;
    document.getElementById("bar-diabetic").style.width = `${diabeticProb.toFixed(1)}%`;
    document.getElementById("label-non-diabetic").textContent = `Lower Risk: ${nonDiabeticProb.toFixed(1)}%`;
    document.getElementById("label-diabetic").textContent = `Elevated Risk: ${diabeticProb.toFixed(1)}%`;

    const outcomeBadge = document.getElementById("outcome-badge");
    outcomeBadge.textContent = data.screening_mode === "lifestyle_no_lab"
        ? (isDiabetic ? "Elevated Screening Risk" : "Lower Screening Risk")
        : data.prediction_label;
    outcomeBadge.className = isDiabetic
        ? "px-3 py-1 rounded-full text-xs font-bold bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300"
        : "px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300";

    const tierBadge = document.getElementById("risk-tier-badge");
    tierBadge.textContent = `${tier} Risk Tier`;
    tierBadge.className = `px-3 py-1 rounded-full text-xs font-semibold border ${getStatusBadgeStyle(
        tier === "Very High" || tier === "High" ? "High" : tier === "Moderate" ? "Borderline" : "Normal"
    )}`;

    const lsBadge = document.getElementById("lifestyle-points-badge");
    if (data.lifestyle_score !== undefined) {
        lsBadge.textContent = `CDC/FINDRISC Score: ${data.lifestyle_score} / ${data.max_lifestyle_score} pts`;
        lsBadge.classList.remove("hidden");
    } else {
        lsBadge.classList.add("hidden");
    }

    document.getElementById("result-headline").textContent = isDiabetic
        ? "Elevated Diabetes Risk Detected"
        : "Lower Diabetes Risk Profile";

    document.getElementById("result-subtext").textContent = data.screening_mode === "lifestyle_no_lab"
        ? "Combined CDC/ADA/FINDRISC lifestyle scoring with XGBoost proxy estimation. Confirm with an HbA1c or fasting glucose test if elevated."
        : (isDiabetic
            ? "Several clinical lab markers suggest elevated risk. Consider scheduling confirmatory HbA1c or fasting glucose testing."
            : "Your clinical lab profile leans Non-Diabetic. Continue routine preventive checkups.");

    const priorityOrder = { High: 0, Borderline: 1, Elevated: 1, Normal: 2 };
    const sortedFeatures = [...(data.feature_analysis || [])].sort(
        (a, b) => (priorityOrder[a.status] ?? 3) - (priorityOrder[b.status] ?? 3)
    );

    const grid = document.getElementById("feature-analysis-grid");
    grid.innerHTML = "";
    sortedFeatures.forEach(item => {
        const card = document.createElement("div");
        card.className = "p-3.5 rounded-xl border border-[#dce9eb] dark:border-[#1f3347] bg-[#f5fafa] dark:bg-[#162434]/60";
        card.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-1">
                <span class="text-xs font-bold text-[#101828] dark:text-slate-200">${escapeHtml(item.feature)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusBadgeStyle(item.status)}">${escapeHtml(item.status)}</span>
            </div>
            <p class="text-sm font-extrabold text-[#101828] dark:text-white tabular-nums">${escapeHtml(String(item.value))} <span class="text-xs font-normal text-[#475467] dark:text-[#94a3b8]">${escapeHtml(item.unit)}</span></p>
            <p class="text-[11px] text-[#475467] dark:text-[#94a3b8] mt-0.5 leading-snug">${escapeHtml(item.note)}</p>
        `;
        grid.appendChild(card);
    });

    const recList = document.getElementById("recommendations-list");
    recList.innerHTML = "";
    (data.recommendations || []).forEach(rec => {
        const li = document.createElement("li");
        li.className = "flex items-start gap-2.5";
        li.innerHTML = `
            <input type="checkbox" class="mt-1 rounded border-[#bfd5d8] accent-[#0e7c86] cursor-pointer">
            <span>${escapeHtml(rec)}</span>
        `;
        recList.appendChild(li);
    });

    renderFeatureImportanceChart(data.feature_importances || []);
    document.getElementById("chat-context-badge").textContent = `Linked: ${data.prediction_label} (${diabeticProb.toFixed(0)}%)`;
}

function getChartColors() {
    const isDark = document.documentElement.classList.contains("dark");
    return {
        text: isDark ? "#b7c9d4" : "#475467",
        grid: isDark ? "#1f3347" : "#edf5f6"
    };
}

function renderFeatureImportanceChart(importances) {
    const ctx = document.getElementById("feature-importance-chart");
    if (!ctx || !importances.length) return;
    const c = getChartColors();

    if (featureImportanceChart) featureImportanceChart.destroy();
    featureImportanceChart = new Chart(ctx, {
        type: "bar",
        data: {
            labels: importances.map(i => i.feature),
            datasets: [{
                label: "Weight (%)",
                data: importances.map(i => Number((i.importance * 100).toFixed(1))),
                backgroundColor: "#0e7c86",
                borderRadius: 6
            }]
        },
        options: {
            indexAxis: "y",
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                x: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.text } },
                y: { grid: { display: false }, ticks: { color: c.text, font: { size: 11 } } }
            }
        }
    });
}

// --- Dataset Insights ---
async function loadDatasetStats() {
    try {
        const res = await fetch(`${getApiBaseUrl()}/dataset-stats`);
        if (!res.ok) throw new Error("Failed to load stats");
        const data = await res.json();
        const stats = data.stats || {};
        const c = getChartColors();

        document.getElementById("stat-total-records").textContent = stats.total_records ?? "—";
        document.getElementById("stat-diabetic-rate").textContent = stats.diabetic_rate_pct != null ? `${stats.diabetic_rate_pct}%` : "—";
        document.getElementById("stat-counts-sub").textContent = `${stats.diabetic_count ?? 0} Diabetic / ${stats.non_diabetic_count ?? 0} Non-Diabetic`;

        const distCtx = document.getElementById("outcome-dist-chart");
        if (outcomeDistChart) outcomeDistChart.destroy();
        outcomeDistChart = new Chart(distCtx, {
            type: "doughnut",
            data: {
                labels: ["Non-Diabetic", "Diabetic"],
                datasets: [{
                    data: [stats.non_diabetic_count || 0, stats.diabetic_count || 0],
                    backgroundColor: ["#0e7c86", "#e11d48"],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: c.text } } }
            }
        });

        const avg = stats.averages_by_outcome || {};
        const metrics = ["Glucose", "BMI", "BloodPressure", "Age", "Insulin"];
        const barCtx = document.getElementById("averages-bar-chart");
        if (averagesBarChart) averagesBarChart.destroy();
        averagesBarChart = new Chart(barCtx, {
            type: "bar",
            data: {
                labels: metrics,
                datasets: [
                    { label: "Non-Diabetic Avg", data: metrics.map(m => avg.non_diabetic?.[m] || 0), backgroundColor: "#0e7c86", borderRadius: 6 },
                    { label: "Diabetic Avg", data: metrics.map(m => avg.diabetic?.[m] || 0), backgroundColor: "#e11d48", borderRadius: 6 }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: c.text } } },
                scales: {
                    x: { grid: { display: false }, ticks: { color: c.text } },
                    y: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.text } }
                }
            }
        });

        datasetStatsLoaded = true;
    } catch (err) {
        console.error("Dataset stats error:", err);
    }
}

// --- History ---
function getHistory() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY) || "[]"); }
    catch { return []; }
}

function saveToHistory(patientData, predictionData) {
    const history = getHistory();
    history.unshift({ id: Date.now(), timestamp: new Date().toLocaleString(), patient: patientData, prediction: predictionData });
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history.slice(0, 20)));
    updateHistoryBadge();
}

function updateHistoryBadge() {
    document.getElementById("history-count-badge").textContent = String(getHistory().length);
}

function renderHistory() {
    const container = document.getElementById("history-list");
    const allHistory = getHistory();
    const filterVal = document.getElementById("history-filter-select")?.value || "all";

    // Update Dashboard KPIs
    const totalCountEl = document.getElementById("dash-total-count");
    const avgRiskEl = document.getElementById("dash-avg-risk");
    const latestTierEl = document.getElementById("dash-latest-tier");
    const latestDateEl = document.getElementById("dash-latest-date");
    const highCountEl = document.getElementById("dash-high-count");

    if (totalCountEl) totalCountEl.textContent = String(allHistory.length);
    if (allHistory.length) {
        const probs = allHistory.map(e => (e.prediction.confidence_scores?.Diabetic || 0) * 100);
        const avg = probs.reduce((a, b) => a + b, 0) / probs.length;
        const highCount = allHistory.filter(e => ["High", "Very High"].includes(e.prediction.risk_tier)).length;
        if (avgRiskEl) avgRiskEl.textContent = `${avg.toFixed(1)}%`;
        if (latestTierEl) latestTierEl.textContent = allHistory[0].prediction.risk_tier || "—";
        if (latestDateEl) latestDateEl.textContent = allHistory[0].timestamp;
        if (highCountEl) highCountEl.textContent = String(highCount);
    } else {
        if (avgRiskEl) avgRiskEl.textContent = "—";
        if (latestTierEl) latestTierEl.textContent = "—";
        if (latestDateEl) latestDateEl.textContent = "No runs yet";
        if (highCountEl) highCountEl.textContent = "0";
    }

    renderHistoryTrendChart(allHistory);

    const history = allHistory.filter(entry => {
        if (filterVal === "lifestyle_no_lab") return entry.prediction.screening_mode === "lifestyle_no_lab";
        if (filterVal === "clinical_lab") return entry.prediction.screening_mode !== "lifestyle_no_lab";
        if (filterVal === "elevated") return ["High", "Very High"].includes(entry.prediction.risk_tier);
        return true;
    });

    if (!history.length) {
        container.innerHTML = `<p class="text-sm text-[#475467] dark:text-[#94a3b8] py-8 text-center">No matching assessments found. Run a screening to record history.</p>`;
        return;
    }

    container.innerHTML = "";
    history.forEach(entry => {
        const prob = (entry.prediction.confidence_scores.Diabetic * 100).toFixed(1);
        const isDiabetic = entry.prediction.prediction_label === "Diabetic";
        const isLifestyle = entry.prediction.screening_mode === "lifestyle_no_lab";
        const row = document.createElement("div");
        row.className = "p-4 rounded-xl border border-[#dce9eb] dark:border-[#1f3347] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f5fafa] dark:hover:bg-[#162434]/50 transition";
        row.innerHTML = `
            <div>
                <div class="flex flex-wrap items-center gap-2">
                    <span class="px-2.5 py-0.5 rounded-full text-xs font-bold ${isDiabetic ? "bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300" : "bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300"}">
                        ${escapeHtml(entry.prediction.prediction_label)} (${prob}%)
                    </span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4]">
                        ${isLifestyle ? "No-Lab Lifestyle" : "Lab Report"}
                    </span>
                    <span class="text-xs text-slate-400">${escapeHtml(entry.timestamp)}</span>
                </div>
                <p class="text-xs text-[#475467] dark:text-[#94a3b8] mt-1.5 tabular-nums">
                    ${isLifestyle
                        ? `Age: <strong>${entry.patient.age}</strong> | BMI: <strong>${entry.patient.bmi}</strong> | Lifestyle Score: <strong>${entry.prediction.lifestyle_score ?? "—"}/${entry.prediction.max_lifestyle_score ?? 20}</strong>`
                        : `Glucose: <strong>${entry.patient.Glucose}</strong> | BMI: <strong>${entry.patient.BMI}</strong> | BP: <strong>${entry.patient.BloodPressure}</strong> | Age: <strong>${entry.patient.Age}</strong>`}
                </p>
            </div>
            <button class="load-history-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] hover:opacity-90 shrink-0 transition">
                View Result
            </button>
        `;
        row.querySelector(".load-history-btn").addEventListener("click", () => {
            lastPatientData = entry.patient;
            lastPrediction = entry.prediction;
            if (!isLifestyle) fillForm(entry.patient);
            renderPredictionResult(entry.prediction);
            switchTab("predictor");
        });
        container.appendChild(row);
    });
}

function renderHistoryTrendChart(allHistory) {
    const ctx = document.getElementById("history-trend-chart");
    if (!ctx) return;
    const c = getChartColors();
    const chronological = [...allHistory].reverse();
    if (historyTrendChart) historyTrendChart.destroy();

    historyTrendChart = new Chart(ctx, {
        type: "line",
        data: {
            labels: chronological.map((e, idx) => `#${idx + 1} (${e.timestamp.split(",")[0]})`),
            datasets: [{
                label: "Estimated Risk (%)",
                data: chronological.map(e => Number(((e.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1))),
                borderColor: "#0e7c86",
                backgroundColor: "rgba(14, 124, 134, 0.14)",
                fill: true,
                tension: 0.35,
                pointRadius: 4,
                pointBackgroundColor: "#1b2a4a"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: c.text } } },
            scales: {
                x: { grid: { display: false }, ticks: { color: c.text, font: { size: 11 } } },
                y: { beginAtZero: true, max: 100, grid: { color: c.grid }, ticks: { color: c.text } }
            }
        }
    });
}

function exportHistoryCsv() {
    const history = getHistory();
    if (!history.length) {
        showToast("No history records to export", "info");
        return;
    }
    const rows = [["Timestamp", "Mode", "Outcome", "Risk_Tier", "Risk_Percent"]];
    history.forEach(e => {
        const prob = ((e.prediction.confidence_scores?.Diabetic || 0) * 100).toFixed(1);
        rows.push([
            `"${e.timestamp}"`,
            e.prediction.screening_mode || "clinical_lab",
            e.prediction.prediction_label,
            e.prediction.risk_tier,
            prob
        ]);
    });
    const csv = rows.map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sharna-healthcare-history.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported history CSV", "success");
}

// --- Chatbot ---
function resetChatWelcome() {
    chatHistory = [];
    const container = document.getElementById("chat-messages");
    container.innerHTML = `
        <div class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] flex items-center justify-center shrink-0 mt-0.5">
                <i data-lucide="bot" class="w-3.5 h-3.5"></i>
            </div>
            <div class="bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-sm text-[#101828] dark:text-slate-200 shadow-sm">
                Hi! I'm <strong>Sharna Healthcare AI</strong>. Ask me about your screening result, symptoms, nutrition, or what lab tests to discuss with a doctor.
            </div>
        </div>
    `;
    if (window.lucide) lucide.createIcons();
}

function formatChatMarkdown(text) {
    let safe = escapeHtml(text);
    safe = safe.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    safe = safe.replace(/`([^`]+)`/g, '<code class="bg-[#edf5f6] dark:bg-[#162434] px-1 py-0.5 rounded text-[11px]">$1</code>');
    safe = safe.replace(/^### (.+)$/gm, '<div class="font-bold text-[#101828] dark:text-white mt-1 mb-1">$1</div>');
    safe = safe.replace(/^- (.+)$/gm, '<div class="flex gap-1.5 ml-1"><span>•</span><span>$1</span></div>');
    safe = safe.replace(/\n/g, "<br>");
    return safe;
}

function appendChatMessage(role, text) {
    const container = document.getElementById("chat-messages");
    const wrapper = document.createElement("div");

    if (role === "user") {
        wrapper.className = "flex justify-end";
        wrapper.innerHTML = `<div class="max-w-[82%] bg-[#1b2a4a] text-white rounded-2xl rounded-tr-sm px-3.5 py-2 text-xs sm:text-sm shadow-sm">${escapeHtml(text)}</div>`;
    } else {
        wrapper.className = "flex items-start gap-2.5";
        wrapper.innerHTML = `
            <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] dark:text-[#5eead4] flex items-center justify-center shrink-0 mt-0.5">
                <i data-lucide="bot" class="w-3.5 h-3.5"></i>
            </div>
            <div class="max-w-[85%] bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-sm text-[#101828] dark:text-slate-200 shadow-sm leading-relaxed">${formatChatMarkdown(text)}</div>
        `;
    }

    container.appendChild(wrapper);
    container.scrollTop = container.scrollHeight;
    if (window.lucide) lucide.createIcons();
}

function showTypingIndicator() {
    const container = document.getElementById("chat-messages");
    const el = document.createElement("div");
    el.id = "chat-typing-indicator";
    el.className = "flex items-center gap-2.5";
    el.innerHTML = `
        <div class="w-7 h-7 rounded-full bg-[#eef8f9] dark:bg-[#133238] text-[#0e7c86] flex items-center justify-center shrink-0">
            <i data-lucide="bot" class="w-3.5 h-3.5"></i>
        </div>
        <div class="bg-white dark:bg-[#101b27] border border-[#dce9eb] dark:border-[#1f3347] rounded-2xl px-3.5 py-2.5 flex gap-1">
            <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
            <span class="w-1.5 h-1.5 rounded-full bg-slate-400 typing-dot"></span>
        </div>
    `;
    container.appendChild(el);
    container.scrollTop = container.scrollHeight;
    if (window.lucide) lucide.createIcons();
}

function renderChatSuggestions(suggestions) {
    const bar = document.getElementById("chat-suggestions");
    if (!suggestions || !suggestions.length) return;
    bar.innerHTML = "";
    suggestions.forEach(q => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chat-chip shrink-0 px-2.5 py-1 rounded-full bg-[#edf5f6] dark:bg-[#162434] hover:bg-[#eef8f9] text-[11px] font-medium text-[#101828] dark:text-slate-300 transition";
        btn.textContent = q;
        btn.addEventListener("click", () => sendChatMessage(q));
        bar.appendChild(btn);
    });
}

async function sendChatMessage(message) {
    const trimmed = message.trim();
    if (!trimmed) return;

    appendChatMessage("user", trimmed);
    chatHistory.push({ role: "user", content: trimmed });
    showTypingIndicator();

    try {
        const res = await fetch(`${getApiBaseUrl()}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                message: trimmed,
                history: chatHistory.slice(-8),
                patient_data: lastPatientData,
                last_prediction: lastPrediction
            })
        });
        document.getElementById("chat-typing-indicator")?.remove();

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const reply = data.reply || "I could not generate a response.";
        appendChatMessage("assistant", reply);
        chatHistory.push({ role: "assistant", content: reply });
        if (data.suggestions) renderChatSuggestions(data.suggestions);
    } catch {
        document.getElementById("chat-typing-indicator")?.remove();
        appendChatMessage("assistant", "I couldn't reach the backend API right now. Please check that the Flask/Render server is online.");
    }
}

function openChatWindow() {
    document.getElementById("chat-window").classList.remove("hidden");
    document.getElementById("chat-input").focus();
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// --- Event Listeners ---
document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    if (window.lucide) lucide.createIcons();
    updateHistoryBadge();
    checkBackendHealth();
    resetChatWelcome();
    computeLifestyleBmi();

    // Mode switcher
    document.getElementById("mode-btn-lifestyle").addEventListener("click", () => switchScreeningMode("lifestyle"));
    document.getElementById("mode-btn-lab").addEventListener("click", () => switchScreeningMode("lab"));

    // Lifestyle live BMI & sex toggle
    document.getElementById("ls-height").addEventListener("input", computeLifestyleBmi);
    document.getElementById("ls-weight").addEventListener("input", computeLifestyleBmi);
    document.getElementById("ls-sex").addEventListener("change", (e) => {
        document.getElementById("ls-gestational-row").classList.toggle("hidden", e.target.value !== "female");
    });
    document.querySelectorAll(".ls-sample-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            applyLifestyleSample(btn.dataset.lsProfile);
            showToast(`Loaded ${btn.textContent.trim()} profile`, "info");
        });
    });

    // Lifestyle form submit
    document.getElementById("lifestyle-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const errBanner = document.getElementById("ls-error-banner");
        const btn = document.getElementById("ls-submit-btn");
        errBanner.classList.add("hidden");

        const bmi = computeLifestyleBmi();
        const symptoms = Array.from(document.querySelectorAll(".ls-symptom:checked")).map(cb => cb.value);
        const payload = {
            age: parseFloat(document.getElementById("ls-age").value),
            sex: document.getElementById("ls-sex").value,
            bmi,
            waist_risk: document.getElementById("ls-waist").value,
            family_history: document.getElementById("ls-family").value,
            sugary_drinks: document.getElementById("ls-sugary").value,
            physically_active: document.getElementById("ls-active").checked,
            daily_produce: document.getElementById("ls-produce").checked,
            high_blood_pressure: document.getElementById("ls-bp").checked,
            gestational_diabetes: document.getElementById("ls-gestational").checked,
            symptoms
        };

        btn.disabled = true;
        btn.innerHTML = `<span>Analyzing Lifestyle...</span>`;
        const slowTimer = setTimeout(() => { btn.innerHTML = `<span>Waking Render API...</span>`; }, 3000);

        try {
            const res = await fetch(`${getApiBaseUrl()}/predict-lifestyle`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);

            lastPatientData = payload;
            lastPrediction = data;
            renderPredictionResult(data);
            saveToHistory(payload, data);
            showToast("Lifestyle screening complete", "success");
        } catch (err) {
            errBanner.textContent = err.message || "Could not connect to the screening server.";
            errBanner.classList.remove("hidden");
            showToast("Screening request failed", "error");
        } finally {
            clearTimeout(slowTimer);
            btn.disabled = false;
            btn.innerHTML = `<i data-lucide="stethoscope" class="w-4 h-4"></i><span>Run No-Lab Risk Screening</span>`;
            if (window.lucide) lucide.createIcons();
        }
    });

    // Lab Mode sliders
    bindSliderAndInput("glucose", "glucose-slider", "Glucose");
    bindSliderAndInput("bmi", "bmi-slider", "BMI");
    bindSliderAndInput("blood-pressure", "bp-slider", "BloodPressure");

    // Theme toggle
    document.getElementById("theme-toggle-btn").addEventListener("click", () => {
        const isDark = document.documentElement.classList.contains("dark");
        applyTheme(isDark ? "light" : "dark");
    });

    // Tab navigation
    document.querySelectorAll(".tab-nav-btn").forEach(btn => {
        btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    // Lab sample profile buttons
    document.querySelectorAll(".sample-profile-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            const profile = SAMPLE_PROFILES[btn.dataset.profile];
            if (profile) {
                fillForm(profile);
                showToast(`Loaded ${btn.textContent.trim()} lab profile`, "info");
            }
        });
    });

    // BMI Helper
    const bmiBox = document.getElementById("bmi-calculator-box");
    document.getElementById("bmi-helper-toggle").addEventListener("click", () => bmiBox.classList.toggle("hidden"));
    document.getElementById("bmi-calc-close").addEventListener("click", () => bmiBox.classList.add("hidden"));
    document.getElementById("bmi-apply-btn").addEventListener("click", () => {
        const h = parseFloat(document.getElementById("bmi-height").value);
        const w = parseFloat(document.getElementById("bmi-weight").value);
        if (h > 0 && w > 0) {
            const bmi = Number((w / Math.pow(h / 100, 2)).toFixed(1));
            document.getElementById("bmi").value = bmi;
            document.getElementById("bmi-slider").value = bmi;
            updateLiveBadge("BMI", bmi);
            bmiBox.classList.add("hidden");
            showToast(`Calculated BMI: ${bmi}`, "success");
        }
    });

    // Reset lab form
    document.getElementById("reset-form-btn").addEventListener("click", () => {
        document.getElementById("prediction-form").reset();
        document.getElementById("form-error-banner").classList.add("hidden");
        ["Glucose", "BMI", "BloodPressure"].forEach(m => updateLiveBadge(m, NaN));
    });

    // Lab form submit
    document.getElementById("prediction-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        const errorBanner = document.getElementById("form-error-banner");
        const submitBtn = document.getElementById("predict-submit-btn");
        errorBanner.classList.add("hidden");

        const formData = new FormData(e.target);
        const payload = {};
        for (const [k, v] of formData.entries()) payload[k] = parseFloat(v);

        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Analyzing...</span>`;
        const slowTimer = setTimeout(() => { submitBtn.innerHTML = `<span>Waking Render API...</span>`; }, 3000);

        try {
            const res = await fetch(`${getApiBaseUrl()}/predict`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || `Server error (${res.status})`);

            lastPatientData = payload;
            lastPrediction = data;
            renderPredictionResult(data);
            saveToHistory(payload, data);
            showToast("Lab risk assessment complete", "success");
        } catch (err) {
            errorBanner.textContent = err.message || "Could not connect to the prediction server.";
            errorBanner.classList.remove("hidden");
            showToast("Prediction request failed", "error");
        } finally {
            clearTimeout(slowTimer);
            submitBtn.disabled = false;
            submitBtn.innerHTML = `<i data-lucide="sparkles" class="w-4 h-4"></i><span>Analyze Lab Risk</span>`;
            if (window.lucide) lucide.createIcons();
        }
    });

    // Print, Copy & Ask AI
    document.getElementById("print-report-btn").addEventListener("click", () => window.print());
    document.getElementById("copy-report-btn").addEventListener("click", async () => {
        if (!lastPrediction || !lastPatientData) return;
        const prob = (lastPrediction.confidence_scores.Diabetic * 100).toFixed(1);
        const summary = [
            `Sharna Healthcare Screening Summary`,
            `Outcome: ${lastPrediction.prediction_label} (${prob}% Risk, ${lastPrediction.risk_tier} Tier)`,
            `Recommendations: ${(lastPrediction.recommendations || []).join(" | ")}`
        ].join("\n");
        try {
            await navigator.clipboard.writeText(summary);
            showToast("Summary copied to clipboard", "success");
        } catch {
            showToast("Clipboard permission denied", "error");
        }
    });
    document.getElementById("ask-ai-result-btn").addEventListener("click", () => {
        openChatWindow();
        sendChatMessage("Explain my latest result and what I should focus on.");
    });

    // History clear, filter & export
    document.getElementById("history-filter-select")?.addEventListener("change", renderHistory);
    document.getElementById("export-history-csv-btn")?.addEventListener("click", exportHistoryCsv);
    document.getElementById("clear-history-btn").addEventListener("click", () => {
        localStorage.removeItem(STORAGE_KEYS.HISTORY);
        updateHistoryBadge();
        renderHistory();
        showToast("Assessment history cleared", "info");
    });

    // Chatbot toggle, clear & submit
    document.getElementById("toggle-chat-btn").addEventListener("click", () => {
        const win = document.getElementById("chat-window");
        win.classList.toggle("hidden");
        if (!win.classList.contains("hidden")) document.getElementById("chat-input").focus();
    });
    document.getElementById("close-chat-btn").addEventListener("click", () => {
        document.getElementById("chat-window").classList.add("hidden");
    });
    document.getElementById("clear-chat-btn").addEventListener("click", () => {
        resetChatWelcome();
        showToast("Chat cleared", "info");
    });
    document.querySelectorAll(".chat-chip").forEach(chip => {
        chip.addEventListener("click", () => sendChatMessage(chip.textContent));
    });
    document.getElementById("chat-form").addEventListener("submit", (e) => {
        e.preventDefault();
        const input = document.getElementById("chat-input");
        const msg = input.value;
        input.value = "";
        sendChatMessage(msg);
    });

    // Backend API URL Modal
    const modal = document.getElementById("api-modal");
    document.getElementById("open-api-modal-btn").addEventListener("click", () => {
        document.getElementById("api-url-input").value = getApiBaseUrl();
        modal.classList.remove("hidden");
    });
    document.getElementById("close-api-modal-btn").addEventListener("click", () => modal.classList.add("hidden"));
    document.getElementById("reset-api-url-btn").addEventListener("click", () => {
        localStorage.removeItem(STORAGE_KEYS.API_URL);
        document.getElementById("api-url-input").value = getDefaultApiUrl();
        modal.classList.add("hidden");
        checkBackendHealth();
        showToast("Reset to default API URL", "info");
    });
    document.getElementById("save-api-url-btn").addEventListener("click", async () => {
        const url = document.getElementById("api-url-input").value.trim();
        if (url) {
            localStorage.setItem(STORAGE_KEYS.API_URL, url.replace(/\/+$/, ""));
            modal.classList.add("hidden");
            const ok = await checkBackendHealth();
            showToast(ok ? "Connected to backend API" : "Saved URL, but API did not respond", ok ? "success" : "error");
        }
    });
});
